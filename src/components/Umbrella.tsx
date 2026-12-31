import type { ComponentProps } from 'react'
import { umbrella } from '../lib/umbrellas'

const RIBS = 8
const point = (index: number, radius: number) => {
  const angle = ((index - 0.5) / RIBS) * Math.PI * 2 - Math.PI / 2
  return `${(50 + Math.cos(angle) * radius).toFixed(2)} ${(50 + Math.sin(angle) * radius).toFixed(2)}`
}

/** One panel between two ribs. The cloth sags inwards between the tips. */
const PANELS = Array.from({ length: RIBS }, (_, i) => `M50 50L${point(i, 49)}Q${point(i + 0.5, 40)} ${point(i + 1, 49)}Z`)

/** An umbrella seen from above, with someone's initial on the cap. */
export function Umbrella({ look, name, ...props }: { look: number; name?: string } & ComponentProps<'svg'>) {
  const [first, second] = umbrella(look).colours
  const initial = name ? [...name.trim().normalize('NFC')][0]?.toLocaleUpperCase() : undefined
  return (
    <svg aria-hidden viewBox="0 0 100 100" {...props}>
      {PANELS.map((path, i) => (
        <path key={path} d={path} fill={i % 2 ? second : first} stroke="#14201a" strokeOpacity="0.18" strokeWidth="0.5" />
      ))}
      {initial ? (
        <>
          <circle cx="50" cy="50" r="19" fill="#14201a" />
          <text
            x="50"
            y="50"
            dy="0.36em"
            textAnchor="middle"
            fill="#ffffff"
            fontSize="24"
            fontFamily="'Saira Stencil One', 'Saira Variable', sans-serif"
          >
            {initial}
          </text>
        </>
      ) : (
        <circle cx="50" cy="50" r="4" fill="#14201a" />
      )}
    </svg>
  )
}
