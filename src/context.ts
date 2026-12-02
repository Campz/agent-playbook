export type AppContext =
  | { mode: 'project'; projectPath: string }
  | { mode: 'global' }
