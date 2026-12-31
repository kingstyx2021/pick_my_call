import * as agora from 'agora-token'

/**
 * POST /api/token with { call: "<id>" }
 *
 * Hands out the key to a call's audio and video. It asks the database, as the
 * person who's asking, whether they're on that call and whether it's live. So
 * knowing a call's id isn't enough to listen in.
 */

// The package's types describe named exports, but Node only finds them on default.
const { RtcTokenBuilder, RtcRole } = (agora as unknown as { default: typeof agora }).default

/** A key works for an hour, which is also the longest a call can last. */
export const LONGEST_CALL = 60 * 60

export type Seat = { appId: string; token: string; channel: string; uid: number }

const fail = (code: string, status: number) => Response.json({ code }, { status })
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export default {
  async fetch(request: Request): Promise<Response> {
    if (request.method !== 'POST') return new Response(null, { status: 405, headers: { allow: 'POST' } })

    const appId = process.env.AGORA_APP_ID?.trim()
    const certificate = process.env.AGORA_APP_CERTIFICATE?.trim()
    const url = process.env.VITE_SUPABASE_URL?.trim().replace(/\/$/, '')
    const key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim()
    if (!appId || !certificate || !url || !key) return fail('no_agora', 503)

    const authorization = request.headers.get('authorization')
    const body = (await request.json().catch(() => null)) as { call?: unknown } | null
    const call = body?.call
    if (!authorization?.startsWith('Bearer ')) return fail('signed_out', 401)
    if (typeof call !== 'string' || !UUID.test(call)) return fail('bad_request', 400)

    let uid: unknown
    try {
      const answer = await fetch(`${url}/rest/v1/rpc/call_seat`, {
        method: 'POST',
        headers: { apikey: key, authorization, 'content-type': 'application/json' },
        body: JSON.stringify({ call_id: call }),
      })
      if (!answer.ok) {
        console.error(`Supabase answered ${answer.status}:`, (await answer.text()).slice(0, 300))
        return fail(answer.status === 401 ? 'signed_out' : 'unavailable', answer.status === 401 ? 401 : 502)
      }
      uid = await answer.json()
    } catch (error) {
      console.error('Couldn’t reach Supabase:', error)
      return fail('unavailable', 502)
    }
    if (uid !== 1 && uid !== 2) return fail('call_over', 403)

    const token = RtcTokenBuilder.buildTokenWithUid(appId, certificate, call, uid, RtcRole.PUBLISHER, LONGEST_CALL, LONGEST_CALL)
    // Agora's builder answers with an empty string when the id or certificate is
    // the wrong shape.
    if (!token) return fail('no_agora', 503)
    const seat: Seat = { appId, token, channel: call, uid }
    return Response.json(seat, { headers: { 'cache-control': 'no-store' } })
  },
}
