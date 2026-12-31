import { createRequire } from 'node:module'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import token, { LONGEST_CALL, type Seat } from '../api/token'

const APP_ID = '0123456789abcdef0123456789abcdef'
const CALL = '11111111-2222-3333-4444-555555555555'

/** Supabase's answer to "which seat is this person in?" */
function seatIs(seat: unknown, status = 200) {
  const fetch = vi.fn(async (_url: string, _init: RequestInit) => Response.json(seat, { status }))
  vi.stubGlobal('fetch', fetch)
  return fetch
}
const ask = (body: unknown = { call: CALL }, headers: Record<string, string> = { authorization: 'Bearer ada' }) =>
  token.fetch(new Request('http://localhost/api/token', { method: 'POST', headers, body: JSON.stringify(body) }))
const code = async (response: Response) => ((await response.json()) as { code: string }).code

beforeEach(() => {
  vi.stubEnv('AGORA_APP_ID', APP_ID)
  vi.stubEnv('AGORA_APP_CERTIFICATE', 'fedcba9876543210fedcba9876543210')
  vi.stubEnv('VITE_SUPABASE_URL', 'https://project.supabase.co')
  vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'sb_publishable_test')
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe('the key to a call', () => {
  it('goes to someone on the call, for that call only, and runs out', async () => {
    const fetch = seatIs(2)
    const seat = (await (await ask()).json()) as Seat
    expect(seat).toMatchObject({ appId: APP_ID, channel: CALL, uid: 2 })

    // Reads the token back with Agora's own library.
    const { AccessToken2 } = createRequire(import.meta.url)('agora-token/src/AccessToken2') as {
      AccessToken2: new (...args: unknown[]) => { from_string: (text: string) => boolean; expire: number; appId: unknown }
    }
    const read = new AccessToken2('', '', 0, 0)
    expect(read.from_string(seat.token)).toBe(true)
    expect(String(read.appId)).toBe(APP_ID)
    expect(read.expire).toBe(LONGEST_CALL)

    const [url, init] = fetch.mock.calls[0]!
    expect(url).toBe('https://project.supabase.co/rest/v1/rpc/call_seat')
    // The question is asked as that person, so the database does the checking.
    expect((init.headers as Record<string, string>).authorization).toBe('Bearer ada')
  })

  it('is refused to anyone who isn’t on the call', async () => {
    seatIs(null)
    const response = await ask()
    expect(response.status).toBe(403)
    expect(await code(response)).toBe('call_over')
  })

  it('is refused without signing in, or with a made-up call', async () => {
    const fetch = seatIs(1)
    expect(await code(await ask({ call: CALL }, {}))).toBe('signed_out')
    expect(await code(await ask({ call: 'room; drop' }))).toBe('bad_request')
    expect(await code(await ask(null))).toBe('bad_request')
    expect(fetch).not.toHaveBeenCalled()
  })

  it('says when Agora isn’t set up, or was filled in wrongly', async () => {
    seatIs(1)
    vi.stubEnv('AGORA_APP_CERTIFICATE', 'too-short')
    expect(await code(await ask())).toBe('no_agora')
    vi.stubEnv('AGORA_APP_CERTIFICATE', '')
    expect(await code(await ask())).toBe('no_agora')
  })

  it('passes on trouble at Supabase without its details', async () => {
    seatIs({ message: 'secret detail' }, 500)
    expect(await (await ask()).json()).toEqual({ code: 'unavailable' })
  })
})
