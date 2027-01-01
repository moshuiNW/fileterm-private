import { useMemo, useRef, useState } from 'react'
import type { ToolsetData } from '@fileterm/core'
import { Button } from '../../components/common/button/button'
import { AppIcon } from '../common/app-icon'
import { DropdownSelect } from '../common/dropdown-select'
import { ConfirmActionDialog } from '../common/confirm-action-dialog'
import { SelectionControl } from '../common/selection-control'
import { useNotebook } from '../tools95/notes-store'
import { mergeMemos } from '../tools95/notes-model'
import { BackupButtons, ToolsetDialog, ToolsetScroll } from './toolset-dialog'
import { previewProjects, previewReplacement, readToolFile, type ConflictMode, type ToolFile } from './toolset-import'
import { messageOf } from './toolset-library'
import { projectsOf } from './toolset-model'

export function ProjectImportDialog({
  onClose,
  onImported
}: {
  onClose(): void
  onImported(message: string, project?: { key: string; id: string }): void
}) {
  const { name, data, commit, saving } = useNotebook()
  const [base, setBase] = useState(data)
  const [file, setFile] = useState<ToolFile>()
  const [filename, setFilename] = useState('')
  const [selection, select] = useState(new Set<string>())
  const [conflict, mode] = useState<ConflictMode>('skip')
  const [replace, confirm] = useState(false)
  const [error, report] = useState('')
  const [busy, setBusy] = useState(false)
  const picker = useRef<HTMLInputElement>(null)
  const stale = data !== base
  const source = file?.kind === 'config' ? file.config : undefined
  const existing = useMemo(() => new Set(base.config?.projects.map((p) => p.key)), [base])
  const preview = useMemo(
    () => (source ? previewProjects(base, source, selection, conflict) : null),
    [source, base, selection, conflict]
  )
  const replacement = useMemo(
    () => (source && replace ? previewReplacement(base, source) : null),
    [source, base, replace]
  )
  const notes = useMemo(
    () => (file?.kind === 'notes' ? mergeMemos(file.raw, projectsOf(base), base.memos) : null),
    [base, file]
  )
  const all = !!source && selection.size === source.projects.length
  const count = preview?.additions.length ?? notes?.added ?? 0
  const disabled = busy || saving || stale
  async function read(input: File) {
    setFile(undefined)
    setBusy(true)
    report('')
    mode('skip')
    setBase(data)
    try {
      const value = await readToolFile(input)
      if (value.kind === 'notes' && !projectsOf(data).length) throw new Error('请先导入对应项目，再合并笔记。')
      setFilename(input.name)
      select(new Set(value.kind === 'config' ? value.config.projects.map((p) => p.key) : []))
      setFile(value)
    } catch (reason) {
      report(messageOf(reason))
    } finally {
      setBusy(false)
    }
  }
  async function apply(next: ToolsetData, summary: string, key?: string) {
    if (disabled) return
    setBusy(true)
    report('')
    try {
      await commit(next)
      const project = key ? next.config?.projects.find((item) => item.key === key) : undefined
      onImported(summary, project ? { key: project.key, id: project.steps[0].id } : undefined)
    } catch (reason) {
      report(messageOf(reason))
    } finally {
      setBusy(false)
      confirm(false)
    }
  }
  function save() {
    if (notes) void apply({ ...base, memos: notes.memos }, `已合并 ${notes.added} 条笔记，跳过 ${notes.skipped} 条`)
    else if (preview)
      void apply(preview.next, `已导入 ${count} 个项目，跳过 ${preview.skipped} 个`, preview.additions[0]?.key)
  }
  return (
    <>
      <ToolsetDialog
        title={`导入到 ${name}`}
        wide={!!source}
        blocked={busy || replace}
        onClose={onClose}
        footer={
          <>
            {source && !!projectsOf(base).length && (
              <Button
                className="toolset-replace"
                variant="ghost"
                disabled={disabled || !all}
                title={all ? '替换全部项目和配置' : '全选后才可替换全部配置'}
                onClick={() => confirm(true)}
              >
                替换当前工具集配置
              </Button>
            )}
            <Button disabled={busy} onClick={onClose}>
              取消
            </Button>
            <Button variant="primary" loading={busy && !replace} disabled={disabled || !count} onClick={save}>
              {notes ? '合并笔记' : '确认导入'}
            </Button>
          </>
        }
      >
        <div className="toolset-import">
          <div className="toolset-file">
            <input
              ref={picker}
              type="file"
              hidden
              accept=".json,application/json"
              onChange={(event) => {
                const input = event.currentTarget.files?.[0]
                event.currentTarget.value = ''
                if (input) void read(input)
              }}
            />
            <Button
              data-focus=""
              icon={<AppIcon name="upload" />}
              disabled={busy}
              onClick={() => picker.current?.click()}
            >
              {file ? '重新选择文件' : '选择文件'}
            </Button>
            <span className="toolset-hint" title={filename}>
              {file ? filename : '项目配置或笔记 · JSON · 最大 8 MB'}
            </span>
          </div>
          {source && preview ? (
            <>
              <div className="toolset-batch">
                <label>
                  <SelectionControl
                    type="checkbox"
                    checked={all}
                    onChange={() => select(all ? new Set() : new Set(source.projects.map((p) => p.key)))}
                  />
                  全选（{selection.size} / {source.projects.length}）
                </label>
                <DropdownSelect
                  ariaLabel="重复项目处理"
                  value={conflict}
                  onChange={(value) => mode(value === 'copy' ? 'copy' : 'skip')}
                  forceCustomMenu
                  options={[
                    { value: 'skip', label: '跳过重复项目' },
                    { value: 'copy', label: '重复项目另存为副本' }
                  ]}
                />
              </div>
              <ToolsetScroll label="项目预览">
                {source.projects.map((project) => (
                  <label className="toolset-candidate" key={project.key}>
                    <SelectionControl
                      type="checkbox"
                      checked={selection.has(project.key)}
                      onChange={() => {
                        const selected = new Set(selection)
                        if (selected.has(project.key)) selected.delete(project.key)
                        else selected.add(project.key)
                        select(selected)
                      }}
                    />
                    <span className="toolset-preview">
                      <strong title={project.name}>{project.name}</strong>
                      <span title={project.key}>
                        {project.key} · {project.category} · {project.steps.length} 步
                      </span>
                    </span>
                    {existing.has(project.key) && (
                      <span className="toolset-hint">{conflict === 'copy' ? '另存副本' : '重复，跳过'}</span>
                    )}
                  </label>
                ))}
              </ToolsetScroll>
              <span role="status" className="toolset-hint">
                导入到{' '}
                <span className="toolset-import-name" title={name}>
                  {name}
                </span>{' '}
                · 新增 {count - preview.restored} 个项目
                {preview.copies ? `（含 ${preview.copies} 个副本）` : ''}
                {preview.restored ? ` · 恢复 ${preview.restored} 个旧项目配置` : ''} · 跳过 {preview.skipped} 个重复项
              </span>
            </>
          ) : notes ? (
            <p className="toolset-hint">
              合并到{' '}
              <span className="toolset-import-name" title={name}>
                {name}
              </span>{' '}
              · 新增 {notes.added} 条，跳过 {notes.skipped} 条。仅合并能匹配项目和步骤的空白记录。
            </p>
          ) : (
            <p className="toolset-hint">选择文件后可预览并勾选项目。默认保留当前工具集里的项目和笔记。</p>
          )}
          {stale && file && (
            <div role="alert" className="toolset-error">
              目标内容已更新，请刷新预览。
              <Button
                size="sm"
                onClick={() => {
                  setBase(data)
                  report('')
                }}
              >
                刷新预览
              </Button>
            </div>
          )}
          {error && (
            <div role="alert" className="toolset-error">
              {error}
            </div>
          )}
        </div>
      </ToolsetDialog>
      {replacement && source && (
        <ConfirmActionDialog
          backdropClassName="toolset-confirm"
          title="替换当前工具集配置？"
          confirmLabel="确认替换"
          confirmDisabled={stale || saving}
          isSubmitting={busy}
          onClose={() => confirm(false)}
          onConfirm={() =>
            void apply(replacement.next, `已替换为 ${source.projects.length} 个项目`, source.projects[0].key)
          }
          errorMessage={stale ? '目标内容已更新，请取消后刷新预览。' : undefined}
          description={
            <>
              <ToolsetScroll label="受影响的项目">
                <p>
                  将用此文件替换「{name}」的全部配置，包含设置和已填参数。将变更或移除 {replacement.affected.length}{' '}
                  个原有项目、
                  {replacement.values} 个已填值，移除 {replacement.lost} 条不再匹配的本地记录。此操作无法撤销。
                </p>
                {replacement.affected.map((p) => (
                  <div className="toolset-preview" key={p.key}>
                    <strong>
                      {p.action} · {p.name}
                    </strong>
                    <span>{p.key}</span>
                  </div>
                ))}
              </ToolsetScroll>
              <BackupButtons name={name} data={base} />
            </>
          }
        />
      )}
    </>
  )
}
