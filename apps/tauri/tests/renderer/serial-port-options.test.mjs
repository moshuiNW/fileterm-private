import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'
import ts from 'typescript'

const exports = {}
const source = new URL('../../src/renderer/features/connections/serial-port-options.ts', import.meta.url)
vm.runInNewContext(
  ts.transpileModule(readFileSync(source, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
  }).outputText,
  { exports }
)
const { serialPortOptions, portDescription, setSerialDevice, matchesSavedDevice, hasSavedSerialIdentity } = exports
const labels = {
  serialBluetoothPort: 'Bluetooth',
  serialUsbPort: 'USB',
  serialPciPort: 'PCI',
  serialPortNoDescription: 'No description'
}
const usb = {
  portName: 'COM3',
  portType: 'usb',
  product: 'USB Serial',
  manufacturer: 'Acme',
  vendorId: 0x1a86,
  productId: 0x7523,
  serialNumber: 'device-1'
}

test('Windows serial choices sort numerically, preserve richer metadata, and remove the matching COM suffix', () => {
  const ports = [
    { portName: 'COM10', portType: 'unknown', friendlyName: '蓝牙链接上的标准串行 (COM10)' },
    { portName: 'com3', portType: 'unknown', friendlyName: 'Acme USB Serial（COM3）' },
    { portName: 'COM2', portType: 'unknown', friendlyName: 'Modem (COM1)' },
    { portName: ' ', portType: 'unknown' },
    usb
  ]
  const options = serialPortOptions(ports, labels)
  assert.deepEqual(
    Array.from(options, (item) => item.label),
    ['COM2 — Modem (COM1)', 'COM3 — Acme USB Serial', 'COM10 — 蓝牙链接上的标准串行']
  )
  assert.equal(options[1].port.serialNumber, 'device-1')
  assert.equal(options[1].value, 'COM3')
  assert.equal(ports[0].portName, 'COM10')
})

test('serial descriptions use product, manufacturer or bus details when a friendly name is unavailable', () => {
  const port = { portName: 'COM3', friendlyName: 'COM3' }
  assert.equal(portDescription(usb, labels), 'USB Serial · Acme')
  assert.equal(portDescription({ ...usb, friendlyName: 'ACME adapter (com3)' }, labels), 'ACME adapter')
  assert.equal(portDescription({ ...port, portType: 'bluetooth' }, labels), 'Bluetooth')
  assert.equal(portDescription({ ...port, portType: 'pci' }, labels), 'PCI')
  assert.equal(portDescription({ ...port, portType: 'usb', vendorId: 0, productId: 10 }, labels), 'USB · 0000:000A')
  assert.equal(portDescription({ ...port, portType: 'unknown' }, labels), 'No description')
  const unix = ['/dev/ttyUSB0', '/dev/ttyusb0'].map((portName) => ({ portName, portType: 'unknown' }))
  assert.equal(serialPortOptions(unix, labels).length, 2)
})

test('selecting a serial device records its identity, detects reuse of a COM number, and permits path-only edits', () => {
  const selected = setSerialDevice({ type: 'serial', baudRate: 9600 }, usb.portName, usb)
  assert.equal(selected.devicePath, 'COM3')
  assert.equal(selected.baudRate, 9600)
  assert.equal(hasSavedSerialIdentity(selected), true)
  assert.equal(matchesSavedDevice(selected, { ...usb, portName: 'COM9' }), true)
  for (const key of ['portType', 'serialNumber', 'productId', 'vendorId']) {
    assert.equal(matchesSavedDevice(selected, { ...usb, [key]: 'different' }), false, key)
  }
  assert.equal(matchesSavedDevice({ deviceVendorId: 0 }, usb), false)
  const manual = setSerialDevice(selected, '/dev/cu.usbserial')
  assert.equal(manual.devicePath, '/dev/cu.usbserial')
  assert.equal(hasSavedSerialIdentity(manual), false)
  assert.equal(manual.devicePortType, undefined)
  assert.equal(matchesSavedDevice(manual, usb), true)
  assert.equal(matchesSavedDevice(selected, usb), true)
})
