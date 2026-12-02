import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { isAbsolute, join, resolve } from 'node:path'

const limit = 20

export function createRecentProjectsStore(home: string) {
  const directory = resolve(home, '.config', 'playbook-generator')
  const target = join(directory, 'recent-projects.json')

  async function load(): Promise<string[]> {
    const contents = await readFile(target, 'utf8').catch((error: NodeJS.ErrnoException) => {
      if (error.code !== 'ENOENT') throw error
      return '[]'
    })
    const paths: unknown = JSON.parse(contents)
    if (!Array.isArray(paths)) return []
    return [...new Set(paths.filter((path): path is string => typeof path === 'string' && isAbsolute(path)))].slice(0, limit)
  }

  return {
    load,
    async record(path: string) {
      const paths = await load()
      if (paths[0] === path) return
      const recent = [path, ...paths.filter((entry) => entry !== path)].slice(0, limit)
      await mkdir(directory, { recursive: true })
      const temporary = `${target}.${randomUUID()}.tmp`
      try {
        await writeFile(temporary, JSON.stringify(recent, null, 2) + '\n', { flag: 'wx' })
        await rename(temporary, target)
      } finally {
        await rm(temporary, { force: true })
      }
    },
  }
}
