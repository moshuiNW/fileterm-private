//! Windows reports many Bluetooth and built-in COM ports as "unknown" through
//! serialport. Match present PnP devices by PortName, never by enumeration
//! order or by parsing a translated label. Reading this metadata opens no COM handle.

use super::SerialPortSnapshot;
use std::mem::size_of_val;
use std::ptr::{null, null_mut};
use windows_sys::core::w;
use windows_sys::Win32::Devices::DeviceAndDriverInstallation::{
    SetupDiDestroyDeviceInfoList, SetupDiEnumDeviceInfo, SetupDiGetClassDevsW,
    SetupDiGetDeviceRegistryPropertyW, SetupDiOpenDevRegKey, DICS_FLAG_GLOBAL, DIGCF_PRESENT,
    DIREG_DEV, GUID_DEVCLASS_MODEM, GUID_DEVCLASS_PORTS, HDEVINFO, SPDRP_DEVICEDESC,
    SPDRP_FRIENDLYNAME, SP_DEVINFO_DATA,
};
use windows_sys::Win32::Foundation::{ERROR_SUCCESS, INVALID_HANDLE_VALUE};
use windows_sys::Win32::System::Registry::{
    RegCloseKey, RegGetValueW, KEY_QUERY_VALUE, REG_SZ, RRF_RT_REG_SZ,
};

struct DeviceSet(HDEVINFO);

impl Drop for DeviceSet {
    fn drop(&mut self) {
        // SAFETY: only a successful SetupDiGetClassDevsW is wrapped, and this owns the set.
        unsafe { SetupDiDestroyDeviceInfoList(self.0) };
    }
}

pub(super) fn add_friendly_names(ports: &mut [SerialPortSnapshot]) {
    if ports.is_empty() {
        return;
    }
    for class in [GUID_DEVCLASS_PORTS, GUID_DEVCLASS_MODEM] {
        // SAFETY: the GUID lives through this call, no parent or enumerator is required.
        let handle = unsafe { SetupDiGetClassDevsW(&class, null(), null_mut(), DIGCF_PRESENT) };
        if handle == INVALID_HANDLE_VALUE as HDEVINFO {
            continue;
        }
        let set = DeviceSet(handle);
        let mut device = SP_DEVINFO_DATA {
            cbSize: size_of::<SP_DEVINFO_DATA>() as u32,
            ..Default::default()
        };
        for index in 0.. {
            // SAFETY: the set remains live and cbSize matches the writable device buffer.
            if unsafe { SetupDiEnumDeviceInfo(set.0, index, &mut device) } == 0 {
                break;
            }
            let Some(name) = port_name(&set, &device) else {
                continue;
            };
            if let Some(port) = ports.iter_mut().find(|port| {
                port.friendly_name.is_none() && port.port_name.eq_ignore_ascii_case(&name)
            }) {
                port.friendly_name = property(&set, &device, SPDRP_FRIENDLYNAME)
                    .or_else(|| property(&set, &device, SPDRP_DEVICEDESC));
            }
        }
    }
}

fn port_name(set: &DeviceSet, device: &SP_DEVINFO_DATA) -> Option<String> {
    // SAFETY: device belongs to this live set. Query-only access, closed below on all paths.
    let key = unsafe {
        SetupDiOpenDevRegKey(
            set.0,
            device,
            DICS_FLAG_GLOBAL,
            0,
            DIREG_DEV,
            KEY_QUERY_VALUE,
        )
    };
    if key == INVALID_HANDLE_VALUE {
        return None;
    }
    let mut buffer = [0u16; 256];
    let mut bytes = size_of_val(&buffer) as u32;
    // SAFETY: both strings are null-terminated or null. bytes is the capacity in bytes.
    let status = unsafe {
        let result = RegGetValueW(
            key,
            null(),
            w!("PortName"),
            RRF_RT_REG_SZ,
            null_mut(),
            buffer.as_mut_ptr().cast(),
            &mut bytes,
        );
        RegCloseKey(key);
        result
    };
    (status == ERROR_SUCCESS).then_some(())?;
    read_text(&buffer, bytes)
}

fn property(set: &DeviceSet, device: &SP_DEVINFO_DATA, id: u32) -> Option<String> {
    let mut buffer = [0u16; 1024];
    let mut kind = 0;
    let mut bytes = 0;
    // SAFETY: this device belongs to set. The buffer is aligned for UTF-16 and its
    // byte size is supplied. Missing, oversized or non-string properties are optional.
    let ok = unsafe {
        SetupDiGetDeviceRegistryPropertyW(
            set.0,
            device,
            id,
            &mut kind,
            buffer.as_mut_ptr().cast(),
            size_of_val(&buffer) as u32,
            &mut bytes,
        )
    };
    (ok != 0 && kind == REG_SZ).then_some(())?;
    read_text(&buffer, bytes)
}

fn read_text(buffer: &[u16], bytes: u32) -> Option<String> {
    if !bytes.is_multiple_of(2) {
        return None;
    }
    let data = buffer.get(..(bytes / 2) as usize)?;
    let end = data.iter().position(|c| *c == 0).unwrap_or(data.len());
    let text = String::from_utf16_lossy(&data[..end]).trim().to_owned();
    (!text.is_empty()).then_some(text)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_localized_windows_device_properties_with_byte_lengths() {
        let buffer: Vec<_> = " 蓝牙链接上的标准串行 (COM6)\0extra"
            .encode_utf16()
            .collect();
        assert_eq!(
            read_text(&buffer, size_of_val(buffer.as_slice()) as u32).as_deref(),
            Some("蓝牙链接上的标准串行 (COM6)")
        );
        assert_eq!(read_text(&[0], 2), None);
        assert_eq!(read_text(&[65], 1), None);
        assert_eq!(read_text(&[65], 4), None);
    }
}
