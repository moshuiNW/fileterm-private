import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { AppIcon } from '../common/app-icon'
import { DropdownSelect } from '../common/dropdown-select'
import { SelectionControl } from '../common/selection-control'
import { VerticalScrollbar } from '../common/vertical-scrollbar'
import { exportTools95Configuration } from './tools95-export'
import {
  EMPTY_MEMO,
  NOTES_SCHEMA,
  exportMemos,
  memoId,
  mergeMemos,
  readCatalogue,
  stepHint,
  type StepInfo
} from './notes-model'
import { saveMemo, saveMemos, saveProjects, useNotebook } from './notes-store'
import { readChoice, rememberChoice, toggleNotesMode, useNotesLayout } from './notes-layout'
import { NotesFlyout } from './notes-flyout'
import { readExecutionConfig } from './execution-model'
import { saveExecution, useExecution } from './execution-store'
import { ExecutionControls } from './execution-controls'
import { ExecutionSettings } from './execution-settings'
import { Tools95ManagerModal } from './tools95-manager-modal'
import type { ExecutionContext } from './execution-service'
import './tools95-panel.css'

function ScrollArea({ label, children, selected }: { label: string; children: ReactNode; selected?: string }) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const area = ref.current
    const row = area?.querySelector<HTMLElement>('button[aria-pressed=true]')
    if (!row || !area || !selected) return
    const header = area.querySelector<HTMLElement>('.n95-header')?.offsetHeight ?? 0
    const top = row.offsetTop
    if (top < area.scrollTop + header) area.scrollTop = top - header
    else if (top + row.offsetHeight > area.scrollTop + area.clientHeight)
      area.scrollTop = top + row.offsetHeight - area.clientHeight
  }, [selected])
  return (
    <div className="n95-scroll">
      <div ref={ref} className="scrollbar-scroll n95-contents" role="region" aria-label={label}>
        {children}
      </div>
      <VerticalScrollbar scrollRef={ref} ariaLabel={label} />
    </div>
  )
}

function Review({ id }: { id: string }) {
  const memo = useNotebook().memos[id] ?? EMPTY_MEMO
  return (
    <label className="n95-review" title="已核对">
      <SelectionControl
        type="checkbox"
        checked={memo.reviewed}
        onChange={(e) => saveMemo(id, { ...memo, reviewed: e.currentTarget.checked })}
      />
      <span>已核对</span>
    </label>
  )
}

function StepDetails({
  step,
  project,
  close,
  context,
  notify
}: {
  step: StepInfo
  project: string
  close?: () => void
  context: ExecutionContext
  notify(message: string): void
}) {
  const id = memoId(project, step.id)
  const { memos, error } = useNotebook()
  const memo = memos[id] ?? EMPTY_MEMO
  const { config } = useExecution()
  const executionProject = config?.projects.find((p) => p.key === project)
  const executionStep = executionProject?.steps.find((s) => s.id === step.id)
  const executable = config && executionProject && executionStep
  return (
    <div className="n95-details">
      <div className="n95-row">
        <strong>{step.title}</strong>
        {close ? (
          <button type="button" className="n95-btn" title="关闭笔记" aria-label="关闭笔记" onClick={close}>
            <AppIcon name="close" />
          </button>
        ) : (
          <Review id={id} />
        )}
      </div>
      {!executable && step.fields.length > 0 && (
        <dl>
          {step.fields.map((field) => (
            <div key={field.key} className="n95-field">
              <dt>{`{${field.key}}`}</dt>
              <dd>
                <span className={field.status === '未声明' ? 'n95-warning' : 'n95-tag'}>{field.status}</span>{' '}
                {field.label}
                {field.help && ` · ${field.help}`}
              </dd>
            </div>
          ))}
        </dl>
      )}
      <p>{step.description || '暂无步骤说明'}</p>
      {executable ? (
        <ExecutionControls
          config={config}
          project={executionProject}
          step={executionStep}
          info={step}
          context={context}
          notify={notify}
        />
      ) : (
        <p className="n95-warning">请重新导入原 95 配置以恢复执行功能，已有笔记会保留。</p>
      )}
      <label className="n95-note">
        <span className="n95-label">
          <AppIcon name="square-pen" size={12} />
          本地笔记
          {memo.text && !error && (
            <span className="n95-saved">
              <AppIcon name="check" size={11} />
              已保存
            </span>
          )}
        </span>
        <textarea
          aria-label="本地笔记"
          rows={2}
          value={memo.text}
          maxLength={4000}
          placeholder="记录说明、日期或脱敏后的归档编号"
          onChange={(e) => saveMemo(id, { ...memo, text: e.currentTarget.value })}
        />
      </label>
    </div>
  )
}

const filters = ['全部步骤', '未声明', '缺说明', '已核对', '有笔记']

export function Tools95Panel(context: ExecutionContext) {
  const { projects: catalogue, memos, error: notesError } = useNotebook()
  const { config, error: executionError } = useExecution()
  const projects = useMemo(() => (config ? readCatalogue(config, true) : catalogue), [config, catalogue])
  const error = notesError || executionError
  const [choice, setChoice] = useState(readChoice)
  const { compact } = useNotesLayout()
  const [popup, show] = useState<'details' | 'search' | 'settings' | null>(null)
  const [managerOpen, setManagerOpen] = useState(false)
  const close = useCallback(() => show(null), [])
  const clearMessage = useCallback(() => notify(''), [])
  const bar = useRef<HTMLDivElement>(null)
  const select = (next: typeof choice) => {
    setChoice(next)
    rememberChoice(next.key, next.id)
  }
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('')
  const [filter, setFilter] = useState(filters[0])
  const [message, notify] = useState('')
  const [busy, setBusy] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (!message) return
    const timeout = window.setTimeout(clearMessage, 3500)
    return () => window.clearTimeout(timeout)
  }, [message, clearMessage])

  const categories = useMemo(() => [...new Set(projects.map((p) => p.category))], [projects])
  const needle = query.trim().toLowerCase()
  const visible = useMemo(
    () =>
      projects
        .filter((p) => !category || p.category === category)
        .flatMap((p) => {
          const projectMatches = p.name.toLowerCase().includes(needle)
          const steps = p.steps.filter((s) => {
            const memo = memos[memoId(p.key, s.id)]
            if (filter === '未声明' && !s.fields.some((f) => f.status === '未声明')) return false
            if (filter === '缺说明' && s.description) return false
            if (filter === '已核对' && !memo?.reviewed) return false
            if (filter === '有笔记' && !memo?.text.trim()) return false
            return projectMatches || stepHint(s).toLowerCase().includes(needle)
          })
          return steps.length ? [{ ...p, steps }] : []
        }),
    [projects, category, filter, needle, memos]
  )
  const project = visible.find((p) => p.key === choice.key) ?? visible[0]
  const step = project?.steps.find((s) => s.id === choice.id) ?? project?.steps[0]
  const count = visible.reduce((n, p) => n + p.steps.length, 0)
  const reviewed = visible.reduce((n, p) => n + p.steps.filter((s) => memos[memoId(p.key, s.id)]?.reviewed).length, 0)

  function resetFilters() {
    setFilter(filters[0])
    setCategory('')
    setQuery('')
  }

  async function open(file: File) {
    close()
    setBusy(true)
    try {
      if (file.size > 8 * 1024 * 1024) throw new Error('文件超过 8 MB。')
      const raw = JSON.parse((await file.text()).replace(/^\uFEFF/, ''))
      if (raw?.schema === NOTES_SCHEMA) {
        if (!projects.length) throw new Error('请先导入对应项目目录。')
        const result = mergeMemos(raw, projects, memos)
        saveMemos(result.memos)
        notify(`合并 ${result.added} 条笔记，跳过 ${result.skipped} 条`)
      } else {
        const execution = readExecutionConfig(raw)
        const next = readCatalogue(execution)
        saveExecution(execution)
        saveProjects(next)
        resetFilters()
        select({ key: next[0].key, id: next[0].steps[0].id })
        notify(`${next.length} 个项目已载入`)
      }
    } catch (err) {
      notify(
        err instanceof SyntaxError
          ? 'JSON 格式有误，目录未更改。'
          : err instanceof Error
            ? err.message
            : '无法读取文件。'
      )
    } finally {
      setBusy(false)
    }
  }

  async function download() {
    close()
    setBusy(true)
    try {
      const result = await exportTools95Configuration(JSON.stringify(exportMemos(projects, memos), null, 2))
      notify(
        result.kind === 'saved' ? `已保存：${result.path}` : result.kind === 'cancelled' ? '已取消导出' : '笔记已下载'
      )
    } catch {
      notify('导出未完成，请检查保存位置。')
    } finally {
      setBusy(false)
    }
  }

  const filtered = Boolean(needle || category || filter !== filters[0])
  const nav = project?.steps.findIndex((s) => s.id === step?.id) ?? -1
  const modeLabel = compact ? '展开三栏' : '切换到单行'
  const fields = (
    <>
      <label className="n95-search">
        <AppIcon name="search" />
        <input
          type="search"
          placeholder="搜索项目、步骤或字段"
          aria-label="查找项目、步骤或字段"
          value={query}
          onChange={(e) => setQuery(e.currentTarget.value)}
        />
      </label>
      <DropdownSelect
        ariaLabel="项目分类"
        menuPlacement="auto"
        menuClassName="n95-menu"
        value={category}
        className="n95-category"
        onChange={setCategory}
        options={[{ value: '', label: '全部分类' }, ...categories.map((value) => ({ value, label: value }))]}
      />
      <DropdownSelect
        ariaLabel="步骤筛选"
        menuPlacement="auto"
        menuClassName="n95-menu"
        value={filter}
        className="n95-filter"
        onChange={setFilter}
        options={filters.map((value) => ({ value, label: value }))}
      />
    </>
  )
  const io = (
    <>
      <button
        className="n95-btn"
        type="button"
        disabled={busy}
        onClick={() => input.current?.click()}
        title="导入完整 95 配置或合并笔记"
        aria-label="导入"
      >
        <AppIcon name="upload" />
      </button>
      <button
        className="n95-btn"
        type="button"
        disabled={busy || !projects.length}
        onClick={() => void download()}
        title="导出全部笔记及核对标记"
        aria-label="导出笔记"
      >
        <AppIcon name="download" />
      </button>
    </>
  )
  const progress = (
    <span className="n95-progress">
      <progress value={reviewed} max={count || 1} />
      已核对 {reviewed} / {count}
    </span>
  )
  return (
    <>
      <input
        type="file"
        ref={input}
        hidden
        accept=".json,application/json"
        disabled={busy}
        onChange={(e) => {
          const file = e.currentTarget.files?.[0]
          e.currentTarget.value = ''
          if (file) void open(file)
        }}
      />
      <div
        className="n95-toolbar"
        data-compact={compact}
        ref={bar}
        role="region"
        aria-label="95 步骤笔记"
        onKeyDown={(e) => e.stopPropagation()}
      >
        {compact ? (
          project && step ? (
            <>
              <div className="n95-project" title={project.name}>
                <AppIcon name="folder" />
                <DropdownSelect
                  ariaLabel="切换项目"
                  menuPlacement="above"
                  menuClassName="n95-menu"
                  value={project.key}
                  options={visible.map((p) => ({ value: p.key, label: p.name }))}
                  onChange={(key) => {
                    const p = visible.find((item) => item.key === key)
                    if (p && p.key !== project.key) select({ key: p.key, id: p.steps[0].id })
                  }}
                />
              </div>
              <div className="n95-nav">
                <button
                  className="n95-btn n95-prev"
                  type="button"
                  title="上一步"
                  aria-label="上一步"
                  disabled={nav <= 0}
                  onClick={() => select({ key: project.key, id: project.steps[nav - 1].id })}
                >
                  <AppIcon name="chevron-right" />
                </button>
                <span className="n95-index">
                  {nav + 1} / {project.steps.length}
                </span>
                <div className="n95-step" title={stepHint(step)}>
                  <DropdownSelect
                    ariaLabel="切换步骤"
                    menuPlacement="above"
                    menuClassName="n95-menu"
                    value={step.id}
                    hideArrow
                    options={project.steps.map((s) => ({ value: s.id, label: s.title }))}
                    onChange={(id) => select({ key: project.key, id })}
                  />
                </div>
                <button
                  className="n95-btn"
                  type="button"
                  title="下一步"
                  aria-label="下一步"
                  disabled={nav >= project.steps.length - 1}
                  onClick={() => select({ key: project.key, id: project.steps[nav + 1].id })}
                >
                  <AppIcon name="chevron-right" />
                </button>
              </div>
              <Review id={memoId(project.key, step.id)} />
              <button
                type="button"
                className="n95-btn n95-open"
                aria-expanded={popup === 'details'}
                title="步骤笔记"
                aria-label="步骤笔记"
                onClick={() => show(popup === 'details' ? null : 'details')}
              >
                <AppIcon name="square-pen" />
                <span>步骤笔记</span>
              </button>
            </>
          ) : projects.length ? (
            <button type="button" className="n95-btn n95-clear" onClick={resetFilters} title="清除筛选">
              清除筛选
            </button>
          ) : (
            <button type="button" className="n95-btn" onClick={() => input.current?.click()}>
              <AppIcon name="upload" />
              导入
            </button>
          )
        ) : (
          <div className="n95-inline">
            {fields}
            {progress}
          </div>
        )}
        <button
          type="button"
          className="n95-btn n95-find"
          title="搜索与筛选"
          aria-label="搜索与筛选"
          aria-expanded={popup === 'search'}
          data-filtered={filtered}
          onClick={() => show(popup === 'search' ? null : 'search')}
        >
          <AppIcon name={filtered ? 'sliders' : 'search'} />
        </button>
        {!compact && <div className="n95-actions">{io}</div>}
        <button
          type="button"
          className="n95-btn"
          title="95 管理器"
          aria-label="95 管理器"
          onClick={() => {
            close()
            setManagerOpen(true)
          }}
        >
          <AppIcon name="folder" />
        </button>
        <button
          type="button"
          className="n95-btn"
          title="执行设置"
          aria-label="执行设置"
          aria-expanded={popup === 'settings'}
          onClick={() => show(popup === 'settings' ? null : 'settings')}
        >
          <AppIcon name="sliders" />
        </button>
        <button
          type="button"
          className="n95-btn n95-switch"
          title={modeLabel}
          aria-label={modeLabel}
          onClick={() => {
            close()
            toggleNotesMode()
          }}
        >
          <AppIcon name={compact ? 'chevron-up' : 'chevron-down'} size={16} />
        </button>
      </div>
      {popup === 'settings' ? (
        <NotesFlyout bar={bar} label="执行设置" onClose={close}>
          <ExecutionSettings onClose={close} />
        </NotesFlyout>
      ) : popup === 'search' ? (
        <NotesFlyout bar={bar} label="搜索与筛选" onClose={close}>
          <div className="n95-query">
            {fields}
            {compact && project && step && (
              <div className="n95-current">
                <span className="n95-title">{project.name}</span>
                <Review id={memoId(project.key, step.id)} />
              </div>
            )}
            <div>
              {progress}
              {filtered && (
                <button type="button" className="n95-btn" onClick={resetFilters}>
                  重置
                </button>
              )}
              {io}
              <button type="button" className="n95-btn" onClick={close}>
                完成
              </button>
            </div>
          </div>
        </NotesFlyout>
      ) : compact && popup === 'details' && project && step ? (
        <NotesFlyout bar={bar} label="步骤笔记" onClose={close}>
          <StepDetails
            key={memoId(project.key, step.id)}
            project={project.key}
            step={step}
            close={close}
            context={context}
            notify={notify}
          />
        </NotesFlyout>
      ) : null}
      {managerOpen && (
        <Tools95ManagerModal
          onClose={() => setManagerOpen(false)}
          onSelectProject={(key, id) => {
            resetFilters()
            select({ key, id })
          }}
        />
      )}
      {(error || message) && !popup && (
        <NotesFlyout bar={bar} label="提示" onClose={clearMessage} toast>
          <span>{error || message}</span>
          {!error && (
            <button type="button" className="n95-btn" aria-label="关闭提示" onClick={clearMessage}>
              <AppIcon name="close" size={12} />
            </button>
          )}
        </NotesFlyout>
      )}
      {!compact &&
        (project && step ? (
          <div className="n95-body">
            <ScrollArea label="项目列表" selected={project.key}>
              <div className="n95-header">项目 · {visible.length}</div>
              {visible.map((p) => (
                <button
                  type="button"
                  key={p.key}
                  title={`${p.category} · ${p.name}`}
                  aria-pressed={project.key === p.key}
                  onClick={() => select({ key: p.key, id: p.steps[0].id })}
                >
                  <span className="n95-title">{p.name}</span>
                  {p.steps.some((s) => s.script) && <span className="n95-tag">PY</span>}
                  {p.steps.some((s) => s.custom) && <span className="n95-warning">已改</span>}
                  <span className="n95-count">
                    {p.steps.filter((s) => memos[memoId(p.key, s.id)]?.reviewed).length}/{p.steps.length}
                  </span>
                </button>
              ))}
            </ScrollArea>
            <ScrollArea key={project.key} label="步骤列表" selected={step.id}>
              <div className="n95-header">步骤 · {project.steps.length}</div>
              {project.steps.map((s, index) => (
                <button
                  type="button"
                  key={s.id}
                  aria-pressed={step.id === s.id}
                  title={stepHint(s)}
                  onClick={() => select({ key: project.key, id: s.id })}
                >
                  <span className="n95-number">
                    {memos[memoId(project.key, s.id)]?.reviewed ? (
                      <AppIcon name="check" />
                    ) : (
                      String(index + 1).padStart(2, '0')
                    )}
                  </span>
                  <span className="n95-title">{s.title}</span>
                  {s.fields.some((f) => f.status === '未声明') && (
                    <span className="n95-warning">
                      <AppIcon name="info" />
                    </span>
                  )}
                </button>
              ))}
            </ScrollArea>
            <ScrollArea key={memoId(project.key, step.id)} label="步骤详情">
              <StepDetails project={project.key} step={step} context={context} notify={notify} />
            </ScrollArea>
          </div>
        ) : (
          <div className="n95-empty">
            {projects.length ? (
              <>
                没有匹配的步骤
                <button type="button" onClick={resetFilters}>
                  清除筛选
                </button>
              </>
            ) : (
              <button type="button" disabled={busy} onClick={() => input.current?.click()}>
                <AppIcon name="document" />
                导入 95 配置
              </button>
            )}
          </div>
        ))}
    </>
  )
}
