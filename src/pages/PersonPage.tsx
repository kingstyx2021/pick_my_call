import { useState } from 'react'
import { useParams } from 'react-router'
import { NameDialog } from '../components/NameDialog'
import { PersonCard, useFound } from '../components/PersonCard'
import { Button } from '../components/ui'
import { digits } from '../lib/format'
import { PROBLEMS, problemOf, type Problem } from '../lib/problems'
import { usePhone } from '../store/phone'
import { NotFoundPage } from './ErrorPages'

export function PersonPage() {
  const number = digits(useParams().number ?? '')
  if (number.length !== 8) return <NotFoundPage />
  return <Person key={number} number={number} />
}

function Person({ number }: { number: string }) {
  const found = useFound(number)
  const [isNaming, setNaming] = useState(false)
  const [problem, setProblem] = useState<Problem | null>(null)
  const { person } = found

  const change = async (next: { saved?: boolean; blocked?: boolean; nickname?: string }) => {
    setProblem(null)
    try {
      await usePhone.getState().setContact(number, next)
      found.reload()
    } catch (error) {
      setProblem(problemOf(error))
    }
  }

  return (
    <div className="mx-auto max-w-sm pt-4">
      <title>{person ? `${person.name} | Pick My Call` : 'Pick My Call'}</title>
      <h1 className="sr-only">{person?.name ?? 'Call'}</h1>
      <PersonCard isBig number={number} state={found} />

      {person && !person.is_me && (
        <div className="mt-8 grid gap-2 border-t border-kerb pt-6">
          {person.is_saved ? (
            <>
              <Button look="outline" onClick={() => setNaming(true)}>
                Change what you call them
              </Button>
              <Button look="outline" onClick={() => void change({ saved: false })}>
                Remove from contacts
              </Button>
            </>
          ) : (
            <Button look="outline" onClick={() => void change({ saved: true })}>
              Save to contacts
            </Button>
          )}
          <Button look="outline" onClick={() => void change({ blocked: !person.is_blocked })}>
            {person.is_blocked ? 'Unblock' : 'Block'}
          </Button>
          {person.is_blocked && <p className="text-ash">Their calls don’t reach you, and they aren’t told.</p>}
          {problem && (
            <p role="alert" className="font-semibold text-cut">
              {PROBLEMS[problem]}
            </p>
          )}
        </div>
      )}
      {person && (
        <NameDialog
          open={isNaming}
          name={person.name}
          onClose={() => setNaming(false)}
          onSave={(nickname) => change({ nickname })}
        />
      )}
    </div>
  )
}
