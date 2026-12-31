/** Every sound in the app is made here, so there are no audio files to load. */

let context: AudioContext | null = null

/** Browsers keep sound off until the page has been touched once. */
export function unlockSound() {
  const wake = () => {
    context ??= new AudioContext()
    void context.resume().catch(() => undefined)
  }
  for (const name of ['pointerdown', 'keydown'] as const) addEventListener(name, wake, { capture: true, passive: true })
}

type Note = { at: number; for: number; pitches: number[]; shape?: OscillatorType; volume?: number }

function play(notes: Note[]): () => void {
  if (!context || context.state !== 'running') return () => undefined
  const now = context.currentTime + 0.02
  const output = context.createGain()
  output.connect(context.destination)
  for (const note of notes) {
    const start = now + note.at
    const end = start + note.for
    const envelope = context.createGain()
    const volume = (note.volume ?? 0.12) / note.pitches.length
    // Short fades, because a sound that starts or stops at once clicks.
    envelope.gain.setValueAtTime(0, start)
    envelope.gain.linearRampToValueAtTime(volume, start + 0.008)
    envelope.gain.setValueAtTime(volume, Math.max(start + 0.008, end - 0.02))
    envelope.gain.linearRampToValueAtTime(0, end)
    envelope.connect(output)
    for (const pitch of note.pitches) {
      const oscillator = context.createOscillator()
      oscillator.type = note.shape ?? 'sine'
      oscillator.frequency.value = pitch
      oscillator.connect(envelope)
      oscillator.start(start)
      oscillator.stop(end)
    }
  }
  return () => output.disconnect()
}

function loop(notes: Note[], every: number): () => void {
  let stop = play(notes)
  const timer = setInterval(() => (stop = play(notes)), every * 1000)
  return () => {
    clearInterval(timer)
    stop()
  }
}

const ROWS = [697, 770, 852, 941]
const COLUMNS = [1209, 1336, 1477]
const KEYS = '123456789*0#'

/** The two pitches a real keypad plays for each key. */
export function keyTone(key: string) {
  const index = KEYS.indexOf(key)
  if (index >= 0) play([{ at: 0, for: 0.11, pitches: [ROWS[Math.floor(index / 3)]!, COLUMNS[index % 3]!] }])
}

/** What you hear while their phone rings. */
export const ringingOut = () =>
  loop(
    [
      { at: 0, for: 0.4, pitches: [400, 450] },
      { at: 0.6, for: 0.4, pitches: [400, 450] },
    ],
    3,
  )

export const busyTone = () =>
  play([0, 0.75, 1.5].map((at) => ({ at, for: 0.375, pitches: [400] })))

export const endTone = () => play([{ at: 0, for: 0.18, pitches: [480] }, { at: 0.2, for: 0.25, pitches: [360] }])

/** The ringtone: a talking-drum figure, high and low, played twice. */
const [HIGH, MIDDLE, LOW] = [784, 659, 523]
const DRUM: Note[] = [HIGH, HIGH, LOW, MIDDLE, HIGH, LOW, LOW, MIDDLE].flatMap((pitch, i) =>
  [0, 1.28].map((again) => ({ at: again + i * 0.15, for: 0.13, pitches: [pitch, pitch * 2], shape: 'triangle' as const, volume: 0.22 })),
)

export function ringtone(): () => void {
  const stopSound = loop(DRUM, 3.6)
  const buzz = () => navigator.vibrate?.([350, 150, 350])
  buzz()
  const timer = setInterval(buzz, 3600)
  return () => {
    stopSound()
    clearInterval(timer)
    navigator.vibrate?.(0)
  }
}

/** A flash: the phone starts to ring and stops. */
export function oneRing() {
  play(DRUM.filter((note) => note.at < 0.6))
  navigator.vibrate?.(200)
}
