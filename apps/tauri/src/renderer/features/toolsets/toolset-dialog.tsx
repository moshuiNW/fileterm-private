import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { ToolsetData } from '@fileterm/core'
import { Dialog } from '../../components/common/dialog/dialog'
import { Button } from '../../components/common/button/button'
import { VerticalScrollbar } from '../common/vertical-scrollbar'
import { exportTools95Configuration } from '../tools95/tools95-export'
import { exportMemos } from '../tools95/notes-model'
import { projectsOf } from './toolset-model'
import './toolset-dialog.css'

export function ToolsetDialog({
  title,
  children,
  footer,
  onClose,
  blocked = false,
  wide = false,
  escape = true
}: {
  title: string
  children: ReactNode
  footer: ReactNode
  onClose(): void
  blocked?: boolean
  wide?: boolean
  escape?: boolean
}) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const previous = document.activeElement
    const dialog = ref.current
    const target = dialog?.querySelector<HTMLElement>('[data-focus],input:not([type=file])')
    ;(target ?? dialog)?.focus()
    return () => {
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus()
    }
  }, [])
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (
        blocked ||
        !escape ||
        event.defaultPrevented ||
        event.isComposing ||
        document.querySelector('.dropdown-select-menu:not([inert]), .confirm-action-dialog')
      )
        return
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopImmediatePropagation()
        onClose()
      }
      if (event.key === 'Tab' && ref.current) {
        const entries = Array.from(
          ref.current.querySelectorAll<HTMLElement>('button:enabled,input:enabled,[tabindex="0"]')
        ).filter((item) => item.getClientRects().length)
        const first = entries[0]
        const last = entries.at(-1)
        if (first && last && (event.shiftKey ? document.activeElement === first : document.activeElement === last)) {
          event.preventDefault()
          ;(event.shiftKey ? last : first).focus()
        }
      }
    }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  }, [blocked, escape, onClose])
  return createPortal(
    <Dialog
      ref={ref}
      isOpen
      size={wide ? 'lg' : 'md'}
      title={
        <h2 className="ft-dialog__title">
          <span title={title}>{title}</span>
        </h2>
      }
      aria-label={title}
      tabIndex={-1}
      className="toolset-dialog"
      onClose={() => {
        if (!blocked) onClose()
      }}
      closeOnEscape={false}
      closeOnBackdropClick={!blocked}
      footer={footer}
    >
      {children}
    </Dialog>,
    document.body
  )
}

export function ToolsetScroll({ label, children }: { label: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  return (
    <div className="toolset-scroll">
      <div role="region" aria-label={label} ref={ref} className="scrollbar-scroll toolset-contents">
        {children}
      </div>
      <VerticalScrollbar scrollRef={ref} ariaLabel={label} />
    </div>
  )
}

export function BackupButtons({ name, data }: { name: string; data: ToolsetData }) {
  const [status, report] = useState('')
  const [busy, setBusy] = useState(false)
  async function backup(kind: 'notes' | 'config') {
    setBusy(true)
    try {
      const value = kind === 'config' ? data.config : exportMemos(projectsOf(data), data.memos)
      const result = await exportTools95Configuration(JSON.stringify(value, null, 2), kind, name)
      report(result.kind === 'cancelled' ? '已取消导出' : result.kind === 'saved' ? '已保存备份' : '已下载备份')
    } catch {
      report('导出失败，请检查保存位置。')
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="toolset-backups">
      {data.config && (
        <Button size="sm" disabled={busy} onClick={() => void backup('config')}>
          导出配置
        </Button>
      )}
      {!!Object.keys(data.memos).length && (
        <Button size="sm" disabled={busy} onClick={() => void backup('notes')}>
          导出笔记
        </Button>
      )}
      {status && <span role="status">{status}</span>}
    </div>
  )
}
