import { useState } from 'react'
import type { BottomTool, ToolsetData, ToolsetId, ToolsetIndex, WorkspaceView } from '@fileterm/core'
import { Button } from '../../components/common/button/button'
import { Input } from '../../components/common/input/input'
import { AppIcon, type AppIconName } from '../common/app-icon'
import { ConfirmActionDialog } from '../common/confirm-action-dialog'
import { BackupButtons, ToolsetDialog, ToolsetScroll } from './toolset-dialog'
import { ToolsetForm } from './toolset-form'
import { messageOf } from './toolset-library'
import { displayName, isToolset, projectsOf } from './toolset-model'
import { deleteToolset, library, toolLabels } from './toolset-store'
import { useToolSort } from './use-tool-sort'

type Form = { editing?: BottomTool; duplicate?: ToolsetId }
type DeleteRequest = { id: ToolsetId; name: string; data: ToolsetData; hidden: boolean }

function Action({
  label,
  icon,
  disabled,
  onClick
}: {
  label: string
  icon: AppIconName
  disabled?: boolean
  onClick(): void
}) {
  return (
    <Button
      variant="ghost"
      size="sm"
      className="toolset-action"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
    >
      <AppIcon name={icon} />
    </Button>
  )
}

export function ToolsetManager({
  index,
  active,
  entry,
  onClose,
  onCreated
}: {
  index: ToolsetIndex
  active: WorkspaceView
  entry: 'list' | 'new'
  onClose(): void
  onCreated(id: ToolsetId): void
}) {
  const labels = toolLabels()
  const [form, setForm] = useState<Form | null>(entry === 'new' ? {} : null)
  const [query, setQuery] = useState('')
  const [error, report] = useState('')
  const [busy, setBusy] = useState(false)
  const [deleting, setDeleting] = useState<DeleteRequest | null>(null)
  const needle = query.trim().toLowerCase()
  const sortingDisabled = busy || !!needle
  const sort = useToolSort(
    index,
    index.tools.map((t) => t.id),
    'y',
    report,
    sortingDisabled
  )
  const matches = index.tools.filter(
    (tool) =>
      displayName(tool, labels).toLowerCase().includes(needle) ||
      (!isToolset(tool.id) && labels[tool.id].toLowerCase().includes(needle))
  )
  const projects = deleting ? projectsOf(deleting.data) : []
  async function perform(action: () => Promise<void>) {
    if (busy) return
    setBusy(true)
    report('')
    try {
      await action()
    } catch (reason) {
      report(messageOf(reason))
    } finally {
      setBusy(false)
    }
  }
  function update(id: string, patch: Partial<Pick<BottomTool, 'hidden' | 'name'>>) {
    void perform(async () => {
      await library.changeTools(
        index,
        index.tools.map((tool) => (tool.id === id ? { ...tool, ...patch } : tool))
      )
      setDeleting(null)
    })
  }
  function remove() {
    if (!deleting) return
    void perform(async () => {
      await deleteToolset(index, deleting.id, deleting.data)
      setDeleting(null)
    })
  }
  if (form)
    return (
      <ToolsetForm
        index={index}
        editing={form.editing}
        duplicate={form.duplicate}
        onClose={() => (entry === 'new' ? onClose() : setForm(null))}
        onCreated={onCreated}
      />
    )
  return (
    <>
      <ToolsetDialog
        wide
        title="工具集管理器"
        onClose={onClose}
        blocked={!!deleting || busy}
        escape={!sort.dragging}
        footer={
          <>
            <span className="toolset-hint">
              {index.tools.filter((tool) => !tool.hidden).length} / {index.tools.length} 已显示
            </span>
            <Button onClick={onClose} disabled={busy}>
              完成
            </Button>
          </>
        }
      >
        <div className="toolset-list">
          <div className="toolset-list-actions">
            <Input
              data-focus=""
              type="search"
              placeholder="搜索工具集或内置工具"
              aria-label="搜索工具集"
              prefix={<AppIcon name="search" />}
              value={query}
              onChange={(event) => setQuery(event.currentTarget.value)}
            />
            <Button variant="primary" disabled={busy} icon={<AppIcon name="plus" />} onClick={() => setForm({})}>
              新增工具集
            </Button>
          </div>
          <span className="toolset-hint">
            {needle ? '清除搜索后可调整顺序。' : '拖动手柄或用箭头排序。隐藏只收起底栏入口，随时可恢复。'}
          </span>
          <ToolsetScroll label="全部工具集">
            {matches.length === 0 && <div className="toolset-nothing">没有匹配的工具集</div>}
            {matches.map((tool, i) => {
              const { id, hidden } = tool
              const name = displayName(tool, labels)
              const custom = isToolset(id)
              const previous = index.tools[i - 1]
              const next = index.tools[i + 1]
              return (
                <div
                  className="toolset-row"
                  key={id}
                  data-hidden={hidden || undefined}
                  data-current={active === id || undefined}
                  {...sort.props(id)}
                >
                  <button
                    type="button"
                    data-fileterm-sort-handle=""
                    className="toolset-handle"
                    tabIndex={-1}
                    disabled={sortingDisabled}
                    aria-label={`拖动 ${name}`}
                    title="拖动排序"
                  >
                    <AppIcon name="drag-handle" size={16} />
                  </button>
                  <div className="toolset-row-name">
                    <strong title={name}>{name}</strong>
                    <span>
                      {custom ? '自定义工具集' : `内置 · ${labels[id]}`}
                      {active === id ? ' · 当前' : ''}
                    </span>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="toolset-visibility"
                    disabled={busy}
                    aria-label={`${hidden ? '显示' : '隐藏'} ${name}`}
                    title={hidden ? '显示在底栏' : '从底栏隐藏'}
                    onClick={() => update(id, { hidden: !hidden })}
                    icon={<AppIcon name={hidden ? 'eye-off' : 'eye'} />}
                  >
                    {hidden ? '已隐藏' : '已显示'}
                  </Button>
                  <div className="toolset-row-actions">
                    <Action
                      label={`上移 ${name}`}
                      icon="arrow-up"
                      disabled={sortingDisabled || !previous}
                      onClick={() => sort.move(id, previous.id, false)}
                    />
                    <Action
                      label={`下移 ${name}`}
                      icon="arrow-down"
                      disabled={sortingDisabled || !next}
                      onClick={() => sort.move(id, next.id, true)}
                    />
                    <Action
                      label={`重命名 ${name}`}
                      icon="edit"
                      disabled={busy}
                      onClick={() => setForm({ editing: tool })}
                    />
                    {custom ? (
                      <>
                        <Action
                          label={`复制 ${name}`}
                          icon="copy"
                          disabled={busy}
                          onClick={() => setForm({ duplicate: id })}
                        />
                        <Action
                          label={`删除 ${name}`}
                          icon="trash"
                          disabled={busy}
                          onClick={() =>
                            void perform(async () => {
                              const data = await library.open(id)
                              setDeleting({ id, name, data, hidden })
                            })
                          }
                        />
                      </>
                    ) : (
                      <Action
                        label={`恢复默认名称 ${labels[id]}`}
                        icon="rotate-ccw"
                        disabled={busy || !tool.name}
                        onClick={() => update(id, { name: '' })}
                      />
                    )}
                  </div>
                </div>
              )
            })}
          </ToolsetScroll>
          {error && !deleting && (
            <span className="toolset-error" role="alert">
              {error}
            </span>
          )}
        </div>
      </ToolsetDialog>
      {deleting && (
        <ConfirmActionDialog
          title="删除工具集"
          backdropClassName="toolset-confirm"
          confirmLabel="删除工具集"
          errorMessage={error}
          isSubmitting={busy}
          onConfirm={remove}
          onClose={() => {
            report('')
            setDeleting(null)
          }}
          description={
            <>
              <ToolsetScroll label="删除工具集的影响">
                <p>
                  确定删除「{deleting.name}」吗？将一并移除 {projects.length} 个项目、
                  {projects.reduce((sum, item) => sum + item.steps.length, 0)} 个步骤、
                  {Object.keys(deleting.data.memos).length} 条笔记或核对记录及已填参数。此操作无法撤销。
                </p>
              </ToolsetScroll>
              <BackupButtons name={deleting.name} data={deleting.data} />
            </>
          }
          extraActions={
            !deleting.hidden ? <Button onClick={() => update(deleting.id, { hidden: true })}>仅隐藏</Button> : null
          }
        />
      )}
    </>
  )
}
