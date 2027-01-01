use std::{
    env,
    io::{Read, Write},
    path::{Path, PathBuf},
    process::Stdio,
    sync::mpsc as std_mpsc,
    thread,
    time::Duration,
};

use chrono::{DateTime, Local, TimeZone, Utc};
use portable_pty::{native_pty_system, CommandBuilder, PtySize};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tokio::{
    process::Command,
    sync::{mpsc, oneshot},
    time::{sleep, timeout},
};
use tokio_util::sync::CancellationToken;

use crate::{
    runtime::AppHandle,
    services::{WorkspaceState, WorkspaceTabStatus},
    sessions::{
        reconnect::ReconnectPolicy,
        terminal::{decode_terminal, emit_terminal_data, encode_terminal, set_terminal_state},
        TransferFileStat, WorkerCmd,
    },
};

const DEFAULT_ADB_COLS: u16 = 80;
const DEFAULT_ADB_ROWS: u16 = 24;
const ADB_SHORT_TIMEOUT: Duration = Duration::from_secs(15);
const ADB_FILE_TIMEOUT: Duration = Duration::from_secs(60);
const ADB_INSTALL_TIMEOUT: Duration = Duration::from_secs(300);

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct AdbDeviceInfo {
    pub serial: String,
    pub state: String,
    pub transport: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub model: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub product: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub device: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub transport_id: Option<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct AdbDeviceDetails {
    pub serial: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub model: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub manufacturer: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub android_version: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub sdk_version: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub abi: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub battery_level: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub is_root: Option<bool>,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct AdbCommandResult {
    pub ok: bool,
    pub stdout: String,
    pub stderr: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub exit_code: Option<i32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub saved_path: Option<String>,
}

#[derive(Clone, Debug)]
pub struct AdbConfig {
    pub binary: String,
    pub transport: String,
    pub host: String,
    pub port: u16,
    pub serial: Option<String>,
    pub shell_command: Option<String>,
    pub auto_root: bool,
    pub encoding: String,
    pub initial_remote_path: String,
}

impl AdbConfig {
    pub fn from_profile(profile: &Value) -> Self {
        let custom_bin = profile
            .get("adbPath")
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|v| !v.is_empty());
        let binary = resolve_adb_binary(custom_bin);
        let transport = profile
            .get("adbTransport")
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|v| matches!(*v, "usb" | "tcpip"))
            .unwrap_or("usb")
            .to_string();
        let host = profile
            .get("host")
            .and_then(Value::as_str)
            .map(str::trim)
            .unwrap_or_default()
            .to_string();
        let port = profile
            .get("port")
            .and_then(Value::as_u64)
            .and_then(|p| u16::try_from(p).ok())
            .filter(|p| *p > 0)
            .unwrap_or(5555);
        let serial = profile
            .get("adbSerial")
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|v| !v.is_empty())
            .map(ToOwned::to_owned)
            .or_else(|| {
                if transport == "tcpip" && !host.is_empty() {
                    Some(format!("{host}:{port}"))
                } else {
                    None
                }
            });
        let shell_command = profile
            .get("adbShellCommand")
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|v| !v.is_empty())
            .map(ToOwned::to_owned);
        let auto_root = profile
            .get("adbAutoRoot")
            .and_then(Value::as_bool)
            .unwrap_or(false);
        let encoding = profile
            .get("encoding")
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|v| !v.is_empty())
            .unwrap_or("utf-8")
            .to_string();
        let initial_remote_path = profile
            .get("remotePath")
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|v| !v.is_empty())
            .map(normalize_adb_remote_path)
            .unwrap_or_else(|| "/sdcard".to_string());

        Self {
            binary,
            transport,
            host,
            port,
            serial,
            shell_command,
            auto_root,
            encoding,
            initial_remote_path,
        }
    }

    pub fn tcpip_endpoint(&self) -> Option<String> {
        if self.transport == "tcpip" && !self.host.is_empty() {
            Some(format!("{}:{}", self.host, self.port))
        } else {
            None
        }
    }
}

pub fn resolve_adb_binary(custom_path: Option<&str>) -> String {
    if let Some(custom) = custom_path.map(str::trim).filter(|s| !s.is_empty()) {
        return custom.to_string();
    }

    let binary_name = if cfg!(target_os = "windows") {
        "adb.exe"
    } else {
        "adb"
    };

    if let Some(path_var) = env::var_os("PATH") {
        for dir in env::split_paths(&path_var) {
            let candidate = dir.join(binary_name);
            if candidate.is_file() {
                return candidate.to_string_lossy().into_owned();
            }
        }
    }

    for env_key in ["ANDROID_HOME", "ANDROID_SDK_ROOT"] {
        if let Ok(sdk) = env::var(env_key) {
            let candidate = Path::new(&sdk).join("platform-tools").join(binary_name);
            if candidate.is_file() {
                return candidate.to_string_lossy().into_owned();
            }
        }
    }

    let mut fallback_candidates: Vec<PathBuf> = Vec::new();
    if let Ok(home) = env::var("HOME").or_else(|_| env::var("USERPROFILE")) {
        let home_path = PathBuf::from(&home);
        fallback_candidates.push(
            home_path
                .join("Library/Android/sdk/platform-tools")
                .join(binary_name),
        );
        fallback_candidates.push(
            home_path
                .join("Android/Sdk/platform-tools")
                .join(binary_name),
        );
        fallback_candidates.push(
            home_path
                .join("AppData/Local/Android/Sdk/platform-tools")
                .join(binary_name),
        );
    }
    if let Ok(local_app_data) = env::var("LOCALAPPDATA") {
        fallback_candidates.push(
            PathBuf::from(local_app_data)
                .join("Android")
                .join("Sdk")
                .join("platform-tools")
                .join(binary_name),
        );
    }
    #[cfg(target_os = "macos")]
    {
        fallback_candidates.push(PathBuf::from("/opt/homebrew/bin/adb"));
        fallback_candidates.push(PathBuf::from("/usr/local/bin/adb"));
    }
    #[cfg(target_os = "linux")]
    {
        fallback_candidates.push(PathBuf::from("/usr/bin/adb"));
        fallback_candidates.push(PathBuf::from("/usr/local/bin/adb"));
    }

    for candidate in fallback_candidates {
        if candidate.is_file() {
            return candidate.to_string_lossy().into_owned();
        }
    }

    binary_name.to_string()
}

pub fn new_adb_command(binary: &str) -> Command {
    let mut cmd = Command::new(binary);
    cmd.stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    #[cfg(target_os = "windows")]
    {
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    cmd
}

pub async fn run_adb_raw(
    binary: &str,
    serial: Option<&str>,
    args: &[&str],
    limit: Duration,
) -> Result<(i32, Vec<u8>, Vec<u8>), String> {
    let mut cmd = new_adb_command(binary);
    if let Some(serial) = serial.map(str::trim).filter(|s| !s.is_empty()) {
        cmd.arg("-s").arg(serial);
    }
    cmd.args(args);

    let output = timeout(limit, cmd.output())
        .await
        .map_err(|_| format!("ADB command timed out after {}s", limit.as_secs()))?
        .map_err(|error| {
            if error.kind() == std::io::ErrorKind::NotFound {
                format!(
                    "ADB executable not found ({binary}). Please install Android Platform-Tools or configure the ADB path."
                )
            } else {
                format!("Failed to run ADB ({binary}): {error}")
            }
        })?;

    Ok((
        output.status.code().unwrap_or(-1),
        output.stdout,
        output.stderr,
    ))
}

pub async fn run_adb_text(
    binary: &str,
    serial: Option<&str>,
    args: &[&str],
    limit: Duration,
) -> Result<AdbCommandResult, String> {
    let (code, stdout, stderr) = run_adb_raw(binary, serial, args, limit).await?;
    Ok(AdbCommandResult {
        ok: code == 0,
        stdout: String::from_utf8_lossy(&stdout).into_owned(),
        stderr: String::from_utf8_lossy(&stderr).into_owned(),
        exit_code: Some(code),
        saved_path: None,
    })
}

pub fn parse_adb_devices_output(output: &str) -> Vec<AdbDeviceInfo> {
    let mut devices = Vec::new();
    for raw_line in output.lines() {
        let line = raw_line.trim();
        if line.is_empty() || line.starts_with("List of devices attached") || line.starts_with('*')
        {
            continue;
        }
        let mut parts = line.split_whitespace();
        let Some(serial) = parts.next() else {
            continue;
        };
        let Some(state) = parts.next() else {
            continue;
        };
        let mut model = None;
        let mut product = None;
        let mut device = None;
        let mut transport_id = None;
        for token in parts {
            if let Some((key, value)) = token.split_once(':') {
                let value = value.trim();
                if value.is_empty() {
                    continue;
                }
                match key {
                    "model" => model = Some(value.replace('_', " ")),
                    "product" => product = Some(value.to_string()),
                    "device" => device = Some(value.to_string()),
                    "transport_id" => transport_id = Some(value.to_string()),
                    _ => {}
                }
            }
        }
        let transport = if serial.contains(':') || serial.contains("._adb-tls-connect._tcp") {
            "tcpip".to_string()
        } else {
            "usb".to_string()
        };
        devices.push(AdbDeviceInfo {
            serial: serial.to_string(),
            state: state.to_string(),
            transport,
            model,
            product,
            device,
            transport_id,
        });
    }
    devices
}

pub async fn list_devices(adb_path: Option<&str>) -> Result<Vec<AdbDeviceInfo>, String> {
    let binary = resolve_adb_binary(adb_path);
    let result = run_adb_text(&binary, None, &["devices", "-l"], ADB_SHORT_TIMEOUT).await?;
    if !result.ok {
        let detail = result.stderr.trim();
        return Err(if detail.is_empty() {
            "Failed to enumerate ADB devices".to_string()
        } else {
            detail.to_string()
        });
    }
    Ok(parse_adb_devices_output(&result.stdout))
}

pub async fn connect_tcpip(
    host: &str,
    port: u16,
    adb_path: Option<&str>,
) -> Result<AdbCommandResult, String> {
    let host = host.trim();
    if host.is_empty() {
        return Err("ADB host cannot be empty".to_string());
    }
    let endpoint = format!("{host}:{port}");
    let binary = resolve_adb_binary(adb_path);
    let mut result =
        run_adb_text(&binary, None, &["connect", &endpoint], ADB_SHORT_TIMEOUT).await?;
    let combined = format!("{} {}", result.stdout, result.stderr).to_ascii_lowercase();
    if combined.contains("cannot connect")
        || combined.contains("failed to connect")
        || combined.contains("unable to connect")
        || combined.contains("refused")
    {
        result.ok = false;
    }
    Ok(result)
}

pub async fn disconnect_tcpip(
    target: &str,
    adb_path: Option<&str>,
) -> Result<AdbCommandResult, String> {
    let binary = resolve_adb_binary(adb_path);
    let target = target.trim();
    if target.is_empty() {
        run_adb_text(&binary, None, &["disconnect"], ADB_SHORT_TIMEOUT).await
    } else {
        run_adb_text(&binary, None, &["disconnect", target], ADB_SHORT_TIMEOUT).await
    }
}

pub async fn pair_wireless(
    host: &str,
    port: u16,
    pairing_code: &str,
    adb_path: Option<&str>,
) -> Result<AdbCommandResult, String> {
    let host = host.trim();
    let code = pairing_code.trim();
    if host.is_empty() || code.is_empty() {
        return Err("ADB pairing requires both host:port and pairing code".to_string());
    }
    let endpoint = format!("{host}:{port}");
    let binary = resolve_adb_binary(adb_path);
    let mut result =
        run_adb_text(&binary, None, &["pair", &endpoint, code], ADB_SHORT_TIMEOUT).await?;
    let combined = format!("{} {}", result.stdout, result.stderr).to_ascii_lowercase();
    if combined.contains("failed") || combined.contains("error") {
        result.ok = false;
    }
    Ok(result)
}

pub async fn resolve_target_serial(config: &AdbConfig) -> Result<String, String> {
    if let Some(endpoint) = config.tcpip_endpoint() {
        let connect_result = connect_tcpip(&config.host, config.port, Some(&config.binary)).await?;
        if !connect_result.ok {
            let detail = if !connect_result.stderr.trim().is_empty() {
                connect_result.stderr.trim().to_string()
            } else {
                connect_result.stdout.trim().to_string()
            };
            return Err(format!("ADB TCP/IP connect to {endpoint} failed: {detail}"));
        }
    }

    let devices = list_devices(Some(&config.binary)).await?;
    if let Some(requested) = config.serial.as_deref() {
        if let Some(found) = devices.iter().find(|d| d.serial == requested) {
            if found.state != "device" {
                return Err(format!(
                    "ADB device {requested} is currently '{}' (please authorize USB debugging or check connection)",
                    found.state
                ));
            }
            return Ok(found.serial.clone());
        }
        return Err(format!(
            "ADB device {requested} was not found in `adb devices -l`"
        ));
    }

    let online: Vec<&AdbDeviceInfo> = devices.iter().filter(|d| d.state == "device").collect();
    match online.len() {
        0 => {
            if let Some(other) = devices.first() {
                Err(format!(
                    "ADB device {} is '{}' (please unlock the phone and allow USB debugging)",
                    other.serial, other.state
                ))
            } else {
                Err(
                    "No ADB devices connected. Connect a device via USB or TCP/IP first."
                        .to_string(),
                )
            }
        }
        1 => Ok(online[0].serial.clone()),
        _ => {
            let list = online
                .iter()
                .map(|d| d.serial.as_str())
                .collect::<Vec<_>>()
                .join(", ");
            Err(format!(
                "Multiple ADB devices connected ({list}). Please select a specific device serial in connection settings."
            ))
        }
    }
}

pub async fn test_connection(profile: &Value) -> Result<(), String> {
    let config = AdbConfig::from_profile(profile);
    let serial = resolve_target_serial(&config).await?;
    let probe = run_adb_text(
        &config.binary,
        Some(&serial),
        &["shell", "echo", "fileterm-adb-ok"],
        ADB_SHORT_TIMEOUT,
    )
    .await?;
    if !probe.ok {
        let detail = probe.stderr.trim();
        return Err(if detail.is_empty() {
            format!("ADB shell probe failed on {serial}")
        } else {
            detail.to_string()
        });
    }
    Ok(())
}

include!("files.rs");
include!("worker.rs");
#[cfg(test)]
include!("tests/mod.rs");
