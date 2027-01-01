import type { CreateProfileInput, SerialPortInfo } from '@fileterm/core'
import type { LocaleMessages } from '../../i18n'

type PortLabels = Pick<
  LocaleMessages,
  'serialBluetoothPort' | 'serialUsbPort' | 'serialPciPort' | 'serialPortNoDescription'
>

export function portKey(path: string) {
  return /^com\d+$/i.test(path) ? path.toUpperCase() : path
}

function deviceText(text: string | undefined, name: string) {
  const value = text?.trim() ?? ''
  if (portKey(value) === portKey(name)) return ''
  // Device Manager appends the Windows port name to many translated labels.
  return value
    .replace(/\s*[(（]\s*(COM\d+)\s*[)）]$/i, (suffix, port: string) => (portKey(port) === portKey(name) ? '' : suffix))
    .trim()
}

function hex(id: number) {
  return id.toString(16).toUpperCase().padStart(4, '0')
}

export function portDescription(port: SerialPortInfo, labels: PortLabels) {
  const name = deviceText(port.friendlyName, port.portName) || deviceText(port.product, port.portName)
  const manufacturer = deviceText(port.manufacturer, port.portName)
  if (name || manufacturer) {
    if (!manufacturer || name.toLowerCase().includes(manufacturer.toLowerCase())) return name
    return [name, manufacturer].filter(Boolean).join(' · ')
  }
  if (port.portType === 'bluetooth') return labels.serialBluetoothPort
  if (port.portType === 'pci') return labels.serialPciPort
  if (port.portType === 'usb') {
    return port.vendorId != null && port.productId != null
      ? labels.serialUsbPort + ' · ' + hex(port.vendorId) + ':' + hex(port.productId)
      : labels.serialUsbPort
  }
  return labels.serialPortNoDescription
}

export function serialPortOptions(ports: SerialPortInfo[], labels: PortLabels) {
  const unique = new Map<string, SerialPortInfo>()
  for (const port of ports) {
    if (!port.portName.trim()) continue
    const key = portKey(port.portName)
    const previous = unique.get(key)
    if (!previous) {
      unique.set(key, port)
      continue
    }
    const preferred = previous.portType === 'unknown' && port.portType !== 'unknown' ? port : previous
    unique.set(key, {
      ...preferred,
      friendlyName: preferred.friendlyName || previous.friendlyName || port.friendlyName
    })
  }
  return Array.from(unique.values())
    .sort((a, b) => a.portName.localeCompare(b.portName, undefined, { numeric: true }))
    .map((port) => {
      const description = portDescription(port, labels)
      return {
        value: port.portName,
        label: [port.portName, description].join(' — '),
        description,
        port
      }
    })
}

export function setSerialDevice(form: CreateProfileInput, path: string, port?: SerialPortInfo): CreateProfileInput {
  return {
    ...form,
    devicePath: path,
    deviceSerialNumber: port?.serialNumber ?? '',
    deviceVendorId: port?.vendorId ?? undefined,
    deviceProductId: port?.productId ?? undefined,
    devicePortType: port?.portType
  }
}

export function hasSavedSerialIdentity(form: CreateProfileInput) {
  return Boolean(form.deviceSerialNumber?.trim() || form.deviceVendorId != null || form.deviceProductId != null)
}

export function matchesSavedDevice(form: CreateProfileInput, port: SerialPortInfo) {
  if (!hasSavedSerialIdentity(form)) return true
  const serial = form.deviceSerialNumber?.trim()
  return (
    (!form.devicePortType || form.devicePortType === port.portType) &&
    (!serial || serial === port.serialNumber) &&
    (form.deviceVendorId == null || form.deviceVendorId === port.vendorId) &&
    (form.deviceProductId == null || form.deviceProductId === port.productId)
  )
}
