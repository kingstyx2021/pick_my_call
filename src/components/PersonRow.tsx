import { Phone, Video } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import type { Line } from '../lib/supabase'
import { usePhone } from '../store/phone'
import { Umbrella } from './Umbrella'
import { IconButton } from './ui'

/** Someone in a list, with a button to call them. */
export function PersonRow({ person, note, isLoud = false, kind = 'voice', end }: {
  person: Line
  note: ReactNode
  /** For calls you missed. */
  isLoud?: boolean
  kind?: 'voice' | 'video'
  end?: ReactNode
}) {
  const Icon = kind === 'video' ? Video : Phone
  return (
    <li className="relative flex items-center gap-3 rounded-md py-2 pr-1 pl-2 hover:bg-pavement">
      <Umbrella look={person.umbrella} name={person.name} className="size-12 shrink-0" />
      <div className="min-w-0 flex-1">
        <Link to={`/call/${person.number}`} className="block truncate text-lg leading-tight font-semibold after:absolute after:inset-0">
          {person.name}
        </Link>
        <p className={`truncate text-sm ${isLoud ? 'font-semibold text-cut' : 'text-ash'}`}>{note}</p>
      </div>
      <div className="relative z-10 flex">
        {end}
        <IconButton
          label={kind === 'video' ? `Video call ${person.name}` : `Call ${person.name}`}
          className="text-paint hover:bg-paint hover:text-white"
          onClick={() => void usePhone.getState().dial(person, kind)}
        >
          <Icon aria-hidden className="size-5" />
        </IconButton>
      </div>
    </li>
  )
}
