import type {
  IAgoraRTC,
  IAgoraRTCClient,
  IAgoraRTCRemoteUser,
  ICameraVideoTrack,
  IMicrophoneAudioTrack,
  IRemoteAudioTrack,
  IRemoteVideoTrack,
} from 'agora-rtc-sdk-ng'
import type { Seat } from '../../api/token'
import { PhoneError, problemFromMedia } from '../lib/problems'

/**
 * Everything that touches Agora. The rest of the app only sees the Media class,
 * so swapping Agora for something else means changing this one file.
 */

export type MyVideo = ICameraVideoTrack
export type TheirVideo = IRemoteVideoTrack

let loading: Promise<IAgoraRTC> | undefined

/** Agora's library is over a megabyte, so it waits until a call is likely. */
export function loadAgora(): Promise<IAgoraRTC> {
  loading ??= import('agora-rtc-sdk-ng').then(
    ({ default: agora }) => {
      agora.setLogLevel(3)
      return agora
    },
    () => {
      loading = undefined
      throw new PhoneError('offline')
    },
  )
  return loading
}

export type MediaEvents = {
  onTheyJoined: () => void
  onTheyLeft: () => void
  onTheirVideo: (video: TheirVideo | null) => void
  onMyVideo: (video: MyVideo | null) => void
  /** The connection broke and Agora is trying to get it back. */
  onReconnecting: (isReconnecting: boolean) => void
  onWeak: (isWeak: boolean) => void
  /** An hour is up. */
  onTimeUp: () => void
}

/** Agora grades the network from 1, excellent, to 6, gone. 0 means unknown. */
const POOR = 4

export class Media {
  private client: IAgoraRTCClient | null = null
  private camera: ICameraVideoTrack | null = null
  private theirAudio: IRemoteAudioTrack | null = null
  private facing: 'user' | 'environment' = 'user'
  private poorInARow = 0
  private isClosed = false

  private constructor(
    private readonly agora: IAgoraRTC,
    private readonly mic: IMicrophoneAudioTrack,
    private readonly events: MediaEvents,
  ) {}

  /** Asks for the microphone before anyone's phone rings, so a "no" costs nothing. */
  static async prepare(events: MediaEvents): Promise<Media> {
    const agora = await loadAgora()
    try {
      return new Media(agora, await agora.createMicrophoneAudioTrack({ encoderConfig: 'speech_standard' }), events)
    } catch (error) {
      throw new PhoneError(problemFromMedia(error))
    }
  }

  async join(seat: Seat): Promise<void> {
    const client = this.agora.createClient({ mode: 'rtc', codec: 'vp8' })
    this.client = client

    client.on('user-joined', this.events.onTheyJoined)
    client.on('user-left', this.events.onTheyLeft)
    client.on('user-published', (user, kind) => void this.receive(user, kind).catch(() => undefined))
    client.on('user-unpublished', (_user, kind) => {
      if (kind === 'video') this.events.onTheirVideo(null)
    })
    client.on('connection-state-change', (state) => this.events.onReconnecting(state === 'RECONNECTING'))
    client.on('token-privilege-did-expire', this.events.onTimeUp)
    client.on('network-quality', ({ uplinkNetworkQuality, downlinkNetworkQuality }) => {
      const isPoor = Math.max(uplinkNetworkQuality, downlinkNetworkQuality) >= POOR
      this.poorInARow = isPoor ? this.poorInARow + 1 : 0
      // It's graded every two seconds. One bad grade is normal, three aren't.
      this.events.onWeak(this.poorInARow >= 3)
    })

    try {
      await client.join(seat.appId, seat.channel, seat.token, seat.uid)
      if (this.isClosed) return void (await client.leave())
      await client.publish(this.camera ? [this.mic, this.camera] : [this.mic])
    } catch (error) {
      if (!this.isClosed) throw new PhoneError(problemFromMedia(error))
    }
  }

  private async receive(user: IAgoraRTCRemoteUser, kind: 'audio' | 'video' | 'datachannel') {
    if (kind === 'datachannel' || !this.client || this.isClosed) return
    await this.client.subscribe(user, kind)
    if (this.isClosed) return
    if (kind === 'audio') {
      this.theirAudio = user.audioTrack ?? null
      this.theirAudio?.play()
    } else {
      this.events.onTheirVideo(user.videoTrack ?? null)
    }
  }

  setMuted(isMuted: boolean) {
    return this.mic.setMuted(isMuted)
  }

  async startCamera(): Promise<void> {
    if (this.camera || this.isClosed) return
    let camera: ICameraVideoTrack
    try {
      camera = await this.agora.createCameraVideoTrack({ encoderConfig: '480p_1', facingMode: this.facing })
    } catch (error) {
      throw new PhoneError(problemFromMedia(error))
    }
    if (this.isClosed) return camera.close()
    this.camera = camera
    this.events.onMyVideo(camera)
    if (this.client?.connectionState === 'CONNECTED') await this.client.publish(camera)
  }

  async stopCamera(): Promise<void> {
    const { camera } = this
    if (!camera) return
    this.camera = null
    this.events.onMyVideo(null)
    if (this.client?.connectionState === 'CONNECTED') await this.client.unpublish(camera).catch(() => undefined)
    camera.close()
  }

  /** Swaps between a phone's front and back cameras. */
  async flipCamera(): Promise<void> {
    if (!this.camera) return
    this.facing = this.facing === 'user' ? 'environment' : 'user'
    await this.stopCamera()
    await this.startCamera()
  }

  /** How loudly they're speaking, from 0 to 1. */
  theirVoice(): number {
    return this.theirAudio?.getVolumeLevel() ?? 0
  }

  async leave(): Promise<void> {
    if (this.isClosed) return
    this.isClosed = true
    this.mic.close()
    this.camera?.close()
    this.camera = null
    this.theirAudio = null
    this.events.onMyVideo(null)
    this.events.onTheirVideo(null)
    this.client?.removeAllListeners()
    await this.client?.leave().catch(() => undefined)
  }
}
