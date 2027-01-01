import { useState } from 'react'
import { Button } from '../../components/common/button/button'
import type { CreateProfileInput, SshConnectionDefaults, SshDeviceMode } from '@fileterm/core'
import './connection-low-resource-mode.css'
import './connection-ssh-general-section.css'
import { SegmentedControl } from '../../components/common/segmented-control/segmented-control'
import { t } from '../../i18n'
import { AppIcon } from '../common/app-icon'
import { DropdownSelect } from '../common/dropdown-select'
import { SelectionControl } from '../common/selection-control'
import type { ConnectionFormSetter } from './connection-modal-utils'
import { isLowResourceSshMode, toggleLowResourceSshMode } from './connection-low-resource-mode'

export function ConnectionSshGeneralSection({
  connectionDefaults,
  form,
  isNetworkDevice,
  showsNetworkDeviceVendor,
  setForm
}: {
  connectionDefaults: SshConnectionDefaults
  form: CreateProfileInput
  isNetworkDevice: boolean
  showsNetworkDeviceVendor: boolean
  setForm: ConnectionFormSetter
}) {
  const [showLowResourceHelp, setShowLowResourceHelp] = useState(false)
  const lowResourceMode = isLowResourceSshMode(form, connectionDefaults)
  // The alias resolves HostName and Port from ~/.ssh/config.
  const usesSshConfigAlias = form.type === 'ssh' && form.authType === 'sshConfig'
  return (
    <div className="ssh-grid ssh-grid-general">
      {!usesSshConfigAlias ? (
        <label className="narrow">
          {t.port}
          <input
            inputMode="numeric"
            value={form.port || ''}
            onChange={(event) => setForm((prev) => ({ ...prev, port: Number(event.target.value.replace(/\D/g, '')) }))}
          />
        </label>
      ) : null}
      {form.type === 'ssh' ? (
        <>
          <div className="span-2 ssh-device-mode">
            <div className="ssh-device-mode-row">
              <span>{t.sshDeviceMode}:</span>
              <SegmentedControl
                ariaLabel={t.sshDeviceMode}
                value={form.deviceMode ?? 'server'}
                options={[
                  { value: 'server', label: t.sshDeviceModeServer },
                  { value: 'network-device', label: t.sshDeviceModeNetworkDevice },
                  { value: 'auto', label: t.sshDeviceModeAuto }
                ]}
                onChange={(value) => {
                  const nextMode = value as SshDeviceMode
                  setForm((prev) => {
                    const nextIsNetworkDevice = nextMode === 'network-device'
                    return {
                      ...prev,
                      deviceMode: nextMode,
                      networkDeviceVendor: nextIsNetworkDevice
                        ? (prev.networkDeviceVendor ?? 'auto')
                        : prev.networkDeviceVendor
                    }
                  })
                }}
              />
            </div>
            {showsNetworkDeviceVendor ? (
              <label className="span-2">
                {t.networkDeviceVendor}:
                <DropdownSelect
                  value={form.networkDeviceVendor ?? 'auto'}
                  options={[
                    { value: 'auto', label: t.networkDeviceVendorAuto },
                    { value: 'generic', label: t.networkDeviceVendorGeneric },
                    { value: 'cisco', label: t.networkDeviceVendorCisco },
                    { value: 'huawei', label: t.networkDeviceVendorHuawei },
                    { value: 'h3c-comware', label: t.networkDeviceVendorH3c },
                    { value: 'custom', label: t.networkDeviceVendorCustom }
                  ]}
                  onChange={(value) =>
                    setForm((prev) => ({
                      ...prev,
                      networkDeviceVendor: value as CreateProfileInput['networkDeviceVendor']
                    }))
                  }
                />
              </label>
            ) : null}
            {form.deviceMode === 'network-device' || form.deviceMode === 'auto' ? (
              <div className="ssh-field-hint">
                {form.deviceMode === 'network-device' ? t.sshDeviceModeHint : t.sshDeviceModeAutoHint}
              </div>
            ) : null}
          </div>
          {form.type === 'ssh' && !isNetworkDevice ? (
            <div className="span-2 ssh-low-resource-mode">
              <label className="ssh-low-resource-mode__label" htmlFor="connection-low-resource-mode">
                {t.sshLowResourceModeLabel}:
              </label>
              <div className="ssh-low-resource-mode__body">
                <div className="ssh-low-resource-mode__controls">
                  <span className="command-toggle">
                    <SelectionControl
                      id="connection-low-resource-mode"
                      aria-describedby="ssh-low-resource-mode-hint"
                      checked={lowResourceMode}
                      type="checkbox"
                      onChange={() => setForm((previous) => toggleLowResourceSshMode(previous, connectionDefaults))}
                    />
                  </span>
                  <span id="ssh-low-resource-mode-hint" className="ssh-low-resource-mode__hint">
                    {t.sshLowResourceModeSummary}
                  </span>
                  <Button
                    variant="ghost"
                    size="compact"
                    className="ssh-low-resource-mode__help"
                    aria-expanded={showLowResourceHelp}
                    aria-controls="connection-low-resource-mode-details"
                    icon={<AppIcon name="info" size={13} />}
                    onClick={() => setShowLowResourceHelp((shown) => !shown)}
                  >
                    {t.description}
                  </Button>
                </div>
                <p
                  className="ssh-low-resource-mode__details"
                  id="connection-low-resource-mode-details"
                  hidden={!showLowResourceHelp}
                >
                  {t.sshLowResourceModeHint}
                </p>
              </div>
            </div>
          ) : null}
        </>
      ) : null}
      {form.type === 'ftp' || form.type === 'sftp' || (form.type === 'ssh' && !isNetworkDevice) ? (
        <div className="span-2 ssh-grid ssh-grid-default-paths">
          {form.type === 'ssh' ? (
            <div className="ssh-low-resource-mode">
              <label className="ssh-low-resource-mode__label" htmlFor="connection-follow-shell-cwd">
                {t.followShellCwd}:
              </label>
              <div className="ssh-low-resource-mode__controls">
                <SelectionControl
                  id="connection-follow-shell-cwd"
                  type="checkbox"
                  aria-describedby="connection-follow-shell-cwd-hint"
                  checked={form.followShellCwd ?? ['', '.', '/'].includes((form.remotePath ?? '').trim())}
                  onChange={(event) => {
                    const enabled = event.target.checked
                    setForm((prev) => ({ ...prev, followShellCwd: enabled }))
                  }}
                />
                <span id="connection-follow-shell-cwd-hint" className="ssh-low-resource-mode__hint">
                  {t.followShellCwdSettingHint}
                </span>
              </div>
            </div>
          ) : null}
          <label>
            {t.remotePath}:
            <input
              value={form.remotePath}
              disabled={
                form.type === 'ssh' && (form.followShellCwd ?? ['', '.', '/'].includes((form.remotePath ?? '').trim()))
              }
              onChange={(event) => setForm((prev) => ({ ...prev, remotePath: event.target.value }))}
            />
          </label>
          <label>
            {t.defaultLocalPath}:
            <input
              value={form.localPath ?? ''}
              placeholder={t.defaultLocalPathHint}
              onChange={(event) => setForm((prev) => ({ ...prev, localPath: event.target.value }))}
            />
          </label>
        </div>
      ) : null}
    </div>
  )
}
