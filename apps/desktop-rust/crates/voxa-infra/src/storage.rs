use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};

use async_trait::async_trait;
use directories::ProjectDirs;
use voxa_domain::errors::{DomainError, DomainResult};
use voxa_domain::ports::{AppPreferences, StoragePort, StoredSession};

use crate::http::DEFAULT_PROD_API_URL;

static TMP_NONCE_COUNTER: AtomicU64 = AtomicU64::new(1);

/// Default production WebSocket origin for Voxa.
pub const DEFAULT_PROD_WS_URL: &str = "wss://diegovps.tech";

const SESSION_FILE_NAME: &str = "session.json";
const PREFERENCES_FILE_NAME: &str = "preferences.json";

/// Resolves the API base URL from `VOXA_API_URL`, falling back to [`DEFAULT_PROD_API_URL`].
pub fn resolve_api_base_url() -> String {
    std::env::var("VOXA_API_URL")
        .ok()
        .map(|v| v.trim().trim_end_matches('/').to_string())
        .filter(|v| !v.is_empty())
        .unwrap_or_else(|| DEFAULT_PROD_API_URL.to_string())
}

/// Resolves the WebSocket base URL from `VOXA_WS_URL`, or derives it from `VOXA_API_URL`,
/// falling back to [`DEFAULT_PROD_WS_URL`].
pub fn resolve_ws_base_url() -> String {
    if let Ok(ws_env) = std::env::var("VOXA_WS_URL") {
        let trimmed = ws_env.trim().trim_end_matches('/');
        if !trimmed.is_empty() {
            return trimmed.to_string();
        }
    }

    if let Ok(api_env) = std::env::var("VOXA_API_URL") {
        let trimmed = api_env.trim().trim_end_matches('/');
        if !trimmed.is_empty() {
            return derive_ws_url_from_api(trimmed);
        }
    }

    DEFAULT_PROD_WS_URL.to_string()
}

/// Derives a `ws://` or `wss://` origin from an HTTP(S) API base URL.
pub fn derive_ws_url_from_api(api_url: &str) -> String {
    let trimmed = api_url.trim().trim_end_matches('/');
    if let Some(rest) = trimmed.strip_prefix("https://") {
        format!("wss://{rest}")
    } else if let Some(rest) = trimmed.strip_prefix("http://") {
        format!("ws://{rest}")
    } else if trimmed.starts_with("wss://") || trimmed.starts_with("ws://") {
        trimmed.to_string()
    } else {
        DEFAULT_PROD_WS_URL.to_string()
    }
}

/// Cross-platform local JSON storage for session credentials and user preferences.
#[derive(Debug, Clone)]
pub struct LocalJsonStorage {
    data_dir: PathBuf,
}

impl LocalJsonStorage {
    /// Creates storage backed by the OS-appropriate application config/data directory
    /// (`ProjectDirs::from("com", "voxa", "VoxaDesktop")`).
    pub fn new() -> DomainResult<Self> {
        let dir = ProjectDirs::from("com", "voxa", "VoxaDesktop")
            .map(|dirs| dirs.data_local_dir().to_path_buf())
            .ok_or_else(|| {
                DomainError::Storage(
                    "Could not resolve OS application data directory for VoxaDesktop".to_string(),
                )
            })?;
        Ok(Self { data_dir: dir })
    }

    /// Creates storage rooted at a specific directory (useful for tests or portable mode).
    pub fn with_dir(data_dir: impl Into<PathBuf>) -> Self {
        Self {
            data_dir: data_dir.into(),
        }
    }

    /// Returns the directory where JSON files are persisted.
    pub fn data_dir(&self) -> &Path {
        &self.data_dir
    }

    fn session_path(&self) -> PathBuf {
        self.data_dir.join(SESSION_FILE_NAME)
    }

    fn preferences_path(&self) -> PathBuf {
        self.data_dir.join(PREFERENCES_FILE_NAME)
    }

    async fn write_json_atomic(
        &self,
        path: &Path,
        payload: &[u8],
        restrict_permissions: bool,
    ) -> DomainResult<()> {
        let data_dir = self.data_dir.clone();
        let target_path = path.to_path_buf();
        let bytes = payload.to_vec();

        tokio::task::spawn_blocking(move || {
            ensure_dir_sync(&data_dir)?;

            let nanos = std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map(|d| d.as_nanos())
                .unwrap_or(0);
            let nonce = TMP_NONCE_COUNTER.fetch_add(1, Ordering::Relaxed);
            let tmp_name = format!(
                ".{}.tmp-{}-{}-{}",
                target_path
                    .file_name()
                    .and_then(|n| n.to_str())
                    .unwrap_or("voxa"),
                std::process::id(),
                nanos,
                nonce
            );
            let tmp_path = data_dir.join(tmp_name);

            let mut open_opts = std::fs::OpenOptions::new();
            open_opts.write(true).create_new(true);

            #[cfg(unix)]
            {
                use std::os::unix::fs::OpenOptionsExt;
                let mode = if restrict_permissions { 0o600 } else { 0o644 };
                open_opts.mode(mode);
            }

            #[cfg(not(unix))]
            let _ = restrict_permissions;

            let mut file = open_opts.open(&tmp_path).map_err(|err| {
                DomainError::Storage(format!("Failed to create temp file: {err}"))
            })?;

            let write_result = file.write_all(&bytes).and_then(|()| file.flush());
            drop(file);

            if let Err(err) = write_result {
                let _ = std::fs::remove_file(&tmp_path);
                return Err(DomainError::Storage(format!(
                    "Failed to write temp file: {err}"
                )));
            }

            if let Err(err) = std::fs::rename(&tmp_path, &target_path) {
                let _ = std::fs::remove_file(&tmp_path);
                return Err(DomainError::Storage(format!(
                    "Failed to replace storage file: {err}"
                )));
            }

            Ok(())
        })
        .await
        .map_err(|err| DomainError::Storage(format!("Storage worker task failed: {err}")))?
    }
}

fn ensure_dir_sync(data_dir: &Path) -> DomainResult<()> {
    #[cfg(unix)]
    {
        use std::os::unix::fs::{DirBuilderExt, PermissionsExt};
        let mut builder = std::fs::DirBuilder::new();
        builder.recursive(true).mode(0o700);
        builder
            .create(data_dir)
            .map_err(|err| DomainError::Storage(format!("Failed to create storage dir: {err}")))?;
        let perms = std::fs::Permissions::from_mode(0o700);
        std::fs::set_permissions(data_dir, perms).map_err(|err| {
            DomainError::Storage(format!("Failed to set 0700 dir permissions: {err}"))
        })?;
    }

    #[cfg(not(unix))]
    {
        std::fs::create_dir_all(data_dir)
            .map_err(|err| DomainError::Storage(format!("Failed to create storage dir: {err}")))?;
    }

    Ok(())
}

#[async_trait]
impl StoragePort for LocalJsonStorage {
    async fn load_session(&self) -> DomainResult<Option<StoredSession>> {
        let path = self.session_path();
        match tokio::fs::read(&path).await {
            Ok(bytes) => {
                let session = serde_json::from_slice::<StoredSession>(&bytes).map_err(|err| {
                    DomainError::Storage(format!("Failed to parse session.json: {err}"))
                })?;
                Ok(Some(session))
            }
            Err(err) if err.kind() == std::io::ErrorKind::NotFound => Ok(None),
            Err(err) => Err(DomainError::Storage(format!(
                "Failed to read session.json: {err}"
            ))),
        }
    }

    async fn save_session(&self, session: &StoredSession) -> DomainResult<()> {
        let bytes = serde_json::to_vec_pretty(session).map_err(|err| {
            DomainError::Storage(format!("Failed to serialize session: {err}"))
        })?;
        self.write_json_atomic(&self.session_path(), &bytes, true)
            .await
    }

    async fn clear_session(&self) -> DomainResult<()> {
        let path = self.session_path();
        match tokio::fs::remove_file(&path).await {
            Ok(()) => Ok(()),
            Err(err) if err.kind() == std::io::ErrorKind::NotFound => Ok(()),
            Err(err) => Err(DomainError::Storage(format!(
                "Failed to delete session.json: {err}"
            ))),
        }
    }

    async fn load_preferences(&self) -> DomainResult<AppPreferences> {
        let path = self.preferences_path();
        let mut prefs = match tokio::fs::read(&path).await {
            Ok(bytes) => serde_json::from_slice::<AppPreferences>(&bytes).map_err(|err| {
                DomainError::Storage(format!("Failed to parse preferences.json: {err}"))
            })?,
            Err(err) if err.kind() == std::io::ErrorKind::NotFound => AppPreferences {
                api_base_url: resolve_api_base_url(),
                ws_base_url: resolve_ws_base_url(),
                ..AppPreferences::default()
            },
            Err(err) => {
                return Err(DomainError::Storage(format!(
                    "Failed to read preferences.json: {err}"
                )));
            }
        };

        // Environment overrides always win when explicitly set.
        if let Ok(api_env) = std::env::var("VOXA_API_URL") {
            let trimmed = api_env.trim().trim_end_matches('/');
            if !trimmed.is_empty() {
                prefs.api_base_url = trimmed.to_string();
            }
        }
        if let Ok(ws_env) = std::env::var("VOXA_WS_URL") {
            let trimmed = ws_env.trim().trim_end_matches('/');
            if !trimmed.is_empty() {
                prefs.ws_base_url = trimmed.to_string();
            }
        }

        Ok(prefs)
    }

    async fn save_preferences(&self, preferences: &AppPreferences) -> DomainResult<()> {
        let bytes = serde_json::to_vec_pretty(preferences).map_err(|err| {
            DomainError::Storage(format!("Failed to serialize preferences: {err}"))
        })?;
        self.write_json_atomic(&self.preferences_path(), &bytes, false)
            .await
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use voxa_domain::models::UserDto;

    fn temp_storage_dir(label: &str) -> PathBuf {
        let nanos = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        std::env::temp_dir().join(format!("voxa-infra-test-{label}-{nanos}"))
    }

    #[tokio::test]
    async fn saves_loads_and_clears_session_in_temp_dir() {
        let dir = temp_storage_dir("session");
        let storage = LocalJsonStorage::with_dir(&dir);

        assert!(storage.load_session().await.unwrap().is_none());

        let session = StoredSession {
            access_token: "jwt-abc-123".to_string(),
            user: UserDto {
                id: "user-1".to_string(),
                username: "diego".to_string(),
                display_name: "Diego".to_string(),
                email: "diego@example.com".to_string(),
                avatar_url: None,
                online: true,
                bio: Some("Rust dev".to_string()),
                followers_count: Some(10),
                following_count: Some(5),
                connections_count: Some(3),
                is_following: None,
                created_at: "2026-01-01T00:00:00Z".to_string(),
            },
        };

        storage.save_session(&session).await.unwrap();
        let loaded = storage.load_session().await.unwrap().expect("session");
        assert_eq!(loaded, session);

        storage.clear_session().await.unwrap();
        assert!(storage.load_session().await.unwrap().is_none());

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[tokio::test]
    async fn loads_default_preferences_and_persists_changes() {
        let dir = temp_storage_dir("prefs");
        let storage = LocalJsonStorage::with_dir(&dir);

        let mut prefs = storage.load_preferences().await.unwrap();
        assert!(!prefs.api_base_url.is_empty());
        assert!(!prefs.ws_base_url.is_empty());

        prefs.muted = true;
        prefs.music_volume = 0.42;
        prefs.participant_volumes.insert("peer-1".to_string(), 1.25);

        storage.save_preferences(&prefs).await.unwrap();
        let reloaded = storage.load_preferences().await.unwrap();
        assert_eq!(reloaded.muted, true);
        assert!((reloaded.music_volume - 0.42).abs() < 0.001);
        assert_eq!(reloaded.participant_volumes.get("peer-1"), Some(&1.25));

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn derives_ws_url_from_api_url() {
        assert_eq!(
            derive_ws_url_from_api("https://diegovps.tech/"),
            "wss://diegovps.tech"
        );
        assert_eq!(
            derive_ws_url_from_api("http://127.0.0.1:3101"),
            "ws://127.0.0.1:3101"
        );
    }
}
