import { useState, type FormEvent } from 'react'
import { useLocation } from 'react-router'
import { Umbrella } from '../components/Umbrella'
import { Button } from '../components/ui'
import { digits, spaced } from '../lib/format'
import { PROBLEMS, problemOf, type Problem } from '../lib/problems'
import { UMBRELLAS } from '../lib/umbrellas'
import { usePhone } from '../store/phone'

export function WelcomePage() {
  const { pathname } = useLocation()
  const calling = pathname.startsWith('/call/') ? digits(pathname.slice(6)) : ''
  const [name, setName] = useState('')
  const [look, setLook] = useState(() => Math.floor(Math.random() * UMBRELLAS.length))
  const [isBusy, setBusy] = useState(false)
  const [problem, setProblem] = useState<Problem | null>(null)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!name.trim()) return
    setBusy(true)
    setProblem(null)
    try {
      await usePhone.getState().openLine(name, look)
    } catch (error) {
      setProblem(problemOf(error))
      setBusy(false)
    }
  }

  return (
    <div className="min-h-dvh bg-white lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <title>Pick My Call</title>
      <div className="relative h-56 overflow-hidden bg-paint sm:h-72 lg:h-auto">
        <Umbrella look={look} className="absolute bottom-6 left-1/2 w-[34rem] -translate-x-1/2 lg:top-1/2 lg:bottom-auto lg:left-[42%] lg:w-[62rem] lg:-translate-y-1/2" />
      </div>
      <main className="flex flex-col justify-center bg-white px-6 py-8 sm:px-10 lg:px-16">
        <h1 className="font-stencil text-5xl sm:text-7xl">Pick My Call</h1>
        <p className="mt-4 max-w-md text-xl">
          {calling.length === 8
            ? `You’re about to call ${spaced(calling)}. Say who’s calling first.`
            : 'Voice and video calls in your browser. Give your name and you get a number.'}
        </p>
        <form onSubmit={submit} className="mt-8 max-w-md">
          <label htmlFor="name" className="font-semibold">
            Your name
          </label>
          <input
            id="name"
            value={name}
            maxLength={40}
            autoComplete="given-name"
            onChange={(event) => setName(event.target.value)}
            className="mt-1 h-13 w-full rounded-md border-2 border-ink px-3 text-lg"
          />
          <p className="mt-1 text-sm text-ash">People you call will see it.</p>
          <div className="mt-6">
            <UmbrellaPicker value={look} onChange={setLook} />
          </div>
          <Button type="submit" disabled={!name.trim() || isBusy} className="mt-8 min-h-14 w-full text-lg">
            {isBusy ? 'Opening your line' : 'Get my number'}
          </Button>
          {problem && (
            <p role="alert" className="mt-3 font-semibold text-cut">
              {PROBLEMS[problem]}
            </p>
          )}
        </form>
      </main>
    </div>
  )
}

export function UmbrellaPicker({ value, onChange }: { value: number; onChange: (look: number) => void }) {
  return (
    <fieldset>
      <legend className="mb-2 font-semibold">Your umbrella</legend>
      <div className="grid grid-cols-8 gap-1.5">
        {UMBRELLAS.map((umbrella, i) => (
          <label
            key={umbrella.name}
            title={umbrella.name}
            className="cursor-pointer rounded-full p-0.5 has-checked:ring-3 has-checked:ring-ink has-focus-visible:ring-3 has-focus-visible:ring-paint"
          >
            <input
              type="radio"
              name="umbrella"
              checked={i === value}
              onChange={() => onChange(i)}
              aria-label={umbrella.name}
              className="sr-only"
            />
            <Umbrella look={i} className="w-full" />
          </label>
        ))}
      </div>
    </fieldset>
  )
}
