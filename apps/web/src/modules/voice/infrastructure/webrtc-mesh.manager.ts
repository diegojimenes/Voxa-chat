import type {
  IceServerDto,
  RtcIceCandidateDto,
  RtcSessionDescriptionDto,
  VoiceSignalReason,
} from '@voxa/contracts';
import {
  getMicrophoneConstraintsForMode,
  type NoiseSuppressionMode,
} from '../domain/noise-suppression';
import {
  computeAdaptiveScreenBitrate,
  SCREEN_SHARE_CONSTRAINTS,
  type PeerConnectionStatus,
} from '../domain/voice.types';

export interface WebRtcMeshCallbacks {
  onSendOffer: (
    targetUserId: string,
    sdp: RtcSessionDescriptionDto,
    reason: VoiceSignalReason,
  ) => void;
  onSendAnswer: (targetUserId: string, sdp: RtcSessionDescriptionDto) => void;
  onSendIceCandidate: (targetUserId: string, candidate: RtcIceCandidateDto) => void;
  onRemoteAudioStream: (userId: string, stream: MediaStream | null) => void;
  onRemoteScreenStream: (userId: string, stream: MediaStream | null) => void;
  onPeerStatusChange: (userId: string, status: PeerConnectionStatus) => void;
  onLocalSpeakingChange: (speaking: boolean) => void;
}

interface PeerEntry {
  userId: string;
  pc: RTCPeerConnection;
  isPolite: boolean;
  makingOffer: boolean;
  ignoreOffer: boolean;
  hasNegotiatedOnce: boolean;
  remoteDescriptionSet: boolean;
  pendingIceCandidates: RtcIceCandidateDto[];
  audioSender: RTCRtpSender | null;
  screenSender: RTCRtpSender | null;
}

export interface AcquireMicResult {
  stream: MediaStream | null;
  fallbackMuted: boolean;
  warning: string | null;
}

export async function acquireMicrophoneStream(
  mode: NoiseSuppressionMode = 'standard',
  deviceId = '',
): Promise<AcquireMicResult> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.mediaDevices ||
    typeof navigator.mediaDevices.getUserMedia !== 'function'
  ) {
    return {
      stream: null,
      fallbackMuted: true,
      warning: 'Microfone indisponível neste navegador. Você entrou como ouvinte.',
    };
  }

  try {
    const audioConstraints: MediaTrackConstraints = {
      ...getMicrophoneConstraintsForMode(mode),
      ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
    };
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: audioConstraints,
      video: false,
    });
    return { stream, fallbackMuted: false, warning: null };
  } catch {
    try {
      const fallbackStream = await navigator.mediaDevices.getUserMedia({
        audio: deviceId ? { deviceId: { exact: deviceId } } : true,
        video: false,
      });
      return { stream: fallbackStream, fallbackMuted: false, warning: null };
    } catch {
      return {
        stream: null,
        fallbackMuted: true,
        warning:
          'Permissão de microfone negada ou dispositivo ausente. Você entrou como ouvinte (mutado).',
      };
    }
  }
}

export async function captureDisplayStream(): Promise<MediaStream | null> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.mediaDevices ||
    typeof navigator.mediaDevices.getDisplayMedia !== 'function'
  ) {
    throw new Error('Compartilhamento de tela não suportado neste navegador.');
  }

  try {
    const stream = await navigator.mediaDevices.getDisplayMedia(SCREEN_SHARE_CONSTRAINTS);
    const [videoTrack] = stream.getVideoTracks();
    if (videoTrack && 'contentHint' in videoTrack) {
      try {
        videoTrack.contentHint = 'detail';
      } catch {
        // Optional hint, ignore if browser rejects assignment.
      }
    }
    return stream;
  } catch (error) {
    const name = error instanceof Error ? error.name : '';
    if (name === 'NotAllowedError' || name === 'AbortError') {
      return null;
    }
    throw error;
  }
}

export function stopMediaStream(stream: MediaStream | null): void {
  if (!stream) return;
  for (const track of stream.getTracks()) {
    try {
      track.stop();
    } catch {
      // Ignore already-stopped tracks.
    }
  }
}

export class WebRtcMeshManager {
  private readonly peers = new Map<string, PeerEntry>();
  private localAudioStream: MediaStream | null = null;
  private localScreenStream: MediaStream | null = null;
  private screenEndedHandler: (() => void) | null = null;
  private muted = false;
  private audioContext: AudioContext | null = null;
  private speakingInterval: ReturnType<typeof setInterval> | null = null;
  private lastSpeaking = false;
  private destroyed = false;

  constructor(
    private readonly localUserId: string,
    private readonly iceServers: IceServerDto[],
    private readonly callbacks: WebRtcMeshCallbacks,
  ) {}

  setLocalAudioStream(stream: MediaStream | null, initialMuted: boolean): void {
    this.stopSpeakingMonitor();
    this.localAudioStream = stream;
    this.muted = initialMuted;
    this.applyLocalMuteState();

    if (stream) {
      this.startSpeakingMonitor(stream);
    }
  }

  async replaceLocalAudioStream(stream: MediaStream | null): Promise<void> {
    this.stopSpeakingMonitor();
    this.localAudioStream = stream;
    this.applyLocalMuteState();

    const nextTrack = stream?.getAudioTracks()[0] ?? null;
    for (const entry of this.peers.values()) {
      const sender =
        entry.audioSender ??
        (typeof entry.pc.getSenders === 'function'
          ? entry.pc.getSenders().find((s) => s.track?.kind === 'audio') ?? null
          : null);
      if (sender && typeof sender.replaceTrack === 'function') {
        try {
          await sender.replaceTrack(nextTrack);
        } catch {
          // Ignora falha transitória em peer desconectando
        }
      }
    }

    if (stream) {
      this.startSpeakingMonitor(stream);
    } else if (this.lastSpeaking) {
      this.lastSpeaking = false;
      this.callbacks.onLocalSpeakingChange(false);
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.applyLocalMuteState();
    if (muted && this.lastSpeaking) {
      this.lastSpeaking = false;
      this.callbacks.onLocalSpeakingChange(false);
    }
  }

  getPeerCount(): number {
    return this.peers.size;
  }

  createPeer(remoteUserId: string, initiateOffer: boolean): void {
    if (this.destroyed || remoteUserId === this.localUserId) {
      return;
    }
    if (this.peers.has(remoteUserId)) {
      return;
    }

    const pc = new RTCPeerConnection({
      iceServers: this.iceServers as RTCIceServer[],
    });

    const entry: PeerEntry = {
      userId: remoteUserId,
      pc,
      isPolite: this.localUserId < remoteUserId,
      makingOffer: false,
      ignoreOffer: false,
      hasNegotiatedOnce: false,
      remoteDescriptionSet: false,
      pendingIceCandidates: [],
      audioSender: null,
      screenSender: null,
    };

    this.peers.set(remoteUserId, entry);

    if (this.localAudioStream && this.localAudioStream.getAudioTracks().length > 0) {
      for (const track of this.localAudioStream.getAudioTracks()) {
        const sender = pc.addTrack(track, this.localAudioStream);
        if (!entry.audioSender) {
          entry.audioSender = sender;
        }
      }
    } else if (typeof pc.addTransceiver === 'function') {
      // Listener without mic still needs an audio m-line to receive remote voices.
      pc.addTransceiver('audio', { direction: 'recvonly' });
    }

    if (this.localScreenStream) {
      const [videoTrack] = this.localScreenStream.getVideoTracks();
      if (videoTrack) {
        entry.screenSender = pc.addTrack(videoTrack, this.localScreenStream);
      }
    }

    pc.onicecandidate = (event) => {
      if (this.destroyed || !event.candidate) return;
      const candidateJson =
        typeof event.candidate.toJSON === 'function'
          ? event.candidate.toJSON()
          : {
              candidate: event.candidate.candidate,
              sdpMid: event.candidate.sdpMid,
              sdpMLineIndex: event.candidate.sdpMLineIndex,
            };
      this.callbacks.onSendIceCandidate(remoteUserId, candidateJson);
    };

    pc.ontrack = (event) => {
      if (this.destroyed) return;
      if (event.track.kind === 'video') {
        const videoStream = new MediaStream([event.track]);
        this.callbacks.onRemoteScreenStream(remoteUserId, videoStream);
        event.track.onended = () => {
          this.callbacks.onRemoteScreenStream(remoteUserId, null);
        };
      } else if (event.track.kind === 'audio') {
        const audioStream = new MediaStream([event.track]);
        this.callbacks.onRemoteAudioStream(remoteUserId, audioStream);
      }
    };

    const emitConnectionState = () => {
      const state = pc.iceConnectionState || pc.connectionState;
      if (state === 'connected' || state === 'completed') {
        this.callbacks.onPeerStatusChange(remoteUserId, 'connected');
      } else if (state === 'failed') {
        this.callbacks.onPeerStatusChange(remoteUserId, 'failed');
      } else if (state === 'disconnected' || state === 'closed') {
        this.callbacks.onPeerStatusChange(remoteUserId, 'disconnected');
      } else {
        this.callbacks.onPeerStatusChange(remoteUserId, 'connecting');
      }
    };

    pc.oniceconnectionstatechange = emitConnectionState;
    pc.onconnectionstatechange = emitConnectionState;

    pc.onnegotiationneeded = async () => {
      if (this.destroyed || !entry.hasNegotiatedOnce) return;
      await this.sendOfferForEntry(entry, 'renegotiate');
    };

    this.applyAdaptiveBitrateToAllPeers();

    if (initiateOffer) {
      void this.sendOfferForEntry(entry, 'initial');
    }
  }

  removePeer(remoteUserId: string): void {
    const entry = this.peers.get(remoteUserId);
    if (!entry) return;

    this.peers.delete(remoteUserId);
    this.closePeerConnection(entry.pc);
    this.callbacks.onRemoteAudioStream(remoteUserId, null);
    this.callbacks.onRemoteScreenStream(remoteUserId, null);
    this.applyAdaptiveBitrateToAllPeers();
  }

  async handleOffer(
    fromUserId: string,
    sdp: RtcSessionDescriptionDto,
  ): Promise<void> {
    if (this.destroyed) return;
    if (!this.peers.has(fromUserId)) {
      this.createPeer(fromUserId, false);
    }

    const entry = this.peers.get(fromUserId);
    if (!entry) return;

    const offerCollision =
      sdp.type === 'offer' &&
      (entry.makingOffer || entry.pc.signalingState !== 'stable');

    entry.ignoreOffer = !entry.isPolite && offerCollision;
    if (entry.ignoreOffer) {
      return;
    }

    try {
      if (offerCollision && entry.isPolite) {
        await entry.pc.setLocalDescription({ type: 'rollback' });
      }
      await entry.pc.setRemoteDescription(sdp as RTCSessionDescriptionInit);
      entry.remoteDescriptionSet = true;
      entry.ignoreOffer = false;
      await this.flushPendingIceCandidates(entry);

      const answer = await entry.pc.createAnswer();
      await entry.pc.setLocalDescription(answer);
      entry.hasNegotiatedOnce = true;

      const localDesc = entry.pc.localDescription ?? answer;
      this.callbacks.onSendAnswer(fromUserId, {
        type: localDesc.type,
        sdp: localDesc.sdp,
      });

      // If we already have an active screen share and the incoming initial offer had no video m-line,
      // send a follow-up renegotiate offer so the newly joined peer receives our screen stream.
      const offerHasVideo = typeof sdp.sdp === 'string' && sdp.sdp.includes('m=video');
      if (this.localScreenStream && entry.screenSender && !offerHasVideo) {
        void this.sendOfferForEntry(entry, 'renegotiate');
      }
    } catch {
      // Ignore transient signaling races on teardown.
    }
  }

  async handleAnswer(
    fromUserId: string,
    sdp: RtcSessionDescriptionDto,
  ): Promise<void> {
    if (this.destroyed) return;
    const entry = this.peers.get(fromUserId);
    if (!entry) return;

    try {
      await entry.pc.setRemoteDescription(sdp as RTCSessionDescriptionInit);
      entry.remoteDescriptionSet = true;
      entry.ignoreOffer = false;
      entry.hasNegotiatedOnce = true;
      await this.flushPendingIceCandidates(entry);
    } catch {
      // Ignore stale answer.
    }
  }

  async handleIceCandidate(
    fromUserId: string,
    candidate: RtcIceCandidateDto,
  ): Promise<void> {
    if (this.destroyed) return;
    if (!this.peers.has(fromUserId)) {
      this.createPeer(fromUserId, false);
    }
    const entry = this.peers.get(fromUserId);
    if (!entry || entry.ignoreOffer) return;

    if (!entry.remoteDescriptionSet) {
      entry.pendingIceCandidates.push(candidate);
      return;
    }

    try {
      await entry.pc.addIceCandidate(candidate as RTCIceCandidateInit);
    } catch {
      // Ignore candidate if remote description was rolled back or closed.
    }
  }

  private async flushPendingIceCandidates(entry: PeerEntry): Promise<void> {
    if (entry.pendingIceCandidates.length === 0) return;
    const queued = entry.pendingIceCandidates.splice(0, entry.pendingIceCandidates.length);
    for (const candidate of queued) {
      if (this.destroyed) return;
      try {
        await entry.pc.addIceCandidate(candidate as RTCIceCandidateInit);
      } catch {
        // Ignore stale candidate after teardown or rollback.
      }
    }
  }

  attachScreenStream(stream: MediaStream, onEnded: () => void): void {
    if (this.destroyed) {
      stopMediaStream(stream);
      return;
    }

    this.detachScreenStream();
    this.localScreenStream = stream;
    this.screenEndedHandler = onEnded;

    const [videoTrack] = stream.getVideoTracks();
    if (!videoTrack) {
      return;
    }

    videoTrack.onended = () => {
      const handler = this.screenEndedHandler;
      this.screenEndedHandler = null;
      handler?.();
    };

    for (const entry of this.peers.values()) {
      entry.screenSender = entry.pc.addTrack(videoTrack, stream);
      if (entry.hasNegotiatedOnce && entry.pc.signalingState === 'stable') {
        void this.sendOfferForEntry(entry, 'renegotiate');
      }
    }

    this.applyAdaptiveBitrateToAllPeers();
  }

  detachScreenStream(): void {
    const stream = this.localScreenStream;
    this.localScreenStream = null;
    this.screenEndedHandler = null;

    for (const entry of this.peers.values()) {
      if (entry.screenSender) {
        try {
          entry.pc.removeTrack(entry.screenSender);
          if (entry.hasNegotiatedOnce && entry.pc.signalingState === 'stable') {
            void this.sendOfferForEntry(entry, 'renegotiate');
          }
        } catch {
          // Ignore if peer connection already closed.
        }
        entry.screenSender = null;
      }
    }

    if (stream) {
      for (const track of stream.getTracks()) {
        track.onended = null;
      }
      stopMediaStream(stream);
    }
  }

  destroy(): void {
    this.destroyed = true;
    this.stopSpeakingMonitor();
    this.detachScreenStream();

    stopMediaStream(this.localAudioStream);
    this.localAudioStream = null;

    for (const [userId, entry] of this.peers.entries()) {
      this.closePeerConnection(entry.pc);
      this.callbacks.onRemoteAudioStream(userId, null);
      this.callbacks.onRemoteScreenStream(userId, null);
    }
    this.peers.clear();
  }

  private async sendOfferForEntry(
    entry: PeerEntry,
    reason: VoiceSignalReason,
  ): Promise<void> {
    if (this.destroyed || entry.makingOffer) return;
    entry.makingOffer = true;
    try {
      const offer = await entry.pc.createOffer();
      if (this.destroyed) return;
      await entry.pc.setLocalDescription(offer);
      entry.hasNegotiatedOnce = true;
      const localDesc = entry.pc.localDescription ?? offer;
      this.callbacks.onSendOffer(
        entry.userId,
        { type: localDesc.type, sdp: localDesc.sdp },
        reason,
      );
    } catch {
      // Ignore negotiation error during teardown.
    } finally {
      entry.makingOffer = false;
    }
  }

  private applyLocalMuteState(): void {
    if (!this.localAudioStream) return;
    for (const track of this.localAudioStream.getAudioTracks()) {
      track.enabled = !this.muted;
    }
  }

  private applyAdaptiveBitrateToAllPeers(): void {
    const maxBitrate = computeAdaptiveScreenBitrate(this.peers.size);
    for (const entry of this.peers.values()) {
      const sender = entry.screenSender;
      if (
        !sender ||
        typeof sender.getParameters !== 'function' ||
        typeof sender.setParameters !== 'function'
      ) {
        continue;
      }
      try {
        const params = sender.getParameters();
        if (!params.encodings || params.encodings.length === 0) {
          params.encodings = [{}];
        }
        params.encodings[0] = {
          ...params.encodings[0],
          maxBitrate,
        };
        void sender.setParameters(params).catch(() => {});
      } catch {
        // Ignore if environment does not support setParameters.
      }
    }
  }

  private startSpeakingMonitor(stream: MediaStream): void {
    if (typeof window === 'undefined') return;
    const AudioCtx =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx || stream.getAudioTracks().length === 0) {
      return;
    }

    try {
      const ctx = new AudioCtx();
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);

      const data = new Uint8Array(analyser.frequencyBinCount);
      this.audioContext = ctx;

      this.speakingInterval = setInterval(() => {
        if (this.destroyed || this.muted) {
          if (this.lastSpeaking) {
            this.lastSpeaking = false;
            this.callbacks.onLocalSpeakingChange(false);
          }
          return;
        }
        analyser.getByteTimeDomainData(data);
        let sumSq = 0;
        for (let i = 0; i < data.length; i++) {
          const v = (data[i]! - 128) / 128;
          sumSq += v * v;
        }
        const rms = Math.sqrt(sumSq / data.length);
        const speaking = rms > 0.04;
        if (speaking !== this.lastSpeaking) {
          this.lastSpeaking = speaking;
          this.callbacks.onLocalSpeakingChange(speaking);
        }
      }, 180);
    } catch {
      // Optional speaking detection; ignore in headless/mocked environments.
    }
  }

  private stopSpeakingMonitor(): void {
    if (this.speakingInterval) {
      clearInterval(this.speakingInterval);
      this.speakingInterval = null;
    }
    if (this.audioContext) {
      void this.audioContext.close().catch(() => {});
      this.audioContext = null;
    }
    if (this.lastSpeaking) {
      this.lastSpeaking = false;
      this.callbacks.onLocalSpeakingChange(false);
    }
  }

  private closePeerConnection(pc: RTCPeerConnection): void {
    pc.onicecandidate = null;
    pc.ontrack = null;
    pc.onnegotiationneeded = null;
    pc.oniceconnectionstatechange = null;
    pc.onconnectionstatechange = null;
    try {
      pc.close();
    } catch {
      // Ignore already closed.
    }
  }
}
