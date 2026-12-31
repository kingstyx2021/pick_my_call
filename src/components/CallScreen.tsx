import * as Dialog from '@radix-ui/react-dialog'
import { Mic, MicOff, Phone, PhoneOff, SwitchCamera, UserPlus, Video, VideoOff } from 'lucide-react'
import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react'
import type { MyVideo, TheirVideo } from '../call/media'
import { clock, spaced } from '../lib/format'
import { PROBLEMS } from '../lib/problems'
import { umbrella } from '../lib/umbrellas'
import { theirVoice, usePhone, type CurrentCall } from '../store/phone'
import { Umbrella } from './Umbrella'
import { Button } from './ui'

/** Covers everything from the first ring to the last word. */
export function CallScreen() {
  const current = usePhone((state) => state.current)
  const theirVideo = usePhone((state) => state.theirVideo)
  const myVideo = usePhone((state) => state.myVideo)
  useTitle(current)
  useAwake(current?.phase === 'live')
  const colours = umbrella(current?.umbrella ?? 0)

  return (
    <Dialog.Root open={current !== null}>
      <Dialog.Portal>
        <Dialog.Content
          aria-describedby={undefined}
          onEscapeKeyDown={(event) => {
            event.preventDefault()
            usePhone.getState().close()
          }}
          className="on-colour fixed inset-0 z-50 flex flex-col overflow-hidden outline-none"
          style={theirVideo ? { background: '#14201a', color: '#ffffff' } : { background: colours.colours[0], color: colours.text }}
        >
          {current && (
            <>
              {theirVideo && <VideoBox track={theirVideo} className="absolute inset-0" />}
              {myVideo && (
                <VideoBox
                  track={myVideo}
                  isMine
                  className="absolute top-4 right-4 z-10 aspect-[3/4] w-[min(28vw,11rem)] overflow-hidden rounded-md bg-ink"
                />
              )}
              <div className={`relative flex min-h-0 flex-1 flex-col items-center px-6 text-center ${theirVideo ? 'pt-6' : 'justify-center gap-10 py-8'}`}>
                {!theirVideo && <Shade current={current} />}
                <Words current={current} isSmall={Boolean(theirVideo)} />
              </div>
              <Controls current={current} />
            </>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

/** Their umbrella. It turns while a phone rings and opens wider as they speak. */
function Shade({ current }: { current: CurrentCall }) {
  const box = useRef<HTMLDivElement>(null)
  const isLive = current.phase === 'live'
  const isRinging = current.phase === 'calling' || current.phase === 'incoming'

  useEffect(() => {
    if (!isLive) return
    let size = 1
    let frame = requestAnimationFrame(function step() {
      // Quick to open and slow to close, the way loudness feels.
      const wanted = 1 + Math.min(1, theirVoice() * 1.6) * 0.18
      size += (wanted - size) * (wanted > size ? 0.35 : 0.08)
      if (box.current) box.current.style.scale = String(size)
      frame = requestAnimationFrame(step)
    })
    return () => {
      cancelAnimationFrame(frame)
      if (box.current) box.current.style.scale = ''
    }
  }, [isLive])

  return (
    <div ref={box} className="size-[min(62vw,42svh)] shrink-0 rounded-full bg-white p-[3%]">
      <Umbrella look={current.umbrella} className={`size-full ${isRinging ? 'turning' : ''}`} />
    </div>
  )
}

function Words({ current, isSmall }: { current: CurrentCall; isSmall: boolean }) {
  const isWeak = usePhone((state) => state.isWeak)
  const isReconnecting = usePhone((state) => state.isReconnecting)
  const hasVideo = usePhone((state) => state.myVideo !== null)
  const { phase, name, number, isSaved } = current
  const isLong = name.length > 14

  return (
    <div className={`relative max-w-3xl ${isSmall ? 'rounded-md bg-ink/70 px-5 py-2' : ''}`}>
      <Dialog.Title
        className={`font-stencil break-words ${isSmall ? 'text-2xl' : isLong ? 'text-4xl sm:text-5xl' : 'text-5xl sm:text-7xl'}`}
      >
        {name}
      </Dialog.Title>
      <div role="status" className={isSmall ? '' : 'mt-3 text-xl'}>
        {phase === 'starting' && 'Getting your microphone'}
        {phase === 'calling' && 'Ringing'}
        {phase === 'incoming' && (
          <>
            {current.kind === 'video' ? 'Video call' : 'Voice call'} from {spaced(number)}
            {!isSaved && <span className="block">Not in your contacts</span>}
          </>
        )}
        {phase === 'connecting' && 'Connecting'}
        {phase === 'live' && (isReconnecting ? 'Getting the connection back' : <Timer since={current.since ?? Date.now()} />)}
        {phase === 'over' && current.note}
      </div>
      {phase === 'over' && current.note === 'They didn’t pick' && (
        <p className="mx-auto mt-3 max-w-sm">They’ll see your missed call when they open the app. It only rings while it’s open.</p>
      )}
      {phase === 'live' && isWeak && !isReconnecting && (
        <p className="mt-1 font-semibold">{hasVideo ? 'The network is weak. Turning off your camera helps.' : 'The network is weak.'}</p>
      )}
      {current.problem && (
        <p role="alert" className="mx-auto mt-4 max-w-md rounded-md bg-white px-4 py-3 font-semibold text-ink">
          {PROBLEMS[current.problem]}
        </p>
      )}
    </div>
  )
}

function Timer({ since }: { since: number }) {
  const [, tick] = useState(0)
  useEffect(() => {
    const timer = setInterval(() => tick((n) => n + 1), 1000)
    return () => clearInterval(timer)
  }, [])
  // Not read out every second.
  return (
    <span aria-live="off" className="tabular-nums">
      {clock(Date.now() - since)}
    </span>
  )
}

function Round({ children, words, className = '', ...props }: ComponentProps<'button'> & { words: string; children: ReactNode }) {
  return (
    <button type="button" className="group grid justify-items-center gap-1.5 font-semibold" {...props}>
      <span className={`grid size-16 place-items-center rounded-full ${className}`}>{children}</span>
      {words}
    </button>
  )
}

const quiet = 'bg-white text-ink group-hover:bg-ink group-hover:text-white'
const isOn = 'bg-ink text-white'

function Controls({ current }: { current: CurrentCall }) {
  const { isMuted, myVideo, theirVideo } = usePhone()
  const { pick, hangUp, close, dial, setContact, toggleMute, toggleCamera, flipCamera } = usePhone.getState()
  const { phase } = current
  const isTouch = matchMedia('(pointer: coarse)').matches
  const bar = `relative flex flex-wrap items-start justify-center gap-x-6 gap-y-4 px-4 pt-4 pb-[max(2rem,env(safe-area-inset-bottom))] ${theirVideo ? 'bg-ink/70' : ''}`

  if (phase === 'over') {
    return (
      <div className={bar}>
        {!current.isSaved && current.since !== null && (
          <Button
            className="bg-white! text-ink! hover:bg-ink! hover:text-white!"
            onClick={() => void setContact(current.number, { saved: true }).then(close)}
          >
            <UserPlus aria-hidden className="size-5" />
            Save {current.name}
          </Button>
        )}
        {(current.problem || current.note !== 'Call ended') && current.isOutgoing && (
          <Button className="bg-white! text-ink! hover:bg-ink! hover:text-white!" onClick={() => void dial(current, current.kind)}>
            Call again
          </Button>
        )}
        <Button className="bg-ink! text-white!" onClick={close}>
          Close
        </Button>
      </div>
    )
  }

  if (phase === 'incoming') {
    return (
      <div className={bar}>
        <Round words="Cut" onClick={hangUp} className="bg-cut text-white ring-3 ring-white">
          <PhoneOff aria-hidden className="size-7" />
        </Round>
        <Round words="Pick" autoFocus onClick={() => void pick()} className="bg-paint text-white ring-3 ring-white">
          <Phone aria-hidden className="size-7" />
        </Round>
      </div>
    )
  }

  const hasSound = phase === 'live' || phase === 'connecting' || phase === 'calling'
  return (
    <div className={bar}>
      {hasSound && (
        <>
          <Round words={isMuted ? 'Muted' : 'Mute'} aria-pressed={isMuted} onClick={toggleMute} className={isMuted ? isOn : quiet}>
            {isMuted ? <MicOff aria-hidden className="size-6" /> : <Mic aria-hidden className="size-6" />}
          </Round>
          <Round words="Camera" aria-pressed={myVideo !== null} onClick={() => void toggleCamera()} className={myVideo ? isOn : quiet}>
            {myVideo ? <Video aria-hidden className="size-6" /> : <VideoOff aria-hidden className="size-6" />}
          </Round>
          {myVideo && isTouch && (
            <Round words="Flip" onClick={flipCamera} className={quiet}>
              <SwitchCamera aria-hidden className="size-6" />
            </Round>
          )}
        </>
      )}
      <Round words="Cut" onClick={hangUp} className="bg-cut text-white ring-3 ring-white">
        <PhoneOff aria-hidden className="size-7" />
      </Round>
    </div>
  )
}

function VideoBox({ track, isMine = false, className }: { track: MyVideo | TheirVideo; isMine?: boolean; className: string }) {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    // Your own picture is mirrored, because that's how people know their face.
    track.play(box.current!, { fit: 'cover', mirror: isMine })
    return () => track.stop()
  }, [track, isMine])
  return <div ref={box} role="img" aria-label={isMine ? 'Your camera' : 'Their camera'} className={`video-box ${className}`} />
}

/** Puts a ringing call in the browser tab, for when it's behind others. */
function useTitle(current: CurrentCall | null) {
  const phase = current?.phase
  const name = current?.name
  useEffect(() => {
    if (phase !== 'incoming') return
    const before = document.title
    let isNamed = false
    const timer = setInterval(() => {
      isNamed = !isNamed
      document.title = isNamed ? `${name} is calling` : 'Pick My Call'
    }, 900)
    return () => {
      clearInterval(timer)
      document.title = before
    }
  }, [phase, name])
}

/** Keeps a phone's screen on during a call. */
function useAwake(isLive: boolean) {
  useEffect(() => {
    if (!isLive || !('wakeLock' in navigator)) return
    let lock: WakeLockSentinel | undefined
    let isDone = false
    const hold = () => {
      if (document.hidden || isDone) return
      navigator.wakeLock.request('screen').then(
        (held) => (isDone ? void held.release() : (lock = held)),
        () => undefined,
      )
    }
    hold()
    document.addEventListener('visibilitychange', hold)
    return () => {
      isDone = true
      document.removeEventListener('visibilitychange', hold)
      void lock?.release().catch(() => undefined)
    }
  }, [isLive])
}
