import type { CreateProfileInput } from '@fileterm/core'
import { useId, useState } from 'react'
import { Button } from '../../components/common/button/button'
import { Input } from '../../components/common/input/input'
import { localizeSerialTerminalText, t } from '../../i18n'
import { AppIcon } from '../common/app-icon'
import { DropdownSelect, type DropdownOption } from '../common/dropdown-select'
import type { ConnectionFormSetter } from './connection-modal-utils'
import {
  hasSavedSerialIdentity,
  matchesSavedDevice,
  portKey,
  serialPortOptions,
  setSerialDevice
} from './serial-port-options'
import { useSerialPorts } from './use-serial-ports'

function pathExample() {
  switch (window.fileterm?.platform) {
    case 'win32':
      return 'COM3'
    case 'darwin':
      return '/dev/cu.usbserial'
    default:
      return '/dev/ttyUSB0'
  }
}

export function SerialPortPicker({ form, setForm }: { form: CreateProfileInput; setForm: ConnectionFormSetter }) {
  const id = useId()
  const [manual, setManual] = useState(false)
  const { ports, error, loading, refresh } = useSerialPorts()
  const path = form.devicePath ?? ''
  const devices = serialPortOptions(ports ?? [], t)
  const byPath = new Map(devices.map((item) => [portKey(item.value), item]))
  const detected = byPath.get(portKey(path))
  const mismatch = detected && !matchesSavedDevice(form, detected.port)
  const hasIdentity = hasSavedSerialIdentity(form)
  const empty = !devices.length && (ports !== null || Boolean(error) || !window.fileterm?.listSerialPorts)
  const editing = manual || empty
  const missing = path && ports && !detected && !error && !manual
  const options: DropdownOption[] = [...devices]
  const placeholder = loading && !ports ? t.serialPortRefreshing : t.serialPortSelect
  if (path && (!detected || mismatch)) {
    options.unshift({ value: '', label: path, disabled: true })
  } else if (!path && window.fileterm?.platform === 'darwin') {
    options.unshift({ value: '', label: placeholder, disabled: true })
  }

  let hint = ''
  if (error) {
    const detail = localizeSerialTerminalText(error)
    hint =
      detail.startsWith(t.serialPortScanFailed) || detail === t.serialScanTimeout
        ? detail
        : t.serialScanFailedPrefix + detail
  } else if (mismatch) {
    hint = t.serialPortChanged
  } else if (missing) {
    hint = hasIdentity ? t.serialPortMissingIdentity : t.serialPortMissing
  } else if (empty) {
    hint = t.serialPortNoDevices
  } else if (hasIdentity) {
    hint = t.serialPortIdentitySaved
  } else if (detected?.port.portType === 'usb') {
    hint = t.serialPortIdentityMissing
  }

  return (
    <div className="serial-device span-2">
      <label className="serial-device__label" htmlFor={id}>
        {editing ? t.devicePath : t.serialPortLabel}:
      </label>
      <div className="serial-device__controls">
        {editing ? (
          <Input
            id={id}
            autoFocus={manual}
            placeholder={pathExample()}
            autoComplete="off"
            spellCheck={false}
            value={path}
            onFocus={() => setManual(true)}
            onChange={(event) => {
              const value = event.currentTarget.value
              setForm((previous) => setSerialDevice(previous, value))
            }}
          />
        ) : (
          <DropdownSelect
            id={id}
            ariaLabel={t.serialPortSelect}
            menuClassName="serial-device-menu"
            menuPlacement="auto"
            options={options}
            disabled={!devices.length}
            placeholder={placeholder}
            value={mismatch ? '' : (detected?.value ?? '')}
            renderValue={(option) => <span title={option.label}>{option.label}</span>}
            renderOption={(option, selected) => {
              const item = byPath.get(portKey(option.value))
              return (
                <>
                  <span className="dropdown-select-check-slot">
                    {selected ? <AppIcon name="check" size={14} /> : null}
                  </span>
                  <span className="serial-device-menu__option" title={option.label}>
                    <strong>{item?.value ?? option.label}</strong>
                    {item && <span>{item.description}</span>}
                  </span>
                </>
              )
            }}
            onChange={(value) => {
              const selected = byPath.get(portKey(value))
              if (selected) setForm((previous) => setSerialDevice(previous, value, selected.port))
            }}
          />
        )}
        {empty ? null : (
          <Button variant="ghost" onClick={() => setManual(!editing)}>
            {editing ? t.serialSelectDevice : t.serialManualPath}
          </Button>
        )}
        <Button
          className="serial-device__refresh"
          aria-label={loading ? t.serialPortRefreshing : t.serialPortRefresh}
          title={loading ? t.serialPortRefreshing : t.serialPortRefresh}
          loading={loading}
          disabled={!window.fileterm?.listSerialPorts}
          icon={<AppIcon name="refresh" size={15} />}
          onClick={() => void refresh()}
        />
      </div>
      {hint ? (
        <div className="serial-device__hint" role="status" data-error={Boolean(error || mismatch) || undefined}>
          {hint}
        </div>
      ) : null}
    </div>
  )
}
