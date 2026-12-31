import { useState, type FormEvent } from 'react'
import { Button, CopyButton, Heading } from '../components/ui'
import { callLink, spaced } from '../lib/format'
import { PROBLEMS, problemOf, type Problem } from '../lib/problems'
import { usePhone } from '../store/phone'
import { UmbrellaPicker } from './WelcomePage'

export function MePage() {
  const line = usePhone((state) => state.line)!
  const [name, setName] = useState(line.name)
  const [look, setLook] = useState(line.umbrella)
  const [state, setState] = useState<'idle' | 'saving' | 'saved'>('idle')
  const [problem, setProblem] = useState<Problem | null>(null)
  const isChanged = name.trim() !== line.name || look !== line.umbrella

  const save = async (event: FormEvent) => {
    event.preventDefault()
    setState('saving')
    setProblem(null)
    try {
      await usePhone.getState().openLine(name, look)
      setState('saved')
    } catch (error) {
      setProblem(problemOf(error))
      setState('idle')
    }
  }

  return (
    <div className="max-w-md">
      <title>Your line | Pick My Call</title>
      <Heading>Your line</Heading>
      <p className="mt-4 font-stencil text-5xl">{spaced(line.number)}</p>
      <div className="mt-4 flex flex-wrap gap-3">
        <CopyButton text={callLink(line.number)}>Copy my link</CopyButton>
        {'share' in navigator && (
          <Button look="outline" onClick={() => void navigator.share({ url: callLink(line.number) }).catch(() => undefined)}>
            Share
          </Button>
        )}
      </div>

      <form onSubmit={save} className="mt-8 border-t border-kerb pt-6">
        <label htmlFor="my-name" className="font-semibold">
          Name
        </label>
        <input
          id="my-name"
          value={name}
          maxLength={40}
          onChange={(event) => setName(event.target.value)}
          className="mt-1 mb-5 h-12 w-full rounded-md border-2 border-ink px-3"
        />
        <UmbrellaPicker value={look} onChange={setLook} />
        <Button type="submit" className="mt-5" disabled={!name.trim() || !isChanged || state === 'saving'}>
          {state === 'saved' && !isChanged ? 'Saved' : 'Save changes'}
        </Button>
        {problem && (
          <p role="alert" className="mt-3 font-semibold text-cut">
            {PROBLEMS[problem]}
          </p>
        )}
      </form>

      <Notifications />

      <p className="mt-8 border-t border-kerb pt-6 text-ash">
        Your line lives in this browser. If you clear its data, you’ll get a new number next time. It only rings while the
        app is open.
      </p>
    </div>
  )
}

function Notifications() {
  const [permission, setPermission] = useState(() => ('Notification' in window ? Notification.permission : 'unsupported'))
  if (permission === 'unsupported') return null
  return (
    <section className="mt-8 border-t border-kerb pt-6">
      <h2 className="text-xl font-bold">When this tab is behind others</h2>
      {permission === 'granted' ? (
        <p className="mt-1 text-ash">You’ll get a notification when someone calls.</p>
      ) : permission === 'denied' ? (
        <p className="mt-1 text-ash">Notifications are blocked. You can allow them in your browser’s settings for this site.</p>
      ) : (
        <>
          <p className="mt-1 text-ash">Get a notification when someone calls, so you don’t miss it.</p>
          <Button look="outline" className="mt-3" onClick={() => void Notification.requestPermission().then(setPermission)}>
            Turn on notifications
          </Button>
        </>
      )}
    </section>
  )
}
