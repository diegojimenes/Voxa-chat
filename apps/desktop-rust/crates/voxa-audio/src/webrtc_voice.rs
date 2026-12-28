//! Pure-Rust P2P WebRTC voice mesh using `webrtc` (0.21) and G.711 µ-law (`audio/PCMU`).
//!
//! Zero C/C++/CMake dependencies: works natively on Windows MSVC and Linux.
//! Interoperates directly with Chromium/Firefox/Safari WebRTC peers (`audio/PCMU` PT 0, 8000 Hz mono).

use std::collections::{HashMap, HashSet};
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};

use bytes::Bytes;
use rtc::media::Sample;
use rtc::media_stream::MediaStreamTrack;
use rtc::peer_connection::configuration::media_engine::MIME_TYPE_PCMU;
use rtc::rtp_transceiver::rtp_sender::{
    RTCRtpCodec, RTCRtpCodecParameters, RTCRtpCodingParameters, RTCRtpEncodingParameters,
    RtpCodecKind,
};
use tokio::sync::{mpsc, watch, Mutex};
use tokio::task::JoinHandle;
use tracing::{debug, warn};
use voxa_domain::errors::{DomainError, DomainResult};
use voxa_domain::models::{
    IceServerDto, RtcIceCandidateDto, RtcSessionDescriptionDto, RtcSessionDescriptionType,
    VoiceSignalReason,
};
use voxa_domain::ports::{OutgoingVoiceSignal, VoiceSignalSender};
use webrtc::media_stream::track_local::static_sample::TrackLocalStaticSample;
use webrtc::media_stream::track_local::TrackLocal;
use webrtc::media_stream::track_remote::{TrackRemote, TrackRemoteEvent};
use webrtc::peer_connection::{
    register_default_interceptors, MediaEngine, PeerConnection, PeerConnectionBuilder,
    PeerConnectionEventHandler, RTCConfigurationBuilder, RTCIceCandidateInit, RTCIceServer,
    RTCPeerConnectionIceEvent, RTCSdpType, RTCSessionDescription, RTCSignalingState, Registry,
};

/// PCMU sample rate (8 kHz mono).
pub const VOICE_SAMPLE_RATE_HZ: u32 = 8_000;
/// 20 ms frame at 8 kHz = 160 samples.
pub const VOICE_FRAME_SAMPLES: usize = 160;
const PCMU_PAYLOAD_TYPE: u8 = 0;
const MULAW_SILENCE: u8 = 0xFF;
const FALLBACK_STUN_URL: &str = "stun:stun.l.google.com:19302";

/// Callback invoked whenever decoded remote PCM (`8000 Hz` mono `f32`) arrives from a peer.
pub type RemoteAudioCallback = Arc<dyn Fn(String, Vec<f32>) + Send + Sync>;

/// Polite peer rule identical to the web client (`webrtc-mesh.manager.ts`).
///
/// The impolite peer (`local_user_id > remote_user_id`) initiates offers to avoid glare.
pub fn is_polite_peer(local_user_id: &str, remote_user_id: &str) -> bool {
    local_user_id < remote_user_id
}

/// Encodes a single normalized `f32` PCM sample (`-1.0..=1.0`) into ITU-T G.711 µ-law (`u8`).
pub fn encode_mulaw_sample(sample: f32) -> u8 {
    const BIAS: u16 = 0x84;
    const CLIP: u16 = 32_635;

    let clamped = if sample.is_finite() {
        sample.clamp(-1.0, 1.0)
    } else {
        0.0
    };
    let pcm = (clamped * 32_767.0) as i16;
    let sign: u8 = if pcm < 0 { 0x80 } else { 0x00 };
    let mag = pcm.unsigned_abs().min(CLIP).saturating_add(BIAS);

    let mut exp: u8 = 7;
    let mut mask: u16 = 0x4000;
    while exp > 0 && (mag & mask) == 0 {
        exp -= 1;
        mask >>= 1;
    }
    let mantissa = ((mag >> (exp + 3)) & 0x0F) as u8;
    !(sign | (exp << 4) | mantissa)
}

/// Decodes a single ITU-T G.711 µ-law byte into normalized `f32` PCM (`-1.0..=1.0`).
pub fn decode_mulaw_sample(byte: u8) -> f32 {
    const BIAS: i32 = 0x84;

    let u = !byte;
    let sign = u & 0x80;
    let exp = u32::from((u >> 4) & 0x07);
    let mantissa = i32::from(u & 0x0F);

    let mag = (((mantissa << 3) + BIAS) << exp) - BIAS;
    let pcm = if sign != 0 { -mag } else { mag };
    (pcm as f32 / 32_768.0).clamp(-1.0, 1.0)
}

/// Encodes a slice of `f32` samples into µ-law bytes.
pub fn encode_mulaw_frame(samples: &[f32]) -> Vec<u8> {
    samples.iter().map(|&s| encode_mulaw_sample(s)).collect()
}

/// Decodes a slice of µ-law bytes into `f32` samples.
pub fn decode_mulaw_frame(bytes: &[u8]) -> Vec<f32> {
    bytes.iter().map(|&b| decode_mulaw_sample(b)).collect()
}

/// Stateful linear resampler converting mono audio from `input_rate` to `8000 Hz`.
#[derive(Debug, Clone)]
pub struct LinearResampler {
    ratio: f64,
    phase: f64,
    prev_sample: f32,
    has_prev: bool,
}

impl LinearResampler {
    pub fn new(input_rate_hz: f32, output_rate_hz: f32) -> Self {
        let in_rate = if input_rate_hz.is_finite() && input_rate_hz > 0.0 {
            f64::from(input_rate_hz)
        } else {
            48_000.0
        };
        let out_rate = if output_rate_hz.is_finite() && output_rate_hz > 0.0 {
            f64::from(output_rate_hz)
        } else {
            f64::from(VOICE_SAMPLE_RATE_HZ)
        };
        Self {
            ratio: in_rate / out_rate,
            phase: 0.0,
            prev_sample: 0.0,
            has_prev: false,
        }
    }

    pub fn resample(&mut self, input: &[f32]) -> Vec<f32> {
        if input.is_empty() {
            return Vec::new();
        }
        if (self.ratio - 1.0).abs() < 1e-6 {
            self.prev_sample = *input.last().unwrap_or(&0.0);
            self.has_prev = true;
            return input.to_vec();
        }

        let estimated = ((input.len() as f64) / self.ratio).ceil() as usize + 2;
        let mut out = Vec::with_capacity(estimated);

        let mut pos = self.phase;
        let len = input.len() as f64;
        while pos < len {
            let idx = pos.floor() as isize;
            let frac = (pos - idx as f64) as f32;
            let s0 = if idx < 0 {
                if self.has_prev {
                    self.prev_sample
                } else {
                    input[0]
                }
            } else {
                input[idx as usize]
            };
            let s1 = if (idx + 1) < input.len() as isize {
                input[(idx + 1) as usize]
            } else {
                s0
            };
            out.push(s0 + (s1 - s0) * frac);
            pos += self.ratio;
        }

        self.phase = pos - len;
        self.prev_sample = *input.last().unwrap_or(&0.0);
        self.has_prev = true;
        out
    }
}

fn pcmu_rtp_codec() -> RTCRtpCodec {
    RTCRtpCodec {
        mime_type: MIME_TYPE_PCMU.to_owned(),
        clock_rate: VOICE_SAMPLE_RATE_HZ,
        channels: 1,
        sdp_fmtp_line: String::new(),
        rtcp_feedback: vec![],
    }
}

fn pcmu_codec_parameters() -> RTCRtpCodecParameters {
    RTCRtpCodecParameters {
        rtp_codec: pcmu_rtp_codec(),
        payload_type: PCMU_PAYLOAD_TYPE,
    }
}

struct VoicePeerHandler {
    channel_id: String,
    remote_user_id: String,
    on_signal: VoiceSignalSender,
    on_remote_audio: RemoteAudioCallback,
    signaling_state: Arc<std::sync::Mutex<RTCSignalingState>>,
}

#[async_trait::async_trait]
impl PeerConnectionEventHandler for VoicePeerHandler {
    async fn on_ice_candidate(&self, event: RTCPeerConnectionIceEvent) {
        let Ok(init) = event.candidate.to_json() else {
            return;
        };
        if init.candidate.is_empty() {
            return;
        }
        (self.on_signal)(OutgoingVoiceSignal::IceCandidate {
            channel_id: self.channel_id.clone(),
            target_user_id: self.remote_user_id.clone(),
            candidate: RtcIceCandidateDto {
                candidate: Some(init.candidate),
                sdp_mid: init.sdp_mid,
                sdp_m_line_index: init.sdp_mline_index,
                username_fragment: init.username_fragment,
            },
        });
    }

    async fn on_signaling_state_change(&self, state: RTCSignalingState) {
        if let Ok(mut guard) = self.signaling_state.lock() {
            *guard = state;
        }
    }

    async fn on_track(&self, track: Arc<dyn TrackRemote>) {
        if track.kind().await != RtpCodecKind::Audio {
            return;
        }
        let peer_id = self.remote_user_id.clone();
        let audio_cb = Arc::clone(&self.on_remote_audio);
        debug!(peer = %peer_id, "Remote voice audio track attached");

        tokio::spawn(async move {
            while let Some(event) = track.poll().await {
                match event {
                    TrackRemoteEvent::OnRtpPacket(rtp) => {
                        if !rtp.payload.is_empty() {
                            let pcm = decode_mulaw_frame(&rtp.payload);
                            audio_cb(peer_id.clone(), pcm);
                        }
                    }
                    TrackRemoteEvent::OnEnded | TrackRemoteEvent::OnError => break,
                    _ => {}
                }
            }
        });
    }
}

struct PeerSession {
    pc: Arc<dyn PeerConnection>,
    local_track: Arc<TrackLocalStaticSample>,
    ssrc: u32,
    signaling_state: Arc<std::sync::Mutex<RTCSignalingState>>,
    is_polite: bool,
    making_offer: bool,
    remote_description_set: bool,
    pending_ice_candidates: Vec<RTCIceCandidateInit>,
}

/// Manages all P2P `PeerConnection`s for a single active voice room.
pub struct WebRtcVoiceMesh {
    channel_id: String,
    local_user_id: String,
    ice_servers: Vec<RTCIceServer>,
    on_signal: VoiceSignalSender,
    on_remote_audio: RemoteAudioCallback,
    next_ssrc: AtomicU32,
    peers: Arc<Mutex<HashMap<String, PeerSession>>>,
    tx_shutdown: watch::Sender<bool>,
    tx_task: JoinHandle<()>,
}

impl WebRtcVoiceMesh {
    /// Creates a new WebRTC voice mesh and returns `(mesh, mic_frame_tx)`.
    ///
    /// Send mono `8000 Hz` `f32` audio frames into `mic_frame_tx` to transmit them to all peers.
    pub fn new(
        channel_id: String,
        local_user_id: String,
        ice_servers: Vec<IceServerDto>,
        muted: Arc<AtomicBool>,
        on_signal: VoiceSignalSender,
        on_remote_audio: RemoteAudioCallback,
    ) -> DomainResult<(Self, mpsc::Sender<Vec<f32>>)> {
        let rtc_ice_servers = convert_ice_servers(ice_servers);
        let peers: Arc<Mutex<HashMap<String, PeerSession>>> = Arc::new(Mutex::new(HashMap::new()));

        let (mic_tx, mut mic_rx) = mpsc::channel::<Vec<f32>>(64);
        let (tx_shutdown, mut tx_shutdown_rx) = watch::channel(false);

        let peers_for_tx = Arc::clone(&peers);
        let tx_task = tokio::spawn(async move {
            let mut accum: Vec<f32> = Vec::with_capacity(VOICE_FRAME_SAMPLES * 2);
            let mut ticker = tokio::time::interval(Duration::from_millis(20));
            ticker.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);

            loop {
                tokio::select! {
                    changed = tx_shutdown_rx.changed() => {
                        if changed.is_err() || *tx_shutdown_rx.borrow() {
                            break;
                        }
                    }
                    maybe_samples = mic_rx.recv() => {
                        match maybe_samples {
                            Some(samples) => {
                                accum.extend_from_slice(&samples);
                                // Keep buffer bounded to ~100ms max to avoid stale audio buildup.
                                if accum.len() > VOICE_FRAME_SAMPLES * 5 {
                                    let drain_count = accum.len() - VOICE_FRAME_SAMPLES * 2;
                                    accum.drain(..drain_count);
                                }
                                while accum.len() >= VOICE_FRAME_SAMPLES {
                                    let frame: Vec<f32> = accum.drain(..VOICE_FRAME_SAMPLES).collect();
                                    let encoded = if muted.load(Ordering::Relaxed) {
                                        vec![MULAW_SILENCE; VOICE_FRAME_SAMPLES]
                                    } else {
                                        encode_mulaw_frame(&frame)
                                    };
                                    let now = Instant::now();
                                    let sample = Sample {
                                        data: Bytes::from(encoded),
                                        timestamp: now,
                                        duration: Duration::from_millis(20),
                                        ..Sample::new(now)
                                    };
                                    broadcast_sample_to_peers(&peers_for_tx, &sample).await;
                                }
                            }
                            None => break,
                        }
                    }
                    _ = ticker.tick() => {
                        // When muted or no mic hardware is present, send comfort silence keepalive.
                        if muted.load(Ordering::Relaxed) && accum.is_empty() {
                            let now = Instant::now();
                            let sample = Sample {
                                data: Bytes::from(vec![MULAW_SILENCE; VOICE_FRAME_SAMPLES]),
                                timestamp: now,
                                duration: Duration::from_millis(20),
                                ..Sample::new(now)
                            };
                            broadcast_sample_to_peers(&peers_for_tx, &sample).await;
                        }
                    }
                }
            }
        });

        let mesh = Self {
            channel_id,
            local_user_id,
            ice_servers: rtc_ice_servers,
            on_signal,
            on_remote_audio,
            next_ssrc: AtomicU32::new(0x564F_5801),
            peers,
            tx_shutdown,
            tx_task,
        };

        Ok((mesh, mic_tx))
    }

    /// Synchronizes active peer connections against the current remote participant IDs.
    pub async fn sync_peers(&self, peer_user_ids: Vec<String>) -> DomainResult<()> {
        let desired: HashSet<String> = peer_user_ids
            .into_iter()
            .filter(|id| !id.is_empty() && id != &self.local_user_id)
            .collect();

        // 1. Remove peers that left the room.
        let removed_pcs: Vec<Arc<dyn PeerConnection>> = {
            let mut peers = self.peers.lock().await;
            let to_remove: Vec<String> = peers
                .keys()
                .filter(|id| !desired.contains(*id))
                .cloned()
                .collect();
            let mut pcs = Vec::new();
            for id in to_remove {
                if let Some(session) = peers.remove(&id) {
                    pcs.push(session.pc);
                }
            }
            pcs
        };
        for pc in removed_pcs {
            let _ = pc.close().await;
        }

        // 2. Create missing peers and initiate offers from the impolite side.
        for remote_id in desired {
            let created = self.ensure_peer(&remote_id).await?;
            if created && !is_polite_peer(&self.local_user_id, &remote_id) {
                self.send_offer(&remote_id, VoiceSignalReason::Initial)
                    .await?;
            }
        }

        Ok(())
    }

    /// Handles an incoming WebRTC offer from a remote peer and emits an answer.
    pub async fn handle_offer(
        &self,
        from_user_id: String,
        sdp: RtcSessionDescriptionDto,
    ) -> DomainResult<()> {
        if from_user_id == self.local_user_id {
            return Ok(());
        }
        let _ = self.ensure_peer(&from_user_id).await?;

        let remote_desc = dto_to_rtc_sdp(&sdp)?;

        let (pc, pending) = {
            let mut peers = self.peers.lock().await;
            let Some(session) = peers.get_mut(&from_user_id) else {
                return Ok(());
            };
            let current_sig_state = session
                .signaling_state
                .lock()
                .map(|g| *g)
                .unwrap_or(RTCSignalingState::Stable);
            let offer_collision =
                session.making_offer || current_sig_state != RTCSignalingState::Stable;
            if offer_collision && !session.is_polite {
                debug!(
                    remote_user = %from_user_id,
                    "Ignoring colliding offer as impolite peer"
                );
                return Ok(());
            }
            (
                Arc::clone(&session.pc),
                std::mem::take(&mut session.pending_ice_candidates),
            )
        };

        pc.set_remote_description(remote_desc)
            .await
            .map_err(|err| DomainError::Audio(format!("set_remote_description(offer): {err}")))?;

        {
            let mut peers = self.peers.lock().await;
            if let Some(session) = peers.get_mut(&from_user_id) {
                session.remote_description_set = true;
            }
        }

        for candidate in pending {
            if let Err(err) = pc.add_ice_candidate(candidate).await {
                debug!("Failed to apply queued ICE candidate: {err}");
            }
        }

        let answer = pc
            .create_answer(None)
            .await
            .map_err(|err| DomainError::Audio(format!("create_answer failed: {err}")))?;
        pc.set_local_description(answer.clone())
            .await
            .map_err(|err| DomainError::Audio(format!("set_local_description(answer): {err}")))?;

        let answer_dto = rtc_sdp_to_dto(&answer);
        (self.on_signal)(OutgoingVoiceSignal::Answer {
            channel_id: self.channel_id.clone(),
            target_user_id: from_user_id,
            sdp: answer_dto,
        });

        Ok(())
    }

    /// Handles an incoming WebRTC answer from a remote peer.
    pub async fn handle_answer(
        &self,
        from_user_id: String,
        sdp: RtcSessionDescriptionDto,
    ) -> DomainResult<()> {
        let remote_desc = dto_to_rtc_sdp(&sdp)?;

        let (pc, pending) = {
            let mut peers = self.peers.lock().await;
            let Some(session) = peers.get_mut(&from_user_id) else {
                return Ok(());
            };
            (
                Arc::clone(&session.pc),
                std::mem::take(&mut session.pending_ice_candidates),
            )
        };

        pc.set_remote_description(remote_desc)
            .await
            .map_err(|err| DomainError::Audio(format!("set_remote_description(answer): {err}")))?;

        {
            let mut peers = self.peers.lock().await;
            if let Some(session) = peers.get_mut(&from_user_id) {
                session.remote_description_set = true;
            }
        }

        for candidate in pending {
            if let Err(err) = pc.add_ice_candidate(candidate).await {
                debug!("Failed to apply queued ICE candidate: {err}");
            }
        }

        Ok(())
    }

    /// Handles an incoming ICE candidate from a remote peer, queueing it if remote SDP is not yet set.
    pub async fn handle_ice_candidate(
        &self,
        from_user_id: String,
        candidate: RtcIceCandidateDto,
    ) -> DomainResult<()> {
        let Some(cand_str) = candidate.candidate else {
            return Ok(());
        };
        if cand_str.is_empty() {
            return Ok(());
        }

        let init = RTCIceCandidateInit {
            candidate: cand_str,
            sdp_mid: candidate.sdp_mid,
            sdp_mline_index: candidate.sdp_m_line_index,
            username_fragment: candidate.username_fragment,
            url: None,
        };

        let pc_ready = {
            let mut peers = self.peers.lock().await;
            let Some(session) = peers.get_mut(&from_user_id) else {
                return Ok(());
            };
            if session.remote_description_set {
                Some(Arc::clone(&session.pc))
            } else {
                session.pending_ice_candidates.push(init);
                return Ok(());
            }
        };

        if let Some(pc) = pc_ready {
            if let Err(err) = pc.add_ice_candidate(init).await {
                debug!("Failed to add ICE candidate from {from_user_id}: {err}");
            }
        }

        Ok(())
    }

    /// Closes all peer connections and stops the microphone TX loop.
    pub async fn shutdown(self) {
        let _ = self.tx_shutdown.send(true);
        self.tx_task.abort();

        let pcs: Vec<Arc<dyn PeerConnection>> = {
            let mut peers = self.peers.lock().await;
            peers.drain().map(|(_, s)| s.pc).collect()
        };
        for pc in pcs {
            let _ = pc.close().await;
        }
    }

    /// Ensures a peer exists; returns `true` if newly created.
    async fn ensure_peer(&self, remote_user_id: &str) -> DomainResult<bool> {
        {
            let peers = self.peers.lock().await;
            if peers.contains_key(remote_user_id) {
                return Ok(false);
            }
        }

        // Register exclusively PCMU (PT 0, 8000 Hz, 1 ch) so browsers and Rust peers
        // always negotiate G.711 µ-law rather than Opus.
        let mut media_engine = MediaEngine::default();
        media_engine
            .register_codec(pcmu_codec_parameters(), RtpCodecKind::Audio)
            .map_err(|err| DomainError::Audio(format!("Failed to register PCMU codec: {err}")))?;

        let registry =
            register_default_interceptors(Registry::new(), &mut media_engine).map_err(|err| {
                DomainError::Audio(format!("Failed to register WebRTC interceptors: {err}"))
            })?;

        let config = RTCConfigurationBuilder::new()
            .with_ice_servers(self.ice_servers.clone())
            .build();

        let signaling_state = Arc::new(std::sync::Mutex::new(RTCSignalingState::Stable));
        let handler = Arc::new(VoicePeerHandler {
            channel_id: self.channel_id.clone(),
            remote_user_id: remote_user_id.to_string(),
            on_signal: Arc::clone(&self.on_signal),
            on_remote_audio: Arc::clone(&self.on_remote_audio),
            signaling_state: Arc::clone(&signaling_state),
        });

        let pc: Arc<dyn PeerConnection> = Arc::new(
            PeerConnectionBuilder::new()
                .with_configuration(config)
                .with_media_engine(media_engine)
                .with_interceptor_registry(registry)
                .with_handler(handler)
                .with_udp_addrs(vec!["0.0.0.0:0"])
                .build()
                .await
                .map_err(|err| {
                    DomainError::Audio(format!("PeerConnectionBuilder::build failed: {err}"))
                })?,
        );

        let ssrc = self.next_ssrc.fetch_add(1, Ordering::Relaxed);
        let media_track = MediaStreamTrack::new(
            "voxa-stream".to_owned(),
            format!("voxa-audio-{remote_user_id}"),
            "voxa-audio".to_owned(),
            RtpCodecKind::Audio,
            vec![RTCRtpEncodingParameters {
                rtp_coding_parameters: RTCRtpCodingParameters {
                    ssrc: Some(ssrc),
                    ..Default::default()
                },
                codec: pcmu_rtp_codec(),
                ..Default::default()
            }],
        );
        let local_track = Arc::new(
            TrackLocalStaticSample::new(Instant::now(), media_track).map_err(|err| {
                DomainError::Audio(format!("TrackLocalStaticSample::new failed: {err}"))
            })?,
        );

        let _sender = pc
            .add_track(Arc::clone(&local_track) as Arc<dyn TrackLocal>)
            .await
            .map_err(|err| DomainError::Audio(format!("add_track failed: {err}")))?;

        let session = PeerSession {
            pc,
            local_track,
            ssrc,
            signaling_state,
            is_polite: is_polite_peer(&self.local_user_id, remote_user_id),
            making_offer: false,
            remote_description_set: false,
            pending_ice_candidates: Vec::new(),
        };

        let mut peers = self.peers.lock().await;
        if peers.contains_key(remote_user_id) {
            return Ok(false);
        }
        peers.insert(remote_user_id.to_string(), session);
        Ok(true)
    }

    async fn send_offer(
        &self,
        remote_user_id: &str,
        reason: VoiceSignalReason,
    ) -> DomainResult<()> {
        let pc = {
            let mut peers = self.peers.lock().await;
            let Some(session) = peers.get_mut(remote_user_id) else {
                return Ok(());
            };
            session.making_offer = true;
            Arc::clone(&session.pc)
        };

        let result = async {
            let offer = pc
                .create_offer(None)
                .await
                .map_err(|err| DomainError::Audio(format!("create_offer failed: {err}")))?;
            pc.set_local_description(offer.clone())
                .await
                .map_err(|err| {
                    DomainError::Audio(format!("set_local_description(offer): {err}"))
                })?;
            Ok::<RTCSessionDescription, DomainError>(offer)
        }
        .await;

        {
            let mut peers = self.peers.lock().await;
            if let Some(session) = peers.get_mut(remote_user_id) {
                session.making_offer = false;
            }
        }

        let offer = result?;
        let offer_dto = rtc_sdp_to_dto(&offer);
        (self.on_signal)(OutgoingVoiceSignal::Offer {
            channel_id: self.channel_id.clone(),
            target_user_id: remote_user_id.to_string(),
            sdp: offer_dto,
            reason,
        });

        Ok(())
    }
}

async fn broadcast_sample_to_peers(
    peers: &Arc<Mutex<HashMap<String, PeerSession>>>,
    sample: &Sample,
) {
    let targets: Vec<(Arc<TrackLocalStaticSample>, u32)> = {
        let guard = peers.lock().await;
        guard
            .values()
            .map(|s| (Arc::clone(&s.local_track), s.ssrc))
            .collect()
    };
    for (track, ssrc) in targets {
        let _ = track
            .write_sample(ssrc, PCMU_PAYLOAD_TYPE, sample, &[])
            .await;
    }
}

fn convert_ice_servers(servers: Vec<IceServerDto>) -> Vec<RTCIceServer> {
    let mut converted: Vec<RTCIceServer> = servers
        .into_iter()
        .map(|s| RTCIceServer {
            urls: s.urls.as_vec(),
            username: s.username.unwrap_or_default(),
            credential: s.credential.unwrap_or_default(),
        })
        .filter(|s| !s.urls.is_empty())
        .collect();

    if converted.is_empty() {
        converted.push(RTCIceServer {
            urls: vec![FALLBACK_STUN_URL.to_string()],
            ..Default::default()
        });
    }
    converted
}

fn dto_to_rtc_sdp(dto: &RtcSessionDescriptionDto) -> DomainResult<RTCSessionDescription> {
    let sdp_text = dto.sdp.clone().unwrap_or_default();
    match dto.sdp_type {
        RtcSessionDescriptionType::Offer => RTCSessionDescription::offer(sdp_text),
        RtcSessionDescriptionType::Answer => RTCSessionDescription::answer(sdp_text),
        RtcSessionDescriptionType::Pranswer => RTCSessionDescription::pranswer(sdp_text),
        RtcSessionDescriptionType::Rollback => {
            warn!("Unsupported rollback SDP received");
            return Err(DomainError::Validation(
                "SDP rollback is not supported".to_string(),
            ));
        }
    }
    .map_err(|err| DomainError::Audio(format!("Invalid SDP payload: {err}")))
}

fn rtc_sdp_to_dto(desc: &RTCSessionDescription) -> RtcSessionDescriptionDto {
    let sdp_type = match desc.sdp_type {
        RTCSdpType::Offer => RtcSessionDescriptionType::Offer,
        RTCSdpType::Answer => RtcSessionDescriptionType::Answer,
        RTCSdpType::Pranswer => RtcSessionDescriptionType::Pranswer,
        _ => RtcSessionDescriptionType::Rollback,
    };
    RtcSessionDescriptionDto {
        sdp_type,
        sdp: Some(desc.sdp.clone()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn mulaw_round_trip_preserves_silence_and_waveform() {
        assert_eq!(encode_mulaw_sample(0.0), MULAW_SILENCE);
        assert!(decode_mulaw_sample(MULAW_SILENCE).abs() < 0.01);

        let inputs = [-0.75_f32, -0.25, -0.05, 0.0, 0.05, 0.25, 0.75];
        let encoded = encode_mulaw_frame(&inputs);
        let decoded = decode_mulaw_frame(&encoded);
        assert_eq!(decoded.len(), inputs.len());
        for (orig, dec) in inputs.iter().zip(decoded.iter()) {
            assert!(
                (orig - dec).abs() < 0.04,
                "mulaw round-trip drift too large: orig={orig}, dec={dec}"
            );
        }
    }

    #[test]
    fn linear_resampler_downsamples_48khz_to_8khz() {
        let mut resampler = LinearResampler::new(48_000.0, 8_000.0);
        let input = vec![0.5_f32; 960]; // 20 ms @ 48 kHz
        let output = resampler.resample(&input);
        assert_eq!(output.len(), 160);
        for s in output {
            assert!((s - 0.5).abs() < 0.001);
        }
    }

    #[test]
    fn polite_peer_rule_matches_web_lexicographical_ordering() {
        assert!(is_polite_peer("user-a", "user-b"));
        assert!(!is_polite_peer("user-b", "user-a"));
        assert!(!is_polite_peer("user-a", "user-a"));
    }

    #[tokio::test]
    async fn two_webrtc_meshes_negotiate_offer_and_answer_with_polite_rule() {
        let (sig_a_tx, mut sig_a_rx) = mpsc::unbounded_channel();
        let (sig_b_tx, mut sig_b_rx) = mpsc::unbounded_channel();

        let noop_audio: RemoteAudioCallback = Arc::new(|_, _| {});
        let muted = Arc::new(AtomicBool::new(false));

        // user-a is polite (< user-b), user-b is impolite (> user-a)
        let (mesh_a, _mic_a) = WebRtcVoiceMesh::new(
            "sala-geral".into(),
            "user-a".into(),
            vec![],
            Arc::clone(&muted),
            Arc::new(move |sig| {
                let _ = sig_a_tx.send(sig);
            }),
            Arc::clone(&noop_audio),
        )
        .expect("mesh A");

        let (mesh_b, _mic_b) = WebRtcVoiceMesh::new(
            "sala-geral".into(),
            "user-b".into(),
            vec![],
            Arc::clone(&muted),
            Arc::new(move |sig| {
                let _ = sig_b_tx.send(sig);
            }),
            noop_audio,
        )
        .expect("mesh B");

        // Polite peer syncs first -> must NOT send an offer.
        mesh_a
            .sync_peers(vec!["user-b".into()])
            .await
            .expect("sync A");
        assert!(sig_a_rx.try_recv().is_err());

        // Impolite peer syncs -> MUST emit Offer to user-a.
        mesh_b
            .sync_peers(vec!["user-a".into()])
            .await
            .expect("sync B");

        let mut offer_sdp = None;
        while let Ok(sig) = tokio::time::timeout(Duration::from_secs(2), sig_b_rx.recv()).await {
            if let Some(OutgoingVoiceSignal::Offer {
                target_user_id,
                sdp,
                ..
            }) = sig
            {
                assert_eq!(target_user_id, "user-a");
                offer_sdp = Some(sdp);
                break;
            }
        }
        let offer_sdp = offer_sdp.expect("impolite peer must emit Offer");
        let offer_text = offer_sdp.sdp.as_deref().unwrap_or_default();
        assert!(
            offer_text.contains("PCMU/8000"),
            "Offer SDP must advertise PCMU/8000: {offer_text}"
        );
        assert!(
            !offer_text.to_ascii_lowercase().contains("opus/48000"),
            "Offer SDP must NOT advertise opus/48000: {offer_text}"
        );

        // Polite peer handles Offer -> MUST emit Answer to user-b.
        mesh_a
            .handle_offer("user-b".into(), offer_sdp)
            .await
            .expect("handle offer");

        let mut answer_sdp = None;
        while let Ok(sig) = tokio::time::timeout(Duration::from_secs(2), sig_a_rx.recv()).await {
            if let Some(OutgoingVoiceSignal::Answer {
                target_user_id,
                sdp,
                ..
            }) = sig
            {
                assert_eq!(target_user_id, "user-b");
                answer_sdp = Some(sdp);
                break;
            }
        }
        let answer_sdp = answer_sdp.expect("polite peer must emit Answer");

        // Impolite peer applies Answer cleanly.
        mesh_b
            .handle_answer("user-a".into(), answer_sdp)
            .await
            .expect("handle answer");

        mesh_a.shutdown().await;
        mesh_b.shutdown().await;
    }
}
