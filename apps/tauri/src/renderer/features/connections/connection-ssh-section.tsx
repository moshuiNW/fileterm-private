import { ConnectionSerialSection } from './connection-serial-section'
import type { ConnectionFormMode, CreateProfileInput, SshConnectionDefaults } from '@fileterm/core'
import { ConnectionIdentitySection, ConnectionNoteField } from './connection-identity-section'
import { ConnectionProtocolSection } from './connection-protocol-section'
import { ConnectionAdbSection } from './connection-adb-section'
import { ConnectionDesktopSection } from './connection-desktop-section'
import { ConnectionSshAuthSection } from './connection-ssh-auth-section'
import { ConnectionSshGeneralSection } from './connection-ssh-general-section'
import type { ConnectionFormSetter } from './connection-modal-utils'

export function ConnectionSshSection({
  connectionDefaults,
  form,
  groupOptions,
  tagSuggestions = [],
  hasSavedPassword,
  hasSavedOtpSecret,
  hasSavedSuPassword,
  hasSavedSudoPassword,
  isMacOs,
  isNetworkDevice,
  mode,
  editingType,
  protocolDrafts,
  onClearHostFingerprint,
  setForm,
  showsNetworkDeviceVendor,
  supportsBuiltInRs485,
  supportsExtendedParity
}: {
  connectionDefaults: SshConnectionDefaults
  form: CreateProfileInput
  groupOptions: string[]
  tagSuggestions?: string[]
  hasSavedPassword: boolean
  hasSavedOtpSecret: boolean
  hasSavedSuPassword: boolean
  hasSavedSudoPassword: boolean
  isMacOs: boolean
  isNetworkDevice: boolean
  mode: ConnectionFormMode
  editingType?: CreateProfileInput['type']
  protocolDrafts: Map<string, CreateProfileInput>
  onClearHostFingerprint?(): void
  setForm: ConnectionFormSetter
  showsNetworkDeviceVendor: boolean
  supportsBuiltInRs485: boolean
  supportsExtendedParity: boolean
}) {
  return (
    <div className="ssh-form-page">
      <ConnectionIdentitySection
        form={form}
        groupOptions={groupOptions}
        tagSuggestions={tagSuggestions}
        setForm={setForm}
      />
      <ConnectionProtocolSection
        form={form}
        setForm={setForm}
        connectionDefaults={connectionDefaults}
        editingType={editingType}
        protocolDrafts={protocolDrafts}
      >
        {form.type === 'adb' ? (
          <ConnectionAdbSection form={form} setForm={setForm} />
        ) : (
          <>
            {form.type === 'serial' ? (
              <ConnectionSerialSection
                form={form}
                setForm={setForm}
                isMacOs={isMacOs}
                supportsBuiltInRs485={supportsBuiltInRs485}
                supportsExtendedParity={supportsExtendedParity}
              />
            ) : (
              <ConnectionSshGeneralSection
                connectionDefaults={connectionDefaults}
                form={form}
                isNetworkDevice={isNetworkDevice}
                showsNetworkDeviceVendor={showsNetworkDeviceVendor}
                setForm={setForm}
              />
            )}
            {form.type === 'rdp' || form.type === 'vnc' ? (
              <ConnectionDesktopSection form={form} setForm={setForm} hasSavedPassword={Boolean(hasSavedPassword)} />
            ) : (
              <ConnectionSshAuthSection
                connectionDefaults={connectionDefaults}
                form={form}
                hasSavedPassword={hasSavedPassword}
                hasSavedOtpSecret={hasSavedOtpSecret}
                hasSavedSuPassword={hasSavedSuPassword}
                hasSavedSudoPassword={hasSavedSudoPassword}
                isNetworkDevice={isNetworkDevice}
                mode={mode}
                onClearHostFingerprint={onClearHostFingerprint}
                setForm={setForm}
              />
            )}
          </>
        )}
      </ConnectionProtocolSection>
      <ConnectionNoteField form={form} setForm={setForm} />
    </div>
  )
}
