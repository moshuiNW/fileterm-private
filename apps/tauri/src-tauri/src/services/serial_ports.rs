//! Serial-port enumeration and low-cost hot-plug detection.
//!
//! `tokio-serial` does not expose one portable OS notification API. A bounded
//! snapshot watcher gives macOS, Windows, and Linux the same behavior while
//! avoiding a platform-specific native event implementation in the renderer.

use std::time::Duration;

use crate::runtime::AppHandle;
use serde::Serialize;
use tokio::time::timeout;

#[cfg(target_os = "windows")]
mod windows;

const SCAN_TIMEOUT: Duration = Duration::from_secs(5);
const WATCH_INTERVAL: Duration = Duration::from_secs(3);

#[derive(Clone, Debug, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SerialPortSnapshot {
    pub port_name: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub friendly_name: Option<String>,
    pub port_type: String,
    pub manufacturer: Option<String>,
    pub product: Option<String>,
    pub serial_number: Option<String>,
    pub vendor_id: Option<u16>,
    pub product_id: Option<u16>,
}

pub async fn list() -> Result<Vec<SerialPortSnapshot>, String> {
    timeout(SCAN_TIMEOUT, crate::runtime::spawn_blocking(scan))
        .await
        .map_err(|_| "串口设备扫描超时".to_string())?
        .map_err(|error| format!("串口设备扫描失败：{error}"))?
}

fn scan() -> Result<Vec<SerialPortSnapshot>, String> {
    let mut ports: Vec<_> = tokio_serial::available_ports()
        .map_err(|error| format!("串口设备扫描失败：{error}"))?
        .into_iter()
        .filter(|port| !port.port_name.trim().is_empty())
        .map(map_serial_port_info)
        .collect();
    #[cfg(target_os = "windows")]
    windows::add_friendly_names(&mut ports);

    // Enumeration order is not stable. Include display name changes in hot-plug events.
    ports.sort_by(|a, b| a.port_name.cmp(&b.port_name));
    Ok(ports)
}

/// The picker requests the initial list and explicit refreshes. This watcher
/// is the only recurring scan, including when multiple windows are open.
pub fn start_watcher(app: &AppHandle) {
    let app = app.clone();
    crate::runtime::spawn(async move {
        let mut previous = None;
        loop {
            if let Ok(ports) = list().await {
                if previous.as_ref() != Some(&ports) {
                    let _ = app.emit("serial:ports-changed", &ports);
                    previous = Some(ports);
                }
            } else {
                // Announce recovery even when the list itself didn't change.
                previous = None;
            }
            tokio::time::sleep(WATCH_INTERVAL).await;
        }
    });
}

pub(crate) fn map_serial_port_info(port: tokio_serial::SerialPortInfo) -> SerialPortSnapshot {
    let (port_type, manufacturer, product, serial_number, vendor_id, product_id) = match port
        .port_type
    {
        tokio_serial::SerialPortType::UsbPort(info) => (
            "usb",
            info.manufacturer,
            info.product,
            info.serial_number,
            Some(info.vid),
            Some(info.pid),
        ),
        tokio_serial::SerialPortType::PciPort => ("pci", None, None, None, None, None),
        tokio_serial::SerialPortType::BluetoothPort => ("bluetooth", None, None, None, None, None),
        tokio_serial::SerialPortType::Unknown => ("unknown", None, None, None, None, None),
    };

    SerialPortSnapshot {
        port_name: port.port_name,
        friendly_name: None,
        port_type: port_type.to_string(),
        manufacturer,
        product,
        serial_number,
        vendor_id,
        product_id,
    }
}

#[cfg(test)]
mod tests;
