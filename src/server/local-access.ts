import type { MiddlewareHandler } from 'hono'

const stateChangingMethods = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])
const foreignFetchSites = new Set(['cross-site', 'same-site'])

/** The `host:port` forms under which the local server answers on the given port. */
export function localHosts(port: number) {
  return [`127.0.0.1:${port}`, `localhost:${port}`]
}

function hostWithPort(url: URL) {
  return `${url.hostname}:${url.port || (url.protocol === 'https:' ? '443' : '80')}`
}

function hasBody(headers: Headers) {
  const length = headers.get('content-length')
  return (length !== null && length.trim() !== '0') || headers.has('transfer-encoding') || headers.has('content-type')
}

function isJson(contentType: string | null) {
  return contentType?.split(';')[0].trim().toLowerCase() === 'application/json'
}

/**
 * Accepts only requests addressed to the local server itself, defending against DNS rebinding
 * (a foreign Host) and cross-site requests (a foreign Origin, `Sec-Fetch-Site`, or a body that a
 * form on another site could send). Never adds CORS headers.
 */
export function localAccessGuard(port: number): MiddlewareHandler {
  const hosts = new Set(localHosts(port))
  const origins = new Set([...hosts].map((host) => `http://${host}`))
  return async (c, next) => {
    const headers = c.req.raw.headers
    const host = headers.get('host')?.toLowerCase()
    if ((host !== undefined && !hosts.has(host)) || !hosts.has(hostWithPort(new URL(c.req.url)))) {
      return c.json({ error: 'forbidden_host', message: 'Requisição recusada: endereço desconhecido.' }, 403)
    }
    if (stateChangingMethods.has(c.req.method)) {
      const origin = headers.get('origin')
      const fetchSite = headers.get('sec-fetch-site')?.toLowerCase()
      if ((origin !== null && !origins.has(origin.toLowerCase())) || (fetchSite && foreignFetchSites.has(fetchSite))) {
        return c.json({ error: 'forbidden_origin', message: 'Requisição recusada: origem externa.' }, 403)
      }
      if (hasBody(headers) && !isJson(headers.get('content-type'))) {
        return c.json({ error: 'unsupported_media_type', message: 'O corpo da requisição deve ser JSON.' }, 415)
      }
    }
    await next()
  }
}
