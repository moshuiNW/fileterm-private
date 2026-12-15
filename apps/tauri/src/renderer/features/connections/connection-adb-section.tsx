import { useCallback, useEffect, useState } from 'react'
import type { AdbDeviceInfo, AdbTransportMode, CreateProfileInput } from '@fileterm/core'
import { SegmentedControl } from '../../components/common/segmented-control/segmented-control'
import { AppIcon } from '../common/app-icon'
import { DropdownSelect } from '../common/dropdown-select'
import { SelectionControl } from '../common/selection-control'
import { StableButtonContent } from '../common/stable-button-content'
import { t } from '../../i18n'
import type { ConnectionFormSetter } from './connection-modal-utils'

export function ConnectionAdbSection({
  form,
  setForm
}: {
  form: CreateProfileInput
  setForm: ConnectionFormSetter
}) {
  const [devices, setDevices] = useState<AdbDeviceInfo[]>([])
  const [loadingDevices, setLoadingDevices] = useState(false)
  const [deviceError, setDeviceError] = useState<string | null>(null)
  const [actionStatus, setActionStatus] = useState<{ tone: 'info' | 'error'; message: string } | null>(null)
  const [pairOpen, setPairOpen] = useState(false)
  const [pairPort, setPairPort] = useState('')
  const [pairCode, setPairCode] = useState('')
  const [busyAction, setBusyAction] = useState(false)

  const transport: AdbTransportMode = form.adbTransport === 'tcpip' ? 'tcpip' : 'usb'

  const refreshDevices = useCallback(async () => {
    if (!window.fileterm?.listAdbDevices) return
    setLoadingDevices(true)
    setDeviceError(null)
    try {
      const list = await window.fileterm.listAdbDevices(form.adbPath || undefined)
      setDevices(list)
    } catch (error) {
      setDeviceError(String(error))
    } finally {
      setLoadingDevices(false)
    }
  }, [form.adbPath])

  useEffect(() => {
    void refreshDevices()
  }, [refreshDevices])

  const handleQuickConnect = async () => {
    const host = (form.host || '').trim()
    const port = Number(form.port) || 5555
    if (!host || !window.fileterm?.adbConnect) return
    setBusyAction(true)
    setActionStatus(null)
    try {
      const res = await window.fileterm.adbConnect(host, port, form.adbPath || undefined)
      const msg = (res.stdout || res.stderr || '').trim()
      setActionStatus({ tone: res.ok ? 'info' : 'error', message: msg || (res.ok ? 'Connected' : 'Failed') })
      if (res.ok) {
        setForm((prev) => ({ ...prev, adbSerial: `${host}:${port}` }))
        await refreshDevices()
      }
    } catch (error) {
      setActionStatus({ tone: 'error', message: String(error) })
    } finally {
      setBusyAction(false)
    }
  }

  const handlePair = async () => {
    const host = (form.host || '').trim()
    const port = Number(pairPort)
    const code = pairCode.trim()
    if (!host || !port || !code || !window.fileterm?.adbPair) return
    setBusyAction(true)
    setActionStatus(null)
    try {
      const res = await window.fileterm.adbPair(host, port, code, form.adbPath || undefined)
      const msg = (res.stdout || res.stderr || '').trim()
      setActionStatus({ tone: res.ok ? 'info' : 'error', message: msg || (res.ok ? 'Paired' : 'Pair failed') })
      if (res.ok) {
        setPairCode('')
        await refreshDevices()
      }
    } catch (error) {
      setActionStatus({ tone: 'error', message: String(error) })
    } finally {
      setBusyAction(false)
    }
  }

  const deviceOptions = [
    { value: '', label: t.adbDeviceAutoSelect },
    ...devices.map((d) => ({
      value: d.serial,
      label: `${d.serial}${d.model ? ` · ${d.model}` : ''} (${d.state})`
    }))
  ]
  if (form.adbSerial && !deviceOptions.some((o) => o.value === form.adbSerial)) {
    deviceOptions.push({ value: form.adbSerial, label: form.adbSerial })
  }

  return (
    <div className="ssh-grid ssh-grid-general">
      <div className="span-2 ssh-device-mode">
        <div className="ssh-device-mode-row">
          <span>{t.adbTransportMode}:</span>
          <SegmentedControl
            ariaLabel={t.adbTransportMode}
            value={transport}
            options={[
              { value: 'usb', label: t.adbTransportUsb },
              { value: 'tcpip', label: t.adbTransportTcpip }
            ]}
            onChange={(value) =>
              setForm((prev) => ({
                ...prev,
                adbTransport: value as AdbTransportMode,
                port: value === 'tcpip' ? prev.port || 5555 : prev.port
              }))
            }
          />
        </div>
      </div>

      {transport === 'tcpip' ? (
        <>
          <label>
            {t.adbTcpHost}:
            <input
              placeholder="192.168.1.100"
              spellCheck={false}
              value={form.host}
              onChange={(event) => setForm((prev) => ({ ...prev, host: event.target.value }))}
            />
          </label>
          <label>
            {t.adbTcpPort}:
            <input
              inputMode="numeric"
              value={form.port || 5555}
              onChange={(event) =>
                setForm((prev) => ({ ...prev, port: Number(event.target.value.replace(/\D/g, '')) || 5555 }))
              }
            />
          </label>
          <div className="span-2 serial-port-picker">
            <button
              className="flat-button serial-port-picker__refresh"
              disabled={busyAction || !form.host.trim()}
              type="button"
              onClick={() => void handleQuickConnect()}
            >
              {t.adbQuickConnect}
            </button>
            <button
              className="flat-button serial-port-picker__refresh"
              type="button"
              onClick={() => setPairOpen((prev) => !prev)}
            >
              {t.adbWirelessPairTitle}
            </button>
          </div>

          {pairOpen ? (
            <>
              <label>
                {t.adbPairPort}:
                <input
                  inputMode="numeric"
                  placeholder="37099"
                  value={pairPort}
                  onChange={(e) => setPairPort(e.target.value.replace(/\D/g, ''))}
                />
              </label>
              <label>
                {t.adbPairCode}:
                <input
                  placeholder="123456"
                  spellCheck={false}
                  value={pairCode}
                  onChange={(e) => setPairCode(e.target.value)}
                />
              </label>
              <div className="span-2 serial-port-picker">
                <button
                  className="flat-button serial-port-picker__refresh"
                  disabled={busyAction || !form.host.trim() || !pairPort.trim() || !pairCode.trim()}
                  type="button"
                  onClick={() => void handlePair()}
                >
                  {t.adbPairAction}
                </button>
              </div>
            </>
          ) : null}
        </>
      ) : null}

      <div className="span-2 ssh-device-mode-row">
        <span>{t.adbDeviceSerial}:</span>
        <div className="session-log-directory-control">
          <DropdownSelect
            ariaLabel={t.adbDeviceSerial}
            value={form.adbSerial ?? ''}
            options={deviceOptions}
            onChange={(value) => setForm((prev) => ({ ...prev, adbSerial: value || undefined }))}
          />
          <button
            aria-busy={loadingDevices}
            className="flat-button serial-port-picker__refresh"
            disabled={loadingDevices}
            title={loadingDevices ? t.serialPortRefreshing : t.adbRefreshDevices}
            type="button"
            onClick={() => void refreshDevices()}
          >
            <StableButtonContent
              busy={loadingDevices}
              busyLabel={t.serialPortRefreshing}
              icon={<AppIcon name="refresh" size={14} />}
              label={t.adbRefreshDevices}
            />
          </button>
        </div>
      </div>

      {deviceError ? (
        <div className="span-2 ssh-field-hint serial-port-picker__error">{deviceError}</div>
      ) : devices.length === 0 && !loadingDevices ? (
        <div className="span-2 ssh-field-hint">{t.adbNoDevicesFound}</div>
      ) : null}

      {actionStatus ? (
        <div
          className={`span-2 ssh-field-hint${actionStatus.tone === 'error' ? ' serial-port-picker__error' : ''}`}
        >
          {actionStatus.message}
        </div>
      ) : null}

      <label className="span-2">
        {t.adbRemotePath}:
        <input
          placeholder="/sdcard"
          spellCheck={false}
          value={form.remotePath || '/sdcard'}
          onChange={(event) => setForm((prev) => ({ ...prev, remotePath: event.target.value }))}
        />
      </label>

      <label className="span-2">
        {t.adbExecutablePath}:
        <input
          placeholder={t.adbExecutablePlaceholder}
          spellCheck={false}
          value={form.adbPath ?? ''}
          onChange={(event) => setForm((prev) => ({ ...prev, adbPath: event.target.value || undefined }))}
        />
      </label>

      <label className="span-2">
        {t.adbShellCommand}:
        <input
          placeholder={t.adbShellCommandPlaceholder}
          spellCheck={false}
          value={form.adbShellCommand ?? ''}
          onChange={(event) => setForm((prev) => ({ ...prev, adbShellCommand: event.target.value || undefined }))}
        />
      </label>

      <div className="span-2 ssh-device-mode-row">
        <span>Root:</span>
        <label className="ssh-checkbox" style={{ gap: '8px', alignItems: 'center', cursor: 'pointer' }}>
          <SelectionControl
            type="checkbox"
            checked={Boolean(form.adbAutoRoot)}
            onChange={(event) => setForm((prev) => ({ ...prev, adbAutoRoot: event.target.checked }))}
          />
          <span>{t.adbAutoRoot}</span>
        </label>
      </div>
    </div>
  )
}
