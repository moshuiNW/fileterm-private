// ADB device discovery, wireless connect/pair, and active-session quick actions.

async fn resolve_adb_tab_target(
    app: &AppHandle,
    tab_id: &str,
) -> Result<(String, String), AppError> {
    let state = app.state::<crate::services::workspace::WorkspaceState>();
    let profile_id = {
        let tabs = state.tabs.read().await;
        let tab = tabs
            .iter()
            .find(|t| t.id == tab_id)
            .ok_or_else(|| AppError::Command("找不到对应的 ADB 会话标签页".to_string()))?;
        if tab.session_type != "adb" {
            return Err(AppError::Command("当前会话不是 ADB 会话".to_string()));
        }
        tab.profile_id.clone()
    };

    let access_host = {
        let sessions = state.sessions.read().await;
        sessions
            .get(tab_id)
            .map(|s| s.access_host.clone())
            .unwrap_or_default()
    };

    let profiles = read_json_array(app, "profiles.json").unwrap_or_default();
    let profile = profiles
        .into_iter()
        .find(|p| p.get("id").and_then(Value::as_str) == Some(profile_id.as_str()))
        .unwrap_or_else(|| serde_json::json!({ "type": "adb" }));
    let config = crate::sessions::adb::AdbConfig::from_profile(&profile);
    let serial = if !access_host.trim().is_empty() && access_host != "127.0.0.1:0" {
        access_host
    } else if let Some(configured) = config.serial.clone() {
        configured
    } else {
        crate::sessions::adb::resolve_target_serial(&config)
            .await
            .map_err(AppError::Command)?
    };

    Ok((config.binary, serial))
}

pub async fn app_list_adb_devices(
    adb_path: Option<String>,
) -> Result<Vec<crate::sessions::adb::AdbDeviceInfo>, AppError> {
    crate::sessions::adb::list_devices(adb_path.as_deref())
        .await
        .map_err(AppError::Command)
}

pub async fn app_adb_connect(
    host: String,
    port: u16,
    adb_path: Option<String>,
) -> Result<crate::sessions::adb::AdbCommandResult, AppError> {
    crate::sessions::adb::connect_tcpip(&host, port, adb_path.as_deref())
        .await
        .map_err(AppError::Command)
}

pub async fn app_adb_disconnect(
    target: String,
    adb_path: Option<String>,
) -> Result<crate::sessions::adb::AdbCommandResult, AppError> {
    crate::sessions::adb::disconnect_tcpip(&target, adb_path.as_deref())
        .await
        .map_err(AppError::Command)
}

pub async fn app_adb_pair(
    host: String,
    port: u16,
    pairing_code: String,
    adb_path: Option<String>,
) -> Result<crate::sessions::adb::AdbCommandResult, AppError> {
    crate::sessions::adb::pair_wireless(&host, port, &pairing_code, adb_path.as_deref())
        .await
        .map_err(AppError::Command)
}

pub async fn app_adb_device_info(
    app: AppHandle,
    tab_id: String,
) -> Result<crate::sessions::adb::AdbDeviceDetails, AppError> {
    let (binary, serial) = resolve_adb_tab_target(&app, &tab_id).await?;
    crate::sessions::adb::get_device_details(&binary, &serial)
        .await
        .map_err(AppError::Command)
}

pub async fn app_adb_install_apk(
    app: AppHandle,
    tab_id: String,
    local_path: String,
) -> Result<crate::sessions::adb::AdbCommandResult, AppError> {
    let (binary, serial) = resolve_adb_tab_target(&app, &tab_id).await?;
    crate::sessions::adb::install_apk(&binary, &serial, &local_path)
        .await
        .map_err(AppError::Command)
}

pub async fn app_adb_screenshot(
    app: AppHandle,
    tab_id: String,
    save_path: Option<String>,
) -> Result<crate::sessions::adb::AdbCommandResult, AppError> {
    let (binary, serial) = resolve_adb_tab_target(&app, &tab_id).await?;
    crate::sessions::adb::capture_screenshot(&binary, &serial, save_path.as_deref())
        .await
        .map_err(AppError::Command)
}

pub async fn app_adb_reboot(
    app: AppHandle,
    tab_id: String,
    mode: String,
) -> Result<crate::sessions::adb::AdbCommandResult, AppError> {
    let (binary, serial) = resolve_adb_tab_target(&app, &tab_id).await?;
    crate::sessions::adb::reboot_device(&binary, &serial, &mode)
        .await
        .map_err(AppError::Command)
}
