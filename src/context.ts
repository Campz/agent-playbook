export type AppContext =
  | { mode: 'project'; projectPath: string }
  | { mode: 'global' }

export type RecentProject = {
  path: string
  name: string
  available: boolean
}
