//! Cross-platform native audio engine for Windows (WASAPI) and Linux (ALSA/Pulse/PipeWire).
//!
//! Implements [`voxa_domain::ports::AudioEnginePort`] using `cpal` for device enumeration
//! and optional microphone RMS metering, and `rodio` inside a dedicated non-`Send` worker
//! thread for music and soundpad playback.

pub mod webrtc_voice;

use std::collections::HashMap;
use std::f32::consts::TAU;
use std::io::Cursor;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::atomic::{AtomicBool, AtomicU32, AtomicU8, Ordering};
use std::sync::{mpsc, Arc, Mutex, RwLock};
use std::thread::JoinHandle;
use std::time::Duration;

use async_trait::async_trait;
use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use cpal::{Device, SampleFormat, Stream};
use directories::BaseDirs;
use reqwest::redirect::Policy as RedirectPolicy;
use reqwest::{Client, Url};
use rodio::buffer::SamplesBuffer;
use rodio::{Decoder, OutputStream, OutputStreamHandle, Sink};
use symphonia::core::codecs::audio::AudioDecoderOptions;
use symphonia::core::codecs::CodecParameters;
use symphonia::core::errors::Error as SymphoniaError;
use symphonia::core::formats::probe::Hint;
use symphonia::core::formats::{FormatOptions, TrackType};
use symphonia::core::io::MediaSourceStream;
use symphonia::core::meta::MetadataOptions;
use tokio::io::AsyncWriteExt;
use tracing::{debug, info, warn};
use voxa_domain::errors::{DomainError, DomainResult};
use voxa_domain::models::{
    AudioDeviceInfo, IceServerDto, NoiseSuppressionMode, RtcIceCandidateDto,
    RtcSessionDescriptionDto,
};
use voxa_domain::ports::{AudioEnginePort, VoiceSignalSender};

use crate::webrtc_voice::{
    LinearResampler, RemoteAudioCallback, WebRtcVoiceMesh, VOICE_SAMPLE_RATE_HZ,
};

const HTTP_AUDIO_TIMEOUT: Duration = Duration::from_secs(30);
const HTTP_YTDLP_CONNECT_TIMEOUT: Duration = Duration::from_secs(20);
const HTTP_YTDLP_READ_TIMEOUT: Duration = Duration::from_secs(45);
const MIN_YTDLP_BINARY_BYTES: u64 = 1024 * 1024; // 1 MiB minimum sanity check
const MAX_MUSIC_AUDIO_BYTES: usize = 32 * 1024 * 1024; // 32 MiB cap for music streams
const MAX_SOUNDPAD_AUDIO_BYTES: usize = 5 * 1024 * 1024; // 5 MiB cap for soundpad clips
const MAX_YTDLP_BINARY_BYTES: u64 = 64 * 1024 * 1024; // 64 MiB cap for yt-dlp binary
const MAX_CONCURRENT_SOUNDPAD_SINKS: usize = 8;
const MAX_QUEUED_VOICE_BUFFERS_PER_PEER: usize = 8;
const AUDIO_COMMAND_QUEUE_CAPACITY: usize = 256;
const MUSIC_CACHE_EXTENSIONS: &[&str] = &["m4a", "webm", "opus", "mp3", "ogg", "wav"];

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[derive(Debug)]
enum AudioCommand {
    SetOutputDevice(Option<String>),
    PlayDecodedMusic {
        channels: u16,
        sample_rate: u32,
        samples: Arc<Vec<f32>>,
        volume: f32,
        start_position_ms: u64,
    },
    SeekMusic(u64),
    PauseMusic,
    ResumeMusic,
    StopMusic,
    SetMusicVolume(f32),
    PlaySoundpad {
        bytes: Vec<u8>,
        volume: f32,
    },
    PlayVoiceFrame {
        user_id: String,
        samples: Vec<f32>,
    },
    SetParticipantVolume {
        user_id: String,
        volume: f32,
    },
    ClearVoicePeers,
    SetDeafened(bool),
    StartInputCapture(Option<String>),
    StopInputCapture,
    Shutdown,
}

#[derive(Debug, Default)]
struct EngineState {
    input_device_id: Option<String>,
    output_device_id: Option<String>,
    music_volume: f32,
    participant_volumes: HashMap<String, f32>,
    input_monitoring: bool,
}

/// Native cross-platform audio engine implementing [`AudioEnginePort`].
pub struct NativeAudioEngine {
    http_client: Client,
    muted: Arc<AtomicBool>,
    deafened: Arc<AtomicBool>,
    noise_mode: Arc<AtomicU8>,
    /// Stored as `f32::to_bits()`.
    input_rms_bits: Arc<AtomicU32>,
    voice_tx: Arc<RwLock<Option<tokio::sync::mpsc::Sender<Vec<f32>>>>>,
    voice_mesh: Arc<tokio::sync::Mutex<Option<WebRtcVoiceMesh>>>,
    state: Arc<RwLock<EngineState>>,
    cmd_tx: Arc<Mutex<mpsc::SyncSender<AudioCommand>>>,
    worker_handle: Mutex<Option<JoinHandle<()>>>,
}

impl Default for NativeAudioEngine {
    fn default() -> Self {
        Self::new()
    }
}

impl NativeAudioEngine {
    /// Creates a new [`NativeAudioEngine`] with a dedicated audio worker thread.
    ///
    /// Safe to construct in headless environments without any sound card.
    pub fn new() -> Self {
        let http_client = Client::builder()
            .timeout(HTTP_AUDIO_TIMEOUT)
            .redirect(RedirectPolicy::none())
            .user_agent(concat!("VoxaDesktopAudio/", env!("CARGO_PKG_VERSION")))
            .build()
            .unwrap_or_else(|_| Client::new());

        let muted = Arc::new(AtomicBool::new(false));
        let deafened = Arc::new(AtomicBool::new(false));
        let noise_mode = Arc::new(AtomicU8::new(encode_noise_mode(
            NoiseSuppressionMode::default(),
        )));
        let input_rms_bits = Arc::new(AtomicU32::new(0.0f32.to_bits()));

        let state = Arc::new(RwLock::new(EngineState {
            input_device_id: None,
            output_device_id: None,
            music_volume: 0.7,
            participant_volumes: HashMap::new(),
            input_monitoring: false,
        }));

        let (cmd_tx, cmd_rx) = mpsc::sync_channel::<AudioCommand>(AUDIO_COMMAND_QUEUE_CAPACITY);
        let worker_muted = Arc::clone(&muted);
        let worker_noise_mode = Arc::clone(&noise_mode);
        let worker_rms = Arc::clone(&input_rms_bits);
        let voice_tx: Arc<RwLock<Option<tokio::sync::mpsc::Sender<Vec<f32>>>>> =
            Arc::new(RwLock::new(None));
        let worker_voice_tx = Arc::clone(&voice_tx);

        let worker_handle = std::thread::Builder::new()
            .name("voxa-audio-worker".to_string())
            .spawn(move || {
                audio_worker_loop(
                    cmd_rx,
                    worker_muted,
                    worker_noise_mode,
                    worker_rms,
                    worker_voice_tx,
                );
            })
            .ok();

        Self {
            http_client,
            muted,
            deafened,
            noise_mode,
            input_rms_bits,
            voice_tx,
            voice_mesh: Arc::new(tokio::sync::Mutex::new(None)),
            state,
            cmd_tx: Arc::new(Mutex::new(cmd_tx)),
            worker_handle: Mutex::new(worker_handle),
        }
    }

    /// Returns whether the local microphone is currently muted.
    pub fn is_muted(&self) -> bool {
        self.muted.load(Ordering::SeqCst)
    }

    /// Returns whether local audio output is currently deafened.
    pub fn is_deafened(&self) -> bool {
        self.deafened.load(Ordering::SeqCst)
    }

    /// Returns the currently configured DSP noise suppression mode.
    pub fn noise_suppression_mode(&self) -> NoiseSuppressionMode {
        decode_noise_mode(self.noise_mode.load(Ordering::Relaxed))
    }

    /// Returns the stored gain (`0.0..=2.0`, default `1.0`) for a voice participant.
    pub fn participant_volume(&self, user_id: &str) -> f32 {
        self.state
            .read()
            .ok()
            .and_then(|s| s.participant_volumes.get(user_id).copied())
            .unwrap_or(1.0)
    }

    /// Returns the configured music volume (`0.0..=1.0`).
    pub fn music_volume(&self) -> f32 {
        self.state
            .read()
            .ok()
            .map(|s| s.music_volume)
            .unwrap_or(0.7)
    }

    /// Returns the currently selected input device identifier, if any.
    pub fn selected_input_device(&self) -> Option<String> {
        self.state
            .read()
            .ok()
            .and_then(|s| s.input_device_id.clone())
    }

    /// Returns the currently selected output device identifier, if any.
    pub fn selected_output_device(&self) -> Option<String> {
        self.state
            .read()
            .ok()
            .and_then(|s| s.output_device_id.clone())
    }

    /// Starts optional microphone capture to update [`AudioEnginePort::input_level`].
    pub fn start_input_monitoring(&self) -> DomainResult<()> {
        let device_id = {
            let mut guard = self
                .state
                .write()
                .map_err(|_| DomainError::Audio("Audio state lock poisoned".to_string()))?;
            guard.input_monitoring = true;
            guard.input_device_id.clone()
        };
        self.send_cmd(AudioCommand::StartInputCapture(device_id))
    }

    /// Stops microphone RMS capture and resets the input level to `0.0`.
    pub fn stop_input_monitoring(&self) -> DomainResult<()> {
        if let Ok(mut guard) = self.state.write() {
            guard.input_monitoring = false;
        }
        self.input_rms_bits
            .store(0.0f32.to_bits(), Ordering::Relaxed);
        self.send_cmd(AudioCommand::StopInputCapture)
    }

    fn send_cmd(&self, cmd: AudioCommand) -> DomainResult<()> {
        let tx = self
            .cmd_tx
            .lock()
            .map_err(|_| DomainError::Audio("Audio command lock poisoned".to_string()))?;
        tx.try_send(cmd).map_err(|err| match err {
            mpsc::TrySendError::Full(_) => {
                DomainError::Audio("Audio command queue is full".to_string())
            }
            mpsc::TrySendError::Disconnected(_) => {
                DomainError::Audio("Audio worker thread is not running".to_string())
            }
        })
    }

    async fn fetch_audio_bytes(&self, url: &str, max_bytes: usize) -> DomainResult<Vec<u8>> {
        let parsed_url = validate_audio_stream_url(url)?;

        let mut response = self
            .http_client
            .get(parsed_url)
            .send()
            .await
            .map_err(|err| {
                DomainError::Audio(format!(
                    "Failed to download audio stream: {}",
                    err.without_url()
                ))
            })?;

        if !response.status().is_success() {
            return Err(DomainError::Audio(format!(
                "Audio stream returned HTTP {}",
                response.status().as_u16()
            )));
        }

        if let Some(len) = response.content_length() {
            if len as usize > max_bytes {
                return Err(DomainError::Audio(format!(
                    "Audio stream exceeds safety limit ({len} bytes > {max_bytes} bytes)"
                )));
            }
        }

        let initial_cap = response
            .content_length()
            .map(|len| (len as usize).min(max_bytes))
            .unwrap_or(0);
        let mut buffer = Vec::with_capacity(initial_cap);

        while let Some(chunk) = response.chunk().await.map_err(|err| {
            DomainError::Audio(format!(
                "Failed to read audio stream body: {}",
                err.without_url()
            ))
        })? {
            if buffer.len().saturating_add(chunk.len()) > max_bytes {
                return Err(DomainError::Audio(format!(
                    "Audio stream exceeds safety limit ({max_bytes} bytes)"
                )));
            }
            buffer.extend_from_slice(&chunk);
        }

        Ok(buffer)
    }
}

impl Drop for NativeAudioEngine {
    fn drop(&mut self) {
        if let Ok(tx) = self.cmd_tx.lock() {
            let _ = tx.try_send(AudioCommand::Shutdown);
        }
        if let Ok(mut handle) = self.worker_handle.lock() {
            if let Some(join) = handle.take() {
                let _ = join.join();
            }
        }
    }
}

#[async_trait]
impl AudioEnginePort for NativeAudioEngine {
    fn list_input_devices(&self) -> DomainResult<Vec<AudioDeviceInfo>> {
        Ok(enumerate_devices(true))
    }

    fn list_output_devices(&self) -> DomainResult<Vec<AudioDeviceInfo>> {
        Ok(enumerate_devices(false))
    }

    fn set_input_device(&self, device_id: Option<String>) -> DomainResult<()> {
        let should_restart = {
            let mut guard = self
                .state
                .write()
                .map_err(|_| DomainError::Audio("Audio state lock poisoned".to_string()))?;
            guard.input_device_id = device_id.clone();
            guard.input_monitoring
        };

        if should_restart {
            self.send_cmd(AudioCommand::StartInputCapture(device_id))?;
        }
        Ok(())
    }

    fn set_output_device(&self, device_id: Option<String>) -> DomainResult<()> {
        {
            let mut guard = self
                .state
                .write()
                .map_err(|_| DomainError::Audio("Audio state lock poisoned".to_string()))?;
            guard.output_device_id = device_id.clone();
        }
        self.send_cmd(AudioCommand::SetOutputDevice(device_id))
    }

    fn set_muted(&self, muted: bool) -> DomainResult<()> {
        self.muted.store(muted, Ordering::SeqCst);
        if muted {
            self.input_rms_bits
                .store(0.0f32.to_bits(), Ordering::Relaxed);
        }
        Ok(())
    }

    fn set_deafened(&self, deafened: bool) -> DomainResult<()> {
        self.deafened.store(deafened, Ordering::SeqCst);
        self.send_cmd(AudioCommand::SetDeafened(deafened))
    }

    fn set_noise_suppression(&self, mode: NoiseSuppressionMode) -> DomainResult<()> {
        self.noise_mode
            .store(encode_noise_mode(mode), Ordering::Relaxed);
        Ok(())
    }

    fn set_participant_volume(&self, user_id: &str, volume: f32) -> DomainResult<()> {
        let clamped = clamp_participant_volume(volume);
        {
            let mut guard = self
                .state
                .write()
                .map_err(|_| DomainError::Audio("Audio state lock poisoned".to_string()))?;
            guard
                .participant_volumes
                .insert(user_id.to_string(), clamped);
        }
        let _ = self.send_cmd(AudioCommand::SetParticipantVolume {
            user_id: user_id.to_string(),
            volume: clamped,
        });
        Ok(())
    }

    async fn start_voice_session(
        &self,
        channel_id: String,
        local_user_id: String,
        ice_servers: Vec<IceServerDto>,
        on_signal: VoiceSignalSender,
    ) -> DomainResult<()> {
        // Tear down any previous voice session first.
        self.stop_voice_session().await?;

        let cmd_tx_remote = Arc::clone(&self.cmd_tx);
        let on_remote_audio: RemoteAudioCallback = Arc::new(move |user_id, samples| {
            if let Ok(tx) = cmd_tx_remote.lock() {
                let _ = tx.try_send(AudioCommand::PlayVoiceFrame { user_id, samples });
            }
        });

        let (mesh, mic_tx) = WebRtcVoiceMesh::new(
            channel_id,
            local_user_id,
            ice_servers,
            Arc::clone(&self.muted),
            on_signal,
            on_remote_audio,
        )?;

        if let Ok(mut guard) = self.voice_tx.write() {
            *guard = Some(mic_tx);
        }
        {
            let mut mesh_guard = self.voice_mesh.lock().await;
            *mesh_guard = Some(mesh);
        }

        // Start microphone capture so cleaned PCM frames flow into the WebRTC TX track.
        let _ = self.start_input_monitoring();

        // Push any previously configured participant volumes into the audio worker.
        let saved_volumes: Vec<(String, f32)> = self
            .state
            .read()
            .map(|s| {
                s.participant_volumes
                    .iter()
                    .map(|(k, &v)| (k.clone(), v))
                    .collect()
            })
            .unwrap_or_default();
        for (uid, vol) in saved_volumes {
            let _ = self.send_cmd(AudioCommand::SetParticipantVolume {
                user_id: uid,
                volume: vol,
            });
        }

        Ok(())
    }

    async fn stop_voice_session(&self) -> DomainResult<()> {
        if let Ok(mut guard) = self.voice_tx.write() {
            *guard = None;
        }
        let prev = {
            let mut mesh_guard = self.voice_mesh.lock().await;
            mesh_guard.take()
        };
        if let Some(mesh) = prev {
            mesh.shutdown().await;
        }
        let _ = self.stop_input_monitoring();
        let _ = self.send_cmd(AudioCommand::ClearVoicePeers);
        Ok(())
    }

    async fn sync_voice_peers(&self, peer_user_ids: Vec<String>) -> DomainResult<()> {
        let mesh_guard = self.voice_mesh.lock().await;
        if let Some(ref mesh) = *mesh_guard {
            mesh.sync_peers(peer_user_ids).await?;
        }
        Ok(())
    }

    async fn handle_voice_offer(
        &self,
        from_user_id: String,
        sdp: RtcSessionDescriptionDto,
    ) -> DomainResult<()> {
        let mesh_guard = self.voice_mesh.lock().await;
        if let Some(ref mesh) = *mesh_guard {
            mesh.handle_offer(from_user_id, sdp).await?;
        }
        Ok(())
    }

    async fn handle_voice_answer(
        &self,
        from_user_id: String,
        sdp: RtcSessionDescriptionDto,
    ) -> DomainResult<()> {
        let mesh_guard = self.voice_mesh.lock().await;
        if let Some(ref mesh) = *mesh_guard {
            mesh.handle_answer(from_user_id, sdp).await?;
        }
        Ok(())
    }

    async fn handle_voice_ice_candidate(
        &self,
        from_user_id: String,
        candidate: RtcIceCandidateDto,
    ) -> DomainResult<()> {
        let mesh_guard = self.voice_mesh.lock().await;
        if let Some(ref mesh) = *mesh_guard {
            mesh.handle_ice_candidate(from_user_id, candidate).await?;
        }
        Ok(())
    }

    async fn play_music_stream(&self, url: &str, volume: f32) -> DomainResult<()> {
        let clamped = clamp_unit_volume(volume);
        if let Ok(mut guard) = self.state.write() {
            guard.music_volume = clamped;
        }
        let bytes = self.fetch_audio_bytes(url, MAX_MUSIC_AUDIO_BYTES).await?;
        let ext_hint = Url::parse(url).ok().and_then(|u| {
            Path::new(u.path())
                .extension()
                .and_then(|e| e.to_str())
                .map(|s| s.to_ascii_lowercase())
        });
        let (channels, sample_rate, samples) = tokio::task::spawn_blocking(move || {
            decode_audio_to_samples(bytes, ext_hint.as_deref())
        })
        .await
        .map_err(|err| DomainError::Audio(format!("Audio decoder task failed: {err}")))??;

        self.send_cmd(AudioCommand::PlayDecodedMusic {
            channels,
            sample_rate,
            samples: Arc::new(samples),
            volume: clamped,
            start_position_ms: 0,
        })
    }

    async fn play_youtube_track(
        &self,
        video_id: String,
        start_position_ms: u64,
        volume: f32,
    ) -> DomainResult<()> {
        validate_youtube_video_id(&video_id)?;
        let clamped = clamp_unit_volume(volume);
        if let Ok(mut guard) = self.state.write() {
            guard.music_volume = clamped;
        }
        let (bytes, ext) = resolve_or_download_youtube_audio(&video_id).await?;
        let (channels, sample_rate, samples) =
            tokio::task::spawn_blocking(move || decode_audio_to_samples(bytes, Some(&ext)))
                .await
                .map_err(|err| DomainError::Audio(format!("Audio decoder task failed: {err}")))??;

        self.send_cmd(AudioCommand::PlayDecodedMusic {
            channels,
            sample_rate,
            samples: Arc::new(samples),
            volume: clamped,
            start_position_ms,
        })
    }

    async fn seek_music(&self, position_ms: u64) -> DomainResult<()> {
        self.send_cmd(AudioCommand::SeekMusic(position_ms))
    }

    fn pause_music(&self) -> DomainResult<()> {
        self.send_cmd(AudioCommand::PauseMusic)
    }

    fn resume_music(&self) -> DomainResult<()> {
        self.send_cmd(AudioCommand::ResumeMusic)
    }

    fn stop_music(&self) -> DomainResult<()> {
        self.send_cmd(AudioCommand::StopMusic)
    }

    fn set_music_volume(&self, volume: f32) -> DomainResult<()> {
        let clamped = clamp_unit_volume(volume);
        if let Ok(mut guard) = self.state.write() {
            guard.music_volume = clamped;
        }
        self.send_cmd(AudioCommand::SetMusicVolume(clamped))
    }

    async fn play_soundpad(&self, url: &str, volume: f32) -> DomainResult<()> {
        let clamped = clamp_unit_volume(volume);
        let bytes = self
            .fetch_audio_bytes(url, MAX_SOUNDPAD_AUDIO_BYTES)
            .await?;
        self.send_cmd(AudioCommand::PlaySoundpad {
            bytes,
            volume: clamped,
        })
    }

    fn input_level(&self) -> f32 {
        if self.muted.load(Ordering::SeqCst) {
            return 0.0;
        }
        f32::from_bits(self.input_rms_bits.load(Ordering::Relaxed))
    }
}

/// Validates that a YouTube video ID has exactly 11 ASCII `[A-Za-z0-9_-]` characters.
///
/// Prevents command injection and path traversal before invoking `yt-dlp` or accessing cache files.
pub fn validate_youtube_video_id(video_id: &str) -> DomainResult<()> {
    let bytes = video_id.as_bytes();
    if bytes.len() != 11
        || !bytes
            .iter()
            .all(|b| b.is_ascii_alphanumeric() || *b == b'-' || *b == b'_')
    {
        return Err(DomainError::Validation(
            "Invalid YouTube video ID: expected 11 ASCII [A-Za-z0-9_-] characters".to_string(),
        ));
    }
    Ok(())
}

fn voxa_cache_root() -> PathBuf {
    BaseDirs::new()
        .map(|dirs| dirs.cache_dir().join("voxa"))
        .unwrap_or_else(|| std::env::temp_dir().join("voxa"))
}

fn ytdlp_binary_name() -> &'static str {
    if cfg!(windows) {
        "yt-dlp.exe"
    } else {
        "yt-dlp"
    }
}

fn ytdlp_download_url() -> &'static str {
    if cfg!(windows) {
        "https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe"
    } else {
        "https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_linux"
    }
}

fn find_executable_in_path(binary_name: &str) -> Option<PathBuf> {
    let path_var = std::env::var_os("PATH")?;
    for dir in std::env::split_paths(&path_var) {
        let candidate = dir.join(binary_name);
        if candidate.is_file() {
            return Some(candidate);
        }
    }
    None
}

async fn resolve_or_install_yt_dlp() -> DomainResult<PathBuf> {
    let bin_name = ytdlp_binary_name();
    if let Some(found) = find_executable_in_path(bin_name) {
        return Ok(found);
    }

    let bin_dir = voxa_cache_root().join("bin");
    let local_bin = bin_dir.join(bin_name);
    if local_bin.is_file() {
        return Ok(local_bin);
    }

    info!("yt-dlp not found locally; downloading official release binary");
    tokio::fs::create_dir_all(&bin_dir).await.map_err(|err| {
        DomainError::Audio(format!("Failed to create yt-dlp bin directory: {err}"))
    })?;

    let client = Client::builder()
        .http1_only()
        .connect_timeout(HTTP_YTDLP_CONNECT_TIMEOUT)
        .read_timeout(HTTP_YTDLP_READ_TIMEOUT)
        .redirect(RedirectPolicy::custom(|attempt| {
            if attempt.previous().len() >= 5 {
                return attempt.error("too many redirects");
            }
            if attempt.url().scheme() != "https" {
                return attempt.error("refusing non-HTTPS redirect");
            }
            attempt.follow()
        }))
        .user_agent(concat!("VoxaDesktopAudio/", env!("CARGO_PKG_VERSION")))
        .build()
        .map_err(|err| {
            DomainError::Audio(format!("Failed to build yt-dlp download client: {err}"))
        })?;

    let mut last_error: Option<DomainError> = None;

    for attempt in 1_u64..=3 {
        let tmp_path = bin_dir.join(format!(".{bin_name}.tmp-{}-{attempt}", std::process::id()));

        let attempt_res = download_yt_dlp_once(&client, &tmp_path).await;
        match attempt_res {
            Ok(()) => {
                #[cfg(unix)]
                {
                    use std::os::unix::fs::PermissionsExt;
                    let perms = std::fs::Permissions::from_mode(0o755);
                    if let Err(err) = tokio::fs::set_permissions(&tmp_path, perms).await {
                        let _ = tokio::fs::remove_file(&tmp_path).await;
                        return Err(DomainError::Audio(format!(
                            "Failed to set executable bit on yt-dlp: {err}"
                        )));
                    }
                }

                if let Err(err) = tokio::fs::rename(&tmp_path, &local_bin).await {
                    let _ = tokio::fs::remove_file(&tmp_path).await;
                    return Err(DomainError::Audio(format!(
                        "Failed to finalize yt-dlp binary: {err}"
                    )));
                }

                return Ok(local_bin);
            }
            Err(err) => {
                let _ = tokio::fs::remove_file(&tmp_path).await;
                warn!(attempt, error = %err, "yt-dlp download attempt failed");
                last_error = Some(err);
                if attempt < 3 {
                    tokio::time::sleep(Duration::from_secs(attempt)).await;
                }
            }
        }
    }

    Err(last_error
        .unwrap_or_else(|| DomainError::Audio("Failed to download yt-dlp binary".to_string())))
}

async fn download_yt_dlp_once(client: &Client, tmp_path: &Path) -> DomainResult<()> {
    let mut response = client
        .get(ytdlp_download_url())
        .send()
        .await
        .map_err(|err| {
            DomainError::Audio(format!(
                "Failed to download yt-dlp binary: {}",
                err.without_url()
            ))
        })?;

    if !response.status().is_success() {
        return Err(DomainError::Audio(format!(
            "yt-dlp download returned HTTP {}",
            response.status().as_u16()
        )));
    }

    let mut file = tokio::fs::File::create(tmp_path)
        .await
        .map_err(|err| DomainError::Audio(format!("Failed to create yt-dlp temp file: {err}")))?;

    let mut total_bytes: u64 = 0;
    while let Some(chunk) = response.chunk().await.map_err(|err| {
        DomainError::Audio(format!(
            "Failed to read yt-dlp download body: {}",
            err.without_url()
        ))
    })? {
        total_bytes = total_bytes.saturating_add(chunk.len() as u64);
        if total_bytes > MAX_YTDLP_BINARY_BYTES {
            return Err(DomainError::Audio(
                "yt-dlp binary exceeds safety size limit".to_string(),
            ));
        }
        file.write_all(&chunk)
            .await
            .map_err(|err| DomainError::Audio(format!("Failed to write yt-dlp chunk: {err}")))?;
    }

    file.flush()
        .await
        .map_err(|err| DomainError::Audio(format!("Failed to flush yt-dlp binary: {err}")))?;

    if total_bytes < MIN_YTDLP_BINARY_BYTES {
        return Err(DomainError::Audio(format!(
            "Downloaded yt-dlp binary is unexpectedly small ({total_bytes} bytes)"
        )));
    }

    Ok(())
}

/// Decodes compressed audio bytes (including YouTube DASH fragmented `.m4a` / AAC,
/// `.mp3`, `.wav`, `.ogg`, `.flac`) into interleaved `f32` PCM samples using `symphonia`.
pub fn decode_audio_to_samples(
    bytes: Vec<u8>,
    ext_hint: Option<&str>,
) -> DomainResult<(u16, u32, Vec<f32>)> {
    if bytes.is_empty() {
        return Err(DomainError::Audio("Audio buffer is empty".to_string()));
    }

    let mss = MediaSourceStream::new(Box::new(Cursor::new(bytes)), Default::default());
    let mut hint = Hint::new();
    if let Some(ext) = ext_hint {
        let clean = ext.trim().trim_start_matches('.');
        if !clean.is_empty() {
            hint.with_extension(clean);
        }
    }

    let mut format = symphonia::default::get_probe()
        .probe(
            &hint,
            mss,
            FormatOptions::default(),
            MetadataOptions::default(),
        )
        .map_err(|err| DomainError::Audio(format!("Failed to probe audio container: {err}")))?;

    let (track_id, audio_params) = {
        let track = format
            .default_track(TrackType::Audio)
            .ok_or_else(|| DomainError::Audio("No supported audio track found".to_string()))?;
        let params = match &track.codec_params {
            Some(CodecParameters::Audio(p)) => p.clone(),
            _ => {
                return Err(DomainError::Audio(
                    "Audio track missing audio codec parameters".to_string(),
                ));
            }
        };
        (track.id, params)
    };

    let mut decoder = symphonia::default::get_codecs()
        .make_audio_decoder(&audio_params, &AudioDecoderOptions::default())
        .map_err(|err| DomainError::Audio(format!("Failed to create audio decoder: {err}")))?;

    let mut channels: u16 = 0;
    let mut sample_rate: u32 = 0;
    let mut samples: Vec<f32> = Vec::new();
    let mut frame_buf: Vec<f32> = Vec::new();

    loop {
        let packet = match format.next_packet() {
            Ok(Some(packet)) => packet,
            Ok(None) => break,
            Err(SymphoniaError::IoError(err))
                if err.kind() == std::io::ErrorKind::UnexpectedEof =>
            {
                break;
            }
            Err(SymphoniaError::ResetRequired) => {
                decoder.reset();
                continue;
            }
            Err(err) => {
                if !samples.is_empty() {
                    debug!("Stopping audio demux after partial stream error: {err}");
                    break;
                }
                return Err(DomainError::Audio(format!(
                    "Failed to read audio packet: {err}"
                )));
            }
        };

        if packet.track_id != track_id {
            continue;
        }

        match decoder.decode(&packet) {
            Ok(decoded) => {
                let spec = decoded.spec();
                if channels == 0 {
                    channels = spec.channels().count() as u16;
                    sample_rate = spec.rate();
                }
                frame_buf.clear();
                decoded.copy_to_vec_interleaved(&mut frame_buf);
                samples.extend_from_slice(&frame_buf);
            }
            Err(SymphoniaError::DecodeError(err)) => {
                debug!("Skipping corrupt audio frame: {err}");
            }
            Err(SymphoniaError::IoError(err))
                if err.kind() == std::io::ErrorKind::UnexpectedEof =>
            {
                break;
            }
            Err(SymphoniaError::ResetRequired) => {
                decoder.reset();
            }
            Err(err) => {
                return Err(DomainError::Audio(format!(
                    "Failed to decode audio packet: {err}"
                )));
            }
        }
    }

    if samples.is_empty() || channels == 0 || sample_rate == 0 {
        return Err(DomainError::Audio(
            "Audio decoder produced zero PCM samples".to_string(),
        ));
    }

    Ok((channels, sample_rate, samples))
}

fn find_cached_youtube_file(cache_dir: &Path, video_id: &str) -> Option<(PathBuf, String)> {
    for ext in MUSIC_CACHE_EXTENSIONS {
        let candidate = cache_dir.join(format!("{video_id}.{ext}"));
        if candidate.is_file() {
            return Some((candidate, (*ext).to_string()));
        }
    }
    None
}

async fn read_capped_audio_file(path: &Path) -> DomainResult<Vec<u8>> {
    let meta = tokio::fs::metadata(path)
        .await
        .map_err(|err| DomainError::Audio(format!("Failed to stat cached audio: {err}")))?;
    if meta.len() as usize > MAX_MUSIC_AUDIO_BYTES {
        return Err(DomainError::Audio(format!(
            "Cached audio exceeds safety limit ({} bytes > {MAX_MUSIC_AUDIO_BYTES} bytes)",
            meta.len()
        )));
    }
    tokio::fs::read(path)
        .await
        .map_err(|err| DomainError::Audio(format!("Failed to read cached audio: {err}")))
}

async fn resolve_or_download_youtube_audio(video_id: &str) -> DomainResult<(Vec<u8>, String)> {
    validate_youtube_video_id(video_id)?;

    let cache_dir = voxa_cache_root().join("music-cache");
    if let Some((cached_path, ext)) = find_cached_youtube_file(&cache_dir, video_id) {
        debug!(video_id, path = %cached_path.display(), "Playing YouTube track from local disk cache");
        let bytes = read_capped_audio_file(&cached_path).await?;
        return Ok((bytes, ext));
    }

    let ytdlp_path = resolve_or_install_yt_dlp().await?;
    tokio::fs::create_dir_all(&cache_dir)
        .await
        .map_err(|err| DomainError::Audio(format!("Failed to create music cache dir: {err}")))?;

    let output_template = cache_dir
        .join(format!("{video_id}.%(ext)s"))
        .to_string_lossy()
        .into_owned();
    let watch_url = format!("https://www.youtube.com/watch?v={video_id}");

    let status_result = tokio::task::spawn_blocking(move || {
        let mut cmd = Command::new(&ytdlp_path);
        cmd.args([
            "--no-playlist",
            "--no-warnings",
            "--no-progress",
            "--max-filesize",
            "32M",
            "-f",
            "140/bestaudio[ext=m4a]/bestaudio[ext=mp3]/bestaudio",
            "-o",
            &output_template,
            "--",
            &watch_url,
        ]);

        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            cmd.creation_flags(CREATE_NO_WINDOW);
        }

        cmd.output()
    })
    .await
    .map_err(|err| DomainError::Audio(format!("yt-dlp worker task failed: {err}")))?
    .map_err(|err| DomainError::Audio(format!("Failed to spawn yt-dlp: {err}")))?;

    if !status_result.status.success() {
        let stderr = String::from_utf8_lossy(&status_result.stderr);
        return Err(DomainError::Audio(format!(
            "yt-dlp failed (code {:?}): {}",
            status_result.status.code(),
            stderr.trim()
        )));
    }

    let (downloaded, ext) = find_cached_youtube_file(&cache_dir, video_id).ok_or_else(|| {
        DomainError::Audio(format!(
            "yt-dlp completed but no cached audio file was found for {video_id}"
        ))
    })?;

    let bytes = read_capped_audio_file(&downloaded).await?;
    Ok((bytes, ext))
}

/// Validates that an audio stream URL uses `https://`, or `http://` exclusively for
/// loopback hosts (`localhost`, `127.0.0.1`, `::1`).
pub fn validate_audio_stream_url(raw_url: &str) -> DomainResult<Url> {
    let trimmed = raw_url.trim();
    if trimmed.is_empty() {
        return Err(DomainError::Validation(
            "Audio stream URL cannot be empty".to_string(),
        ));
    }
    let parsed = Url::parse(trimmed)
        .map_err(|err| DomainError::Validation(format!("Invalid audio stream URL: {err}")))?;

    match parsed.scheme() {
        "https" => Ok(parsed),
        "http" if is_loopback_host(parsed.host_str()) => Ok(parsed),
        "http" => Err(DomainError::Validation(
            "Insecure HTTP audio stream URL is only allowed for loopback hosts".to_string(),
        )),
        scheme => Err(DomainError::Validation(format!(
            "Unsupported audio stream URL scheme '{scheme}'"
        ))),
    }
}

fn is_loopback_host(host: Option<&str>) -> bool {
    matches!(
        host.map(|h| h.to_ascii_lowercase()).as_deref(),
        Some("localhost") | Some("127.0.0.1") | Some("::1") | Some("[::1]")
    )
}

/// Clamps music/soundpad volume into `[0.0, 1.0]`.
pub fn clamp_unit_volume(volume: f32) -> f32 {
    if volume.is_nan() {
        0.0
    } else {
        volume.clamp(0.0, 1.0)
    }
}

/// Clamps per-participant voice gain into `[0.0, 2.0]`.
pub fn clamp_participant_volume(volume: f32) -> f32 {
    if volume.is_nan() {
        1.0
    } else {
        volume.clamp(0.0, 2.0)
    }
}

const fn encode_noise_mode(mode: NoiseSuppressionMode) -> u8 {
    match mode {
        NoiseSuppressionMode::Off => 0,
        NoiseSuppressionMode::Standard => 1,
        NoiseSuppressionMode::Strong => 2,
    }
}

const fn decode_noise_mode(raw: u8) -> NoiseSuppressionMode {
    match raw {
        0 => NoiseSuppressionMode::Off,
        1 => NoiseSuppressionMode::Standard,
        _ => NoiseSuppressionMode::Strong,
    }
}

/// Pure-Rust real-time DSP noise suppressor for microphone capture.
///
/// - [`NoiseSuppressionMode::Off`]: direct bypass.
/// - [`NoiseSuppressionMode::Standard`]: 1st-order ~85 Hz high-pass filter + adaptive noise-floor
///   gate with hysteresis and ~220 ms hold + smooth attack/release.
/// - [`NoiseSuppressionMode::Strong`]: ~100 Hz high-pass + ~8 kHz gentle low-pass + more
///   aggressive adaptive gate (~240 ms hold) and background attenuation.
#[derive(Debug, Clone)]
pub struct NoiseSuppressorDsp {
    sample_rate: f32,
    mode: NoiseSuppressionMode,
    hp_prev_in: f32,
    hp_prev_out: f32,
    lp_prev_out: f32,
    noise_floor: f32,
    gate_open: bool,
    hold_samples_remaining: usize,
    gain: f32,
}

impl NoiseSuppressorDsp {
    /// Creates a new DSP processor for the given sample rate and suppression mode.
    pub fn new(sample_rate: f32, mode: NoiseSuppressionMode) -> Self {
        let sr = if sample_rate.is_finite() && sample_rate >= 8_000.0 {
            sample_rate
        } else {
            48_000.0
        };
        Self {
            sample_rate: sr,
            mode,
            hp_prev_in: 0.0,
            hp_prev_out: 0.0,
            lp_prev_out: 0.0,
            noise_floor: 0.006,
            gate_open: false,
            hold_samples_remaining: 0,
            gain: 1.0,
        }
    }

    /// Updates the active suppression mode without reallocating.
    pub fn set_mode(&mut self, mode: NoiseSuppressionMode) {
        if self.mode != mode {
            self.mode = mode;
            if mode == NoiseSuppressionMode::Off {
                self.gain = 1.0;
                self.gate_open = true;
                self.hold_samples_remaining = 0;
            }
        }
    }

    /// Returns the active suppression mode.
    pub fn mode(&self) -> NoiseSuppressionMode {
        self.mode
    }

    /// Processes an audio buffer in place.
    pub fn process_buffer(&mut self, samples: &mut [f32]) {
        if samples.is_empty() || self.mode == NoiseSuppressionMode::Off {
            return;
        }

        let dt = 1.0 / self.sample_rate;
        let (hp_hz, lp_hz, open_mult, close_mult, min_open, min_close, hold_sec, closed_gain) =
            match self.mode {
                NoiseSuppressionMode::Off => return,
                NoiseSuppressionMode::Standard => (
                    85.0_f32, None, 2.4_f32, 1.6_f32, 0.014_f32, 0.009_f32, 0.220_f32, 0.08_f32,
                ),
                NoiseSuppressionMode::Strong => (
                    100.0_f32,
                    Some(8_000.0_f32),
                    3.0_f32,
                    2.0_f32,
                    0.022_f32,
                    0.014_f32,
                    0.240_f32,
                    0.015_f32,
                ),
            };

        let rc_hp = 1.0 / (TAU * hp_hz);
        let alpha_hp = rc_hp / (rc_hp + dt);
        let alpha_lp = lp_hz.map(|hz| {
            let rc_lp = 1.0 / (TAU * hz);
            dt / (rc_lp + dt)
        });

        // 1. Apply 1st-order high-pass (and gentle low-pass in Strong mode).
        for sample in samples.iter_mut() {
            let x = if sample.is_finite() { *sample } else { 0.0 };
            let hp = alpha_hp * (self.hp_prev_out + x - self.hp_prev_in);
            self.hp_prev_in = x;
            self.hp_prev_out = hp;

            let filtered = if let Some(a_lp) = alpha_lp {
                let lp = self.lp_prev_out + a_lp * (hp - self.lp_prev_out);
                self.lp_prev_out = lp;
                lp
            } else {
                hp
            };
            *sample = filtered;
        }

        // 2. Measure block RMS and adapt stationary noise floor.
        let block_rms = compute_rms_f32(samples);
        if !self.gate_open || block_rms < self.noise_floor * 1.5 {
            let adapt = if block_rms < self.noise_floor {
                0.15
            } else {
                0.04
            };
            self.noise_floor =
                (self.noise_floor + adapt * (block_rms - self.noise_floor)).clamp(0.002, 0.035);
        }

        // 3. Adaptive gate with hysteresis and hold time.
        let open_threshold = (self.noise_floor * open_mult).max(min_open);
        let close_threshold = (self.noise_floor * close_mult).max(min_close);
        let hold_samples = (self.sample_rate * hold_sec) as usize;

        if block_rms >= open_threshold {
            self.gate_open = true;
            self.hold_samples_remaining = hold_samples;
        } else if self.gate_open {
            if block_rms >= close_threshold {
                self.hold_samples_remaining = hold_samples;
            } else if self.hold_samples_remaining > samples.len() {
                self.hold_samples_remaining -= samples.len();
            } else {
                self.hold_samples_remaining = 0;
                self.gate_open = false;
            }
        }

        // 4. Smooth attack / release gain envelope.
        let target_gain = if self.gate_open { 1.0 } else { closed_gain };
        let attack_coeff = 1.0 - (-dt / 0.006).exp();
        let release_coeff = 1.0 - (-dt / 0.080).exp();

        for sample in samples.iter_mut() {
            let coeff = if target_gain > self.gain {
                attack_coeff
            } else {
                release_coeff
            };
            self.gain += coeff * (target_gain - self.gain);
            *sample *= self.gain;
        }
    }
}

/// Computes normalized RMS amplitude in `[0.0, 1.0]` for a slice of `f32` audio samples.
pub fn compute_rms_f32(samples: &[f32]) -> f32 {
    if samples.is_empty() {
        return 0.0;
    }
    let sum_sq: f64 = samples
        .iter()
        .map(|&s| {
            let v = f64::from(s);
            v * v
        })
        .sum();
    let rms = (sum_sq / samples.len() as f64).sqrt() as f32;
    rms.clamp(0.0, 1.0)
}

fn enumerate_devices(is_input: bool) -> Vec<AudioDeviceInfo> {
    let host = cpal::default_host();
    let default_name = if is_input {
        host.default_input_device().and_then(|d| d.name().ok())
    } else {
        host.default_output_device().and_then(|d| d.name().ok())
    };

    let devices_iter = if is_input {
        host.input_devices()
    } else {
        host.output_devices()
    };

    let Ok(devices) = devices_iter else {
        return Vec::new();
    };

    let mut result = Vec::new();
    for (idx, device) in devices.enumerate() {
        let name = device
            .name()
            .unwrap_or_else(|_| format!("Audio Device {}", idx + 1));
        let is_default = default_name.as_deref() == Some(name.as_str());
        result.push(AudioDeviceInfo {
            id: name.clone(),
            name,
            is_default,
            is_input,
        });
    }
    result
}

fn find_cpal_device(device_id: Option<&str>, is_input: bool) -> Option<Device> {
    let host = cpal::default_host();
    if let Some(target) = device_id {
        let iter = if is_input {
            host.input_devices().ok()
        } else {
            host.output_devices().ok()
        };
        if let Some(devices) = iter {
            for dev in devices {
                if dev.name().ok().as_deref() == Some(target) {
                    return Some(dev);
                }
            }
        }
    }
    if is_input {
        host.default_input_device()
    } else {
        host.default_output_device()
    }
}

fn open_output_stream(device_id: Option<&str>) -> Option<(OutputStream, OutputStreamHandle)> {
    if let Some(id) = device_id {
        if let Some(dev) = find_cpal_device(Some(id), false) {
            match OutputStream::try_from_device(&dev) {
                Ok(pair) => return Some(pair),
                Err(err) => warn!("Failed to open selected output device '{id}': {err}"),
            }
        }
    }
    match OutputStream::try_default() {
        Ok(pair) => Some(pair),
        Err(err) => {
            warn!("No default audio output device available (headless?): {err}");
            None
        }
    }
}

fn downmix_to_mono_into(interleaved: &[f32], channels: usize, out: &mut Vec<f32>) {
    out.clear();
    if channels <= 1 {
        out.extend_from_slice(interleaved);
        return;
    }
    let inv = 1.0 / channels as f32;
    for frame in interleaved.chunks(channels) {
        let sum: f32 = frame.iter().copied().sum();
        out.push(sum * inv);
    }
}

fn forward_cleaned_mic_samples(
    samples: &[f32],
    resampler: &mut LinearResampler,
    voice_tx: &Arc<RwLock<Option<tokio::sync::mpsc::Sender<Vec<f32>>>>>,
) {
    let sender = voice_tx.read().ok().and_then(|g| g.clone());
    if let Some(tx) = sender {
        let resampled = resampler.resample(samples);
        if !resampled.is_empty() {
            let _ = tx.try_send(resampled);
        }
    }
}

fn start_microphone_stream(
    device_id: Option<&str>,
    muted: Arc<AtomicBool>,
    noise_mode: Arc<AtomicU8>,
    rms_bits: Arc<AtomicU32>,
    voice_tx: Arc<RwLock<Option<tokio::sync::mpsc::Sender<Vec<f32>>>>>,
) -> Option<Stream> {
    let device = find_cpal_device(device_id, true)?;
    let config = match device.default_input_config() {
        Ok(cfg) => cfg,
        Err(err) => {
            warn!("Could not query default input config: {err}");
            return None;
        }
    };

    let sample_rate = config.sample_rate().0 as f32;
    let channels = usize::from(config.channels().max(1));
    let initial_mode = decode_noise_mode(noise_mode.load(Ordering::Relaxed));

    let err_fn = |err| {
        warn!("Audio input stream error: {err}");
    };

    let stream_res = match config.sample_format() {
        SampleFormat::F32 => {
            let m = Arc::clone(&muted);
            let nm = Arc::clone(&noise_mode);
            let r = Arc::clone(&rms_bits);
            let vtx = Arc::clone(&voice_tx);
            let mut dsp = NoiseSuppressorDsp::new(sample_rate, initial_mode);
            let mut resampler = LinearResampler::new(sample_rate, VOICE_SAMPLE_RATE_HZ as f32);
            let mut mono = Vec::<f32>::with_capacity(2048);
            device.build_input_stream(
                &config.into(),
                move |data: &[f32], _| {
                    let level = if m.load(Ordering::Relaxed) || data.is_empty() {
                        0.0
                    } else {
                        dsp.set_mode(decode_noise_mode(nm.load(Ordering::Relaxed)));
                        downmix_to_mono_into(data, channels, &mut mono);
                        dsp.process_buffer(&mut mono);
                        forward_cleaned_mic_samples(&mono, &mut resampler, &vtx);
                        compute_rms_f32(&mono)
                    };
                    r.store(level.to_bits(), Ordering::Relaxed);
                },
                err_fn,
                None,
            )
        }
        SampleFormat::I16 => {
            let m = Arc::clone(&muted);
            let nm = Arc::clone(&noise_mode);
            let r = Arc::clone(&rms_bits);
            let vtx = Arc::clone(&voice_tx);
            let mut dsp = NoiseSuppressorDsp::new(sample_rate, initial_mode);
            let mut resampler = LinearResampler::new(sample_rate, VOICE_SAMPLE_RATE_HZ as f32);
            let mut raw_f32 = Vec::<f32>::with_capacity(4096);
            let mut mono = Vec::<f32>::with_capacity(2048);
            device.build_input_stream(
                &config.into(),
                move |data: &[i16], _| {
                    let level = if m.load(Ordering::Relaxed) || data.is_empty() {
                        0.0
                    } else {
                        dsp.set_mode(decode_noise_mode(nm.load(Ordering::Relaxed)));
                        raw_f32.clear();
                        raw_f32.extend(data.iter().map(|&s| f32::from(s) / f32::from(i16::MAX)));
                        downmix_to_mono_into(&raw_f32, channels, &mut mono);
                        dsp.process_buffer(&mut mono);
                        forward_cleaned_mic_samples(&mono, &mut resampler, &vtx);
                        compute_rms_f32(&mono)
                    };
                    r.store(level.to_bits(), Ordering::Relaxed);
                },
                err_fn,
                None,
            )
        }
        SampleFormat::U16 => {
            let m = Arc::clone(&muted);
            let nm = Arc::clone(&noise_mode);
            let r = Arc::clone(&rms_bits);
            let vtx = Arc::clone(&voice_tx);
            let mut dsp = NoiseSuppressorDsp::new(sample_rate, initial_mode);
            let mut resampler = LinearResampler::new(sample_rate, VOICE_SAMPLE_RATE_HZ as f32);
            let mut raw_f32 = Vec::<f32>::with_capacity(4096);
            let mut mono = Vec::<f32>::with_capacity(2048);
            device.build_input_stream(
                &config.into(),
                move |data: &[u16], _| {
                    let level = if m.load(Ordering::Relaxed) || data.is_empty() {
                        0.0
                    } else {
                        dsp.set_mode(decode_noise_mode(nm.load(Ordering::Relaxed)));
                        raw_f32.clear();
                        raw_f32.extend(data.iter().map(|&s| (f32::from(s) - 32768.0) / 32768.0));
                        downmix_to_mono_into(&raw_f32, channels, &mut mono);
                        dsp.process_buffer(&mut mono);
                        forward_cleaned_mic_samples(&mono, &mut resampler, &vtx);
                        compute_rms_f32(&mono)
                    };
                    r.store(level.to_bits(), Ordering::Relaxed);
                },
                err_fn,
                None,
            )
        }
        other => {
            warn!("Unsupported input sample format: {other:?}");
            return None;
        }
    };

    match stream_res {
        Ok(stream) => {
            if let Err(err) = stream.play() {
                warn!("Failed to start microphone capture stream: {err}");
                return None;
            }
            Some(stream)
        }
        Err(err) => {
            warn!("Failed to build microphone capture stream: {err}");
            None
        }
    }
}

fn audio_worker_loop(
    rx: mpsc::Receiver<AudioCommand>,
    muted: Arc<AtomicBool>,
    noise_mode: Arc<AtomicU8>,
    rms_bits: Arc<AtomicU32>,
    voice_tx: Arc<RwLock<Option<tokio::sync::mpsc::Sender<Vec<f32>>>>>,
) {
    let mut selected_output: Option<String> = None;
    let mut output_pair: Option<(OutputStream, OutputStreamHandle)> = None;
    let mut music_sink: Option<Sink> = None;
    let mut current_music: Option<(u16, u32, Arc<Vec<f32>>)> = None;
    let mut soundpad_sinks: Vec<Sink> = Vec::new();
    let mut voice_sinks: HashMap<String, Sink> = HashMap::new();
    let mut participant_volumes: HashMap<String, f32> = HashMap::new();
    let mut music_volume: f32 = 0.7;
    let mut deafened = false;
    let mut _input_stream: Option<Stream> = None;

    let ensure_output = |pair: &mut Option<(OutputStream, OutputStreamHandle)>,
                         selected: &Option<String>| {
        if pair.is_none() {
            *pair = open_output_stream(selected.as_deref());
        }
    };

    while let Ok(cmd) = rx.recv() {
        // Prune finished soundpad sinks to avoid unbounded growth.
        soundpad_sinks.retain(|sink| !sink.empty());

        match cmd {
            AudioCommand::SetOutputDevice(device_id) => {
                selected_output = device_id;
                music_sink = None;
                soundpad_sinks.clear();
                for (_, sink) in voice_sinks.drain() {
                    sink.stop();
                }
                output_pair = open_output_stream(selected_output.as_deref());
            }
            AudioCommand::PlayDecodedMusic {
                channels,
                sample_rate,
                samples,
                volume,
                start_position_ms,
            } => {
                music_volume = volume;
                current_music = Some((channels, sample_rate, Arc::clone(&samples)));
                ensure_output(&mut output_pair, &selected_output);
                if let Some((_, ref handle)) = output_pair {
                    if let Some(old) = music_sink.take() {
                        old.stop();
                    }
                    let frame_offset =
                        ((u128::from(start_position_ms) * u128::from(sample_rate)) / 1000) as usize;
                    let sample_offset = frame_offset
                        .saturating_mul(usize::from(channels))
                        .min(samples.len());
                    match Sink::try_new(handle) {
                        Ok(sink) => {
                            sink.set_volume(if deafened { 0.0 } else { music_volume });
                            sink.append(SamplesBuffer::new(
                                channels,
                                sample_rate,
                                samples[sample_offset..].to_vec(),
                            ));
                            sink.play();
                            music_sink = Some(sink);
                        }
                        Err(err) => warn!("Failed to create music sink: {err}"),
                    }
                }
            }
            AudioCommand::SeekMusic(position_ms) => {
                if let Some((channels, sample_rate, ref samples)) = current_music {
                    ensure_output(&mut output_pair, &selected_output);
                    if let Some((_, ref handle)) = output_pair {
                        let was_paused = music_sink.as_ref().is_some_and(Sink::is_paused);
                        if let Some(old) = music_sink.take() {
                            old.stop();
                        }
                        let frame_offset =
                            ((u128::from(position_ms) * u128::from(sample_rate)) / 1000) as usize;
                        let sample_offset = frame_offset
                            .saturating_mul(usize::from(channels))
                            .min(samples.len());
                        if let Ok(sink) = Sink::try_new(handle) {
                            sink.set_volume(if deafened { 0.0 } else { music_volume });
                            sink.append(SamplesBuffer::new(
                                channels,
                                sample_rate,
                                samples[sample_offset..].to_vec(),
                            ));
                            if was_paused {
                                sink.pause();
                            } else {
                                sink.play();
                            }
                            music_sink = Some(sink);
                        }
                    }
                }
            }
            AudioCommand::PauseMusic => {
                if let Some(ref sink) = music_sink {
                    sink.pause();
                }
            }
            AudioCommand::ResumeMusic => {
                if let Some(ref sink) = music_sink {
                    sink.play();
                }
            }
            AudioCommand::StopMusic => {
                current_music = None;
                if let Some(sink) = music_sink.take() {
                    sink.stop();
                }
            }
            AudioCommand::SetMusicVolume(volume) => {
                music_volume = volume;
                if let Some(ref sink) = music_sink {
                    sink.set_volume(if deafened { 0.0 } else { music_volume });
                }
            }
            AudioCommand::PlaySoundpad { bytes, volume } => {
                ensure_output(&mut output_pair, &selected_output);
                if let Some((_, ref handle)) = output_pair {
                    while soundpad_sinks.len() >= MAX_CONCURRENT_SOUNDPAD_SINKS {
                        let oldest = soundpad_sinks.remove(0);
                        oldest.stop();
                    }
                    match (Sink::try_new(handle), Decoder::new(Cursor::new(bytes))) {
                        (Ok(sink), Ok(source)) => {
                            sink.set_volume(if deafened { 0.0 } else { volume });
                            sink.append(source);
                            sink.play();
                            soundpad_sinks.push(sink);
                        }
                        (Err(err), _) => warn!("Failed to create soundpad sink: {err}"),
                        (_, Err(err)) => warn!("Failed to decode soundpad audio: {err}"),
                    }
                }
            }
            AudioCommand::PlayVoiceFrame { user_id, samples } => {
                if samples.is_empty() {
                    continue;
                }
                ensure_output(&mut output_pair, &selected_output);
                if let Some((_, ref handle)) = output_pair {
                    let vol = if deafened {
                        0.0
                    } else {
                        participant_volumes.get(&user_id).copied().unwrap_or(1.0)
                    };
                    let sink = match voice_sinks.entry(user_id) {
                        std::collections::hash_map::Entry::Occupied(entry) => entry.into_mut(),
                        std::collections::hash_map::Entry::Vacant(entry) => {
                            match Sink::try_new(handle) {
                                Ok(new_sink) => {
                                    new_sink.set_volume(vol);
                                    new_sink.play();
                                    entry.insert(new_sink)
                                }
                                Err(err) => {
                                    warn!("Failed to create remote voice sink: {err}");
                                    continue;
                                }
                            }
                        }
                    };
                    sink.set_volume(vol);
                    if sink.len() < MAX_QUEUED_VOICE_BUFFERS_PER_PEER {
                        sink.append(SamplesBuffer::new(1, VOICE_SAMPLE_RATE_HZ, samples));
                    }
                }
            }
            AudioCommand::SetParticipantVolume { user_id, volume } => {
                participant_volumes.insert(user_id.clone(), volume);
                if let Some(sink) = voice_sinks.get(&user_id) {
                    sink.set_volume(if deafened { 0.0 } else { volume });
                }
            }
            AudioCommand::ClearVoicePeers => {
                for (_, sink) in voice_sinks.drain() {
                    sink.stop();
                }
            }
            AudioCommand::SetDeafened(is_deafened) => {
                deafened = is_deafened;
                if let Some(ref sink) = music_sink {
                    sink.set_volume(if deafened { 0.0 } else { music_volume });
                }
                if deafened {
                    for sink in &soundpad_sinks {
                        sink.set_volume(0.0);
                    }
                }
                for (uid, sink) in &voice_sinks {
                    let vol = participant_volumes.get(uid).copied().unwrap_or(1.0);
                    sink.set_volume(if deafened { 0.0 } else { vol });
                }
            }
            AudioCommand::StartInputCapture(device_id) => {
                let _ = _input_stream.take();
                _input_stream = start_microphone_stream(
                    device_id.as_deref(),
                    Arc::clone(&muted),
                    Arc::clone(&noise_mode),
                    Arc::clone(&rms_bits),
                    Arc::clone(&voice_tx),
                );
            }
            AudioCommand::StopInputCapture => {
                let _ = _input_stream.take();
                rms_bits.store(0.0f32.to_bits(), Ordering::Relaxed);
            }
            AudioCommand::Shutdown => {
                debug!("Shutting down audio worker thread");
                let _ = _input_stream.take();
                if let Some(sink) = music_sink.take() {
                    sink.stop();
                }
                for sink in soundpad_sinks.drain(..) {
                    sink.stop();
                }
                for (_, sink) in voice_sinks.drain() {
                    sink.stop();
                }
                break;
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn manages_mute_deafen_and_participant_volumes_safely() {
        let engine = NativeAudioEngine::new();
        assert!(!engine.is_muted());
        assert!(!engine.is_deafened());
        assert_eq!(engine.participant_volume("peer-1"), 1.0);

        engine.set_muted(true).expect("mute");
        assert!(engine.is_muted());
        assert_eq!(engine.input_level(), 0.0);

        engine.set_deafened(true).expect("deafen");
        assert!(engine.is_deafened());

        engine
            .set_participant_volume("peer-1", 1.5)
            .expect("set peer volume");
        assert!((engine.participant_volume("peer-1") - 1.5).abs() < 0.001);

        // Clamping checks
        engine
            .set_participant_volume("peer-high", 5.0)
            .expect("clamp high");
        assert_eq!(engine.participant_volume("peer-high"), 2.0);

        engine
            .set_participant_volume("peer-low", -1.0)
            .expect("clamp low");
        assert_eq!(engine.participant_volume("peer-low"), 0.0);

        engine.set_music_volume(0.45).expect("set music volume");
        assert!((engine.music_volume() - 0.45).abs() < 0.001);
    }

    #[test]
    fn lists_devices_without_panicking_even_in_headless_env() {
        let engine = NativeAudioEngine::new();
        let inputs = engine.list_input_devices().expect("list inputs");
        let outputs = engine.list_output_devices().expect("list outputs");

        for dev in &inputs {
            assert!(dev.is_input);
            assert!(!dev.name.is_empty());
        }
        for dev in &outputs {
            assert!(!dev.is_input);
            assert!(!dev.name.is_empty());
        }
    }

    #[test]
    fn computes_rms_for_silence_and_signal() {
        assert_eq!(compute_rms_f32(&[]), 0.0);
        assert_eq!(compute_rms_f32(&[0.0, 0.0, 0.0]), 0.0);
        assert!((compute_rms_f32(&[0.5, -0.5, 0.5, -0.5]) - 0.5).abs() < 0.001);
        assert_eq!(compute_rms_f32(&[2.0, -2.0]), 1.0);
    }

    #[test]
    fn validates_audio_stream_url_scheme_and_loopback() {
        assert!(validate_audio_stream_url("https://diegovps.tech/api/v1/soundpad/1/audio").is_ok());
        assert!(validate_audio_stream_url("http://localhost:3101/api/v1/music/stream").is_ok());
        assert!(validate_audio_stream_url("http://127.0.0.1:3101/audio.wav").is_ok());
        assert!(validate_audio_stream_url("http://[::1]:3101/audio.wav").is_ok());

        assert!(validate_audio_stream_url("http://diegovps.tech/audio.wav").is_err());
        assert!(validate_audio_stream_url("http://192.168.1.10/audio.wav").is_err());
        assert!(validate_audio_stream_url("file:///etc/passwd").is_err());
        assert!(validate_audio_stream_url("   ").is_err());
    }

    #[test]
    fn validates_youtube_video_id_strictly() {
        assert!(validate_youtube_video_id("dQw4w9WgXcQ").is_ok());
        assert!(validate_youtube_video_id("aB_12-34XyZ").is_ok());

        assert!(validate_youtube_video_id("").is_err());
        assert!(validate_youtube_video_id("short").is_err());
        assert!(validate_youtube_video_id("toolong12345").is_err());
        assert!(validate_youtube_video_id("../etc/pass").is_err());
        assert!(validate_youtube_video_id("abc;rm -rf/").is_err());
        assert!(validate_youtube_video_id("--exec=calc").is_err());
        assert!(validate_youtube_video_id("dQw4w9WgXcé").is_err());
    }

    #[tokio::test]
    async fn seek_music_command_succeeds_when_idle() {
        let engine = NativeAudioEngine::new();
        engine.seek_music(15_000).await.expect("seek when idle");
    }

    #[test]
    fn noise_suppressor_off_is_direct_bypass() {
        let mut dsp = NoiseSuppressorDsp::new(48_000.0, NoiseSuppressionMode::Off);
        let original = vec![0.005_f32, -0.005, 0.004, -0.004];
        let mut buf = original.clone();
        dsp.process_buffer(&mut buf);
        assert_eq!(buf, original);
    }

    #[test]
    fn noise_suppressor_attenuates_low_level_noise_and_preserves_voice() {
        let sample_rate = 48_000.0_f32;
        let block_len = 480; // 10 ms blocks

        for mode in [NoiseSuppressionMode::Standard, NoiseSuppressionMode::Strong] {
            let mut dsp = NoiseSuppressorDsp::new(sample_rate, mode);

            // Feed 400 ms of low-level 60 Hz hum / stationary background noise.
            let mut last_noise_rms = 0.0_f32;
            for block_idx in 0..40 {
                let mut noise: Vec<f32> = (0..block_len)
                    .map(|i| {
                        let t = (block_idx * block_len + i) as f32 / sample_rate;
                        0.007 * (TAU * 60.0 * t).sin() + 0.003 * (TAU * 220.0 * t).sin()
                    })
                    .collect();
                let raw_rms = compute_rms_f32(&noise);
                dsp.process_buffer(&mut noise);
                last_noise_rms = compute_rms_f32(&noise);
                if block_idx == 39 {
                    assert!(
                        last_noise_rms < raw_rms * 0.25,
                        "Expected {:?} to attenuate low-level noise: raw={raw_rms}, out={last_noise_rms}",
                        mode
                    );
                }
            }

            // Now feed 150 ms of clear voice-band 440 Hz signal and ensure it passes through.
            let mut last_voice_rms = 0.0_f32;
            let mut last_raw_voice_rms = 0.0_f32;
            for block_idx in 0..15 {
                let mut voice: Vec<f32> = (0..block_len)
                    .map(|i| {
                        let t = (block_idx * block_len + i) as f32 / sample_rate;
                        0.25 * (TAU * 440.0 * t).sin()
                    })
                    .collect();
                last_raw_voice_rms = compute_rms_f32(&voice);
                dsp.process_buffer(&mut voice);
                last_voice_rms = compute_rms_f32(&voice);
            }
            assert!(
                last_voice_rms > last_raw_voice_rms * 0.75,
                "Expected {:?} to preserve voice signal: raw={last_raw_voice_rms}, out={last_voice_rms}",
                mode
            );
            assert!(last_voice_rms > last_noise_rms * 10.0);
        }
    }

    #[test]
    fn engine_updates_noise_suppression_mode() {
        let engine = NativeAudioEngine::new();
        assert_eq!(
            engine.noise_suppression_mode(),
            NoiseSuppressionMode::Strong
        );
        engine
            .set_noise_suppression(NoiseSuppressionMode::Standard)
            .expect("set standard");
        assert_eq!(
            engine.noise_suppression_mode(),
            NoiseSuppressionMode::Standard
        );
        engine
            .set_noise_suppression(NoiseSuppressionMode::Off)
            .expect("set off");
        assert_eq!(engine.noise_suppression_mode(), NoiseSuppressionMode::Off);
    }

    #[test]
    fn decode_audio_rejects_empty_and_invalid_bytes() {
        assert!(decode_audio_to_samples(Vec::new(), Some("m4a")).is_err());
        assert!(decode_audio_to_samples(b"not valid audio".to_vec(), Some("m4a")).is_err());
    }

    #[test]
    fn decodes_cached_youtube_dash_m4a_when_present() {
        let cached = voxa_cache_root()
            .join("music-cache")
            .join("b-PhvPKgWjY.m4a");
        if !cached.is_file() {
            return;
        }
        let bytes = std::fs::read(&cached).expect("read cached dash m4a");
        let (channels, sample_rate, samples) =
            decode_audio_to_samples(bytes, Some("m4a")).expect("decode YouTube DASH M4A");
        assert!(channels >= 1);
        assert!(sample_rate >= 22_050);
        assert!(
            samples.len() > 100_000,
            "Expected >100k decoded samples, got {}",
            samples.len()
        );
        let rms = compute_rms_f32(&samples[..samples.len().min(48_000)]);
        assert!(rms > 0.0001, "Expected non-silent PCM, got rms={rms}");
    }
}
