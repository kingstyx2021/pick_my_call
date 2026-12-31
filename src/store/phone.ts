import { create } from 'zustand'
import { loadAgora, Media, type MyVideo, type TheirVideo } from '../call/media'
import { problemOf, type Problem } from '../lib/problems'
import * as sounds from '../lib/sounds'
import * as server from '../lib/supabase'
import type { Call, Kind, Line, Person } from '../lib/supabase'

export type Phase =
  /** Getting the microphone, before their phone rings. */
  | 'starting'
  | 'calling'
  | 'incoming'
  | 'connecting'
  | 'live'
  | 'over'

export type CurrentCall = Line & {
  id: string | null
  phase: Phase
  isOutgoing: boolean
  kind: Exclude<Kind, 'flash'>
  isSaved: boolean
  /** When the talking started. */
  since: number | null
  /** What to say once it's over, or what went wrong while it still rings. */
  note: string | null
  problem: Problem | null
}

type PhoneState = {
  status: 'loading' | 'new' | 'ready' | 'failed'
  problem: Problem | null
  line: Line | null
  calls: Call[]
  contacts: Person[]
  current: CurrentCall | null
  isMuted: boolean
  isWeak: boolean
  isReconnecting: boolean
  myVideo: MyVideo | null
  theirVideo: TheirVideo | null
  /** A short message at the bottom of the screen. */
  toast: { text: string; callBack?: string } | null
  /** Calls that came in after this moment are new. */
  seenAt: number

  boot: () => Promise<void>
  openLine: (name: string, umbrella: number) => Promise<void>
  refresh: () => Promise<void>
  refreshContacts: () => Promise<void>
  setContact: (number: string, change: Parameters<typeof server.setContact>[1]) => Promise<void>
  clearCalls: () => Promise<void>
  markSeen: () => void

  dial: (person: Line & { is_saved?: boolean }, kind: CurrentCall['kind']) => Promise<void>
  flash: (person: Line) => Promise<void>
  pick: () => Promise<void>
  hangUp: () => void
  close: () => void
  toggleMute: () => void
  toggleCamera: () => Promise<void>
  flipCamera: () => void
}

const RING_FOR = 30_000
const JOIN_WITHIN = 20_000
const BEAT_EVERY = 20_000

/* Things that belong to the current call but that nothing on screen needs. */
let media: Media | null = null
let stopSound: () => void = () => undefined
let timers: ReturnType<typeof setTimeout>[] = []
let heartbeat: ReturnType<typeof setInterval> | undefined
/** Calls this tab has already refused or finished, so a late update can't ring them again. */
const finished = new Set<string>()
let newestFlash: string | null = null
let isListening = false
let refreshing: Promise<void> | null = null
let refreshAgain = false

const readSeen = () => {
  try {
    return Number(localStorage.getItem('pmc-seen')) || 0
  } catch {
    return 0
  }
}

/** How loudly the other person is speaking right now, for the umbrella to follow. */
export const theirVoice = () => media?.theirVoice() ?? 0

export const usePhone = create<PhoneState>()((set, get) => {
  const edit = (change: Partial<CurrentCall>) => set(({ current }) => ({ current: current && { ...current, ...change } }))
  const isStill = (id: string | null) => get().current?.id === id && get().current?.phase !== 'over'
  const after = (time: number, work: () => void) => timers.push(setTimeout(work, time))

  function sound(start?: () => () => void) {
    stopSound()
    stopSound = start?.() ?? (() => undefined)
  }

  /** Takes the call apart. Safe to run at any stage, and more than once. */
  function putDown() {
    sound()
    timers.forEach(clearTimeout)
    timers = []
    clearInterval(heartbeat)
    heartbeat = undefined
    void media?.leave()
    media = null
    set({ isMuted: false, isWeak: false, isReconnecting: false, myVideo: null, theirVideo: null })
  }

  /** "Stays" is for endings worth reading, such as nobody picking. */
  function finish(note: string, options: { stays?: boolean; tone?: () => void } = {}) {
    const { current } = get()
    if (!current || current.phase === 'over') return
    if (current.id) finished.add(current.id)
    putDown()
    edit({ phase: 'over', note, problem: null })
    options.tone?.()
    if (!options.stays) after(1800, () => get().close())
    void get().refresh()
  }

  function fail(error: unknown) {
    const { current } = get()
    if (current?.id) void server.endCall(current.id).catch(() => undefined)
    if (current?.id) finished.add(current.id)
    putDown()
    edit({ phase: 'over', note: null, problem: problemOf(error) })
  }

  const prepare = () =>
    Media.prepare({
      onTheyJoined: () => {
        if (get().current?.phase !== 'connecting') return
        edit({ phase: 'live', since: Date.now() })
      },
      onTheyLeft: () => {
        const id = get().current?.id
        if (id) void server.endCall(id).catch(() => undefined)
        finish('Call ended', { tone: sounds.endTone })
      },
      onMyVideo: (myVideo) => set({ myVideo }),
      onTheirVideo: (theirVideo) => set({ theirVideo }),
      onReconnecting: (isReconnecting) => set({ isReconnecting }),
      onWeak: (isWeak) => get().isWeak !== isWeak && set({ isWeak }),
      onTimeUp: () => {
        get().hangUp()
        edit({ note: 'Calls end after an hour' })
      },
    })

  /** Both sides have said yes. Now get the sound across. */
  async function connect(id: string) {
    if (get().current?.phase === 'connecting' && get().current?.id === id && heartbeat) return
    sound()
    timers.forEach(clearTimeout)
    timers = []
    edit({ id, phase: 'connecting', note: null, problem: null })
    clearInterval(heartbeat)
    heartbeat = setInterval(() => {
      server.keepCall(id).then(
        (isOn) => !isOn && isStill(id) && finish('Call ended', { tone: sounds.endTone }),
        // One missed beat is fine. The database allows for two.
        () => undefined,
      )
    }, BEAT_EVERY)
    after(JOIN_WITHIN, () => {
      if (isStill(id) && get().current?.phase === 'connecting') fail(null)
    })
    try {
      const seat = await server.getSeat(id)
      if (!isStill(id)) return
      await media?.join(seat)
    } catch (error) {
      if (isStill(id)) fail(error)
    }
  }

  /** Compares the phone with what the database says is happening. */
  function reconcile(calls: Call[]) {
    const { current } = get()
    const row = current?.id ? calls.find((call) => call.id === current.id) : undefined

    if (current?.id && current.phase !== 'over') {
      const status = row?.status ?? 'ended'
      if (current.phase === 'calling') {
        if (status === 'live') void connect(current.id)
        else if (status !== 'ringing') {
          finish(status === 'busy' ? 'They’re on another call' : 'They didn’t pick', { stays: true, tone: sounds.busyTone })
        }
      } else if (current.phase === 'incoming' && status !== 'ringing') {
        // They gave up, or it was picked in another tab.
        finished.add(current.id)
        putDown()
        set({ current: null })
      } else if (current.phase === 'live' || current.phase === 'connecting') {
        // While connecting, the database may not have caught up with the answer yet.
        if (status === 'live' || (status === 'ringing' && current.phase === 'connecting')) return
        finish('Call ended', { tone: sounds.endTone })
      }
    }

    const ringing = calls.find((call) => !call.is_outgoing && call.status === 'ringing' && !finished.has(call.id))
    if (ringing && (!get().current || get().current?.phase === 'over')) {
      putDown()
      set({
        current: {
          id: ringing.id,
          number: ringing.number,
          name: ringing.name,
          umbrella: ringing.umbrella,
          isSaved: ringing.is_saved,
          kind: ringing.kind === 'video' ? 'video' : 'voice',
          phase: 'incoming',
          isOutgoing: false,
          since: null,
          note: null,
          problem: null,
        },
      })
      sound(sounds.ringtone)
      notify(`${ringing.name} is calling`)
      void loadAgora().catch(() => undefined)
    }

    const flash = calls.find((call) => !call.is_outgoing && call.status === 'flash')
    if (newestFlash !== null && flash && flash.started_at > newestFlash) {
      sounds.oneRing()
      set({ toast: { text: `${flash.name} flashed you`, callBack: flash.number } })
      notify(`${flash.name} flashed you`)
    }
    newestFlash = flash && flash.started_at > (newestFlash ?? '') ? flash.started_at : (newestFlash ?? '')
  }

  async function start() {
    await Promise.all([get().refresh(), get().refreshContacts()])
    await server.listen(
      () => void get().refresh(),
      (isUp) => {
        isListening = isUp
        // Something may have happened while the link was down.
        if (isUp) void get().refresh()
      },
    )

    // Live updates do the work. This is for when they're slow or cut off.
    let last = Date.now()
    setInterval(() => {
      const phase = get().current?.phase
      const isWaiting = phase === 'calling' || phase === 'incoming'
      const every = isWaiting ? 3000 : isListening ? Infinity : 8000
      if (Date.now() - last < every || document.hidden) return
      last = Date.now()
      void get().refresh()
    }, 1000)
    document.addEventListener('visibilitychange', () => !document.hidden && void get().refresh())
    addEventListener('online', () => void get().refresh())
    addEventListener('pagehide', () => {
      const { current } = get()
      // Closing the page while it only rings leaves it ringing for another tab.
      if (current?.id && current.phase !== 'over' && current.phase !== 'incoming') server.endCallOnLeave(current.id)
    })
  }

  return {
    status: 'loading',
    problem: null,
    line: null,
    calls: [],
    contacts: [],
    current: null,
    isMuted: false,
    isWeak: false,
    isReconnecting: false,
    myVideo: null,
    theirVideo: null,
    toast: null,
    seenAt: readSeen(),

    boot: async () => {
      set({ status: 'loading', problem: null })
      try {
        const line = await server.savedLine()
        if (!line) return set({ status: 'new' })
        set({ line, status: 'ready' })
        await start()
      } catch (error) {
        const problem = problemOf(error)
        if (problem === 'signed_out') set({ status: 'new' })
        else if (get().status !== 'ready') set({ status: 'failed', problem })
      }
    },

    openLine: async (name, umbrella) => {
      const isNew = !get().line
      const line = await server.openLine(name, umbrella)
      set({ line, status: 'ready' })
      if (isNew) await start().catch(() => undefined)
    },

    refresh: () => {
      // Several nudges can land together. One request after the last covers them.
      if (refreshing) {
        refreshAgain = true
        return refreshing
      }
      refreshing = (async () => {
        try {
          do {
            refreshAgain = false
            const calls = await server.myCalls()
            set({ calls })
            reconcile(calls)
          } while (refreshAgain)
        } catch {
          // The next nudge or the timer tries again.
        } finally {
          refreshing = null
        }
      })()
      return refreshing
    },

    refreshContacts: async () => set({ contacts: await server.myContacts() }),
    setContact: async (number, change) => {
      await server.setContact(number, change)
      const { current } = get()
      if (current?.number === number) {
        edit({
          ...(change.saved !== undefined && { isSaved: change.saved }),
          ...(change.nickname && { name: change.nickname }),
        })
      }
      await Promise.all([get().refreshContacts(), get().refresh()])
    },
    clearCalls: async () => {
      await server.clearCalls()
      await get().refresh()
    },
    markSeen: () => {
      const seenAt = Date.now()
      set({ seenAt })
      try {
        localStorage.setItem('pmc-seen', String(seenAt))
      } catch {
        // Storage is blocked, so the badge comes back after a reload.
      }
    },

    dial: async (person, kind) => {
      if (get().current && get().current?.phase !== 'over') return
      putDown()
      const { number, name, umbrella } = person
      const isSaved = person.is_saved ?? get().contacts.some((contact) => contact.number === number && contact.is_saved)
      set({
        toast: null,
        current: { id: null, number, name, umbrella, isSaved, kind, phase: 'starting', isOutgoing: true, since: null, note: null, problem: null },
      })
      const mine = get().current
      const isMine = () => get().current?.phase === 'starting' && get().current?.number === mine?.number
      try {
        const prepared = await prepare()
        if (!isMine()) return void prepared.leave()
        media = prepared
        if (kind === 'video') await media.startCamera()
        const id = await server.startCall(number, kind)
        // They hung up in the moment it took to start.
        if (!isMine()) return void server.endCall(id).catch(() => undefined)
        edit({ id, phase: 'calling' })
        sound(sounds.ringingOut)
        after(RING_FOR, () => {
          if (!isStill(id) || get().current?.phase !== 'calling') return
          void server.endCall(id).catch(() => undefined)
          finish('They didn’t pick', { stays: true, tone: sounds.busyTone })
        })
        await get().refresh()
      } catch (error) {
        if (isMine()) fail(error)
      }
    },

    flash: async (person) => {
      await server.startCall(person.number, 'flash')
      set({ toast: { text: `You flashed ${person.name}` } })
      await get().refresh()
    },

    pick: async () => {
      const { current } = get()
      if (current?.phase !== 'incoming' || !current.id) return
      const { id } = current
      sound()
      edit({ problem: null })
      try {
        const prepared = await prepare()
        if (!isStill(id)) return void prepared.leave()
        media = prepared
        if (current.kind === 'video') await media.startCamera().catch(() => undefined)
        // Set first, so the nudge from answering isn't read as "picked elsewhere".
        edit({ phase: 'connecting' })
        await server.answerCall(id)
        await connect(id)
      } catch (error) {
        void media?.leave()
        media = null
        const problem = problemOf(error)
        // A blocked microphone can be fixed while it's still ringing.
        if (isStill(id) && ['no_mic', 'no_mic_found', 'mic_in_use'].includes(problem)) edit({ phase: 'incoming', problem })
        else if (isStill(id)) fail(error)
      }
    },

    hangUp: () => {
      const { current } = get()
      if (!current || current.phase === 'over') return
      if (current.id) void server.endCall(current.id).catch(() => undefined)
      if (current.phase === 'incoming' || current.phase === 'starting') {
        if (current.id) finished.add(current.id)
        putDown()
        set({ current: null })
      } else {
        finish(current.phase === 'calling' ? 'You stopped calling' : 'Call ended', { tone: sounds.endTone })
      }
    },

    close: () => {
      if (get().current?.phase !== 'over') return
      putDown()
      set({ current: null })
    },

    toggleMute: () => {
      const isMuted = !get().isMuted
      set({ isMuted })
      void media?.setMuted(isMuted)
    },
    toggleCamera: async () => {
      try {
        if (get().myVideo) await media?.stopCamera()
        else await media?.startCamera()
      } catch (error) {
        edit({ problem: problemOf(error) })
        setTimeout(() => get().current?.phase !== 'over' && edit({ problem: null }), 5000)
      }
    },
    flipCamera: () => void media?.flipCamera().catch(() => undefined),
  }
})

/** Shows a system notification, but only when the page is out of sight. */
function notify(text: string) {
  if (!document.hidden || !('Notification' in window) || Notification.permission !== 'granted') return
  try {
    const notice = new Notification(text, { body: 'Pick My Call', icon: '/favicon.svg', tag: 'pmc' })
    notice.onclick = () => {
      focus()
      notice.close()
    }
  } catch {
    // Chrome on Android only allows these from a service worker.
  }
}

export const isMissed = (call: Call) =>
  !call.is_outgoing && (call.status === 'missed' || call.status === 'busy' || call.status === 'flash')

export const selectUnseen = (state: PhoneState) =>
  state.calls.filter((call) => isMissed(call) && new Date(call.started_at).getTime() > state.seenAt).length
