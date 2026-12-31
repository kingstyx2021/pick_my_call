import { Phone, Video, Zap } from 'lucide-react'
import { useEffect, useState } from 'react'
import { spaced } from '../lib/format'
import { PROBLEMS, problemOf, type Problem } from '../lib/problems'
import { findLine, type FoundPerson } from '../lib/supabase'
import { usePhone } from '../store/phone'
import { Umbrella } from './Umbrella'
import { Button } from './ui'

export type Found = { person: FoundPerson | null | undefined; problem: Problem | null; reload: () => void }

/** Looks up who has a number, once all eight digits are in. */
export function useFound(number: string): Found {
  const [result, setResult] = useState<{ number: string; person: FoundPerson | null; problem: Problem | null } | null>(null)
  const [tries, setTries] = useState(0)

  useEffect(() => {
    if (number.length !== 8) return
    let isWanted = true
    findLine(number).then(
      (person) => isWanted && setResult({ number, person, problem: null }),
      (error) => isWanted && setResult({ number, person: null, problem: problemOf(error) }),
    )
    return () => {
      isWanted = false
    }
  }, [number, tries])

  const isCurrent = result?.number === number
  return {
    person: isCurrent ? result.person : undefined,
    problem: isCurrent ? result.problem : null,
    reload: () => setTries((n) => n + 1),
  }
}

/** Who you're about to call, and the three ways to do it. */
export function PersonCard({ number, state, isBig = false }: { number: string; state: Found; isBig?: boolean }) {
  const { person, problem, reload } = state
  const [flashProblem, setFlashProblem] = useState<Problem | null>(null)

  if (person === undefined) return <p role="status" className="min-h-6 text-center text-ash">Looking for {spaced(number)}</p>
  if (problem) {
    return (
      <div role="alert" className="text-center">
        <p>{PROBLEMS[problem]}</p>
        <Button look="outline" className="mt-3" onClick={reload}>
          Try again
        </Button>
      </div>
    )
  }
  if (!person) return <p role="alert" className="text-center font-semibold text-cut">{PROBLEMS.no_such_number}</p>
  if (person.is_me) return <p className="text-center">That’s your own number.</p>

  const { dial, flash } = usePhone.getState()
  return (
    <div className="text-center">
      <div className={isBig ? '' : 'flex items-center justify-center gap-3'}>
        <Umbrella look={person.umbrella} name={person.name} className={isBig ? 'mx-auto size-40' : 'size-10'} />
        <p className={isBig ? 'mt-4 font-stencil text-4xl break-words' : 'min-w-0 truncate text-xl font-bold'}>{person.name}</p>
      </div>
      {isBig && <p className="mt-1 text-lg text-ash">{spaced(person.number)}</p>}
      <div className={`grid grid-cols-3 gap-2 ${isBig ? 'mt-6' : 'mt-3'}`}>
        <Button className="px-2" onClick={() => void dial(person, 'voice')}>
          <Phone aria-hidden className="size-5" />
          Call
        </Button>
        <Button className="px-2" onClick={() => void dial(person, 'video')}>
          <Video aria-hidden className="size-5" />
          Video
        </Button>
        <Button
          look="outline"
          className="px-2"
          title="Rings once and stops, so they know to call you back"
          onClick={() => {
            setFlashProblem(null)
            flash(person).catch((error) => setFlashProblem(problemOf(error)))
          }}
        >
          <Zap aria-hidden className="size-5" />
          Flash
        </Button>
      </div>
      {isBig && <p className="mt-3 text-sm text-ash">A flash rings once and stops, so they know to call you back.</p>}
      {flashProblem && (
        <p role="alert" className="mt-2 font-semibold text-cut">
          {PROBLEMS[flashProblem]}
        </p>
      )}
    </div>
  )
}
