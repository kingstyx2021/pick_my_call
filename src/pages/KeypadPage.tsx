import { Delete } from 'lucide-react'
import { useState } from 'react'
import { PersonCard, useFound } from '../components/PersonCard'
import { IconButton } from '../components/ui'
import { digits, spaced } from '../lib/format'
import { keyTone } from '../lib/sounds'

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9']

export function KeypadPage() {
  const [number, setNumber] = useState('')
  const found = useFound(number)

  const press = (key: string) => {
    keyTone(key)
    setNumber((before) => digits(before + key))
  }

  return (
    <div className="mx-auto flex max-w-sm flex-col">
      <title>Pick My Call</title>
      <h1 className="sr-only">Keypad</h1>
      <input
        value={spaced(number)}
        onChange={(event) => setNumber(digits(event.target.value))}
        onKeyDown={(event) => /^\d$/.test(event.key) && keyTone(event.key)}
        // The page has its own keys, so a phone's keyboard stays down.
        inputMode="none"
        autoComplete="off"
        aria-label="Number to call"
        placeholder="Number"
        className="h-16 w-full bg-transparent text-center font-stencil text-4xl outline-offset-0 placeholder:text-kerb"
      />

      {number.length === 8 ? (
        <div className="mt-2">
          <PersonCard number={number} state={found} />
        </div>
      ) : (
        <p className="min-h-6 text-center text-ash">
          {number ? `${8 - number.length} more` : 'Eight digits, or paste someone’s link'}
        </p>
      )}

      <div className="mt-4 grid grid-cols-3 justify-items-center gap-y-3">
        {KEYS.map((key) => (
          <Key key={key} value={key} onPress={press} />
        ))}
        <span />
        <Key value="0" onPress={press} />
        <IconButton
          label="Delete the last digit"
          disabled={!number}
          onClick={() => setNumber((before) => before.slice(0, -1))}
          className="size-18! hover:bg-pavement"
        >
          <Delete aria-hidden className="size-7" />
        </IconButton>
      </div>
    </div>
  )
}

function Key({ value, onPress }: { value: string; onPress: (key: string) => void }) {
  return (
    <button
      type="button"
      onClick={() => onPress(value)}
      className="grid size-18 place-items-center rounded-full bg-pavement font-stencil text-3xl active:bg-paint active:text-white"
    >
      {value}
    </button>
  )
}
