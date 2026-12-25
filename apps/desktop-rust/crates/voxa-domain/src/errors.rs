use serde::{Deserialize, Serialize};
use thiserror::Error;

/// Convenience result alias for the domain layer.
pub type DomainResult<T> = Result<T, DomainError>;

/// Domain-level error shared across application, infrastructure, audio, and UI layers.
#[derive(Debug, Clone, PartialEq, Error)]
pub enum DomainError {
    #[error("API error ({status}) [{code}]: {message}")]
    ApiError {
        code: String,
        message: String,
        status: u16,
    },

    #[error("Network error: {0}")]
    Network(String),

    #[error("Realtime error: {0}")]
    Realtime(String),

    #[error("Audio error: {0}")]
    Audio(String),

    #[error("Storage error: {0}")]
    Storage(String),

    #[error("Validation error: {0}")]
    Validation(String),

    #[error("Unauthorized: {0}")]
    Unauthorized(String),
}

impl DomainError {
    pub fn api(code: impl Into<String>, message: impl Into<String>, status: u16) -> Self {
        Self::ApiError {
            code: code.into(),
            message: message.into(),
            status,
        }
    }

    pub fn is_unauthorized(&self) -> bool {
        match self {
            Self::Unauthorized(_) => true,
            Self::ApiError { code, status, .. } => {
                *status == 401 || code == "UNAUTHORIZED" || code == "INVALID_CREDENTIALS"
            }
            _ => false,
        }
    }
}

/// Structured error payload returned by Voxa HTTP API and WebSocket ACKs.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ApiErrorPayload {
    pub code: String,
    pub message: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub details: Option<serde_json::Value>,
}

/// Wrapper returned by Voxa HTTP endpoints on non-2xx responses.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HttpErrorResponse {
    pub error: ApiErrorPayload,
}

impl HttpErrorResponse {
    pub fn into_domain_error(self, status: u16) -> DomainError {
        if status == 401 || self.error.code == "UNAUTHORIZED" {
            return DomainError::ApiError {
                code: self.error.code,
                message: self.error.message,
                status,
            };
        }
        DomainError::ApiError {
            code: self.error.code,
            message: self.error.message,
            status,
        }
    }
}

/// Standard WebSocket acknowledgement envelope (`WsAck<T>` in `@voxa/contracts`).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(untagged)]
pub enum WsAck<T> {
    Ok { ok: bool, data: T },
    Err { ok: bool, error: ApiErrorPayload },
}

impl<T> WsAck<T> {
    pub fn into_result(self) -> DomainResult<T> {
        match self {
            Self::Ok { ok: true, data } => Ok(data),
            Self::Ok { ok: false, .. } => Err(DomainError::Realtime(
                "WebSocket ACK returned ok=false without error payload".to_string(),
            )),
            Self::Err { error, .. } => Err(DomainError::ApiError {
                code: error.code,
                message: error.message,
                status: 400,
            }),
        }
    }
}
