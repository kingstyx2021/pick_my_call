import type { IncomingMessage, ServerResponse } from 'node:http'
import { Readable } from 'node:stream'
import type { Plugin } from 'vite'
import token from '../api/token.ts'

/** Runs api/token.ts inside Vite, so `npm run dev` works without the Vercel CLI. */
export function tokenApi(env: Record<string, string>): Plugin {
  for (const name of ['AGORA_APP_ID', 'AGORA_APP_CERTIFICATE', 'VITE_SUPABASE_URL', 'VITE_SUPABASE_PUBLISHABLE_KEY']) {
    if (env[name]) process.env[name] ??= env[name]
  }

  const handle = async (req: IncomingMessage & { originalUrl?: string }, res: ServerResponse, next: () => void) => {
    // Vite matches by prefix, so "/api/token.ts" would land here too.
    if (req.originalUrl?.split('?')[0] !== '/api/token') return next()
    const hasBody = req.method !== 'GET' && req.method !== 'HEAD'
    const response = await token.fetch(
      new Request(`http://${req.headers.host ?? 'localhost'}/api/token`, {
        method: req.method,
        headers: { authorization: req.headers.authorization ?? '' },
        body: hasBody ? (Readable.toWeb(req) as ReadableStream<Uint8Array>) : undefined,
        ...(hasBody && { duplex: 'half' }),
      }),
    )
    res.writeHead(response.status, Object.fromEntries(response.headers))
    res.end(await response.text())
  }

  const mount = (server: { middlewares: { use: (path: string, handler: typeof handle) => unknown } }) => {
    server.middlewares.use('/api/token', handle)
  }
  return { name: 'token-api', configureServer: mount, configurePreviewServer: mount }
}
