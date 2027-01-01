import { useRef, useState } from 'react'
import type { BottomTool, ExecutionConfig, ToolsetId, ToolsetIndex } from '@fileterm/core'
import { Button } from '../../components/common/button/button'
import { Input } from '../../components/common/input/input'
import { FormDialogBody } from '../../components/common/dialog/form-dialog-body'
import { DropdownSelect } from '../common/dropdown-select'
import { AppIcon } from '../common/app-icon'
import { ToolsetDialog, ToolsetScroll } from './toolset-dialog'
import { blankData, copyStructure, displayName, isToolset, nameError } from './toolset-model'
import { fromConfig, readToolFile } from './toolset-import'
import { library, toolLabels } from './toolset-store'
import { messageOf } from './toolset-library'

export function ToolsetForm({
  index,
  editing,
  duplicate,
  onClose,
  onCreated
}: {
  index: ToolsetIndex
  editing?: BottomTool
  duplicate?: ToolsetId
  onClose(): void
  onCreated(id: ToolsetId): void
}) {
  const labels = toolLabels()
  const choices = index.tools.filter((t) => isToolset(t.id))
  const [name, setName] = useState(editing ? displayName(editing, labels) : '')
  const [mode, setMode] = useState(duplicate ? 'copy' : 'blank')
  const [source, setSource] = useState<string>(duplicate ?? choices[0]?.id ?? '')
  const [config, setConfig] = useState<ExecutionConfig>()
  const [fileName, setFileName] = useState('')
  const [busy, setBusy] = useState(false)
  const [touched, setTouched] = useState(false)
  const [error, report] = useState('')
  const fileInput = useRef<HTMLInputElement>(null)
  const invalid = nameError(name, index.tools, labels, editing?.id)
  const alias = editing && !isToolset(editing.id) ? labels[editing.id] : null
  async function preview(file: File) {
    report('')
    setConfig(undefined)
    setBusy(true)
    try {
      const read = await readToolFile(file)
      if (read.kind === 'notes') throw new Error('这是笔记文件。请先创建工具集并导入对应项目，再合并笔记。')
      setConfig(read.config)
      setFileName(file.name)
    } catch (reason) {
      report(messageOf(reason))
    } finally {
      setBusy(false)
    }
  }
  async function submit() {
    if (busy) return
    setTouched(true)
    if (invalid) return
    const normalized = name.trim()
    setBusy(true)
    report('')
    try {
      if (editing) {
        if (!index.tools.includes(editing)) throw new Error('该工具已变化，请关闭后重新编辑。')
        const next = index.tools.map((tool) =>
          tool.id === editing.id ? { ...tool, name: normalized === alias ? '' : normalized } : tool
        )
        await library.changeTools(index, next)
        onClose()
        return
      }
      let data = blankData()
      if (mode === 'copy') {
        const origin = choices.find((item) => item.id === source)
        if (!origin || !isToolset(origin.id)) throw new Error('请选择要复制的工具集。')
        data = copyStructure(await library.open(origin.id))
      } else if (mode === 'file') {
        if (!config) throw new Error('请先选择配置文件。')
        data = fromConfig(config)
      }
      onCreated(await library.create(index, normalized, data))
    } catch (reason) {
      report(messageOf(reason))
    } finally {
      setBusy(false)
    }
  }
  return (
    <ToolsetDialog
      title={editing ? (alias ? '重命名内置工具' : '重命名工具集') : '新增工具集'}
      blocked={busy}
      onClose={onClose}
      footer={
        <>
          <Button disabled={busy} onClick={onClose}>
            取消
          </Button>
          <Button
            variant="primary"
            loading={busy}
            disabled={!!(touched && invalid) || (!editing && mode === 'file' && !config)}
            onClick={() => void submit()}
          >
            {editing ? '保存' : '创建工具集'}
          </Button>
        </>
      }
    >
      <FormDialogBody>
        <div className="toolset-field">
          <label htmlFor="toolset-name">{alias ? '底栏别名' : '工具集名称'}</label>
          <Input
            id="toolset-name"
            data-focus=""
            placeholder="例如 96、交付验收"
            value={name}
            isError={!!(invalid && touched)}
            disabled={busy}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                event.preventDefault()
                void submit()
              }
            }}
            onChange={(event) => {
              setName(event.currentTarget.value)
              setTouched(true)
              report('')
            }}
          />
          {touched && invalid && (
            <span className="toolset-error" role="alert">
              {invalid}
            </span>
          )}
          {alias && <span className="toolset-hint">原名为「{alias}」，别名只在底栏显示。</span>}
        </div>
        {!editing && (
          <>
            <div className="toolset-field">
              <span>创建方式</span>
              <DropdownSelect
                ariaLabel="创建方式"
                value={mode}
                disabled={busy}
                forceCustomMenu
                onChange={(value) => {
                  setMode(value)
                  report('')
                }}
                options={[
                  { value: 'blank', label: '空白创建' },
                  { value: 'copy', label: '复制已有工具集', disabled: !choices.length },
                  { value: 'file', label: '从配置文件创建' }
                ]}
              />
            </div>
            {mode === 'blank' && <p className="toolset-hint">创建后可在工具集内新建项目，或从配置文件导入。</p>}
            {mode === 'copy' && (
              <div className="toolset-field">
                <span>来源工具集</span>
                <DropdownSelect
                  ariaLabel="来源工具集"
                  forceCustomMenu
                  disabled={busy}
                  value={source}
                  onChange={setSource}
                  options={choices.map((tool) => ({ value: tool.id, label: tool.name }))}
                />
                <p className="toolset-hint">复制项目、分类、字段定义和步骤。已填参数、笔记与核对进度留在原工具集。</p>
              </div>
            )}
            {mode === 'file' && (
              <div className="toolset-field">
                <input
                  ref={fileInput}
                  type="file"
                  accept=".json,application/json"
                  hidden
                  onChange={(e) => {
                    const file = e.currentTarget.files?.[0]
                    e.currentTarget.value = ''
                    if (file) void preview(file)
                  }}
                />
                <Button disabled={busy} icon={<AppIcon name="upload" />} onClick={() => fileInput.current?.click()}>
                  {config ? '重新选择配置文件' : '选择配置文件'}
                </Button>
                {config ? (
                  <>
                    <span className="toolset-hint">
                      {fileName} · 将导入 {config.projects.length} 个项目
                    </span>
                    <ToolsetScroll label="待创建的项目">
                      {config.projects.map((p) => (
                        <div className="toolset-preview" key={p.key}>
                          <strong>{p.name}</strong>
                          <span>
                            {p.key} · {p.steps.length} 步
                          </span>
                        </div>
                      ))}
                    </ToolsetScroll>
                  </>
                ) : (
                  <span className="toolset-hint">选择不超过 8 MB 的 JSON 配置文件，确认预览后创建。</span>
                )}
              </div>
            )}
          </>
        )}
        {error && (
          <span className="toolset-error" role="alert">
            {error}
          </span>
        )}
      </FormDialogBody>
    </ToolsetDialog>
  )
}
