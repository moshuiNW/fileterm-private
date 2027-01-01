pub fn adb_shell_quote(value: &str) -> String {
    let mut quoted = String::with_capacity(value.len() + 2);
    quoted.push('\'');
    for ch in value.chars() {
        if ch == '\'' {
            quoted.push_str("'\"'\"'");
        } else {
            quoted.push(ch);
        }
    }
    quoted.push('\'');
    quoted
}

pub fn normalize_adb_remote_path(path: &str) -> String {
    let trimmed = path.trim();
    if trimmed.is_empty() || trimmed == "." {
        return "/sdcard".to_string();
    }
    let replaced = trimmed.replace('\\', "/");
    let mut parts: Vec<&str> = Vec::new();
    for segment in replaced.split('/') {
        match segment {
            "" | "." => {}
            ".." => {
                parts.pop();
            }
            other => parts.push(other),
        }
    }
    if parts.is_empty() {
        "/".to_string()
    } else {
        format!("/{}", parts.join("/"))
    }
}

fn join_adb_path(parent: &str, name: &str) -> String {
    let clean_name = name.trim().trim_matches('/');
    let norm = normalize_adb_remote_path(parent);
    if clean_name.is_empty() {
        return norm;
    }
    if norm == "/" {
        format!("/{clean_name}")
    } else {
        format!("{norm}/{clean_name}")
    }
}

fn parent_adb_item(path: &str) -> Option<Value> {
    let norm = normalize_adb_remote_path(path);
    if norm == "/" {
        return None;
    }
    let parent = match norm.rfind('/') {
        Some(0) | None => "/".to_string(),
        Some(idx) => norm[..idx].to_string(),
    };
    Some(json!({
        "path": parent,
        "name": "..",
        "type": "folder",
        "modified": "-",
        "size": "-",
        "permission": "drwxr-xr-x",
        "ownerGroup": "-"
    }))
}

fn format_adb_bytes(bytes: u64) -> String {
    const UNITS: [&str; 5] = ["B", "KB", "MB", "GB", "TB"];
    let mut value = bytes as f64;
    let mut idx = 0usize;
    while value >= 1024.0 && idx < UNITS.len() - 1 {
        value /= 1024.0;
        idx += 1;
    }
    if idx == 0 {
        format!("{bytes} B")
    } else {
        format!("{value:.1} {}", UNITS[idx])
    }
}

fn format_adb_timestamp(epoch_secs: i64) -> String {
    if epoch_secs <= 0 {
        return "-".to_string();
    }
    if let Some(dt) = Utc.timestamp_opt(epoch_secs, 0).single() {
        let local: DateTime<Local> = dt.with_timezone(&Local);
        local.format("%Y-%m-%d %H:%M").to_string()
    } else {
        "-".to_string()
    }
}

fn format_adb_perm(octal: u32, is_dir: bool, is_link: bool) -> String {
    let prefix = if is_link {
        'l'
    } else if is_dir {
        'd'
    } else {
        '-'
    };
    let mut out = String::with_capacity(10);
    out.push(prefix);
    for shift in [6, 3, 0] {
        let bits = (octal >> shift) & 0o7;
        out.push(if bits & 4 != 0 { 'r' } else { '-' });
        out.push(if bits & 2 != 0 { 'w' } else { '-' });
        out.push(if bits & 1 != 0 { 'x' } else { '-' });
    }
    out
}

const ANDROID_STAT_LIST_SCRIPT: &str = r#"
dir=__FILETERM_DIR__
if [ ! -d "$dir" ]; then
  printf 'Directory not found: %s\n' "$dir" >&2
  exit 1
fi
if stat -c '%s' / >/dev/null 2>&1; then
  for entry in "$dir"/* "$dir"/.[!.]* "$dir"/..?*; do
    [ -e "$entry" ] || [ -L "$entry" ] || continue
    if [ -L "$entry" ]; then
      et=l
      if [ -d "$entry" ]; then lt=d; else lt=f; fi
    elif [ -d "$entry" ]; then
      et=d
      lt=d
    else
      et=f
      lt=f
    fi
    meta=$(stat -c '%s|%Y|%U:%G|%a' "$entry" 2>/dev/null) || continue
    name=${entry##*/}
    printf 'FT|%s|%s|%s|%s\n' "$et" "$lt" "$meta" "$name"
  done
else
  ls -la "$dir"
fi
"#;

pub fn parse_android_file_list(output: &str, dir_path: &str) -> Vec<Value> {
    let norm_dir = normalize_adb_remote_path(dir_path);
    let mut folders: Vec<Value> = Vec::new();
    let mut files: Vec<Value> = Vec::new();
    let mut saw_structured = false;

    for raw_line in output.lines() {
        let line = raw_line.trim_end_matches('\r');
        if let Some(rest) = line.strip_prefix("FT|") {
            saw_structured = true;
            let parts: Vec<&str> = rest.splitn(7, '|').collect();
            if parts.len() < 7 {
                continue;
            }
            let is_dir = parts[0] == "d";
            let is_link = parts[0] == "l";
            let link_target_is_dir = is_link && parts[1] == "d";
            let effective_is_dir = is_dir || link_target_is_dir;
            let size_bytes = parts[2].parse::<u64>().unwrap_or(0);
            let mtime = parts[3].parse::<i64>().unwrap_or(0);
            let owner_group = parts[4].to_string();
            let octal = u32::from_str_radix(parts[5], 8).unwrap_or(if effective_is_dir { 0o755 } else { 0o644 });
            let name = parts[6].to_string();
            if name.is_empty() || name == "." || name == ".." {
                continue;
            }
            let item = json!({
                "path": join_adb_path(&norm_dir, &name),
                "name": name,
                "type": if effective_is_dir { "folder" } else { "file" },
                "isSymlink": is_link,
                "modified": format_adb_timestamp(mtime),
                "size": if effective_is_dir { "-".to_string() } else { format_adb_bytes(size_bytes) },
                "permission": format_adb_perm(octal, is_dir, is_link),
                "ownerGroup": owner_group,
            });
            if effective_is_dir {
                folders.push(item);
            } else {
                files.push(item);
            }
        }
    }

    if !saw_structured {
        for raw_line in output.lines() {
            let line = raw_line.trim_end_matches('\r').trim();
            if line.is_empty() || line.starts_with("total ") {
                continue;
            }
            if let Some((is_dir, item)) = parse_android_ls_line(line, &norm_dir) {
                if is_dir {
                    folders.push(item);
                } else {
                    files.push(item);
                }
            }
        }
    }

    folders.sort_by(|a, b| {
        a["name"]
            .as_str()
            .unwrap_or_default()
            .to_ascii_lowercase()
            .cmp(&b["name"].as_str().unwrap_or_default().to_ascii_lowercase())
    });
    files.sort_by(|a, b| {
        a["name"]
            .as_str()
            .unwrap_or_default()
            .to_ascii_lowercase()
            .cmp(&b["name"].as_str().unwrap_or_default().to_ascii_lowercase())
    });

    let mut items = Vec::with_capacity(1 + folders.len() + files.len());
    if let Some(parent) = parent_adb_item(&norm_dir) {
        items.push(parent);
    }
    items.extend(folders);
    items.extend(files);
    items
}

fn parse_android_ls_line(line: &str, norm_dir: &str) -> Option<(bool, Value)> {
    let first = line.chars().next()?;
    if !matches!(first, '-' | 'd' | 'l' | 'b' | 'c' | 'p' | 's') {
        return None;
    }
    let tokens: Vec<&str> = line.split_whitespace().collect();
    if tokens.len() < 7 {
        return None;
    }
    let perm = tokens[0];
    let is_dir = first == 'd';
    let is_link = first == 'l';

    // Toybox / Android `ls -la`: perm links user group size YYYY-MM-DD HH:MM name [-> target]
    // Older Toolbox `ls -la`: perm user group [size] YYYY-MM-DD HH:MM name
    let date_idx = tokens.iter().position(|tok| {
        tok.len() == 10 && tok.as_bytes()[4] == b'-' && tok.as_bytes()[7] == b'-'
    })?;
    if date_idx + 2 >= tokens.len() {
        return None;
    }
    let modified = format!("{} {}", tokens[date_idx], tokens[date_idx + 1]);
    let raw_name = tokens[date_idx + 2..].join(" ");
    let name = if is_link {
        raw_name
            .split(" -> ")
            .next()
            .unwrap_or(&raw_name)
            .to_string()
    } else {
        raw_name
    };
    if name.is_empty() || name == "." || name == ".." {
        return None;
    }
    let size_bytes = if date_idx >= 1 {
        tokens[date_idx - 1].parse::<u64>().ok()
    } else {
        None
    };
    let owner_group = if date_idx >= 4 {
        format!("{}:{}", tokens[2], tokens[3])
    } else if date_idx >= 3 {
        format!("{}:{}", tokens[1], tokens[2])
    } else {
        "-".to_string()
    };

    let item = json!({
        "path": join_adb_path(norm_dir, &name),
        "name": name,
        "type": if is_dir { "folder" } else { "file" },
        "isSymlink": is_link,
        "modified": modified,
        "size": if is_dir { "-".to_string() } else { size_bytes.map(format_adb_bytes).unwrap_or_else(|| "-".to_string()) },
        "permission": perm,
        "ownerGroup": owner_group,
    });
    Some((is_dir, item))
}

pub async fn list_remote_files(
    binary: &str,
    serial: &str,
    path: &str,
) -> Result<Vec<Value>, String> {
    let norm = normalize_adb_remote_path(path);
    let script = ANDROID_STAT_LIST_SCRIPT.replace("__FILETERM_DIR__", &adb_shell_quote(&norm));
    let res = run_adb_text(binary, Some(serial), &["shell", &script], ADB_FILE_TIMEOUT).await?;
    if !res.ok && res.stdout.trim().is_empty() {
        let err = res.stderr.trim();
        return Err(if err.is_empty() {
            format!("Unable to list ADB directory: {norm}")
        } else {
            err.to_string()
        });
    }
    Ok(parse_android_file_list(&res.stdout, &norm))
}

pub async fn stat_remote_file(
    binary: &str,
    serial: &str,
    path: &str,
) -> Result<Option<TransferFileStat>, String> {
    let norm = normalize_adb_remote_path(path);
    let cmd = format!(
        "if [ ! -e {p} ]; then exit 44; fi; stat -c '%s|%Y' {p} 2>/dev/null || wc -c < {p}",
        p = adb_shell_quote(&norm)
    );
    let res = run_adb_text(binary, Some(serial), &["shell", &cmd], ADB_SHORT_TIMEOUT).await?;
    if res.exit_code == Some(44) {
        return Ok(None);
    }
    if !res.ok {
        return Ok(None);
    }
    let trimmed = res.stdout.trim();
    if let Some((size_s, mtime_s)) = trimmed.split_once('|') {
        let size = size_s.trim().parse::<u64>().unwrap_or(0);
        let modified_at = mtime_s.trim().parse::<u64>().ok();
        Ok(Some(TransferFileStat { size, modified_at }))
    } else if let Ok(size) = trimmed.parse::<u64>() {
        Ok(Some(TransferFileStat {
            size,
            modified_at: None,
        }))
    } else {
        Ok(None)
    }
}

pub async fn read_remote_file(
    binary: &str,
    serial: &str,
    path: &str,
    encoding: &str,
    max_bytes: usize,
) -> Result<String, String> {
    let norm = normalize_adb_remote_path(path);
    let temp_path = env::temp_dir().join(format!("fileterm-adb-read-{}.tmp", uuid::Uuid::new_v4()));
    let temp_str = temp_path.to_string_lossy().into_owned();
    let pull = run_adb_text(
        binary,
        Some(serial),
        &["pull", &norm, &temp_str],
        ADB_FILE_TIMEOUT,
    )
    .await;
    let bytes_result = match pull {
        Ok(res) if res.ok => std::fs::read(&temp_path).map_err(|e| e.to_string()),
        Ok(res) => Err(format!(
            "ADB pull failed for {norm}: {}",
            if res.stderr.trim().is_empty() {
                res.stdout.trim()
            } else {
                res.stderr.trim()
            }
        )),
        Err(error) => Err(error),
    };
    let _ = std::fs::remove_file(&temp_path);
    let bytes = bytes_result?;
    if bytes.len() > max_bytes {
        return Err(format!(
            "File exceeds editor size limit ({} > {} bytes)",
            bytes.len(),
            max_bytes
        ));
    }
    Ok(decode_terminal(&bytes, encoding))
}

pub async fn write_remote_file(
    binary: &str,
    serial: &str,
    path: &str,
    content: &str,
    encoding: &str,
) -> Result<(), String> {
    let norm = normalize_adb_remote_path(path);
    let temp_path =
        env::temp_dir().join(format!("fileterm-adb-write-{}.tmp", uuid::Uuid::new_v4()));
    let encoded = encode_terminal(content, encoding);
    std::fs::write(&temp_path, &encoded).map_err(|e| format!("Failed to stage ADB file: {e}"))?;
    let temp_str = temp_path.to_string_lossy().into_owned();
    let push = run_adb_text(
        binary,
        Some(serial),
        &["push", &temp_str, &norm],
        ADB_FILE_TIMEOUT,
    )
    .await;
    let _ = std::fs::remove_file(&temp_path);
    let res = push?;
    if !res.ok {
        return Err(format!(
            "ADB push failed for {norm}: {}",
            if res.stderr.trim().is_empty() {
                res.stdout.trim()
            } else {
                res.stderr.trim()
            }
        ));
    }
    Ok(())
}

pub async fn run_adb_shell_ok(
    binary: &str,
    serial: &str,
    shell_cmd: &str,
    timeout_dur: Duration,
) -> Result<String, String> {
    let res = run_adb_text(binary, Some(serial), &["shell", shell_cmd], timeout_dur).await?;
    if !res.ok {
        let detail = if !res.stderr.trim().is_empty() {
            res.stderr.trim()
        } else {
            res.stdout.trim()
        };
        return Err(if detail.is_empty() {
            format!("ADB shell command failed (exit {:?})", res.exit_code)
        } else {
            detail.to_string()
        });
    }
    Ok(res.stdout)
}

async fn run_cancellable_adb_command(
    cmd: &mut tokio::process::Command,
    cancel: CancellationToken,
    label: &str,
) -> Result<(), String> {
    cmd.stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::piped());
    let mut child = cmd
        .spawn()
        .map_err(|e| format!("Failed to start {label}: {e}"))?;
    let mut stdout_pipe = child.stdout.take();
    let mut stderr_pipe = child.stderr.take();
    let stdout_task = tokio::spawn(async move {
        let mut buf = Vec::new();
        if let Some(ref mut pipe) = stdout_pipe {
            let _ = tokio::io::AsyncReadExt::read_to_end(pipe, &mut buf).await;
        }
        buf
    });
    let stderr_task = tokio::spawn(async move {
        let mut buf = Vec::new();
        if let Some(ref mut pipe) = stderr_pipe {
            let _ = tokio::io::AsyncReadExt::read_to_end(pipe, &mut buf).await;
        }
        buf
    });

    let exit_status = tokio::select! {
        _ = cancel.cancelled() => {
            let _ = child.kill().await;
            stdout_task.abort();
            stderr_task.abort();
            return Err("Transfer cancelled".to_string());
        }
        result = child.wait() => {
            result.map_err(|e| format!("{label} failed: {e}"))?
        }
    };

    let stdout_bytes = stdout_task.await.unwrap_or_default();
    let stderr_bytes = stderr_task.await.unwrap_or_default();
    if !exit_status.success() {
        let stderr = String::from_utf8_lossy(&stderr_bytes);
        let stdout = String::from_utf8_lossy(&stdout_bytes);
        let detail = if !stderr.trim().is_empty() {
            stderr.trim()
        } else {
            stdout.trim()
        };
        return Err(format!("{label} failed: {detail}"));
    }
    Ok(())
}

struct AdbUploadSource<'a> {
    path: &'a str,
    size: u64,
}

async fn upload_local_file(
    app: &AppHandle,
    binary: &str,
    serial: &str,
    source: AdbUploadSource<'_>,
    remote_path: &str,
    transfer_id: &str,
    cancel: CancellationToken,
) -> Result<(), String> {
    let norm = normalize_adb_remote_path(remote_path);
    crate::services::transfers::report_progress(app, transfer_id, 0, source.size).await;
    let mut cmd = new_adb_command(binary);
    cmd.arg("-s")
        .arg(serial)
        .arg("push")
        .arg(source.path)
        .arg(&norm);
    run_cancellable_adb_command(&mut cmd, cancel, "adb push").await?;

    crate::services::transfers::report_progress(app, transfer_id, source.size, source.size).await;
    Ok(())
}

pub async fn download_remote_file(
    app: &AppHandle,
    binary: &str,
    serial: &str,
    remote_path: &str,
    local_path: &str,
    transfer_id: &str,
    cancel: CancellationToken,
) -> Result<(), String> {
    let norm = normalize_adb_remote_path(remote_path);
    let total = stat_remote_file(binary, serial, &norm)
        .await
        .ok()
        .flatten()
        .map(|s| s.size)
        .unwrap_or(0);
    crate::services::transfers::report_progress(app, transfer_id, 0, total).await;

    let mut cmd = new_adb_command(binary);
    cmd.arg("-s")
        .arg(serial)
        .arg("pull")
        .arg(&norm)
        .arg(local_path);
    run_cancellable_adb_command(&mut cmd, cancel, "adb pull").await?;

    let final_size = std::fs::metadata(local_path)
        .map(|m| m.len())
        .unwrap_or(total);
    crate::services::transfers::report_progress(app, transfer_id, final_size, final_size).await;
    Ok(())
}

pub async fn get_device_details(binary: &str, serial: &str) -> Result<AdbDeviceDetails, String> {
    let script = concat!(
        "printf 'MODEL=%s\\n' \"$(getprop ro.product.model 2>/dev/null)\";",
        "printf 'MFR=%s\\n' \"$(getprop ro.product.manufacturer 2>/dev/null)\";",
        "printf 'REL=%s\\n' \"$(getprop ro.build.version.release 2>/dev/null)\";",
        "printf 'SDK=%s\\n' \"$(getprop ro.build.version.sdk 2>/dev/null)\";",
        "printf 'ABI=%s\\n' \"$(getprop ro.product.cpu.abi 2>/dev/null)\";",
        "printf 'UID=%s\\n' \"$(id -u 2>/dev/null)\";",
        "dumpsys battery 2>/dev/null | grep -m1 'level:' || true"
    );
    let res = run_adb_text(binary, Some(serial), &["shell", script], ADB_SHORT_TIMEOUT).await?;
    let mut details = AdbDeviceDetails {
        serial: serial.to_string(),
        model: None,
        manufacturer: None,
        android_version: None,
        sdk_version: None,
        abi: None,
        battery_level: None,
        is_root: None,
    };

    for raw_line in res.stdout.lines() {
        let line = raw_line.trim();
        if let Some(v) = line.strip_prefix("MODEL=").filter(|s| !s.is_empty()) {
            details.model = Some(v.to_string());
        } else if let Some(v) = line.strip_prefix("MFR=").filter(|s| !s.is_empty()) {
            details.manufacturer = Some(v.to_string());
        } else if let Some(v) = line.strip_prefix("REL=").filter(|s| !s.is_empty()) {
            details.android_version = Some(v.to_string());
        } else if let Some(v) = line.strip_prefix("SDK=").filter(|s| !s.is_empty()) {
            details.sdk_version = Some(v.to_string());
        } else if let Some(v) = line.strip_prefix("ABI=").filter(|s| !s.is_empty()) {
            details.abi = Some(v.to_string());
        } else if let Some(v) = line.strip_prefix("UID=").filter(|s| !s.is_empty()) {
            details.is_root = Some(v == "0");
        } else if let Some(v) = line.strip_prefix("level:") {
            details.battery_level = v.trim().parse::<u32>().ok();
        }
    }

    Ok(details)
}

pub async fn install_apk(
    binary: &str,
    serial: &str,
    local_path: &str,
) -> Result<AdbCommandResult, String> {
    if !Path::new(local_path).is_file() {
        return Err(format!("APK file does not exist: {local_path}"));
    }
    run_adb_text(
        binary,
        Some(serial),
        &["install", "-r", local_path],
        ADB_INSTALL_TIMEOUT,
    )
    .await
}

pub async fn capture_screenshot(
    binary: &str,
    serial: &str,
    save_path: Option<&str>,
) -> Result<AdbCommandResult, String> {
    let (code, stdout, stderr) = run_adb_raw(
        binary,
        Some(serial),
        &["exec-out", "screencap", "-p"],
        ADB_FILE_TIMEOUT,
    )
    .await?;
    if code != 0 || stdout.is_empty() {
        let err = String::from_utf8_lossy(&stderr).into_owned();
        return Err(if err.trim().is_empty() {
            "Failed to capture Android screenshot via `adb exec-out screencap -p`".to_string()
        } else {
            err
        });
    }

    let destination = if let Some(path) = save_path.map(str::trim).filter(|s| !s.is_empty()) {
        PathBuf::from(path)
    } else {
        let base_dir = env::var("HOME")
            .or_else(|_| env::var("USERPROFILE"))
            .map(|h| {
                let downloads = PathBuf::from(&h).join("Downloads");
                if downloads.is_dir() {
                    downloads
                } else {
                    PathBuf::from(h)
                }
            })
            .unwrap_or_else(|_| env::temp_dir());
        let safe_serial: String = serial
            .chars()
            .map(|c| if c.is_ascii_alphanumeric() || c == '-' { c } else { '_' })
            .collect();
        let stamp = Local::now().format("%Y%m%d-%H%M%S");
        base_dir.join(format!("adb-screenshot-{safe_serial}-{stamp}.png"))
    };

    std::fs::write(&destination, &stdout)
        .map_err(|e| format!("Failed to save screenshot to {}: {e}", destination.display()))?;

    let saved_str = destination.to_string_lossy().into_owned();
    Ok(AdbCommandResult {
        ok: true,
        stdout: format!("Screenshot saved to {saved_str}"),
        stderr: String::new(),
        exit_code: Some(0),
        saved_path: Some(saved_str),
    })
}

pub async fn reboot_device(
    binary: &str,
    serial: &str,
    mode: &str,
) -> Result<AdbCommandResult, String> {
    let args: Vec<&str> = match mode.trim() {
        "" | "normal" => vec!["reboot"],
        "recovery" => vec!["reboot", "recovery"],
        "bootloader" => vec!["reboot", "bootloader"],
        "fastboot" => vec!["reboot", "fastboot"],
        other => return Err(format!("Unsupported ADB reboot mode: {other}")),
    };
    run_adb_text(binary, Some(serial), &args, ADB_SHORT_TIMEOUT).await
}
