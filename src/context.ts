export type AppContext =
  | { mode: 'project'; projectPath: string }
  | { mode: 'global' }

export type RecentProject = {
  path: string
  name: string
  available: boolean
}

/** A subfolder shown by the folder browser. Only its name is read, never its contents. */
export type FolderEntry = {
  name: string
  path: string
  hidden: boolean
  /** The folder is the root of a Git repository (has `.git`). */
  repository: boolean
}

/**
 * Windows only: the pseudo-path of the list of drives, above every drive root. It is listed like a
 * folder whose subfolders are the drive roots (`C:\`, `D:\`).
 */
export const driveListPath = '::drives'

export type FolderListing = {
  /** The listed folder, absolute and with symbolic links resolved, or `driveListPath`. */
  path: string
  /** The folder above, `driveListPath` above a Windows drive root, or null at the top. */
  parent: string | null
  repository: boolean
  folders: FolderEntry[]
}

export type FolderError = {
  error: 'invalid_path' | 'folder_not_found' | 'not_a_folder' | 'folder_permission_denied'
  message: string
}

export type FolderShortcut = { path: string; name: string }

export type FolderShortcuts = {
  home: FolderShortcut
  /** Folders that contain recent projects, without repeats. */
  parents: FolderShortcut[]
  projects: RecentProject[]
}
