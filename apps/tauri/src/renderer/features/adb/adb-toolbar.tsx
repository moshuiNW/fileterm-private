import { useCallback, useEffect, useState } from 'react'
import type { AdbDeviceDetails, AdbRebootMode } from '@fileterm/core'
import { AppIcon } from '../common/app-icon'
import { ConfirmActionDialog } from '../common/confirm-action-dialog'
import { t } from '../../i18n'
import './adb-toolbar.css'

export function AdbToolbar({
  tabId,
  connected
}: {
  tabId: string
  connected: boolean
}) {
  const [details, setDetails] = useState<AdbDeviceDetails | null>(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<{ tone: 'info' | 'error'; text: string } | null>(null)
  const [pendingReboot, setPendingReboot] = useState<AdbRebootMode | null>(null)

  const refreshDetails = useCallback(async () => {
    if (!connected || !window.fileterm?.adbDeviceInfo) return
    try {
      const next = await window.fileterm.adbDeviceInfo(tabId)
      setDetails(next)
    } catch {
      // Keep last known metadata when transient probe fails.
    }
  }, [connected, tabId])

  useEffect(() => {
    if (!connected) {
      setDetails(null)
      return
    }
    void refreshDetails()
  }, [connected, refreshDetails])

  const handleInstallApk = async () => {
    if (!connected || busy || !window.fileterm?.selectLocalFiles || !window.fileterm?.adbInstallApk) return
    const selected = await window.fileterm.selectLocalFiles()
    const apkPath = selected?.[0]
    if (!apkPath) return
    setBusy(true)
    setNotice({ tone: 'info', text: t.adbApkInstalling })
    try {
      const res = await window.fileterm.adbInstallApk(tabId, apkPath)
      const msg = (res.stdout || res.stderr || '').trim()
      setNotice({
        tone: res.ok ? 'info' : 'error',
        text: res.ok ? `${t.adbApkInstalled}${msg ? ` (${msg})` : ''}` : msg || 'APK install failed'
      })
    } catch (error) {
      setNotice({ tone: 'error', text: String(error) })
    } finally {
      setBusy(false)
    }
  }

  const handleScreenshot = async () => {
    if (!connected || busy || !window.fileterm?.adbScreenshot) return
    setBusy(true)
    setNotice(null)
    try {
      const res = await window.fileterm.adbScreenshot(tabId)
      setNotice({
        tone: res.ok ? 'info' : 'error',
        text: res.savedPath ? `${t.adbScreenshotSaved}${res.savedPath}` : res.stdout || res.stderr
      })
    } catch (error) {
      setNotice({ tone: 'error', text: String(error) })
    } finally {
      setBusy(false)
    }
  }

  const handleLogcat = async () => {
    if (!connected || !window.fileterm?.writeTerminal) return
    await window.fileterm.writeTerminal(tabId, 'logcat -v color\r')
  }

  const confirmReboot = async () => {
    const mode = pendingReboot
    setPendingReboot(null)
    if (!mode || !connected || !window.fileterm?.adbReboot) return
    setBusy(true)
    setNotice(null)
    try {
      const res = await window.fileterm.adbReboot(tabId, mode)
      if (!res.ok) {
        setNotice({ tone: 'error', text: (res.stderr || res.stdout || 'Reboot failed').trim() })
      }
    } catch (error) {
      setNotice({ tone: 'error', text: String(error) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="adb-toolbar" onClick={(event) => event.stopPropagation()}>
      <div className="adb-toolbar__meta" aria-label={t.adbToolbarInfo}>
        <span className="adb-toolbar__badge">
          <AppIcon name="terminal" size={12} /> {details?.model || details?.serial || 'ADB'}
        </span>
        {details?.androidVersion ? (
          <span className="adb-toolbar__pill">Android {details.androidVersion}</span>
        ) : null}
        {typeof details?.batteryLevel === 'number' ? (
          <span className="adb-toolbar__pill">
            {t.adbBattery} {details.batteryLevel}%
          </span>
        ) : null}
        {details?.isRoot ? <span className="adb-toolbar__pill adb-toolbar__pill--root">{t.adbRootBadge}</span> : null}
      </div>

      <div className="adb-toolbar__actions">
        <button disabled={!connected || busy} type="button" onClick={() => void handleInstallApk()}>
          {t.adbInstallApk}
        </button>
        <button disabled={!connected || busy} type="button" onClick={() => void handleScreenshot()}>
          {t.adbScreenshot}
        </button>
        <button disabled={!connected || busy} type="button" onClick={() => void handleLogcat()}>
          {t.adbLogcat}
        </button>
        <button disabled={!connected || busy} type="button" onClick={() => setPendingReboot('normal')}>
          {t.adbReboot}
        </button>
        <button
          disabled={!connected || busy}
          title={t.adbRebootRecovery}
          type="button"
          onClick={() => setPendingReboot('recovery')}
        >
          Recovery
        </button>
        <button
          disabled={!connected || busy}
          title={t.adbRebootBootloader}
          type="button"
          onClick={() => setPendingReboot('bootloader')}
        >
          Bootloader
        </button>
        <button
          aria-label={t.adbRefreshInfo}
          disabled={!connected || busy}
          title={t.adbRefreshInfo}
          type="button"
          onClick={() => void refreshDetails()}
        >
          <AppIcon name="refresh" size={13} />
        </button>
      </div>

      {notice ? (
        <div className={`adb-toolbar__notice ${notice.tone === 'error' ? 'is-error' : ''}`} title={notice.text}>
          {notice.text}
        </div>
      ) : null}

      {pendingReboot ? (
        <ConfirmActionDialog
          confirmLabel={t.adbReboot}
          description={`${t.adbRebootConfirm} (${pendingReboot})`}
          title={t.adbReboot}
          onClose={() => setPendingReboot(null)}
          onConfirm={() => void confirmReboot()}
        />
      ) : null}
    </div>
  )
}
