/** 48219157 becomes "4821 9157". */
export const spaced = (number: string) => number.replace(/\D/g, '').replace(/(.{4})(?=.)/g, '$1 ')

/** A link that opens the app ready to call this number. */
export const callLink = (number: string) => `${location.origin}/call/${number}`

/** Takes the digits out of whatever was typed or pasted, a link included. */
export const digits = (text: string) => (/\/call\/(\d{8})\b/.exec(text)?.[1] ?? text.replace(/\D/g, '')).slice(0, 8)

export function clock(milliseconds: number): string {
  const seconds = Math.max(0, Math.floor(milliseconds / 1000))
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  const rest = String(seconds % 60).padStart(2, '0')
  return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${rest}` : `${minutes}:${rest}`
}

/** "14:05", "Yesterday, 14:05", "Tuesday, 14:05" or "3 December, 14:05". */
export function when(iso: string, now = new Date()): string {
  const date = new Date(iso)
  const time = date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
  const midnight = (day: Date) => new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime()
  const days = Math.round((midnight(now) - midnight(date)) / 86_400_000)
  if (days <= 0) return time
  if (days === 1) return `Yesterday, ${time}`
  if (days < 7) return `${date.toLocaleDateString('en-GB', { weekday: 'long' })}, ${time}`
  return `${date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}, ${time}`
}
