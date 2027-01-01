use super::*;

#[test]
fn localized_name_is_display_metadata_only() {
    let mut port = map_serial_port_info(tokio_serial::SerialPortInfo {
        port_name: "COM5".into(),
        port_type: tokio_serial::SerialPortType::Unknown,
    });
    let without_name = port.clone();
    assert!(serde_json::to_value(&port)
        .unwrap()
        .get("friendlyName")
        .is_none());
    port.friendly_name = Some("蓝牙链接上的标准串行 (COM5)".into());
    let snapshot = serde_json::to_value(&port).unwrap();
    assert_eq!(snapshot["portName"], "COM5");
    assert_eq!(snapshot["portType"], "unknown");
    assert_eq!(snapshot["friendlyName"], "蓝牙链接上的标准串行 (COM5)");
    assert!(snapshot["product"].is_null());
    assert_ne!(port, without_name);
}
