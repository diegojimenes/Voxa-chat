//! Cross-platform native audio engine for Windows (WASAPI) and Linux (ALSA/Pulse/PipeWire).
//!
//! Implements [`voxa_domain::ports::AudioEnginePort`] using `cpal` for device enumeration
//! and optional microphone RMS metering, and `rodio` inside a dedicated non-`Send` worker
//! thread for music and soundpad playback.

use std::collections::HashMap;
use std::io::Cursor;
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use std::sync::{mpsc, Arc, Mutex, RwLock};
use std::thread::JoinHandle;
use std::time::Duration;

use async_trait::async_trait;
use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use cpal::{Device, SampleFormat, Stream};
use reqwest::redirect::Policy as RedirectPolicy;
use reqwest::{Client, Url};
use rodio::{Decoder, OutputStream, OutputStreamHandle, Sink};
use tracing::{debug, warn};
use voxa_domain::errors::{DomainError, DomainResult};
use voxa_domain::models::AudioDeviceInfo;
use voxa_domain::ports::AudioEnginePort;

const HTTP_AUDIO_TIMEOUT: Duration = Duration::from_secs(30);
const MAX_MUSIC_AUDIO_BYTES: usize = 32 * 1024 * 1024; // 32 MiB cap for music streams
const MAX_SOUNDPAD_AUDIO_BYTES: usize = 5 * 1024 * 1024; // 5 MiB cap for soundpad clips
const MAX_CONCURRENT_SOUNDPAD_SINKS: usize = 8;
const AUDIO_COMMAND_QUEUE_CAPACITY: usize = 64;

#[derive(Debug)]
enum AudioCommand {
    SetOutputDevice(Option<String>),
    PlayMusic { bytes: Vec<u8>, volume: f32 },
    PauseMusic,
    ResumeMusic,
    StopMusic,
    SetMusicVolume(f32),
    PlaySoundpad { bytes: Vec<u8>, volume: f32 },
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
    /// Stored as `f32::to_bits()`.
    input_rms_bits: Arc<AtomicU32>,
    state: Arc<RwLock<EngineState>>,
    cmd_tx: Mutex<mpsc::SyncSender<AudioCommand>>,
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
        let worker_rms = Arc::clone(&input_rms_bits);

        let worker_handle = std::thread::Builder::new()
            .name("voxa-audio-worker".to_string())
            .spawn(move || {
                audio_worker_loop(cmd_rx, worker_muted, worker_rms);
            })
            .ok();

        Self {
            http_client,
            muted,
            deafened,
            input_rms_bits,
            state,
            cmd_tx: Mutex::new(cmd_tx),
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

    fn set_participant_volume(&self, user_id: &str, volume: f32) -> DomainResult<()> {
        let clamped = clamp_participant_volume(volume);
        let mut guard = self
            .state
            .write()
            .map_err(|_| DomainError::Audio("Audio state lock poisoned".to_string()))?;
        guard
            .participant_volumes
            .insert(user_id.to_string(), clamped);
        Ok(())
    }

    async fn play_music_stream(&self, url: &str, volume: f32) -> DomainResult<()> {
        let clamped = clamp_unit_volume(volume);
        if let Ok(mut guard) = self.state.write() {
            guard.music_volume = clamped;
        }
        let bytes = self.fetch_audio_bytes(url, MAX_MUSIC_AUDIO_BYTES).await?;
        self.send_cmd(AudioCommand::PlayMusic {
            bytes,
            volume: clamped,
        })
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

fn start_microphone_stream(
    device_id: Option<&str>,
    muted: Arc<AtomicBool>,
    rms_bits: Arc<AtomicU32>,
) -> Option<Stream> {
    let device = find_cpal_device(device_id, true)?;
    let config = match device.default_input_config() {
        Ok(cfg) => cfg,
        Err(err) => {
            warn!("Could not query default input config: {err}");
            return None;
        }
    };

    let err_fn = |err| {
        warn!("Audio input stream error: {err}");
    };

    let stream_res = match config.sample_format() {
        SampleFormat::F32 => {
            let m = Arc::clone(&muted);
            let r = Arc::clone(&rms_bits);
            device.build_input_stream(
                &config.into(),
                move |data: &[f32], _| {
                    let level = if m.load(Ordering::Relaxed) {
                        0.0
                    } else {
                        compute_rms_f32(data)
                    };
                    r.store(level.to_bits(), Ordering::Relaxed);
                },
                err_fn,
                None,
            )
        }
        SampleFormat::I16 => {
            let m = Arc::clone(&muted);
            let r = Arc::clone(&rms_bits);
            device.build_input_stream(
                &config.into(),
                move |data: &[i16], _| {
                    let level = if m.load(Ordering::Relaxed) || data.is_empty() {
                        0.0
                    } else {
                        let sum_sq: f64 = data
                            .iter()
                            .map(|&s| {
                                let norm = f64::from(s) / f64::from(i16::MAX);
                                norm * norm
                            })
                            .sum();
                        ((sum_sq / data.len() as f64).sqrt() as f32).clamp(0.0, 1.0)
                    };
                    r.store(level.to_bits(), Ordering::Relaxed);
                },
                err_fn,
                None,
            )
        }
        SampleFormat::U16 => {
            let m = Arc::clone(&muted);
            let r = Arc::clone(&rms_bits);
            device.build_input_stream(
                &config.into(),
                move |data: &[u16], _| {
                    let level = if m.load(Ordering::Relaxed) || data.is_empty() {
                        0.0
                    } else {
                        let sum_sq: f64 = data
                            .iter()
                            .map(|&s| {
                                let norm = (f64::from(s) - 32768.0) / 32768.0;
                                norm * norm
                            })
                            .sum();
                        ((sum_sq / data.len() as f64).sqrt() as f32).clamp(0.0, 1.0)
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
    rms_bits: Arc<AtomicU32>,
) {
    let mut selected_output: Option<String> = None;
    let mut output_pair: Option<(OutputStream, OutputStreamHandle)> = None;
    let mut music_sink: Option<Sink> = None;
    let mut soundpad_sinks: Vec<Sink> = Vec::new();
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
                output_pair = open_output_stream(selected_output.as_deref());
            }
            AudioCommand::PlayMusic { bytes, volume } => {
                music_volume = volume;
                ensure_output(&mut output_pair, &selected_output);
                if let Some((_, ref handle)) = output_pair {
                    if let Some(old) = music_sink.take() {
                        old.stop();
                    }
                    match (Sink::try_new(handle), Decoder::new(Cursor::new(bytes))) {
                        (Ok(sink), Ok(source)) => {
                            sink.set_volume(if deafened { 0.0 } else { music_volume });
                            sink.append(source);
                            sink.play();
                            music_sink = Some(sink);
                        }
                        (Err(err), _) => warn!("Failed to create music sink: {err}"),
                        (_, Err(err)) => warn!("Failed to decode music stream: {err}"),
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
            }
            AudioCommand::StartInputCapture(device_id) => {
                let _ = _input_stream.take();
                _input_stream = start_microphone_stream(
                    device_id.as_deref(),
                    Arc::clone(&muted),
                    Arc::clone(&rms_bits),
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
}
