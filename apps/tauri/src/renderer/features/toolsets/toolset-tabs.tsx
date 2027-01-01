import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import type { WorkspaceView } from '@fileterm/core'
import { AppIcon } from '../common/app-icon'
import { DropdownSelect } from '../common/dropdown-select'
import { toggleNotesMode } from '../tools95/notes-layout'
import { NotesFlyout } from '../tools95/notes-flyout'
import { availableTools, displayName, fitTabs, initialTools, isToolset, type ToolScope } from './toolset-model'
import { library, toolLabels, useTools } from './toolset-store'
import { ToolsetManager } from './toolset-manager'
import { useToolSort } from './use-tool-sort'
import './toolset-tabs.css'

export function ToolsetTabs({
  active,
  scope,
  tunnels,
  onChange,
  commandsId
}: {
  active: WorkspaceView
  scope: ToolScope
  tunnels: boolean
  commandsId?: string
  onChange(view: WorkspaceView): void
}) {
  const { index, error } = useTools()
  const labels = toolLabels()
  const items = availableTools(index?.tools ?? initialTools, scope, tunnels)
  const names = items.map((item) => displayName(item, labels))
  const bar = useRef<HTMLDivElement>(null)
  const probe = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState<{ width: number; widths: number[] }>({ width: 0, widths: [] })
  const [dialog, show] = useState<'list' | 'new' | null>(null)
  const [warning, report] = useState('')
  const signature = JSON.stringify(names)
  useLayoutEffect(() => {
    const node = bar.current
    const measure = probe.current
    if (!node || !measure) return
    const update = () => {
      const widths = Array.from(measure.children, (item) => Math.ceil(item.getBoundingClientRect().width))
      const width = node.clientWidth
      setSize((previous) =>
        previous.width === width && previous.widths.join() === widths.join() ? previous : { width, widths }
      )
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(node)
    observer.observe(measure)
    return () => observer.disconnect()
  }, [signature])
  const widths = items.map((_, i) => size.widths[i] ?? 52)
  const reserved = 64
  const more = 30
  const visible = fitTabs(items, active, widths, size.width - reserved, more)
  const slots = visible.map((tool) => tool.id)
  const extra = items.filter((item) => !slots.includes(item.id))
  const sort = useToolSort(index, slots, 'x', report)
  const total = widths.reduce((sum, value) => sum + value, reserved)
  const notice = error || warning || index?.migrationWarning
  return (
    <div
      ref={bar}
      className="file-tabs-left toolset-tabs"
      role="group"
      aria-label="底栏工具集"
      style={{ '--tools-width': `${total}px` } as CSSProperties}
    >
      <div ref={probe} className="toolset-measure" aria-hidden="true">
        {items.map((tool, i) => (
          <span key={tool.id}>{names[i]}</span>
        ))}
      </div>
      {visible.map((tool) => {
        const name = displayName(tool, labels)
        const custom = isToolset(tool.id)
        const selected = active === tool.id
        return (
          <button
            key={tool.id}
            type="button"
            className={`toolset-tab${selected ? ' active' : ''}`}
            aria-label={name}
            aria-pressed={selected}
            aria-controls={tool.id === 'command' ? commandsId : undefined}
            aria-expanded={tool.id === 'command' && commandsId ? selected : undefined}
            title={custom ? `${name} · 双击切换三栏与单行` : name}
            data-fileterm-sort-handle=""
            {...sort.props(tool.id)}
            onClick={(event) => {
              if (!sort.ignore(event.detail)) onChange(tool.id)
            }}
            onDoubleClick={(event) => {
              if (custom && !sort.ignore(event.detail)) toggleNotesMode()
            }}
          >
            {name}
          </button>
        )
      })}
      {extra.length > 0 && (
        <DropdownSelect
          value=""
          ariaLabel="更多工具集"
          placeholder="•••"
          className="toolset-more"
          menuClassName="toolset-overflow"
          menuWidth="auto"
          menuPlacement="auto"
          forceCustomMenu
          hideArrow
          options={extra.map((tool) => ({ value: tool.id, label: displayName(tool, labels) }))}
          onChange={(value) => {
            const tool = extra.find((t) => t.id === value)
            if (tool) onChange(tool.id)
          }}
        />
      )}
      <button
        type="button"
        className="toolset-fixed"
        title="新增工具集"
        aria-label="新增工具集"
        disabled={!index}
        onClick={() => show('new')}
      >
        <AppIcon name="plus" />
      </button>
      <button
        type="button"
        className="toolset-fixed"
        title="工具集管理器"
        aria-label="工具集管理器"
        onClick={() => (index ? show('list') : void library.start())}
      >
        <AppIcon name="layers" />
      </button>
      {dialog && index && (
        <ToolsetManager
          index={index}
          entry={dialog}
          active={active}
          onClose={() => show(null)}
          onCreated={(id) => {
            show(null)
            onChange(id)
          }}
        />
      )}
      {notice && !dialog && (
        <NotesFlyout bar={bar} label="工具集提示" toast onClose={() => report('')}>
          <span>{notice}</span>
          {error ? (
            <button type="button" className="n95-btn" onClick={() => void library.start()}>
              重试
            </button>
          ) : (
            <button
              type="button"
              className="n95-btn"
              aria-label="关闭提示"
              onClick={() => {
                if (warning) report('')
                else if (index) void library.dismissWarning(index).catch(() => report('无法保存，请重试。'))
              }}
            >
              <AppIcon name="close" />
            </button>
          )}
        </NotesFlyout>
      )}
    </div>
  )
}
