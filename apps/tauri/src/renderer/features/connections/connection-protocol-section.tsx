import { useEffect, useEffectEvent, useId, useState, type ReactNode } from 'react'
import type { CreateProfileInput, SshConnectionDefaults } from '@fileterm/core'
import { Button } from '../../components/common/button/button'
import { SegmentedControl } from '../../components/common/segmented-control/segmented-control'
import { AppIcon, type AppIconName } from '../common/app-icon'
import { FeedbackText } from '../common/feedback-text'
import { SelectionControl } from '../common/selection-control'
import { t } from '../../i18n'
import {
  connectionProtocolKey,
  connectionProtocolPreferences,
  switchConnectionProtocolDraft,
  SSH_CONFIG_CONNECTION_TYPE,
  type ConnectionFormSetter
} from './connection-modal-utils'
import './connection-protocol-section.css'

type Protocol = {
  value: CreateProfileInput['type'] | typeof SSH_CONFIG_CONNECTION_TYPE
  label: string
  icon: AppIconName
}

function availableProtocols(native: boolean): Protocol[] {
  const protocols: Protocol[] = [{ value: 'ssh', label: 'SSH', icon: 'shield' }]
  if (native) protocols.push({ value: 'rdp', label: 'RDP', icon: 'rdp' }, { value: 'vnc', label: 'VNC', icon: 'vnc' })
  protocols.push(
    { value: 'telnet', label: 'Telnet', icon: 'terminal' },
    { value: 'serial', label: t.serialProtocol, icon: 'serial' },
    { value: SSH_CONFIG_CONNECTION_TYPE, label: t.sshConfigConnectionType, icon: 'config-file' },
    { value: 'sftp', label: 'SFTP', icon: 'shield-check' },
    { value: 'ftp', label: 'FTP / FTPS', icon: 'folder' },
    { value: 'adb', label: t.adb, icon: 'terminal-box' }
  )
  return protocols
}

export function ConnectionProtocolSection({
  form,
  setForm,
  connectionDefaults,
  editingType,
  protocolDrafts,
  children
}: {
  form: CreateProfileInput
  setForm: ConnectionFormSetter
  connectionDefaults: SshConnectionDefaults
  editingType?: CreateProfileInput['type']
  protocolDrafts: Map<string, CreateProfileInput>
  children: ReactNode
}) {
  const desktop = window.fileterm
  const native = Boolean(desktop?.isDesktop)
  const key = native ? 'connection.hidden-protocols.v1' : 'connection.hidden-protocols.web.v1'
  const protocols = availableProtocols(native)
  const selected = connectionProtocolKey(form)
  const panelId = useId()
  const [customize, setCustomize] = useState(false)
  const [hidden, setHidden] = useState<string[]>([])
  const [pending, setPending] = useState(Boolean(desktop?.getUiStateItem))
  const [failed, setFailed] = useState(false)

  function select(value: string) {
    if (value !== selected) {
      setForm(switchConnectionProtocolDraft(protocolDrafts, form, value, connectionDefaults, editingType))
    }
  }

  // Only redirect an untouched, blank SSH form. An existing profile or a draft
  // must remain editable even when its shortcut has been hidden.
  const restoreVisibility = useEffectEvent((raw: string | null) => {
    const { hidden, initial } = connectionProtocolPreferences(
      protocols.map(({ value }) => value),
      raw ? JSON.parse(raw) : [],
      form,
      !editingType && protocolDrafts.size === 0
    )
    setHidden(hidden)
    if (initial) select(initial)
  })

  useEffect(() => {
    if (!desktop?.getUiStateItem) return
    let active = true
    void desktop
      .getUiStateItem(key)
      .then((saved) => {
        if (active) restoreVisibility(saved)
      })
      .catch(() => {
        if (active) setFailed(true)
      })
      .finally(() => {
        if (active) setPending(false)
      })
    return () => {
      active = false
    }
  }, [desktop, key])

  async function persist(next: string[]) {
    if (pending || next.length >= protocols.length) return
    setPending(true)
    setFailed(false)
    try {
      await desktop?.setUiStateItem?.(key, JSON.stringify(next))
      setHidden(next)
    } catch {
      setFailed(true)
    } finally {
      setPending(false)
    }
  }

  const visible = protocols.filter(({ value }) => !hidden.includes(value) || value === selected)

  return (
    <fieldset className="ssh-fieldset connection-protocol">
      <legend>
        <span className="connection-protocol__heading">
          {t.connectionPortsAndCredentials}
          <Button
            variant="ghost"
            size="compact"
            aria-expanded={customize}
            aria-controls={panelId}
            icon={<AppIcon name="sliders" size={13} />}
            onClick={() => setCustomize(!customize)}
          >
            {t.connectionProtocolDisplay}
          </Button>
        </span>
      </legend>
      <div className="connection-protocol__body" data-protocol-count={visible.length}>
        <div id={panelId} hidden={!customize} className="connection-protocol__preferences" aria-busy={pending}>
          <div className="connection-protocol__checks" role="group" aria-label={t.connectionProtocolDisplay}>
            {protocols.map(({ value, label }) => {
              const checked = !hidden.includes(value)
              return (
                <label key={value}>
                  <SelectionControl
                    type="checkbox"
                    checked={checked}
                    disabled={pending || (checked && hidden.length === protocols.length - 1)}
                    onChange={() =>
                      void persist(checked ? [...hidden, value] : hidden.filter((item) => item !== value))
                    }
                  />
                  {label}
                </label>
              )
            })}
            <Button
              variant="ghost"
              size="compact"
              disabled={pending || !hidden.length}
              onClick={() => void persist([])}
            >
              {t.connectionProtocolShowAll}
            </Button>
          </div>
          {hidden.includes(selected) ? <span>{t.connectionProtocolVisibilityHint}</span> : null}
        </div>
        {failed ? <FeedbackText tone="error" message={t.connectionProtocolPreferenceError} /> : null}
        <SegmentedControl
          fullWidth
          variant="neutral"
          className="connection-protocol__tabs"
          ariaLabel={t.connectionType}
          value={selected}
          options={visible.map(({ value, label, icon }) => ({
            value,
            label: (
              <>
                <AppIcon name={icon} size={14} strokeWidth={1.3} />
                {label}
              </>
            )
          }))}
          onChange={select}
        />
        {children}
      </div>
    </fieldset>
  )
}
