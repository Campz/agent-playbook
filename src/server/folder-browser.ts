import { readdir, realpath, stat } from 'node:fs/promises'
import { dirname, isAbsolute, join, resolve } from 'node:path'
import { driveListPath } from '../context.js'
import type { FolderEntry, FolderError, FolderListing } from '../context.js'

const collator = new Intl.Collator('pt-BR', { sensitivity: 'base', numeric: true })

const messages: Record<FolderError['error'], string> = {
  invalid_path: 'Informe um caminho absoluto.',
  folder_not_found: 'Esta pasta não existe.',
  not_a_folder: 'Este caminho não é uma pasta.',
  folder_permission_denied: 'Sem permissão para ler esta pasta.',
}

export function folderError(error: FolderError['error']): FolderError {
  return { error, message: messages[error] }
}

function failure(error: unknown): FolderError {
  const code = (error as NodeJS.ErrnoException).code
  if (code === 'ENOENT' || code === 'ELOOP') return folderError('folder_not_found')
  if (code === 'ENOTDIR') return folderError('not_a_folder')
  if (code === 'EACCES' || code === 'EPERM') return folderError('folder_permission_denied')
  throw error
}

async function isDirectory(path: string) {
  return stat(path).then((stats) => stats.isDirectory(), () => false)
}

/**
 * The subfolders of one folder, one level deep. Only names are read: no file names or contents
 * leave this function. Symbolic links count only when they point to a folder.
 */
export async function listFolder(path: string, includeHidden: boolean, platform: NodeJS.Platform): Promise<FolderListing | FolderError> {
  if (!isAbsolute(path)) return folderError('invalid_path')
  let folder: string
  try {
    folder = await realpath(resolve(path))
    if (!(await stat(folder)).isDirectory()) return folderError('not_a_folder')
    const entries = await readdir(folder, { withFileTypes: true })
    const candidates = entries.filter((entry) =>
      (entry.isDirectory() || entry.isSymbolicLink()) && (includeHidden || !entry.name.startsWith('.')))
    const folders = await Promise.all(candidates.map(async (entry): Promise<FolderEntry | undefined> => {
      const entryPath = join(folder, entry.name)
      if (entry.isSymbolicLink() && !(await isDirectory(entryPath))) return
      return {
        name: entry.name,
        path: entryPath,
        hidden: entry.name.startsWith('.'),
        repository: await stat(join(entryPath, '.git')).then(() => true, () => false),
      }
    }))
    const parent = dirname(folder)
    return {
      path: folder,
      parent: parent !== folder ? parent : platform === 'win32' ? driveListPath : null,
      repository: await stat(join(folder, '.git')).then(() => true, () => false),
      folders: folders
        .filter((entry) => entry !== undefined)
        .sort((a, b) => collator.compare(a.name, b.name) || (a.name < b.name ? -1 : 1)),
    }
  } catch (error) {
    return failure(error)
  }
}

const isDriveRoot = (root: string) => stat(root).then((stats) => stats.isDirectory(), () => false)

/** Windows: the drive roots that exist, `A:\` to `Z:\`, listed as the folders of `driveListPath`. */
export async function listDrives(driveExists: (root: string) => Promise<boolean> = isDriveRoot): Promise<FolderListing> {
  const roots = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map((letter) => `${letter}:\\`)
  const present = await Promise.all(roots.map((root) => driveExists(root).catch(() => false)))
  const drives = roots.filter((_, index) => present[index])
  return {
    path: driveListPath,
    parent: null,
    repository: false,
    folders: await Promise.all(drives.map(async (root) => ({
      name: root.slice(0, 2),
      path: root,
      hidden: false,
      repository: await stat(join(root, '.git')).then(() => true, () => false),
    }))),
  }
}
