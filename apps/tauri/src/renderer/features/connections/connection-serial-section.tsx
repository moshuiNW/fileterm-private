import type { CreateProfileInput } from '@fileterm/core'
import { useId } from 'react'
import { Input } from '../../components/common/input/input'
import { t } from '../../i18n'
import { DropdownSelect } from '../common/dropdown-select'
import { SelectionControl } from '../common/selection-control'
import type { ConnectionFormSetter } from './connection-modal-utils'
import { SerialPortPicker } from './serial-port-picker'
import './connection-serial-section.css'

const baudOptions = [
  1200, 2400, 4800, 9600, 19200, 38400, 57600, 115200, 230400, 460800, 921600, 1000000, 1500000, 2000000, 3000000
].map((rate) => ({ value: String(rate), label: String(rate) }))

export function ConnectionSerialSection({
  form,
  setForm,
  isMacOs,
  supportsBuiltInRs485,
  supportsExtendedParity
}: {
  form: CreateProfileInput
  setForm: ConnectionFormSetter
  isMacOs: boolean
  supportsBuiltInRs485: boolean
  supportsExtendedParity: boolean
}) {
  const baudId = useId()
  const baud = form.baudRate ?? 115200
  const halfDuplex = form.rs485Mode === 'half-duplex'
  const extendedParity = form.parity === 'mark' || form.parity === 'space'
  const setBaud = (value: string) => {
    if (/^\d{0,10}$/.test(value)) setForm((previous) => ({ ...previous, baudRate: Number(value) }))
  }

  return (
    <div className="connection-serial">
      <div className="ssh-grid connection-serial__grid">
        <SerialPortPicker form={form} setForm={setForm} />
        <div className="serial-baud">
          <label htmlFor={baudId}>{t.baudRate}:</label>
          <div className="serial-baud__controls">
            <Input
              id={baudId}
              inputMode="numeric"
              autoComplete="off"
              value={baud || ''}
              isError={baud < 1 || baud > 0xffff_ffff}
              onChange={(event) => setBaud(event.currentTarget.value)}
            />
            <DropdownSelect
              className="serial-baud__presets"
              ariaLabel={t.serialBaudPresets}
              menuWidth="auto"
              menuPlacement="auto"
              align="right"
              options={baudOptions}
              renderValue={() => null}
              value={String(baud)}
              placeholder=""
              onChange={setBaud}
            />
          </div>
        </div>
        <label>
          {t.dataBits}:
          <DropdownSelect
            menuPlacement="auto"
            value={String(form.dataBits ?? 8)}
            options={[
              { value: '5', label: '5' },
              { value: '6', label: '6' },
              { value: '7', label: '7' },
              { value: '8', label: '8' }
            ]}
            onChange={(value) => setForm((prev) => ({ ...prev, dataBits: Number(value) as 5 | 6 | 7 | 8 }))}
          />
        </label>
        <label>
          {t.stopBits}:
          <DropdownSelect
            menuPlacement="auto"
            value={String(form.stopBits ?? 1)}
            options={[
              { value: '1', label: '1' },
              { value: '2', label: '2' }
            ]}
            onChange={(value) => setForm((prev) => ({ ...prev, stopBits: Number(value) as 1 | 2 }))}
          />
        </label>
        <label>
          {t.parity}:
          <DropdownSelect
            menuPlacement="auto"
            value={form.parity ?? 'none'}
            options={[
              { value: 'none', label: t.none },
              { value: 'odd', label: t.oddParity },
              { value: 'even', label: t.evenParity },
              { value: 'mark', label: t.markParity, disabled: !supportsExtendedParity },
              { value: 'space', label: t.spaceParity, disabled: !supportsExtendedParity }
            ]}
            onChange={(value) => setForm((prev) => ({ ...prev, parity: value as CreateProfileInput['parity'] }))}
          />
        </label>
        <label>
          {t.flowControl}:
          <DropdownSelect
            menuPlacement="auto"
            value={form.flowControl ?? 'none'}
            options={[
              { value: 'none', label: t.none },
              { value: 'hardware', label: t.hardwareFlowControl, disabled: halfDuplex },
              { value: 'software', label: t.softwareFlowControl }
            ]}
            onChange={(value) =>
              setForm((prev) => ({
                ...prev,
                flowControl: value as CreateProfileInput['flowControl']
              }))
            }
          />
        </label>
        <label
          title={
            supportsBuiltInRs485
              ? undefined
              : form.flowControl === 'hardware'
                ? t.serialRs485FlowConflict
                : t.serialRs485Unsupported
          }
        >
          RS-485:
          <DropdownSelect
            menuPlacement="auto"
            ariaLabel={t.serialRs485Mode}
            disabled={!supportsBuiltInRs485 && form.rs485Mode !== 'half-duplex'}
            value={form.rs485Mode ?? 'none'}
            options={[
              { value: 'none', label: t.serialRs485None },
              {
                value: 'half-duplex',
                label: t.serialRs485HalfDuplex,
                disabled: !supportsBuiltInRs485
              }
            ]}
            onChange={(value) =>
              setForm((prev) => ({
                ...prev,
                rs485Mode: value as CreateProfileInput['rs485Mode']
              }))
            }
          />
        </label>
        {form.flowControl === 'software' ? (
          <p className="ssh-field-hint span-2">{t.serialTransferSoftwareFlowControl}</p>
        ) : null}
        {halfDuplex ? (
          <>
            <label className="span-2 ssh-checkbox advanced-toggle-label">
              <SelectionControl
                checked={form.rs485RtsOnSend !== false}
                type="checkbox"
                onChange={(event) => setForm((prev) => ({ ...prev, rs485RtsOnSend: event.target.checked }))}
              />
              <span className="advanced-toggle-name">{t.serialRs485RtsOnSend}</span>
            </label>
            <label className="serial-delay">
              {t.serialRs485DelayBefore}:
              <Input
                inputMode="numeric"
                min={0}
                max={60000}
                type="number"
                value={form.rs485DelayRtsBeforeSendMs ?? 0}
                onChange={(event) => {
                  const delay = Math.max(0, Math.min(60000, Number(event.currentTarget.value) || 0))
                  setForm((prev) => ({ ...prev, rs485DelayRtsBeforeSendMs: delay }))
                }}
              />
            </label>
            <label className="serial-delay">
              {t.serialRs485DelayAfter}:
              <Input
                inputMode="numeric"
                min={0}
                max={60000}
                type="number"
                value={form.rs485DelayRtsAfterSendMs ?? 0}
                onChange={(event) => {
                  const delay = Math.max(0, Math.min(60000, Number(event.currentTarget.value) || 0))
                  setForm((prev) => ({ ...prev, rs485DelayRtsAfterSendMs: delay }))
                }}
              />
            </label>
          </>
        ) : null}

        {extendedParity && (
          <p className="ssh-field-hint span-2">
            {supportsExtendedParity
              ? t.serialParityHint
              : isMacOs
                ? t.serialParityMacRequirement
                : t.serialParityUnsupported}
          </p>
        )}
        {halfDuplex && (
          <p className="ssh-field-hint span-2">
            {form.flowControl === 'hardware'
              ? t.serialRs485FlowConflict
              : !supportsBuiltInRs485
                ? t.serialRs485Unsupported
                : isMacOs
                  ? t.serialRs485MacHint
                  : t.serialRs485Hint}
          </p>
        )}
      </div>
    </div>
  )
}
