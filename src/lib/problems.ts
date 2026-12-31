const NOT_READY = 'The site’s owner still has to finish setting it up.'

/** Everything that can go wrong, in words that say what to do about it. */
export const PROBLEMS = {
  no_mic: 'Your browser is blocking the microphone. Allow it from the address bar, then try again.',
  no_mic_found: 'There’s no microphone here. Plug one in, then try again.',
  mic_in_use: 'Another app is using your microphone or camera. Close it, then try again.',
  no_such_number: 'Nobody has that number. Check it and try again.',
  own_number: 'That’s your own number.',
  already_calling: 'You’re already on a call, maybe in another tab.',
  too_many_calls: 'That’s a lot of calls. Wait ten minutes, then try again.',
  call_over: 'They stopped calling.',
  contacts_full: 'You have 500 contacts, which is the most you can save.',
  too_fast: 'Too many new lines from your network. Try again in an hour.',
  offline: 'The connection dropped. Check your internet, then try again.',
  signed_out: 'This browser lost your line. Reload the page.',
  no_guests: import.meta.env.DEV ? 'Turn on anonymous sign-ins in Supabase, under Authentication, then Sign In / Providers.' : NOT_READY,
  no_setup: import.meta.env.DEV ? 'The database isn’t ready. Run supabase/setup.sql in the Supabase SQL Editor.' : NOT_READY,
  no_agora: import.meta.env.DEV ? 'Check AGORA_APP_ID and AGORA_APP_CERTIFICATE in .env, then restart npm run dev.' : NOT_READY,
  unavailable: 'The call couldn’t connect. Try again.',
} as const

export type Problem = keyof typeof PROBLEMS

export class PhoneError extends Error {
  readonly problem: Problem

  constructor(problem: Problem, detail?: string) {
    super(detail ?? problem)
    this.name = 'PhoneError'
    this.problem = problem
  }
}

export const problemOf = (error: unknown): Problem => (error instanceof PhoneError ? error.problem : 'unavailable')

type Failure = { message?: string; code?: string; status?: number; name?: string }

/** Raised by the functions in setup.sql, with the problem's name as the message. */
const FROM_DATABASE: Problem[] = ['no_such_number', 'own_number', 'already_calling', 'too_many_calls', 'call_over', 'contacts_full', 'signed_out']

export function problemFrom(error: Failure): Problem {
  const message = error.message ?? ''
  if (message === 'no_line') return 'signed_out'
  const raised = FROM_DATABASE.find((problem) => message === problem)
  if (raised) return raised
  if (error.code === 'anonymous_provider_disabled') return 'no_guests'
  if (error.code === 'over_request_rate_limit' || error.status === 429) return 'too_fast'
  if (/^(42P01|42883|42501|PGRST20[2-5])$/.test(error.code ?? '')) return 'no_setup'
  if (error.code === '23503' || error.code === 'PGRST301') return 'signed_out'
  if (error.name === 'AuthRetryableFetchError' || /failed to fetch|networkerror|load failed/i.test(message)) return 'offline'
  return 'unavailable'
}

/** Agora and the browser each have their own names for the same few troubles. */
export function problemFromMedia(error: unknown): Problem {
  const { code, name } = (error ?? {}) as { code?: string; name?: string }
  if (code === 'PERMISSION_DENIED' || name === 'NotAllowedError') return 'no_mic'
  if (code === 'DEVICE_NOT_FOUND' || name === 'NotFoundError') return 'no_mic_found'
  if (code === 'NOT_READABLE' || name === 'NotReadableError') return 'mic_in_use'
  if (code === 'CAN_NOT_GET_GATEWAY_SERVER' || code === 'INVALID_PARAMS') return 'no_agora'
  if (code?.startsWith('NETWORK')) return 'offline'
  return 'unavailable'
}
