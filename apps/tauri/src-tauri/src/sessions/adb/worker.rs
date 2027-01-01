enum AdbPtyControl {
    Write(Vec<u8>),
    Resize { cols: u16, rows: u16 },
    Shutdown,
}

pub fn start_adb_worker(
    tab_id: String,
    profile: Value,
    command_rx: mpsc::Receiver<WorkerCmd>,
    app: AppHandle,
    cancellation: CancellationToken,
) {
    crate::services::logging::session(&app, "INFO", "adb", &tab_id, "worker starting");
    crate::runtime::spawn(async move {
        let reconnect_mode = profile
            .get("reconnectMode")
            .and_then(Value::as_str)
            .unwrap_or("none");
        let reconnect_policy = ReconnectPolicy::from_profile(&profile);
        let mut reconnect_attempt = 0;
        let mut command_rx = command_rx;

        loop {
            let result = {
                let run = run_adb_worker(
                    &tab_id,
                    &profile,
                    &mut command_rx,
                    &app,
                    &mut reconnect_attempt,
                );
                tokio::select! {
                    result = run => result,
                    _ = cancellation.cancelled() => return,
                }
            };

            match result {
                Ok(()) => return,
                Err(error) if reconnect_mode == "auto" => {
                    let Some(attempt) = reconnect_policy.next_attempt(reconnect_attempt) else {
                        crate::services::logging::session(
                            &app,
                            "ERROR",
                            "adb",
                            &tab_id,
                            format!("auto-reconnect limit reached: {error}"),
                        );
                        emit_terminal_data(
                            &app,
                            &tab_id,
                            &format!("\r\n[ADB] Reconnect limit reached: {error}\r\n"),
                        )
                        .await;
                        set_terminal_state(
                            &app,
                            &tab_id,
                            format!("ADB reconnect limit reached: {error}"),
                            WorkspaceTabStatus::Error,
                        )
                        .await;
                        return;
                    };
                    reconnect_attempt = attempt;
                    let delay = reconnect_policy.delay_for_attempt(attempt);
                    set_terminal_state(
                        &app,
                        &tab_id,
                        format!("ADB reconnecting (attempt {attempt})"),
                        WorkspaceTabStatus::Connecting,
                    )
                    .await;
                    emit_terminal_data(
                        &app,
                        &tab_id,
                        &format!(
                            "\r\n[ADB] Reconnecting in {}s (attempt {attempt})...\r\n",
                            delay.as_secs()
                        ),
                    )
                    .await;
                    tokio::select! {
                        _ = sleep(delay) => {}
                        _ = cancellation.cancelled() => return,
                    }
                }
                Err(error) => {
                    crate::services::logging::session(&app, "ERROR", "adb", &tab_id, &error);
                    emit_terminal_data(&app, &tab_id, &format!("\r\n[ADB] {error}\r\n")).await;
                    set_terminal_state(
                        &app,
                        &tab_id,
                        format!("ADB error: {error}"),
                        WorkspaceTabStatus::Error,
                    )
                    .await;
                    return;
                }
            }
        }
    });
}

async fn run_adb_worker(
    tab_id: &str,
    profile: &Value,
    command_rx: &mut mpsc::Receiver<WorkerCmd>,
    app: &AppHandle,
    reconnect_attempt: &mut u32,
) -> Result<(), String> {
    let config = AdbConfig::from_profile(profile);
    emit_terminal_data(
        app,
        tab_id,
        &format!("[ADB] Resolving device via {}...\r\n", config.binary),
    )
    .await;

    let serial = resolve_target_serial(&config).await?;

    if config.auto_root {
        emit_terminal_data(app, tab_id, &format!("[ADB] Requesting root on {serial}...\r\n")).await;
        if let Ok(root_res) = run_adb_text(
            &config.binary,
            Some(&serial),
            &["root"],
            ADB_SHORT_TIMEOUT,
        )
        .await
        {
            let msg = root_res.stdout.trim();
            if !msg.is_empty() {
                emit_terminal_data(app, tab_id, &format!("[ADB] {msg}\r\n")).await;
            }
            sleep(Duration::from_millis(800)).await;
        }
    }

    let pty_system = native_pty_system();
    let pair = pty_system
        .openpty(PtySize {
            rows: DEFAULT_ADB_ROWS,
            cols: DEFAULT_ADB_COLS,
            pixel_width: 0,
            pixel_height: 0,
        })
        .map_err(|error| format!("Unable to allocate PTY for ADB shell: {error}"))?;
    let portable_pty::PtyPair { master, slave } = pair;

    let mut command = CommandBuilder::new(&config.binary);
    command.arg("-s");
    command.arg(&serial);
    command.arg("shell");
    if let Some(shell_cmd) = config.shell_command.as_deref() {
        command.arg("-t");
        command.arg(shell_cmd);
    } else {
        // Allocate a remote TTY and bootstrap an mksh-safe colored prompt + ls/grep color aliases.
        // Falls back cleanly to plain `exec sh -i` if /data/local/tmp is not writable.
        let color_bootstrap = concat!(
            "export TERM=xterm-256color COLORTERM=truecolor CLICOLOR=1; ",
            "f=/data/local/tmp/.fileterm_adbrc; ",
            "if (cat <<'__FT_ADBRC__' >\"$f\"\n",
            "[ -r /system/etc/mkshrc ] && . /system/etc/mkshrc\n",
            "export TERM=xterm-256color COLORTERM=truecolor CLICOLOR=1\n",
            "if ls --color=auto / >/dev/null 2>&1; then\n",
            "  alias ls='ls --color=auto'\n",
            "  alias ll='ls -la --color=auto'\n",
            "  alias la='ls -a --color=auto'\n",
            "fi\n",
            "if grep --color=auto '' /dev/null >/dev/null 2>&1; then\n",
            "  alias grep='grep --color=auto'\n",
            "fi\n",
            "_ft_e=$(printf '\\033')\n",
            "_ft_x=$(printf '\\001')\n",
            "_ft_r=$(printf '\\r')\n",
            "_ft_h=$(getprop ro.product.device 2>/dev/null || hostname 2>/dev/null || echo android)\n",
            "_ft_u=$(id -u 2>/dev/null || echo 2000)\n",
            "if [ \"$_ft_u\" = \"0\" ]; then\n",
            "  PS1=\"${_ft_x}${_ft_r}${_ft_x}${_ft_e}[1;31m${_ft_x}${_ft_h}${_ft_x}${_ft_e}[0m:${_ft_x}${_ft_e}[1;34m${_ft_x}\\${PWD:-/}${_ft_x}${_ft_e}[0m ${_ft_x}${_ft_e}[1;31m${_ft_x}#${_ft_x}${_ft_e}[0m \"\n",
            "else\n",
            "  PS1=\"${_ft_x}${_ft_r}${_ft_x}${_ft_e}[1;32m${_ft_x}${_ft_h}${_ft_x}${_ft_e}[0m:${_ft_x}${_ft_e}[1;34m${_ft_x}\\${PWD:-/}${_ft_x}${_ft_e}[0m ${_ft_x}${_ft_e}[1;36m${_ft_x}\\$${_ft_x}${_ft_e}[0m \"\n",
            "fi\n",
            "__FT_ADBRC__\n",
            ") 2>/dev/null; then ENV=\"$f\" exec sh -i; else exec sh -i; fi"
        );
        command.arg("-t");
        command.arg(color_bootstrap);
    }
    command.env("TERM", "xterm-256color");
    command.env("COLORTERM", "truecolor");
    command.env("CLICOLOR", "1");

    let mut child = slave
        .spawn_command(command)
        .map_err(|error| format!("Unable to launch `adb -s {serial} shell`: {error}"))?;
    drop(slave);

    let mut reader = master
        .try_clone_reader()
        .map_err(|error| format!("Unable to clone ADB PTY reader: {error}"))?;
    let mut writer = master
        .take_writer()
        .map_err(|error| format!("Unable to acquire ADB PTY writer: {error}"))?;

    let (control_tx, control_rx) = std_mpsc::channel::<AdbPtyControl>();
    let (output_tx, mut output_rx) = mpsc::channel::<Vec<u8>>(128);
    let (exit_tx, mut exit_rx) = oneshot::channel::<Option<String>>();

    // Reader thread: reads raw bytes from the PTY master and forwards to Tokio.
    let reader_output_tx = output_tx.clone();
    thread::Builder::new()
        .name(format!("fileterm-adb-reader-{tab_id}"))
        .spawn(move || {
            let mut buf = [0u8; 8 * 1024];
            loop {
                match reader.read(&mut buf) {
                    Ok(0) => break,
                    Ok(n) => {
                        if reader_output_tx.blocking_send(buf[..n].to_vec()).is_err() {
                            break;
                        }
                    }
                    Err(error) if error.kind() == std::io::ErrorKind::Interrupted => continue,
                    Err(_) => break,
                }
            }
        })
        .map_err(|error| format!("Unable to spawn ADB reader thread: {error}"))?;

    // Control thread: owns the PTY master/writer + child process.
    thread::Builder::new()
        .name(format!("fileterm-adb-ctrl-{tab_id}"))
        .spawn(move || {
            let mut exit_reason: Option<String> = None;
            loop {
                match control_rx.recv_timeout(Duration::from_millis(50)) {
                    Ok(AdbPtyControl::Write(bytes)) => {
                        if let Err(error) = writer.write_all(&bytes) {
                            exit_reason = Some(format!("ADB PTY write error: {error}"));
                            break;
                        }
                        let _ = writer.flush();
                    }
                    Ok(AdbPtyControl::Resize { cols, rows }) => {
                        let _ = master.resize(PtySize {
                            rows: rows.max(1),
                            cols: cols.max(1),
                            pixel_width: 0,
                            pixel_height: 0,
                        });
                    }
                    Ok(AdbPtyControl::Shutdown) => {
                        let _ = child.kill();
                        break;
                    }
                    Err(std_mpsc::RecvTimeoutError::Timeout) => {
                        if let Ok(Some(status)) = child.try_wait() {
                            if !status.success() {
                                exit_reason = Some(format!("ADB shell exited ({status})"));
                            }
                            break;
                        }
                    }
                    Err(std_mpsc::RecvTimeoutError::Disconnected) => {
                        let _ = child.kill();
                        break;
                    }
                }
            }
            let _ = child.wait();
            let _ = exit_tx.send(exit_reason);
        })
        .map_err(|error| format!("Unable to spawn ADB control thread: {error}"))?;

    *reconnect_attempt = 0;

    // Update session metadata with the resolved ADB serial & initial directory.
    {
        let state = app.state::<WorkspaceState>();
        let mut sessions = state.sessions.write().await;
        if let Some(session) = sessions.get_mut(tab_id) {
            session.access_host = serial.clone();
            session.transfer_endpoint = Some(format!("adb://{serial}"));
            session.remote_path = config.initial_remote_path.clone();
            session.remote_capabilities = Some(crate::services::workspace::RemoteFileCapabilities {
                protocol: "adb".to_string(),
                protocol_version: Some("adb-sync".to_string()),
                extensions: vec!["push".into(), "pull".into(), "shell".into(), "apk".into()],
                checksum_algorithms: Vec::new(),
                disk_space: None,
                server_copy: true,
                symlink: true,
                hardlink: false,
            });
        }
    }

    set_terminal_state(
        app,
        tab_id,
        format!("ADB {serial}"),
        WorkspaceTabStatus::Connected,
    )
    .await;

    // Load initial remote file list in background so the ADB Explorer file pane populates right away.
    {
        let init_app = app.clone();
        let init_tab_id = tab_id.to_string();
        let init_bin = config.binary.clone();
        let init_serial = serial.clone();
        let init_path = config.initial_remote_path.clone();
        crate::runtime::spawn(async move {
            if let Ok(files) = list_remote_files(&init_bin, &init_serial, &init_path).await {
                let state = init_app.state::<WorkspaceState>();
                {
                    let mut sessions = state.sessions.write().await;
                    if let Some(session) = sessions.get_mut(&init_tab_id) {
                        session.remote_path = init_path;
                        session.remote_files = files;
                        session.remote_files_loading = false;
                    }
                }
                if let Ok(snapshot) = crate::commands::get_workspace_snapshot(init_app.clone()).await {
                    let _ = init_app.emit("workspace:snapshot", snapshot);
                }
            }
        });
    }

    let encoding = config.encoding.clone();
    let mut current_cols: u16 = DEFAULT_ADB_COLS;

    loop {
        tokio::select! {
            maybe_bytes = output_rx.recv() => {
                match maybe_bytes {
                    Some(bytes) => {
                        let text = decode_terminal(&bytes, &encoding);
                        if !text.is_empty() {
                            emit_terminal_data(app, tab_id, &text).await;
                        }
                    }
                    None => {
                        let _ = control_tx.send(AdbPtyControl::Shutdown);
                        set_terminal_state(
                            app,
                            tab_id,
                            format!("ADB {serial} disconnected"),
                            WorkspaceTabStatus::Closed,
                        )
                        .await;
                        return Err("ADB shell output stream closed".to_string());
                    }
                }
            }
            exit_res = &mut exit_rx => {
                match exit_res {
                    Ok(Some(err)) => return Err(err),
                    _ => {
                        set_terminal_state(
                            app,
                            tab_id,
                            format!("ADB {serial} closed"),
                            WorkspaceTabStatus::Closed,
                        )
                        .await;
                        return Ok(());
                    }
                }
            }
            maybe_cmd = command_rx.recv() => {
                let Some(cmd) = maybe_cmd else {
                    let _ = control_tx.send(AdbPtyControl::Shutdown);
                    return Ok(());
                };
                match cmd {
                    WorkerCmd::WriteTerminal(input) => {
                        let wrapped = wrap_adb_mksh_command(&input.data, current_cols);
                        let payload = wrapped.as_deref().unwrap_or(&input.data);
                        let bytes = encode_terminal(payload, &encoding);
                        let _ = control_tx.send(AdbPtyControl::Write(bytes));
                    }
                    WorkerCmd::ResizeTerminal { cols, rows, .. } => {
                        let next_cols = cols.clamp(1, u16::MAX as u32) as u16;
                        let next_rows = rows.clamp(1, u16::MAX as u32) as u16;
                        current_cols = next_cols;
                        let _ = control_tx.send(AdbPtyControl::Resize {
                            cols: next_cols,
                            rows: next_rows,
                        });
                    }
                    WorkerCmd::Disconnect => {
                        let _ = control_tx.send(AdbPtyControl::Shutdown);
                        set_terminal_state(
                            app,
                            tab_id,
                            format!("ADB {serial} disconnected"),
                            WorkspaceTabStatus::Closed,
                        )
                        .await;
                        return Ok(());
                    }
                    other => {
                        dispatch_adb_worker_cmd(app.clone(), config.binary.clone(), serial.clone(), other);
                    }
                }
            }
        }
    }
}


/// Android's `/system/bin/sh` (`mksh`) uses a single-line horizontal-scrolling editor in `emacs` mode:
/// any submitted command longer than `COLUMNS - prompt_width` scrolls off the left edge with a `<`
/// marker on the right. Wrapping long single-line commands at safe unquoted whitespace boundaries
/// with POSIX ` \` line continuations keeps the entire command visible across lines while executing
/// identically.
fn wrap_adb_mksh_command(raw: &str, cols: u16) -> Option<String> {
    let (body, newline) = if let Some(stripped) = raw.strip_suffix("\r\n") {
        (stripped, "\r\n")
    } else if let Some(stripped) = raw.strip_suffix('\r') {
        (stripped, "\r")
    } else {
        (raw.strip_suffix('\n')?, "\n")
    };

    if body.is_empty() || body.contains('\r') || body.contains('\n') || body.contains("<<") {
        return None;
    }
    if body.bytes().any(|b| (b < 0x20 && b != b'\t') || b == 0x7f) {
        return None;
    }

    let cols = (cols as usize).max(40);
    let first_budget = cols.saturating_sub(30).max(32);
    let cont_budget = cols.saturating_sub(8).max(36);
    let total_chars = body.chars().count();
    if total_chars <= first_budget {
        return None;
    }

    let mut split_points: Vec<(usize, usize)> = Vec::new();
    let mut in_single = false;
    let mut in_double = false;
    let mut escaped = false;
    let mut prev_was_space = true;

    for (char_pos, (byte_idx, ch)) in body.char_indices().enumerate() {
        if escaped {
            escaped = false;
            prev_was_space = false;
            continue;
        }
        if in_single {
            if ch == '\'' {
                in_single = false;
            }
            prev_was_space = false;
            continue;
        }
        if in_double {
            if ch == '\\' {
                escaped = true;
            } else if ch == '"' {
                in_double = false;
            }
            prev_was_space = false;
            continue;
        }

        match ch {
            '\\' => {
                escaped = true;
                prev_was_space = false;
            }
            '\'' => {
                in_single = true;
                prev_was_space = false;
            }
            '"' => {
                in_double = true;
                prev_was_space = false;
            }
            '#' if prev_was_space => break,
            ' ' | '\t' => {
                if !prev_was_space {
                    split_points.push((byte_idx, char_pos));
                }
                prev_was_space = true;
            }
            _ => {
                prev_was_space = false;
            }
        }
    }

    if split_points.is_empty() {
        return None;
    }

    let mut out = String::with_capacity(raw.len() + split_points.len() * 4);
    let mut seg_start_byte = 0usize;
    let mut seg_start_char = 0usize;
    let mut budget = first_budget;
    let mut did_split = false;

    while total_chars.saturating_sub(seg_start_char) > budget {
        let mut chosen: Option<(usize, usize)> = None;
        for &(b, c) in &split_points {
            if c <= seg_start_char {
                continue;
            }
            if c - seg_start_char <= budget {
                chosen = Some((b, c));
            } else {
                if chosen.is_none() {
                    chosen = Some((b, c));
                }
                break;
            }
        }
        let Some((split_byte, split_char)) = chosen else {
            break;
        };

        out.push_str(&body[seg_start_byte..split_byte]);
        out.push_str(" \\");
        out.push_str(newline);

        let ws_len = body[split_byte..]
            .chars()
            .next()
            .map_or(1, char::len_utf8);
        seg_start_byte = split_byte + ws_len;
        seg_start_char = split_char + 1;
        budget = cont_budget;
        did_split = true;
    }

    if !did_split {
        return None;
    }

    out.push_str(&body[seg_start_byte..]);
    out.push_str(newline);
    Some(out)
}

fn dispatch_adb_worker_cmd(app: AppHandle, binary: String, serial: String, cmd: WorkerCmd) {
    crate::runtime::spawn(async move {
        match cmd {
            WorkerCmd::ListRemoteFiles {
                path,
                respond_to,
                ..
            } => {
                let res = list_remote_files(&binary, &serial, &path).await;
                let _ = respond_to.send(res);
            }
            WorkerCmd::ReadRemoteFile {
                path,
                encoding,
                max_bytes,
                respond_to,
                ..
            } => {
                let res = read_remote_file(&binary, &serial, &path, &encoding, max_bytes).await;
                let _ = respond_to.send(res);
            }
            WorkerCmd::WriteRemoteFile {
                path,
                content,
                encoding,
                respond_to,
                ..
            } => {
                let res = write_remote_file(&binary, &serial, &path, &content, &encoding).await;
                let _ = respond_to.send(res);
            }
            WorkerCmd::CreateRemoteDirectory {
                parent_path,
                name,
                respond_to,
                ..
            } => {
                let target = join_adb_path(&parent_path, &name);
                let cmd = format!("mkdir -p {}", adb_shell_quote(&target));
                let res = run_adb_shell_ok(&binary, &serial, &cmd, ADB_SHORT_TIMEOUT)
                    .await
                    .map(|_| ());
                let _ = respond_to.send(res);
            }
            WorkerCmd::CreateRemoteFile {
                parent_path,
                name,
                respond_to,
                ..
            } => {
                let target = join_adb_path(&parent_path, &name);
                let cmd = format!("touch {}", adb_shell_quote(&target));
                let res = run_adb_shell_ok(&binary, &serial, &cmd, ADB_SHORT_TIMEOUT)
                    .await
                    .map(|_| ());
                let _ = respond_to.send(res);
            }
            WorkerCmd::CopyRemotePath {
                target_path,
                destination_path,
                target_type,
                respond_to,
                ..
            } => {
                let flag = if target_type == "folder" { "-r" } else { "" };
                let cmd = format!(
                    "cp {flag} {} {}",
                    adb_shell_quote(&normalize_adb_remote_path(&target_path)),
                    adb_shell_quote(&normalize_adb_remote_path(&destination_path))
                );
                let res = run_adb_shell_ok(&binary, &serial, &cmd, ADB_FILE_TIMEOUT)
                    .await
                    .map(|_| ());
                let _ = respond_to.send(res);
            }
            WorkerCmd::MoveRemotePath {
                target_path,
                destination_path,
                respond_to,
                ..
            } => {
                let cmd = format!(
                    "mv {} {}",
                    adb_shell_quote(&normalize_adb_remote_path(&target_path)),
                    adb_shell_quote(&normalize_adb_remote_path(&destination_path))
                );
                let res = run_adb_shell_ok(&binary, &serial, &cmd, ADB_FILE_TIMEOUT)
                    .await
                    .map(|_| ());
                let _ = respond_to.send(res);
            }
            WorkerCmd::RenameRemotePath {
                target_path,
                new_name,
                respond_to,
                ..
            } => {
                let norm = normalize_adb_remote_path(&target_path);
                let parent = match norm.rfind('/') {
                    Some(0) | None => "/",
                    Some(idx) => &norm[..idx],
                };
                let dest = join_adb_path(parent, &new_name);
                let cmd = format!("mv {} {}", adb_shell_quote(&norm), adb_shell_quote(&dest));
                let res = run_adb_shell_ok(&binary, &serial, &cmd, ADB_SHORT_TIMEOUT)
                    .await
                    .map(|_| ());
                let _ = respond_to.send(res);
            }
            WorkerCmd::DeleteRemotePath {
                target_path,
                target_type,
                target_is_symlink,
                respond_to,
                ..
            } => {
                let norm = normalize_adb_remote_path(&target_path);
                let cmd = if target_type == "folder" && !target_is_symlink {
                    format!("rm -rf {}", adb_shell_quote(&norm))
                } else {
                    format!("rm -f {}", adb_shell_quote(&norm))
                };
                let res = run_adb_shell_ok(&binary, &serial, &cmd, ADB_FILE_TIMEOUT)
                    .await
                    .map(|_| ());
                let _ = respond_to.send(res);
            }
            WorkerCmd::ChangeRemotePermissions {
                target_path,
                permissions,
                recursive,
                respond_to,
                ..
            } => {
                let norm = normalize_adb_remote_path(&target_path);
                let mode = format!("{permissions:o}");
                let flag = if recursive { "-R " } else { "" };
                let cmd = format!("chmod {flag}{mode} {}", adb_shell_quote(&norm));
                let res = run_adb_shell_ok(&binary, &serial, &cmd, ADB_SHORT_TIMEOUT)
                    .await
                    .map(|_| ());
                let _ = respond_to.send(res);
            }
            WorkerCmd::StatRemoteFile {
                path,
                respond_to,
                ..
            } => {
                let res = stat_remote_file(&binary, &serial, &path).await;
                let _ = respond_to.send(res);
            }
            WorkerCmd::UploadLocalFile {
                local_path,
                source_size,
                remote_path,
                transfer_id,
                cancel,
                respond_to,
                ..
            } => {
                let res = upload_local_file(
                    &app,
                    &binary,
                    &serial,
                    AdbUploadSource {
                        path: &local_path,
                        size: source_size,
                    },
                    &remote_path,
                    &transfer_id,
                    cancel,
                )
                .await;
                let _ = respond_to.send(res);
            }
            WorkerCmd::DownloadRemoteFile {
                remote_path,
                local_path,
                transfer_id,
                cancel,
                respond_to,
                ..
            } => {
                let res = download_remote_file(
                    &app,
                    &binary,
                    &serial,
                    &remote_path,
                    &local_path,
                    &transfer_id,
                    cancel,
                )
                .await;
                let _ = respond_to.send(res);
            }
            WorkerCmd::ReplaceRemoteFile {
                partial_path,
                destination_path,
                respond_to,
                ..
            } => {
                let cmd = format!(
                    "mv -f {} {}",
                    adb_shell_quote(&normalize_adb_remote_path(&partial_path)),
                    adb_shell_quote(&normalize_adb_remote_path(&destination_path))
                );
                let res = run_adb_shell_ok(&binary, &serial, &cmd, ADB_SHORT_TIMEOUT)
                    .await
                    .map(|_| ());
                let _ = respond_to.send(res);
            }
            WorkerCmd::CommitRemoteFile {
                partial_path,
                destination_path,
                replace_existing,
                respond_to,
                ..
            } => {
                let src = adb_shell_quote(&normalize_adb_remote_path(&partial_path));
                let dst = adb_shell_quote(&normalize_adb_remote_path(&destination_path));
                let cmd = if replace_existing {
                    format!("mv -f {src} {dst}")
                } else {
                    format!("if [ -e {dst} ]; then exit 17; fi; mv {src} {dst}")
                };
                let res = run_adb_text(&binary, Some(&serial), &["shell", &cmd], ADB_SHORT_TIMEOUT)
                    .await
                    .and_then(|out| {
                        if out.exit_code == Some(17) {
                            Ok(false)
                        } else if out.ok {
                            Ok(true)
                        } else {
                            Err(format!("Failed to commit ADB file: {}", out.stderr.trim()))
                        }
                    });
                let _ = respond_to.send(res);
            }
            WorkerCmd::RemoveRemoteFile {
                path,
                respond_to,
                ..
            } => {
                let cmd = format!(
                    "rm -f {}",
                    adb_shell_quote(&normalize_adb_remote_path(&path))
                );
                let res = run_adb_shell_ok(&binary, &serial, &cmd, ADB_SHORT_TIMEOUT)
                    .await
                    .map(|_| ());
                let _ = respond_to.send(res);
            }
            WorkerCmd::ExecuteRemoteCommand {
                command,
                cwd,
                timeout_ms,
                respond_to,
                ..
            } => {
                let full_cmd = if let Some(dir) = cwd.as_deref().filter(|d| !d.trim().is_empty()) {
                    format!("cd {} && {}", adb_shell_quote(dir), command)
                } else {
                    command
                };
                let limit = Duration::from_millis(timeout_ms.clamp(1_000, 300_000));
                let res = run_adb_text(&binary, Some(&serial), &["shell", &full_cmd], limit)
                    .await
                    .map(|out| {
                        json!({
                            "stdout": out.stdout,
                            "stderr": out.stderr,
                            "exitCode": out.exit_code.unwrap_or(-1),
                        })
                    });
                let _ = respond_to.send(res);
            }
            WorkerCmd::SerialControl { respond_to, .. } => {
                let _ = respond_to.send(Err("Not a serial session".to_string()));
            }
            WorkerCmd::SerialTransfer { respond_to, .. } => {
                let _ = respond_to.send(Err("Not a serial session".to_string()));
            }
            WorkerCmd::ReadNetworkConnections { respond_to } => {
                let _ = respond_to.send(Err("Network connections tool is SSH-only".to_string()));
            }
            WorkerCmd::ReadRootHostTool { respond_to, .. } => {
                let _ = respond_to.send(Err("Host tools are SSH-only".to_string()));
            }
            WorkerCmd::StartBackgroundRemoteCommand { respond_to, .. } => {
                let _ = respond_to.send(Err("Background remote commands are SSH-only".to_string()));
            }
            WorkerCmd::CreatePrivateConfigFile { respond_to, .. } => {
                let _ = respond_to.send(Err("Private config creation is SSH-only".to_string()));
            }
            WorkerCmd::SetRemoteFileAccessMode { respond_to, .. } => {
                let _ = respond_to.send(Err("Root file access toggle is SSH-only".to_string()));
            }
            WorkerCmd::ListSshTunnels { respond_to }
            | WorkerCmd::CreateSshTunnel { respond_to, .. }
            | WorkerCmd::StartSshTunnel { respond_to, .. }
            | WorkerCmd::StopSshTunnel { respond_to, .. }
            | WorkerCmd::DeleteSshTunnel { respond_to, .. } => {
                let _ = respond_to.send(Err("SSH tunnels are not supported in ADB sessions".to_string()));
            }
            WorkerCmd::RelayFile { respond_to, .. } => {
                let _ = respond_to.send(Err("Cross-server relay is not supported for ADB".to_string()));
            }
            WorkerCmd::CommitRemoteStaging { respond_to, .. } => {
                let _ = respond_to.send(Err("Staging commit is SSH-only".to_string()));
            }
            WorkerCmd::WriteTerminal(_)
            | WorkerCmd::ResizeTerminal { .. }
            | WorkerCmd::Disconnect => {}
        }
    });
}
