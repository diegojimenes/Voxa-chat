import {
  VOICE_WS_EVENTS,
  type VoiceChannelOccupancyEvent,
  type VoiceJoinAckData,
  type VoicePeerJoinedEvent,
  type VoicePeerLeftEvent,
  type VoicePeerStateEvent,
  type VoiceRoomStateDto,
  type VoiceScreenStartedEvent,
  type VoiceScreenStoppedEvent,
  type VoiceSessionReplacedEvent,
  type VoiceSignalAnswerEvent,
  type VoiceSignalIceCandidateEvent,
  type VoiceSignalOfferEvent,
} from '@voxa/contracts';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  VoiceBridgeContext,
  type VoiceBridgeValue,
  type VoiceChannelOccupancy,
} from '../../../shared/domain/voice-bridge';
import {
  socketClient,
  type SocketClient,
} from '../../../shared/infrastructure/realtime/socket-client';
import { useAuth } from '../../auth/application/auth.context';
import {
  readNoiseSuppressionMode,
  writeNoiseSuppressionMode,
  type NoiseSuppressionMode,
} from '../domain/noise-suppression';
import type { PeerConnectionStatus } from '../domain/voice.types';
import {
  clampRemoteAudioVolume,
  enumerateAudioDevices,
  readAudioInputDeviceId,
  readAudioOutputDeviceId,
  readRemoteAudioVolumes,
  writeAudioInputDeviceId,
  writeAudioOutputDeviceId,
  writeRemoteAudioVolumes,
  type AudioDeviceOption,
} from '../domain/audio-devices';
import {
  createStrongNoiseProcessor,
  type NoiseProcessorHandle,
} from '../infrastructure/noise-processor';
import {
  acquireMicrophoneStream,
  captureDisplayStream,
  stopMediaStream,
  WebRtcMeshManager,
} from '../infrastructure/webrtc-mesh.manager';

const HEARTBEAT_INTERVAL_MS = 10_000;

export interface VoiceInternalValue {
  remoteAudioStreams: Record<string, MediaStream>;
  localScreenStream: MediaStream | null;
  remoteScreenStream: MediaStream | null;
  remoteScreenOwnerId: string | null;
  peerStatuses: Record<string, PeerConnectionStatus>;
  notice: string | null;
  clearNotice: () => void;
  noisePopoverOpen?: boolean;
  setNoisePopoverOpen?: (open: boolean) => void;
  remoteAudioVolumes?: Record<string, number>;
  setRemoteAudioVolume?: (userId: string, volume: number) => void;
}

const VoiceInternalContext = createContext<VoiceInternalValue>({
  remoteAudioStreams: {},
  localScreenStream: null,
  remoteScreenStream: null,
  remoteScreenOwnerId: null,
  peerStatuses: {},
  notice: null,
  clearNotice: () => {},
  remoteAudioVolumes: {},
  setRemoteAudioVolume: () => {},
});

export function useVoiceInternal(): VoiceInternalValue {
  return useContext(VoiceInternalContext);
}

export interface VoiceProviderProps {
  children: ReactNode;
  socket?: SocketClient;
}

function mapVoiceErrorMessage(code: string, fallback: string): string {
  switch (code) {
    case 'VOICE_ROOM_FULL':
      return 'Sala cheia (limite de 10 participantes).';
    case 'SCREEN_SHARE_ALREADY_ACTIVE':
      return 'Outro participante já está compartilhando a tela nesta sala.';
    case 'FORBIDDEN':
      return 'Você não tem permissão para entrar nesta sala de voz.';
    default:
      return fallback;
  }
}

export function VoiceProvider({
  children,
  socket = socketClient,
}: VoiceProviderProps) {
  const { user } = useAuth();
  const [activeChannelId, setActiveChannelId] = useState<string | null>(null);
  const [activeChannelName, setActiveChannelName] = useState<string | null>(null);
  const [roomState, setRoomState] = useState<VoiceRoomStateDto | null>(null);
  const [occupancyByChannel, setOccupancyByChannel] = useState<
    Record<string, VoiceChannelOccupancy>
  >({});
  const [joiningChannelId, setJoiningChannelId] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [deafened, setDeafened] = useState(false);
  const [screenSharing, setScreenSharing] = useState(false);
  const [audioInputDeviceId, setAudioInputDeviceId] = useState(() => readAudioInputDeviceId());
  const [audioOutputDeviceId, setAudioOutputDeviceId] = useState(() => readAudioOutputDeviceId());
  const [audioInputDevices, setAudioInputDevices] = useState<AudioDeviceOption[]>([]);
  const [audioOutputDevices, setAudioOutputDevices] = useState<AudioDeviceOption[]>([]);
  const [remoteAudioVolumes, setRemoteAudioVolumes] = useState<Record<string, number>>(
    () => readRemoteAudioVolumes(),
  );
  const [stageExpanded, setStageExpandedState] = useState(false);
  const [noiseSuppressionMode, setNoiseSuppressionModeState] =
    useState<NoiseSuppressionMode>(() =>
      typeof window === 'undefined' ? 'standard' : readNoiseSuppressionMode(),
    );
  const [switchingNoiseSuppression, setSwitchingNoiseSuppression] =
    useState(false);
  const [noisePopoverOpen, setNoisePopoverOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [remoteAudioStreams, setRemoteAudioStreams] = useState<
    Record<string, MediaStream>
  >({});
  const [localScreenStream, setLocalScreenStream] = useState<MediaStream | null>(null);
  const [remoteScreenStream, setRemoteScreenStream] = useState<MediaStream | null>(null);
  const [remoteScreenOwnerId, setRemoteScreenOwnerId] = useState<string | null>(null);
  const [peerStatuses, setPeerStatuses] = useState<
    Record<string, PeerConnectionStatus>
  >({});

  const meshRef = useRef<WebRtcMeshManager | null>(null);
  const activeChannelIdRef = useRef<string | null>(null);
  const mutedRef = useRef(false);
  const deafenedRef = useRef(false);
  const screenSharingRef = useRef(false);
  const hasMicrophoneRef = useRef(false);
  const rawMicStreamRef = useRef<MediaStream | null>(null);
  const noiseProcessorRef = useRef<NoiseProcessorHandle | null>(null);
  const noiseModeRef = useRef<NoiseSuppressionMode>(noiseSuppressionMode);
  const audioInputDeviceIdRef = useRef(audioInputDeviceId);
  const switchSeqRef = useRef(0);

  activeChannelIdRef.current = activeChannelId;
  mutedRef.current = muted;
  deafenedRef.current = deafened;
  screenSharingRef.current = screenSharing;
  noiseModeRef.current = noiseSuppressionMode;
  audioInputDeviceIdRef.current = audioInputDeviceId;

  const refreshAudioDevices = useCallback(async () => {
    const devices = await enumerateAudioDevices();
    setAudioInputDevices(devices.filter((device) => device.kind === 'audioinput'));
    setAudioOutputDevices(devices.filter((device) => device.kind === 'audiooutput'));
  }, []);

  const setRemoteAudioVolume = useCallback((userId: string, volume: number) => {
    setRemoteAudioVolumes((previous) => {
      const next = { ...previous, [userId]: clampRemoteAudioVolume(volume) };
      writeRemoteAudioVolumes(next);
      return next;
    });
  }, []);

  const setAudioOutputDevice = useCallback(async (deviceId: string) => {
    setAudioOutputDeviceId(deviceId);
    writeAudioOutputDeviceId(deviceId);
  }, []);

  const setStageExpanded = useCallback((open: boolean) => {
    setStageExpandedState(open);
  }, []);

  const toggleStageExpanded = useCallback(() => {
    setStageExpandedState((prev) => !prev);
  }, []);

  const buildProcessedAudio = useCallback(
    (
      rawStream: MediaStream | null,
      mode: NoiseSuppressionMode,
    ): { processedStream: MediaStream | null; processor: NoiseProcessorHandle | null } => {
      if (!rawStream) {
        return { processedStream: null, processor: null };
      }
      if (mode === 'strong') {
        const processor = createStrongNoiseProcessor(rawStream);
        return { processedStream: processor.outputStream, processor };
      }
      return { processedStream: rawStream, processor: null };
    },
    [],
  );

  const setAudioInputDevice = useCallback(
    async (deviceId: string) => {
      setAudioInputDeviceId(deviceId);
      writeAudioInputDeviceId(deviceId);
      const mesh = meshRef.current;
      if (!activeChannelIdRef.current || !mesh) return;

      const micResult = await acquireMicrophoneStream(noiseModeRef.current, deviceId);
      if (!micResult.stream) {
        setNotice(micResult.warning ?? 'Não foi possível selecionar este microfone.');
        return;
      }

      const { processedStream, processor } = buildProcessedAudio(
        micResult.stream,
        noiseModeRef.current,
      );
      await mesh.replaceLocalAudioStream(processedStream);
      const oldRaw = rawMicStreamRef.current;
      const oldProcessor = noiseProcessorRef.current;
      rawMicStreamRef.current = micResult.stream;
      noiseProcessorRef.current = processor;
      hasMicrophoneRef.current = true;
      oldProcessor?.dispose();
      stopMediaStream(oldRaw);
      if (micResult.warning) setNotice(micResult.warning);
    },
    [buildProcessedAudio],
  );

  const resetLocalSession = useCallback(() => {
    switchSeqRef.current += 1;
    noiseProcessorRef.current?.dispose();
    noiseProcessorRef.current = null;
    stopMediaStream(rawMicStreamRef.current);
    rawMicStreamRef.current = null;
    meshRef.current?.destroy();
    meshRef.current = null;
    hasMicrophoneRef.current = false;
    setSwitchingNoiseSuppression(false);
    setNoisePopoverOpen(false);
    setActiveChannelId(null);
    setActiveChannelName(null);
    setRoomState(null);
    setMuted(false);
    setDeafened(false);
    setScreenSharing(false);
    setStageExpandedState(false);
    setRemoteAudioStreams({});
    setLocalScreenStream(null);
    setRemoteScreenStream(null);
    setRemoteScreenOwnerId(null);
    setPeerStatuses({});
  }, []);

  const stopScreenShare = useCallback(async () => {
    const channelId = activeChannelIdRef.current;
    meshRef.current?.detachScreenStream();
    setLocalScreenStream(null);
    const wasSharing = screenSharingRef.current;
    setScreenSharing(false);

    if (channelId && wasSharing) {
      await socket.emitWithAck(VOICE_WS_EVENTS.SCREEN_STOP, { channelId });
    }
  }, [socket]);

  const joinChannel = useCallback(
    async (channelId: string, channelName?: string) => {
      if (!user) return;
      if (joiningChannelId) return;
      if (activeChannelIdRef.current === channelId) return;

      setError(null);
      setNotice(null);
      setJoiningChannelId(channelId);

      // Acquire microphone (CB07: fall back to muted listener if denied)
      const activeMode = noiseModeRef.current;
      const micResult = await acquireMicrophoneStream(activeMode, audioInputDeviceIdRef.current);
      void refreshAudioDevices();
      const initialMuted = micResult.fallbackMuted;

      try {
        const ack = await socket.emitWithAck<VoiceJoinAckData>(VOICE_WS_EVENTS.JOIN, {
          channelId,
          muted: initialMuted,
          deafened: false,
        });

        if (!ack.ok) {
          stopMediaStream(micResult.stream);
          setError(mapVoiceErrorMessage(ack.error.code, ack.error.message));
          return;
        }

        meshRef.current?.destroy();
        setRemoteAudioStreams({});
        setLocalScreenStream(null);
        setRemoteScreenStream(null);
        setRemoteScreenOwnerId(null);
        setPeerStatuses({});
        setScreenSharing(false);

        const mesh = new WebRtcMeshManager(user.id, ack.data.iceServers, {
          onSendOffer: (targetUserId, sdp, reason) => {
            void socket.emitWithAck(VOICE_WS_EVENTS.SIGNAL_OFFER, {
              channelId,
              targetUserId,
              sdp,
              reason,
            });
          },
          onSendAnswer: (targetUserId, sdp) => {
            void socket.emitWithAck(VOICE_WS_EVENTS.SIGNAL_ANSWER, {
              channelId,
              targetUserId,
              sdp,
            });
          },
          onSendIceCandidate: (targetUserId, candidate) => {
            void socket.emitWithAck(VOICE_WS_EVENTS.SIGNAL_ICE_CANDIDATE, {
              channelId,
              targetUserId,
              candidate,
            });
          },
          onRemoteAudioStream: (peerUserId, stream) => {
            setRemoteAudioStreams((prev) => {
              const next = { ...prev };
              if (stream) {
                next[peerUserId] = stream;
              } else {
                delete next[peerUserId];
              }
              return next;
            });
          },
          onRemoteScreenStream: (peerUserId, stream) => {
            if (stream) {
              setRemoteScreenOwnerId(peerUserId);
              setRemoteScreenStream(stream);
              setStageExpandedState(true);
            } else {
              setRemoteScreenOwnerId((current) => {
                if (current === peerUserId) {
                  setRemoteScreenStream(null);
                  return null;
                }
                return current;
              });
            }
          },
          onPeerStatusChange: (peerUserId, status) => {
            setPeerStatuses((prev) => ({ ...prev, [peerUserId]: status }));
          },
          onLocalSpeakingChange: (speaking) => {
            if (activeChannelIdRef.current !== channelId) return;
            void socket.emitWithAck(VOICE_WS_EVENTS.STATE_UPDATE, {
              channelId,
              speaking,
            });
            setRoomState((prev) =>
              prev && prev.channelId === channelId
                ? {
                    ...prev,
                    participants: prev.participants.map((p) =>
                      p.userId === user.id ? { ...p, speaking } : p,
                    ),
                  }
                : prev,
            );
          },
        });

        const { processedStream, processor } = buildProcessedAudio(
          micResult.stream,
          activeMode,
        );
        rawMicStreamRef.current = micResult.stream;
        noiseProcessorRef.current?.dispose();
        noiseProcessorRef.current = processor;
        hasMicrophoneRef.current = Boolean(micResult.stream);
        mesh.setLocalAudioStream(processedStream, initialMuted);
        meshRef.current = mesh;

        setActiveChannelId(channelId);
        setActiveChannelName(channelName ?? 'Sala de Voz');
        setRoomState(ack.data.room);
        setMuted(initialMuted);
        setDeafened(false);
        // Collapsed by default for audio-only calls; auto-expanded if a screen share is already active
        setStageExpandedState(Boolean(ack.data.room.activeScreenShareUserId));

        if (micResult.warning) {
          setNotice(micResult.warning);
        }

        setOccupancyByChannel((prev) => ({
          ...prev,
          [channelId]: {
            channelId,
            participants: ack.data.room.participants,
            activeScreenShareUserId: ack.data.room.activeScreenShareUserId,
          },
        }));

        for (const participant of ack.data.room.participants) {
          if (participant.userId !== user.id) {
            mesh.createPeer(participant.userId, true);
          }
        }
      } finally {
        setJoiningChannelId(null);
      }
    },
    [buildProcessedAudio, joiningChannelId, refreshAudioDevices, socket, user],
  );

  const setNoiseSuppressionMode = useCallback(
    async (nextMode: NoiseSuppressionMode) => {
      const prevMode = noiseModeRef.current;
      writeNoiseSuppressionMode(nextMode);
      setNoiseSuppressionModeState(nextMode);
      noiseModeRef.current = nextMode;

      const mesh = meshRef.current;
      if (!activeChannelIdRef.current || !mesh) {
        return;
      }

      const seq = ++switchSeqRef.current;
      setSwitchingNoiseSuppression(true);

      try {
        const currentRaw = rawMicStreamRef.current;
        const canReuseRaw =
          Boolean(currentRaw) && prevMode !== 'off' && nextMode !== 'off';

        if (canReuseRaw && currentRaw) {
          const { processedStream, processor } = buildProcessedAudio(
            currentRaw,
            nextMode,
          );
          await mesh.replaceLocalAudioStream(processedStream);
          if (switchSeqRef.current !== seq) {
            processor?.dispose();
            return;
          }
          noiseProcessorRef.current?.dispose();
          noiseProcessorRef.current = processor;
          return;
        }

        const micResult = await acquireMicrophoneStream(nextMode, audioInputDeviceIdRef.current);
        if (switchSeqRef.current !== seq) {
          stopMediaStream(micResult.stream);
          return;
        }

        if (!micResult.stream) {
          if (micResult.warning) {
            setNotice(micResult.warning);
          }
          return;
        }

        const { processedStream, processor } = buildProcessedAudio(
          micResult.stream,
          nextMode,
        );
        await mesh.replaceLocalAudioStream(processedStream);
        if (switchSeqRef.current !== seq) {
          processor?.dispose();
          stopMediaStream(micResult.stream);
          return;
        }

        const oldRaw = rawMicStreamRef.current;
        const oldProcessor = noiseProcessorRef.current;
        rawMicStreamRef.current = micResult.stream;
        noiseProcessorRef.current = processor;
        hasMicrophoneRef.current = true;
        oldProcessor?.dispose();
        stopMediaStream(oldRaw);
      } finally {
        if (switchSeqRef.current === seq) {
          setSwitchingNoiseSuppression(false);
        }
      }
    },
    [buildProcessedAudio],
  );

  const leaveChannel = useCallback(async () => {
    const channelId = activeChannelIdRef.current;
    resetLocalSession();
    setNotice(null);
    if (channelId) {
      await socket.emitWithAck(VOICE_WS_EVENTS.LEAVE, { channelId });
    }
  }, [resetLocalSession, socket]);

  const toggleMute = useCallback(() => {
    const channelId = activeChannelIdRef.current;
    if (!channelId) return;

    if (!hasMicrophoneRef.current && mutedRef.current) {
      setNotice('Nenhum microfone disponível para ativar.');
      return;
    }

    const nextMuted = !mutedRef.current;
    const nextDeafened = nextMuted ? deafenedRef.current : false;

    setMuted(nextMuted);
    setDeafened(nextDeafened);
    meshRef.current?.setMuted(nextMuted);

    void socket.emitWithAck(VOICE_WS_EVENTS.STATE_UPDATE, {
      channelId,
      muted: nextMuted,
      deafened: nextDeafened,
    });
  }, [socket]);

  const toggleDeafen = useCallback(() => {
    const channelId = activeChannelIdRef.current;
    if (!channelId) return;

    const nextDeafened = !deafenedRef.current;
    const nextMuted = nextDeafened ? true : !hasMicrophoneRef.current;

    setDeafened(nextDeafened);
    setMuted(nextMuted);
    meshRef.current?.setMuted(nextMuted);

    void socket.emitWithAck(VOICE_WS_EVENTS.STATE_UPDATE, {
      channelId,
      muted: nextMuted,
      deafened: nextDeafened,
    });
  }, [socket]);

  const startScreenShare = useCallback(async () => {
    const channelId = activeChannelIdRef.current;
    if (!channelId || !user || !meshRef.current) {
      return;
    }

    setError(null);

    if (
      roomState?.activeScreenShareUserId &&
      roomState.activeScreenShareUserId !== user.id
    ) {
      setError('Outro participante já está compartilhando a tela nesta sala.');
      return;
    }

    // Call getDisplayMedia FIRST inside user-gesture before locking server
    let displayStream: MediaStream | null;
    try {
      displayStream = await captureDisplayStream();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Não foi possível iniciar o compartilhamento de tela.',
      );
      return;
    }

    if (!displayStream) {
      return;
    }

    const ack = await socket.emitWithAck(VOICE_WS_EVENTS.SCREEN_START, { channelId });
    if (!ack.ok) {
      stopMediaStream(displayStream);
      setError(mapVoiceErrorMessage(ack.error.code, ack.error.message));
      return;
    }

    setLocalScreenStream(displayStream);
    setScreenSharing(true);
    setStageExpandedState(true);
    meshRef.current.attachScreenStream(displayStream, () => {
      void stopScreenShare();
    });
  }, [roomState, socket, stopScreenShare, user]);

  useEffect(() => {
    void refreshAudioDevices();
    const mediaDevices = navigator.mediaDevices;
    if (!mediaDevices || typeof mediaDevices.addEventListener !== 'function') return;
    const handleDeviceChange = () => void refreshAudioDevices();
    mediaDevices.addEventListener('devicechange', handleDeviceChange);
    return () => mediaDevices.removeEventListener('devicechange', handleDeviceChange);
  }, [refreshAudioDevices]);

  useEffect(() => {
    if (!user) {
      resetLocalSession();
      return;
    }

    const unsubscribers = [
      socket.on<VoiceChannelOccupancyEvent>(
        VOICE_WS_EVENTS.CHANNEL_OCCUPANCY,
        (event) => {
          setOccupancyByChannel((prev) => ({
            ...prev,
            [event.channelId]: {
              channelId: event.channelId,
              participants: event.participants,
              activeScreenShareUserId: event.activeScreenShareUserId,
            },
          }));
          if (activeChannelIdRef.current === event.channelId) {
            setRoomState((prev) =>
              prev
                ? {
                    ...prev,
                    participants: event.participants,
                    activeScreenShareUserId: event.activeScreenShareUserId,
                  }
                : prev,
            );
          }
        },
      ),
      socket.on<VoicePeerJoinedEvent>(VOICE_WS_EVENTS.PEER_JOINED, (event) => {
        if (activeChannelIdRef.current !== event.channelId) return;
        setRoomState((prev) => {
          if (!prev) return prev;
          const exists = prev.participants.some(
            (p) => p.userId === event.participant.userId,
          );
          return {
            ...prev,
            participants: exists
              ? prev.participants.map((p) =>
                  p.userId === event.participant.userId ? event.participant : p,
                )
              : [...prev.participants, event.participant],
          };
        });
        if (event.participant.userId !== user.id) {
          meshRef.current?.createPeer(event.participant.userId, false);
        }
      }),
      socket.on<VoicePeerLeftEvent>(VOICE_WS_EVENTS.PEER_LEFT, (event) => {
        if (activeChannelIdRef.current !== event.channelId) return;
        meshRef.current?.removePeer(event.userId);
        setPeerStatuses((prev) => {
          const next = { ...prev };
          delete next[event.userId];
          return next;
        });
        setRoomState((prev) =>
          prev
            ? {
                ...prev,
                participants: prev.participants.filter((p) => p.userId !== event.userId),
                activeScreenShareUserId:
                  prev.activeScreenShareUserId === event.userId
                    ? null
                    : prev.activeScreenShareUserId,
              }
            : prev,
        );
      }),
      socket.on<VoicePeerStateEvent>(VOICE_WS_EVENTS.PEER_STATE, (event) => {
        if (activeChannelIdRef.current !== event.channelId) return;
        setRoomState((prev) =>
          prev
            ? {
                ...prev,
                participants: prev.participants.map((p) =>
                  p.userId === event.userId
                    ? {
                        ...p,
                        muted: event.muted,
                        deafened: event.deafened,
                        speaking: event.speaking,
                      }
                    : p,
                ),
              }
            : prev,
        );
      }),
      socket.on<VoiceScreenStartedEvent>(VOICE_WS_EVENTS.SCREEN_STARTED, (event) => {
        if (activeChannelIdRef.current !== event.channelId) return;
        setStageExpandedState(true);
        setRoomState((prev) =>
          prev
            ? {
                ...prev,
                activeScreenShareUserId: event.userId,
                participants: prev.participants.map((p) => ({
                  ...p,
                  screenSharing: p.userId === event.userId,
                })),
              }
            : prev,
        );
      }),
      socket.on<VoiceScreenStoppedEvent>(VOICE_WS_EVENTS.SCREEN_STOPPED, (event) => {
        if (activeChannelIdRef.current !== event.channelId) return;
        setRoomState((prev) =>
          prev
            ? {
                ...prev,
                activeScreenShareUserId:
                  prev.activeScreenShareUserId === event.userId
                    ? null
                    : prev.activeScreenShareUserId,
                participants: prev.participants.map((p) =>
                  p.userId === event.userId ? { ...p, screenSharing: false } : p,
                ),
              }
            : prev,
        );
        if (event.userId !== user.id) {
          setRemoteScreenStream(null);
          setRemoteScreenOwnerId(null);
          setNotice('O compartilhamento de tela foi encerrado.');
        }
      }),
      socket.on<VoiceSessionReplacedEvent>(VOICE_WS_EVENTS.SESSION_REPLACED, () => {
        resetLocalSession();
        setNotice('Sua chamada foi movida para outra aba ou sala.');
      }),
      socket.on<VoiceSignalOfferEvent>(VOICE_WS_EVENTS.SIGNAL_OFFER, (event) => {
        if (activeChannelIdRef.current !== event.channelId) return;
        void meshRef.current?.handleOffer(event.fromUserId, event.sdp);
      }),
      socket.on<VoiceSignalAnswerEvent>(VOICE_WS_EVENTS.SIGNAL_ANSWER, (event) => {
        if (activeChannelIdRef.current !== event.channelId) return;
        void meshRef.current?.handleAnswer(event.fromUserId, event.sdp);
      }),
      socket.on<VoiceSignalIceCandidateEvent>(
        VOICE_WS_EVENTS.SIGNAL_ICE_CANDIDATE,
        (event) => {
          if (activeChannelIdRef.current !== event.channelId) return;
          void meshRef.current?.handleIceCandidate(event.fromUserId, event.candidate);
        },
      ),
    ];

    return () => {
      for (const unsub of unsubscribers) {
        unsub();
      }
    };
  }, [resetLocalSession, socket, user]);

  useEffect(() => {
    if (!activeChannelId) {
      return;
    }

    const interval = setInterval(() => {
      void socket.emitWithAck(VOICE_WS_EVENTS.HEARTBEAT, {
        channelId: activeChannelId,
      });
    }, HEARTBEAT_INTERVAL_MS);

    return () => {
      clearInterval(interval);
    };
  }, [activeChannelId, socket]);

  useEffect(() => {
    return () => {
      switchSeqRef.current += 1;
      noiseProcessorRef.current?.dispose();
      noiseProcessorRef.current = null;
      stopMediaStream(rawMicStreamRef.current);
      rawMicStreamRef.current = null;
      meshRef.current?.destroy();
      meshRef.current = null;
    };
  }, []);

  const clearError = useCallback(() => setError(null), []);
  const clearNotice = useCallback(() => setNotice(null), []);

  const bridgeValue = useMemo<VoiceBridgeValue>(
    () => ({
      enabled: true,
      activeChannelId,
      activeChannelName,
      roomState,
      occupancyByChannel,
      joiningChannelId,
      muted,
      deafened,
      screenSharing,
      audioInputDeviceId,
      audioOutputDeviceId,
      audioInputDevices,
      audioOutputDevices,
      setAudioInputDevice,
      setAudioOutputDevice,
      remoteAudioVolumes,
      setRemoteAudioVolume,
      stageExpanded,
      noiseSuppressionMode,
      switchingNoiseSuppression,
      error,
      joinChannel,
      leaveChannel,
      toggleMute,
      toggleDeafen,
      startScreenShare,
      stopScreenShare,
      toggleStageExpanded,
      setStageExpanded,
      setNoiseSuppressionMode,
      clearError,
    }),
    [
      activeChannelId,
      activeChannelName,
      roomState,
      occupancyByChannel,
      joiningChannelId,
      muted,
      deafened,
      screenSharing,
      audioInputDeviceId,
      audioOutputDeviceId,
      audioInputDevices,
      audioOutputDevices,
      setAudioInputDevice,
      setAudioOutputDevice,
      remoteAudioVolumes,
      setRemoteAudioVolume,
      stageExpanded,
      noiseSuppressionMode,
      switchingNoiseSuppression,
      error,
      joinChannel,
      leaveChannel,
      toggleMute,
      toggleDeafen,
      startScreenShare,
      stopScreenShare,
      toggleStageExpanded,
      setStageExpanded,
      setNoiseSuppressionMode,
      clearError,
    ],
  );

  const internalValue = useMemo<VoiceInternalValue>(
    () => ({
      remoteAudioStreams,
      localScreenStream,
      remoteScreenStream,
      remoteScreenOwnerId,
      peerStatuses,
      notice,
      clearNotice,
      noisePopoverOpen,
      setNoisePopoverOpen,
      remoteAudioVolumes,
      setRemoteAudioVolume,
    }),
    [
      remoteAudioStreams,
      localScreenStream,
      remoteScreenStream,
      remoteScreenOwnerId,
      peerStatuses,
      notice,
      clearNotice,
      noisePopoverOpen,
      remoteAudioVolumes,
      setRemoteAudioVolume,
    ],
  );

  return (
    <VoiceBridgeContext.Provider value={bridgeValue}>
      <VoiceInternalContext.Provider value={internalValue}>
        {children}
      </VoiceInternalContext.Provider>
    </VoiceBridgeContext.Provider>
  );
}
