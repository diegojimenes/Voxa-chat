import { afterEach, describe, expect, it, vi } from 'vitest';
import { computeAdaptiveScreenBitrate, SCREEN_SHARE_CONSTRAINTS } from '../domain/voice.types';
import {
  acquireMicrophoneStream,
  captureDisplayStream,
  WebRtcMeshManager,
} from './webrtc-mesh.manager';

class MockTrack {
  enabled = true;
  contentHint = '';
  onended: (() => void) | null = null;
  stop = vi.fn();
  constructor(public readonly kind: 'audio' | 'video') {}
}

class MockMediaStream {
  constructor(private readonly tracks: MockTrack[]) {}
  getTracks() {
    return this.tracks;
  }
  getAudioTracks() {
    return this.tracks.filter((t) => t.kind === 'audio');
  }
  getVideoTracks() {
    return this.tracks.filter((t) => t.kind === 'video');
  }
}

class MockRTCPeerConnection {
  static instances: MockRTCPeerConnection[] = [];
  signalingState: RTCSignalingState = 'stable';
  iceConnectionState: RTCIceConnectionState = 'connected';
  connectionState: RTCPeerConnectionState = 'connected';
  localDescription: RTCSessionDescriptionInit | null = null;
  onicecandidate: ((ev: { candidate: unknown }) => void) | null = null;
  ontrack: ((ev: { track: MockTrack; streams: MockMediaStream[] }) => void) | null = null;
  onnegotiationneeded: (() => void) | null = null;
  oniceconnectionstatechange: (() => void) | null = null;
  onconnectionstatechange: (() => void) | null = null;

  addTrack = vi.fn((track: MockTrack) => ({
    track,
    replaceTrack: vi.fn().mockResolvedValue(undefined),
    getParameters: () => ({ encodings: [{}] }),
    setParameters: vi.fn().mockResolvedValue(undefined),
  }));
  addTransceiver = vi.fn();
  removeTrack = vi.fn();
  createOffer = vi.fn().mockResolvedValue({ type: 'offer', sdp: 'mock-offer-sdp' });
  createAnswer = vi.fn().mockResolvedValue({ type: 'answer', sdp: 'mock-answer-sdp' });
  setLocalDescription = vi.fn(async (desc: RTCSessionDescriptionInit) => {
    this.localDescription = desc;
  });
  setRemoteDescription = vi.fn().mockResolvedValue(undefined);
  addIceCandidate = vi.fn().mockResolvedValue(undefined);
  close = vi.fn();

  constructor() {
    MockRTCPeerConnection.instances.push(this);
  }
}

describe('WebRtcMeshManager', () => {
  afterEach(() => {
    MockRTCPeerConnection.instances = [];
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('computes adaptive screen share bitrates and uses 720p 15-30fps constraints', () => {
    expect(computeAdaptiveScreenBitrate(3)).toBe(1_200_000);
    expect(computeAdaptiveScreenBitrate(6)).toBe(750_000);
    expect(computeAdaptiveScreenBitrate(9)).toBe(500_000);
    expect(SCREEN_SHARE_CONSTRAINTS).toEqual({
      video: {
        width: { ideal: 1280, max: 1280 },
        height: { ideal: 720, max: 720 },
        frameRate: { ideal: 24, max: 30 },
      },
      audio: false,
    });
  });

  it('CB07: falls back to muted listener when getUserMedia throws NotAllowedError', async () => {
    vi.stubGlobal('navigator', {
      mediaDevices: {
        getUserMedia: vi.fn().mockRejectedValue(
          Object.assign(new Error('denied'), { name: 'NotAllowedError' }),
        ),
      },
    });

    const result = await acquireMicrophoneStream();
    expect(result.stream).toBeNull();
    expect(result.fallbackMuted).toBe(true);
    expect(result.warning).toMatch(/ouvinte/i);
  });

  it('SCR-05: returns null cleanly when user cancels getDisplayMedia (NotAllowedError)', async () => {
    vi.stubGlobal('navigator', {
      mediaDevices: {
        getDisplayMedia: vi.fn().mockRejectedValue(
          Object.assign(new Error('cancelled'), { name: 'NotAllowedError' }),
        ),
      },
    });

    const stream = await captureDisplayStream();
    expect(stream).toBeNull();
  });

  it('creates peers, sends offer, attaches screen with onended, and cleans up all tracks & PCs on destroy', async () => {
    vi.stubGlobal('RTCPeerConnection', MockRTCPeerConnection);
    vi.stubGlobal('MediaStream', MockMediaStream);

    const onSendOffer = vi.fn();
    const manager = new WebRtcMeshManager(
      'aaaa-local',
      [{ urls: 'stun:stun.l.google.com:19302' }],
      {
        onSendOffer,
        onSendAnswer: vi.fn(),
        onSendIceCandidate: vi.fn(),
        onRemoteAudioStream: vi.fn(),
        onRemoteScreenStream: vi.fn(),
        onPeerStatusChange: vi.fn(),
        onLocalSpeakingChange: vi.fn(),
      },
    );

    const micTrack = new MockTrack('audio');
    const micStream = new MockMediaStream([micTrack]) as unknown as MediaStream;
    manager.setLocalAudioStream(micStream, false);

    manager.createPeer('bbbb-remote', true);
    await Promise.resolve();
    await Promise.resolve();

    expect(MockRTCPeerConnection.instances).toHaveLength(1);
    expect(onSendOffer).toHaveBeenCalledWith(
      'bbbb-remote',
      { type: 'offer', sdp: 'mock-offer-sdp' },
      'initial',
    );

    const screenTrack = new MockTrack('video');
    const screenStream = new MockMediaStream([screenTrack]) as unknown as MediaStream;
    const onEnded = vi.fn();
    manager.attachScreenStream(screenStream, onEnded);

    // Native browser "Stop sharing" fires track.onended
    screenTrack.onended?.();
    expect(onEnded).toHaveBeenCalledTimes(1);

    manager.destroy();
    expect(micTrack.stop).toHaveBeenCalledTimes(1);
    expect(screenTrack.stop).toHaveBeenCalledTimes(1);
    expect(MockRTCPeerConnection.instances[0]!.close).toHaveBeenCalledTimes(1);
  });

  it('buffers early ICE candidates until remoteDescription is set, avoids glare on non-initiator, and adds recvonly audio transceiver for listeners without mic', async () => {
    vi.stubGlobal('RTCPeerConnection', MockRTCPeerConnection);
    vi.stubGlobal('MediaStream', MockMediaStream);

    const onSendOffer = vi.fn();
    const onSendAnswer = vi.fn();
    const manager = new WebRtcMeshManager(
      'aaaa-local',
      [{ urls: 'stun:stun.l.google.com:19302' }],
      {
        onSendOffer,
        onSendAnswer,
        onSendIceCandidate: vi.fn(),
        onRemoteAudioStream: vi.fn(),
        onRemoteScreenStream: vi.fn(),
        onPeerStatusChange: vi.fn(),
        onLocalSpeakingChange: vi.fn(),
      },
    );

    // No local mic -> should request recvonly audio transceiver
    manager.setLocalAudioStream(null, true);
    manager.createPeer('bbbb-remote', false);
    const pc = MockRTCPeerConnection.instances[0]!;
    expect(pc.addTransceiver).toHaveBeenCalledWith('audio', { direction: 'recvonly' });

    // Triggering negotiationneeded on non-initiator before initial handshake must NOT send an offer
    pc.onnegotiationneeded?.();
    await Promise.resolve();
    expect(onSendOffer).not.toHaveBeenCalled();

    // Early ICE candidate arrives before handleOffer -> buffered, not dropped
    const earlyCandidate = { candidate: 'candidate:1 1 UDP 2122252543 192.168.0.2 50000 typ host', sdpMid: '0', sdpMLineIndex: 0 };
    await manager.handleIceCandidate('bbbb-remote', earlyCandidate);
    expect(pc.addIceCandidate).not.toHaveBeenCalled();

    // Once offer is handled, buffered ICE candidate is flushed immediately
    await manager.handleOffer('bbbb-remote', { type: 'offer', sdp: 'remote-offer-sdp' });
    expect(pc.setRemoteDescription).toHaveBeenCalledWith({ type: 'offer', sdp: 'remote-offer-sdp' });
    expect(pc.addIceCandidate).toHaveBeenCalledWith(earlyCandidate);
    expect(onSendAnswer).toHaveBeenCalledWith('bbbb-remote', {
      type: 'answer',
      sdp: 'mock-answer-sdp',
    });

    manager.destroy();
  });

  it('acquireMicrophoneStream(mode) aplica constraints por modo e faz fallback para { audio: true } se rejeitado', async () => {
    const fallbackStream = new MockMediaStream([new MockTrack('audio')]);
    const getUserMedia = vi
      .fn()
      .mockRejectedValueOnce(new Error('OverconstrainedError'))
      .mockResolvedValueOnce(fallbackStream);

    vi.stubGlobal('navigator', {
      mediaDevices: { getUserMedia },
    });

    const result = await acquireMicrophoneStream('off');
    expect(getUserMedia).toHaveBeenNthCalledWith(1, {
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
      video: false,
    });
    expect(getUserMedia).toHaveBeenNthCalledWith(2, {
      audio: true,
      video: false,
    });
    expect(result.stream).toBe(fallbackStream);
    expect(result.fallbackMuted).toBe(false);
  });

  it('replaceLocalAudioStream chama replaceTrack em todos os peers e preserva muted', async () => {
    vi.stubGlobal('RTCPeerConnection', MockRTCPeerConnection);

    const manager = new WebRtcMeshManager('aaaa-local', [], {
      onSendOffer: vi.fn(),
      onSendAnswer: vi.fn(),
      onSendIceCandidate: vi.fn(),
      onRemoteAudioStream: vi.fn(),
      onRemoteScreenStream: vi.fn(),
      onPeerStatusChange: vi.fn(),
      onLocalSpeakingChange: vi.fn(),
    });

    const initialTrack = new MockTrack('audio');
    const initialStream = new MockMediaStream([initialTrack]) as unknown as MediaStream;
    manager.setLocalAudioStream(initialStream, true);
    manager.createPeer('bbbb-remote', true);

    const pc = MockRTCPeerConnection.instances[0]!;
    const sender = pc.addTrack.mock.results[0]!.value as { replaceTrack: ReturnType<typeof vi.fn> };

    const newTrack = new MockTrack('audio');
    const newStream = new MockMediaStream([newTrack]) as unknown as MediaStream;
    await manager.replaceLocalAudioStream(newStream);

    expect(newTrack.enabled).toBe(false);
    expect(sender.replaceTrack).toHaveBeenCalledWith(newTrack);

    manager.destroy();
  });
});
