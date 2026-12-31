import { useEffect } from 'react'
import { PersonRow } from '../components/PersonRow'
import { Heading, Notice } from '../components/ui'
import { clock, when } from '../lib/format'
import type { Call } from '../lib/supabase'
import { isMissed, usePhone } from '../store/phone'

export function whatHappened(call: Call): string {
  if (call.status === 'flash') return call.is_outgoing ? 'You flashed them' : 'Flashed you'
  if (call.status === 'ringing') return 'Ringing'
  if (call.status === 'live') return 'On now'
  if (call.status === 'busy') return call.is_outgoing ? 'They were on another call' : 'Called while you were busy'
  if (call.status === 'declined') return 'You cut it'
  if (call.status === 'missed') return call.is_outgoing ? 'They didn’t pick' : 'Missed'
  const length = call.answered_at && call.ended_at ? new Date(call.ended_at).getTime() - new Date(call.answered_at).getTime() : 0
  return `${call.is_outgoing ? 'You called' : 'They called'}, ${clock(length)}`
}

export function LogPage() {
  const calls = usePhone((state) => state.calls)
  const { markSeen, clearCalls } = usePhone.getState()
  // Seeing the list is what clears the badge.
  useEffect(() => markSeen(), [calls])

  return (
    <>
      <title>Calls | Pick My Call</title>
      <div className="flex min-h-12 items-center justify-between">
        <Heading>Calls</Heading>
        {calls.length > 0 && (
          <button type="button" onClick={() => void clearCalls().catch(() => undefined)} className="min-h-12 px-2 font-semibold underline underline-offset-4">
            Clear
          </button>
        )}
      </div>
      {calls.length ? (
        <ul className="-mx-2 mt-2">
          {calls.map((call) => (
            <PersonRow
              key={call.id}
              person={call}
              kind={call.kind === 'video' ? 'video' : 'voice'}
              isLoud={isMissed(call)}
              note={`${whatHappened(call)}. ${when(call.started_at)}`}
            />
          ))}
        </ul>
      ) : (
        <div className="mt-4">
          <Notice title="No calls yet">Calls you make, get and miss are kept here for 30 days.</Notice>
        </div>
      )}
    </>
  )
}

