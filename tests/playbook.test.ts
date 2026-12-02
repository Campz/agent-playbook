import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { parse } from 'yaml'
import { createApp } from '../src/server/app.js'
import type { CommandRunner } from '../src/server/app.js'

describe('playbook global', () => {
  let home: string
  let app: ReturnType<typeof createApp>
  const role = { id: 'revisao', name: 'Revisão', whenToUse: 'Revise os cenários.\nConfira as falhas.' }
  const yamlPath = () => join(home, '.config', 'playbook-generator', 'playbook.yaml')
  const runCommand: CommandRunner = async () => ({ exitCode: 1, stdout: '', stderr: '' })

  beforeEach(async () => {
    home = await mkdtemp(join(tmpdir(), 'playbook-generator-global-'))
    app = createApp({ home, cwd: home, runCommand })
  })

  afterEach(async () => {
    await rm(home, { recursive: true, force: true })
  })

  function save(playbook: unknown) {
    return app.request('/api/playbook/global', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(playbook),
    })
  }

  it('oferece os papéis padrão sem atribuições em uma instalação nova', async () => {
    const response = await app.request('/api/playbook/global')
    expect(response.status).toBe(200)
    const roles: { id: string; name: string; whenToUse: string; assignment?: unknown }[] = await response.json()
    expect(roles.map(({ name }) => name)).toEqual([
      'Arquiteto', 'Operador principal', 'Operador pesado', 'Operador econômico', 'Auxiliar',
      'Design System', 'UI/UX', 'Telas a partir de design pronto', 'Testes unitários com cenários descritos',
    ])
    expect(new Set(roles.map(({ id }) => id)).size).toBe(roles.length)
    for (const role of roles) {
      expect(role.id).toBeTruthy()
      expect(role.whenToUse.trim()).toBeTruthy()
      expect(role).not.toHaveProperty('assignment')
    }
  })

  it('salva o YAML global e recarrega os mesmos papéis em outra instância', async () => {
    const playbook = [
      { ...role, assignment: { agentId: 'codex', modelId: 'gpt-6.2-sol', effort: 'medium' } },
      {
        id: 'auxiliar', name: 'Auxílio', whenToUse: 'Localize os usos de uma função.',
        assignment: { agentId: 'opencode', modelId: 'opencode/flint-40b-free' },
      },
    ]
    const response = await save(playbook)
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual(playbook)
    expect(parse(await readFile(yamlPath(), 'utf8'))).toEqual(playbook)

    const nextApp = createApp({ home, cwd: join(home, 'outro-projeto'), runCommand })
    const reloaded = await nextApp.request('/api/playbook/global')
    expect(reloaded.status).toBe(200)
    expect(await reloaded.json()).toEqual(playbook)
  })

  it.each([
    ['nome vazio', [{ ...role, name: '  ' }], /nome.*vazio/i],
    ['nome duplicado', [role, { ...role, id: 'outro', name: ' revisão ' }], /nome.*duplicado/i],
    ['atribuição sem modelo', [{ ...role, assignment: { agentId: 'opencode' } }], /selecione um modelo/i],
    ['atribuição sem esforço', [{ ...role, assignment: { agentId: 'claude', modelId: 'claude-opus-5-5' } }], /selecione um esforço/i],
  ])('rejeita %s sem sobrescrever o playbook salvo', async (_scenario, playbook, message) => {
    expect((await save([role])).status).toBe(200)
    const response = await save(playbook)
    expect(response.status).toBe(400)
    expect(await response.json()).toMatchObject({
      error: 'invalid_playbook',
      issues: [expect.objectContaining({ message: expect.stringMatching(message) })],
    })
    const current = await app.request('/api/playbook/global')
    expect(await current.json()).toEqual([role])
  })

  it.each([
    ['sintaxe inválida', '[', /sintaxe.*inválida/i],
    ['dados fora do schema', '- id: revisao\n  name: ""\n  whenToUse: Revise.', /nome.*vazio/i],
  ])('reporta YAML com %s e continua respondendo', async (_scenario, contents, message) => {
    await mkdir(join(home, '.config', 'playbook-generator'), { recursive: true })
    await writeFile(yamlPath(), contents)
    const response = await app.request('/api/playbook/global')
    expect(response.status).toBe(500)
    expect(await response.json()).toMatchObject({
      error: 'invalid_playbook_file',
      issues: [expect.objectContaining({ message: expect.stringMatching(message) })],
    })
    expect((await app.request('/api/context')).status).toBe(200)
    expect((await save([role])).status).toBe(200)
    expect(await (await app.request('/api/playbook/global')).json()).toEqual([role])
  })
})
