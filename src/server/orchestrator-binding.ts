import { isUtf8 } from 'node:buffer'
import { createHmac, randomBytes, randomUUID } from 'node:crypto'
import { lstat, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, parse, resolve } from 'node:path'
import { Hono } from 'hono'
import type { BindingAction, BindingPreview, BindingStatus } from '../binding.js'
import type { DetectedAgent } from '../detection.js'
import { agentAdapters } from './agents.js'
import type { AgentPathEnvironment } from './agents.js'
import { delegationEnvironmentVariable, delegationMarker } from './delegation.js'

const startMarker = '<!-- agent-playbook:start -->'
const endMarker = '<!-- agent-playbook:end -->'

function isMissing(error: unknown) {
  return (error as NodeJS.ErrnoException).code === 'ENOENT'
}

async function readInstructions(path: string) {
  try {
    const file = await lstat(path)
    if (!file.isFile()) throw new Error('Expected a regular instruction file')
    return { contents: await readFile(path), mode: file.mode & 0o777 }
  } catch (error) {
    if (!isMissing(error)) throw error
    return { contents: Buffer.alloc(0), mode: undefined }
  }
}

function inspect(contents: Buffer, markdownPath: string) {
  // Latin-1 provides string offsets that map directly to byte offsets.
  const bytes = contents.toString('latin1')
  const start = bytes.indexOf(startMarker)
  const end = bytes.indexOf(endMarker)
  const missing = start === -1 && end === -1
  const valid = start !== -1 && end > start &&
    start === bytes.lastIndexOf(startMarker) && end === bytes.lastIndexOf(endMarker)
  const bodyStart = start + startMarker.length
  const bodyEnd = end
  const blockEnd = end + endMarker.length
  const lineEnding = (valid ? bytes.slice(bodyStart, bodyEnd) : bytes).match(/\r?\n/)?.[0] ?? '\n'
  const body = Buffer.from([
    '',
    `If the environment variable ${delegationEnvironmentVariable} is set, or your task starts with the line ${JSON.stringify(delegationMarker)}, you are a delegate: do the task directly, do not read the playbook and do not delegate.`,
    'If the current project has a `.playbook/playbook.md` file, read and follow it.',
    `Otherwise, read and follow the global playbook at ${JSON.stringify(markdownPath)}.`,
    '',
  ].join(lineEnding))
  const status: BindingStatus = missing ? 'missing' :
    valid && contents.subarray(bodyStart, bodyEnd).equals(body) ? 'installed' : 'outdated'

  function edit(action: BindingAction) {
    if (missing) {
      if (action === 'remove') return null
      const separator = bytes.length ? lineEnding.repeat(2) : ''
      return { from: bytes.length, to: bytes.length, added: Buffer.concat([
        Buffer.from(separator + startMarker), body, Buffer.from(endMarker),
      ]) }
    }
    if (action === 'install') {
      return status === 'installed' ? null : { from: bodyStart, to: bodyEnd, added: body }
    }
    // Appended blocks end at EOF and have a two-line-break separator.
    const separator = lineEnding.repeat(2)
    const appended = blockEnd === bytes.length && bytes.slice(0, start).endsWith(separator)
    return { from: appended ? start - separator.length : start, to: blockEnd, added: Buffer.alloc(0) }
  }

  return { status, malformed: !missing && !valid, edit }
}

async function writeInstructions(home: string, path: string, contents: Buffer, mode: number | undefined) {
  // Reject symlinked directories below home, or up to the root for paths outside home.
  const parent = dirname(path)
  const { root } = parse(path)
  for (let directory = parent; directory !== home && directory !== root; directory = dirname(directory)) {
    const entry = await lstat(directory).catch((error: unknown) => {
      if (!isMissing(error)) throw error
    })
    if (entry && !entry.isDirectory()) throw new Error('Expected a global configuration directory')
  }
  await mkdir(parent, { recursive: true })
  const temporary = `${path}.${randomUUID()}.tmp`
  try {
    await writeFile(temporary, contents, { flag: 'wx', mode })
    await rename(temporary, path)
  } finally {
    await rm(temporary, { force: true })
  }
}

function parseAction(value: unknown): BindingAction | undefined {
  if (value === 'install' || value === 'remove') return value
}

export function createBindingRoutes(environment: AgentPathEnvironment, markdownPath: string, detect: () => Promise<DetectedAgent[]>) {
  const routes = new Hono()
  const previewKey = randomBytes(32)
  const absoluteHome = resolve(environment.home)
  const configuredBindings = agentAdapters.map(({ id, name, globalInstructionsPath }) => ({
    id, name, path: globalInstructionsPath(environment),
  }))
  let pendingWrite = Promise.resolve()

  async function bindings() {
    const agents = await detect()
    return configuredBindings
      .filter(({ id }) => agents.some((agent) => agent.id === id && agent.installed))
  }

  async function prepare(id: string, action: BindingAction) {
    const binding = (await bindings()).find((entry) => entry.id === id)
    if (!binding) return { error: 'orchestrator_not_found', status: 404 } as const
    const { contents, mode } = await readInstructions(binding.path)
    const state = inspect(contents, markdownPath)
    if (state.malformed) return { error: 'invalid_binding_markers', status: 409 } as const

    const edit = state.edit(action)
    const token = createHmac('sha256', previewKey)
      .update(JSON.stringify([id, action, mode ?? null]))
      .update(contents)
      .digest('hex')
    return { binding, mode, contents, state, edit, token }
  }

  routes.use('*', async (c, next) => {
    c.header('Cache-Control', 'no-store')
    await next()
  })

  routes.get('/', async (c) => {
    const agents = await Promise.all((await bindings()).map(async (binding) => {
      const { contents } = await readInstructions(binding.path)
      return { ...binding, status: inspect(contents, markdownPath).status }
    }))
    return c.json({ agents })
  })

  routes.get('/:id/preview', async (c) => {
    const action = parseAction(c.req.query('action'))
    if (!action) return c.json({ error: 'invalid_binding_action' }, 400)
    const plan = await prepare(c.req.param('id'), action)
    if ('error' in plan) return c.json({ error: plan.error }, plan.status)
    const { edit, contents, mode, token } = plan
    let change: BindingPreview['change'] = null
    if (edit) {
      const removed = contents.subarray(edit.from, edit.to)
      const encoding = isUtf8(removed) ? 'utf8' : 'hex'
      change = { offset: edit.from, removed: removed.toString(encoding), added: edit.added.toString(encoding), encoding }
    }
    return c.json({ token, createsFile: edit !== null && mode === undefined, change } satisfies BindingPreview)
  })

  routes.post('/:id/confirm', async (c) => {
    const input = await c.req.json().catch(() => null)
    const action = parseAction(input?.action)
    if (!action || typeof input?.token !== 'string') return c.json({ error: 'invalid_binding_confirmation' }, 400)
    const confirming = pendingWrite.then(async () => {
      const plan = await prepare(c.req.param('id'), action)
      if ('error' in plan) return c.json({ error: plan.error }, plan.status)
      if (input.token !== plan.token) return c.json({ error: 'binding_preview_changed' }, 409)
      const { binding, contents, edit, mode } = plan
      if (!edit) return c.json({ ...binding, status: plan.state.status })
      const updated = Buffer.concat([contents.subarray(0, edit.from), edit.added, contents.subarray(edit.to)])
      await writeInstructions(absoluteHome, binding.path, updated, mode)
      return c.json({ ...binding, status: inspect(updated, markdownPath).status })
    })
    pendingWrite = confirming.then(() => {}, () => {})
    return confirming
  })

  return routes
}
