#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_adb_devices_list_usb_and_tcpip() {
        let sample = "\
List of devices attached
R3CN90ABCDE            device usb:1-1 product:sunfish model:Pixel_4a device:sunfish transport_id:1
192.168.1.42:5555      device product:panther model:Pixel_7 device:panther transport_id:2
emulator-5554          offline transport_id:3
";
        let devices = parse_adb_devices_output(sample);
        assert_eq!(devices.len(), 3);
        assert_eq!(devices[0].serial, "R3CN90ABCDE");
        assert_eq!(devices[0].state, "device");
        assert_eq!(devices[0].transport, "usb");
        assert_eq!(devices[0].model.as_deref(), Some("Pixel 4a"));
        assert_eq!(devices[1].serial, "192.168.1.42:5555");
        assert_eq!(devices[1].transport, "tcpip");
        assert_eq!(devices[1].model.as_deref(), Some("Pixel 7"));
        assert_eq!(devices[2].state, "offline");
    }

    #[test]
    fn parses_structured_android_file_list() {
        let output = "\
FT|d|d|4096|1700000000|root:sdcard_rw|770|Download
FT|f|f|2048|1700000100|u0_a123:sdcard_rw|660|notes.txt
";
        let items = parse_android_file_list(output, "/sdcard");
        assert_eq!(items.len(), 3);
        assert_eq!(items[0]["name"], "..");
        assert_eq!(items[0]["path"], "/");
        assert_eq!(items[1]["name"], "Download");
        assert_eq!(items[1]["type"], "folder");
        assert_eq!(items[2]["name"], "notes.txt");
        assert_eq!(items[2]["type"], "file");
        assert_eq!(items[2]["size"], "2.0 KB");
    }

    #[test]
    fn parses_android_toybox_ls_fallback() {
        let output = "\
total 16
drwxrwx--x 4 root sdcard_rw 4096 2026-01-10 09:30 DCIM
-rw-rw---- 1 root sdcard_rw 1024 2026-01-11 14:22 log.txt
";
        let items = parse_android_file_list(output, "/sdcard");
        assert_eq!(items.len(), 3);
        assert_eq!(items[1]["name"], "DCIM");
        assert_eq!(items[1]["type"], "folder");
        assert_eq!(items[2]["name"], "log.txt");
        assert_eq!(items[2]["size"], "1.0 KB");
    }

    #[test]
    fn normalizes_adb_paths_and_quotes_safely() {
        assert_eq!(normalize_adb_remote_path(""), "/sdcard");
        assert_eq!(normalize_adb_remote_path("/sdcard/Download/../DCIM/"), "/sdcard/DCIM");
        assert_eq!(adb_shell_quote("/sdcard/it's a file.txt"), "'/sdcard/it'\"'\"'s a file.txt'");
    }
}
