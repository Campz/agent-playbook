import { createApp } from '../src/server/app.js'
import type { AppDependencies } from '../src/server/app.js'

export const localPort = 4173
export const localOrigin = `http://127.0.0.1:${localPort}`

export type LocalApp = ReturnType<typeof createLocalApp>

/**
 * The app as the browser UI reaches it: requests addressed to the server's own host and port,
 * and state-changing ones marked as coming from its own origin. The platform is Linux unless given.
 */
export function createLocalApp(dependencies: Omit<AppDependencies, 'port' | 'platform'> & Partial<Pick<AppDependencies, 'platform'>>) {
  const app = createApp({ platform: 'linux', ...dependencies, port: localPort })
  return {
    request(path: string, init: RequestInit = {}) {
      const headers = new Headers(init.headers)
      const method = init.method?.toUpperCase() ?? 'GET'
      if (method !== 'GET' && method !== 'HEAD') {
        if (!headers.has('origin')) headers.set('Origin', localOrigin)
        if (!headers.has('sec-fetch-site')) headers.set('Sec-Fetch-Site', 'same-origin')
      }
      return app.request(`${localOrigin}${path}`, { ...init, headers })
    },
  }
}
