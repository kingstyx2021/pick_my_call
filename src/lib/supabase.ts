import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Seat } from '../../api/token'
import { PhoneError, problemFrom, type Problem } from './problems'

const URL = (import.meta.env.VITE_SUPABASE_URL ?? '').trim().replace(/\/$/, '')
const KEY = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? '').trim()
export const isConnected = Boolean(URL && KEY)

export type Kind = 'voice' | 'video' | 'flash'
export type Line = { number: string; name: string; umbrella: number }
export type Person = Line & { is_saved: boolean; is_blocked: boolean }
export type FoundPerson = Person & { is_me: boolean }
export type Call = Line & {
  id: string
  kind: Kind
  status: 'ringing' | 'live' | 'ended' | 'missed' | 'declined' | 'busy' | 'flash'
  is_outgoing: boolean
  is_saved: boolean
  started_at: string
  answered_at: string | null
  ended_at: string | null
}

let client: SupabaseClient | undefined
const supabase = () => (client ??= createClient(URL, KEY))

/* Who you are ------------------------------------------------------------- */

/** Kept close by because a page that's closing has no time to ask for it. */
let access: string | null = null

async function session() {
  const { data } = await supabase().auth.getSession()
  access = data.session?.access_token ?? null
  return data.session
}

export async function savedLine(): Promise<Line | null> {
  if (!(await session())) return null
  return (await run<Line[]>('my_line'))[0] ?? null
}

async function signIn() {
  const { data, error } = await supabase().auth.signInAnonymously({ options: { data: { app: 'pick-my-call' } } })
  if (error || !data.session) throw new PhoneError(problemFrom(error ?? {}), error?.message)
  access = data.session.access_token
}

/** Opens a line, or changes the one that's open. */
export async function openLine(name: string, umbrella: number): Promise<Line> {
  if (!(await session())) await signIn()
  const open = async () => (await run<Line[]>('open_line', { my_name: name, my_umbrella: umbrella }))[0]!
  try {
    return await open()
  } catch (error) {
    if (!(error instanceof PhoneError) || error.problem !== 'signed_out') throw error
    // The account behind this browser is gone, so start a new one.
    await supabase().auth.signOut({ scope: 'local' })
    await signIn()
    return open()
  }
}

/* The functions in setup.sql ---------------------------------------------- */

async function run<T>(name: string, input: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase().rpc(name, input)
  if (error) throw new PhoneError(problemFrom(error), error.message)
  return data as T
}

export const myCalls = () => run<Call[]>('my_calls')
export const myContacts = () => run<Person[]>('my_contacts')
export const findLine = async (number: string) => (await run<FoundPerson[]>('find_line', { wanted: number }))[0] ?? null
export const startCall = (number: string, kind: Kind) => run<string>('start_call', { their_number: number, call_kind: kind })
export const answerCall = (id: string) => run<void>('answer_call', { call_id: id })
export const endCall = (id: string) => run<void>('end_call', { call_id: id })
export const keepCall = (id: string) => run<boolean>('keep_call', { call_id: id })
export const clearCalls = () => run<void>('clear_my_calls')
export const setContact = (number: string, change: { nickname?: string; saved?: boolean; blocked?: boolean }) =>
  run<void>('set_contact', {
    their_number: number,
    new_nickname: change.nickname ?? null,
    saved: change.saved ?? null,
    blocked: change.blocked ?? null,
  })

/** Ends a call while the page is closing. "keepalive" lets it outlive the page. */
export function endCallOnLeave(id: string) {
  if (!access) return
  void fetch(`${URL}/rest/v1/rpc/end_call`, {
    method: 'POST',
    keepalive: true,
    headers: { apikey: KEY, authorization: `Bearer ${access}`, 'content-type': 'application/json' },
    body: JSON.stringify({ call_id: id }),
  }).catch(() => undefined)
}

export async function getSeat(call: string): Promise<Seat> {
  await session()
  let response: Response
  try {
    response = await fetch('/api/token', {
      method: 'POST',
      headers: { authorization: `Bearer ${access}`, 'content-type': 'application/json' },
      body: JSON.stringify({ call }),
    })
  } catch {
    throw new PhoneError('offline')
  }
  if (response.ok) return (await response.json()) as Seat
  const body = (await response.json().catch(() => null)) as { code?: Problem } | null
  throw new PhoneError(body?.code ?? 'unavailable')
}

/* Live updates ------------------------------------------------------------ */

/** Calls back when something about your calls changed, and when the link comes or goes. */
export async function listen(onNudge: () => void, onLink: (isUp: boolean) => void) {
  const current = await session()
  if (!current) return
  await supabase().realtime.setAuth()
  supabase()
    .channel(`line:${current.user.id}`, { config: { private: true } })
    .on('broadcast', { event: 'calls' }, onNudge)
    .subscribe((status) => onLink(status === 'SUBSCRIBED'))
}
