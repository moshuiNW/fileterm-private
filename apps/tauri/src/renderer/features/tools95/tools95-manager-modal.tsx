import { createPortal } from 'react-dom'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ConfirmActionDialog } from '../common/confirm-action-dialog'
import { AppIcon } from '../common/app-icon'
import { DropdownSelect } from '../common/dropdown-select'
import { SelectionControl } from '../common/selection-control'
import { VerticalScrollbar } from '../common/vertical-scrollbar'
import { readCatalogue, memoId } from './notes-model'
import { saveMemos, saveProjects, useNotebook } from './notes-store'
import {
  basename,
  templateFor,
  type ExecutionConfig,
  type ExecutionField,
  type ExecutionProject,
  type ExecutionStep
} from './execution-model'
import { saveExecution, useExecution } from './execution-store'
import { exportTools95Configuration } from './tools95-export'
import './tools95-manager-modal.css'

const EMPTY_CONFIG: ExecutionConfig = {
  version: 1,
  scriptsRoot: 'D:\\CTF\\95_py',
  remoteBaseDir: '/tmp/95tools',
  projects: [],
  customCommands: {},
  paramValues: {},
  autoUploadScript: true,
  appendCarriageReturn: true
}

type DraftField = ExecutionField & { _95OriginalKey?: string }
type DraftProject = {
  [key: string]: unknown
  key: string
  name: string
  category: string
  fields: DraftField[]
  steps: ExecutionStep[]
}

function createKey(existing: ExecutionProject[]) {
  const keys = new Set(existing.map((project) => project.key))
  let key = ''
  do {
    key = `custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
  } while (keys.has(key))
  return key
}

function createStepId(steps: ExecutionStep[]) {
  const ids = new Set(steps.map((step) => step.id))
  let index = steps.length + 1
  while (ids.has(`step-${index}`)) index++
  return `step-${index}`
}

function blankProject(existing: ExecutionProject[], category = '自定义'): DraftProject {
  return {
    key: createKey(existing),
    name: '',
    category,
    fields: [],
    steps: [{ id: 'step-1', title: '执行步骤 1', commandTemplate: '', notes: '' }]
  }
}

function cloneForEdit(config: ExecutionConfig, project: ExecutionProject): DraftProject {
  return {
    ...project,
    fields: project.fields.map((field) => ({ ...field, _95OriginalKey: field.key })),
    steps: project.steps.map((step) => ({
      ...step,
      commandTemplate: templateFor(config, project, step),
      sourceScript: step.sourceScript ? { ...step.sourceScript } : undefined
    }))
  }
}

function ScrollArea({ children, label }: { children: ReactNode; label: string }) {
  const scrollRef = useRef<HTMLDivElement>(null)
  return (
    <div className="n95-manager-scroll">
      <div ref={scrollRef} className="n95-manager-scroll-content scrollbar-scroll" role="region" aria-label={label}>
        {children}
      </div>
      <VerticalScrollbar scrollRef={scrollRef} ariaLabel={label} />
    </div>
  )
}

export function Tools95ManagerModal({
  onClose,
  onSelectProject
}: {
  onClose(): void
  onSelectProject(projectKey: string, stepId: string): void
}) {
  const { config: storedConfig, error: executionError } = useExecution()
  const { memos } = useNotebook()
  const config = storedConfig ?? EMPTY_CONFIG
  const [query, setQuery] = useState('')
  const [draft, setDraft] = useState<DraftProject | null>(null)
  const [editingOriginalKey, setEditingOriginalKey] = useState<string | null>(null)
  const [activeStepId, setActiveStepId] = useState('')
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [pendingDelete, setPendingDelete] = useState<ExecutionProject | null>(null)
  const [pendingFieldDelete, setPendingFieldDelete] = useState<{ index: number; key: string } | null>(null)
  const [pendingStepDelete, setPendingStepDelete] = useState<ExecutionStep | null>(null)
  const [exporting, setExporting] = useState(false)
  const dialogRef = useRef<HTMLDivElement>(null)
  const projectNameRef = useRef<HTMLInputElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const isEditing = draft !== null

  useEffect(() => {
    const hasPendingDelete = pendingDelete || pendingFieldDelete || pendingStepDelete
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || hasPendingDelete) return
      event.preventDefault()
      if (draft) {
        setDraft(null)
        setEditingOriginalKey(null)
        setError('')
      } else {
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [draft, onClose, pendingDelete, pendingFieldDelete, pendingStepDelete])

  useEffect(() => {
    if (isEditing) projectNameRef.current?.focus()
    else dialogRef.current?.focus()
  }, [isEditing])

  const visibleProjects = useMemo(() => {
    const needle = query.trim().toLowerCase()
    if (!needle) return config.projects
    return config.projects.filter((project) => {
      if (`${project.name} ${project.category} ${project.key}`.toLowerCase().includes(needle)) return true
      return project.steps.some((step) =>
        `${step.title} ${step.commandTemplate} ${templateFor(config, project, step)} ${step.sourceScript?.relativePath ?? ''}`
          .toLowerCase()
          .includes(needle)
      )
    })
  }, [config, query])

  const step = draft?.steps.find((item) => item.id === activeStepId) ?? draft?.steps[0]
  const categoryOptions = useMemo(() => {
    const values = new Set(config.projects.map((project) => project.category).filter(Boolean))
    if (draft?.category) values.add(draft.category)
    if (!values.has('自定义')) values.add('自定义')
    return Array.from(values, (value) => ({ value, label: value }))
  }, [config.projects, draft?.category])

  function openCreate() {
    const next = blankProject(config.projects)
    setDraft(next)
    setEditingOriginalKey(null)
    setActiveStepId(next.steps[0].id)
    setError('')
    setNotice('')
  }

  function openEdit(project: ExecutionProject) {
    const next = cloneForEdit(config, project)
    setDraft(next)
    setEditingOriginalKey(project.key)
    setActiveStepId(next.steps[0]?.id ?? '')
    setError('')
    setNotice('')
  }

  function updateDraft(update: (current: DraftProject) => DraftProject) {
    setDraft((current) => (current ? update(current) : current))
  }

  function updateStep(update: (current: ExecutionStep) => ExecutionStep) {
    if (!step) return
    updateDraft((current) => ({
      ...current,
      steps: current.steps.map((item) => (item.id === step.id ? update(item) : item))
    }))
  }

  function addField() {
    updateDraft((current) => {
      const existing = new Set(current.fields.map((field) => field.key))
      let key = 'PARAM'
      let suffix = 2
      while (existing.has(key)) key = `PARAM_${suffix++}`
      return {
        ...current,
        fields: [...current.fields, { key, label: key, defaultValue: '', required: true, help: '' }]
      }
    })
  }

  function removeField(index: number) {
    updateDraft((current) => ({ ...current, fields: current.fields.filter((_, itemIndex) => itemIndex !== index) }))
  }

  function confirmRemoveField() {
    if (!pendingFieldDelete) return
    removeField(pendingFieldDelete.index)
    setPendingFieldDelete(null)
  }

  function addStep() {
    if (!draft) return
    const nextId = createStepId(draft.steps)
    const nextStep = { id: nextId, title: `执行步骤 ${draft.steps.length + 1}`, commandTemplate: '', notes: '' }
    updateDraft((current) => {
      return { ...current, steps: [...current.steps, nextStep] }
    })
    setActiveStepId(nextId)
  }

  function confirmRemoveStep() {
    if (!draft || !pendingStepDelete || draft.steps.length <= 1) return
    const index = draft.steps.findIndex((item) => item.id === pendingStepDelete.id)
    const nextSteps = draft.steps.filter((item) => item.id !== pendingStepDelete.id)
    setDraft({ ...draft, steps: nextSteps })
    setActiveStepId(nextSteps[Math.max(0, index - 1)].id)
    setPendingStepDelete(null)
  }

  function saveDraft() {
    if (!draft) return
    const name = draft.name.trim()
    const key = draft.key.trim()
    if (!name) return setError('请填写项目名称。')
    if (!key || (editingOriginalKey !== key && config.projects.some((project) => project.key === key)))
      return setError('项目标识为空或已被使用，请关闭编辑器后重新创建。')
    if (!draft.steps.length) return setError('至少保留一个步骤。')
    const fieldKeys = draft.fields.map((field) => field.key.trim())
    if (fieldKeys.some((fieldKey) => !fieldKey) || new Set(fieldKeys).size !== fieldKeys.length)
      return setError('字段名称不能为空且不能重复。')
    const stepIds = draft.steps.map((item) => item.id.trim())
    if (stepIds.some((stepId) => !stepId) || new Set(stepIds).size !== stepIds.length)
      return setError('步骤标识不能为空且不能重复。')

    const normalizedFields = draft.fields.map((field) => {
      const { _95OriginalKey: originalKey, ...rest } = field
      const fieldKey = field.key.trim()
      return {
        ...rest,
        key: fieldKey,
        label: field.label.trim() || fieldKey,
        defaultValue: String(field.defaultValue ?? ''),
        default: String(field.defaultValue ?? ''),
        required: Boolean(field.required),
        help: String(field.help ?? '').trim(),
        help_text: String(field.help ?? '').trim(),
        _95OriginalKey: originalKey
      }
    })
    const savedFields = normalizedFields.map(({ _95OriginalKey: _originalKey, ...field }) => field)
    const fieldRenames = new Map(
      normalizedFields
        .filter((field) => field._95OriginalKey && field._95OriginalKey !== field.key)
        .map((field) => [field._95OriginalKey as string, field.key])
    )
    const inputSchema =
      draft.input_schema && typeof draft.input_schema === 'object'
        ? { ...(draft.input_schema as Record<string, unknown>), fields: savedFields }
        : draft.input_schema
    const savedSteps = draft.steps.map((item, index) => {
      const path = item.sourceScript?.relativePath.trim() ?? ''
      const sourceScript = path
        ? {
            ...(item.sourceScript ?? {}),
            relativePath: path,
            filename: item.sourceScript?.filename.trim() || basename(path)
          }
        : undefined
      const commandTemplate = item.commandTemplate.replace(/\{([A-Za-z0-9_]+)\}/g, (placeholder, fieldKey: string) =>
        fieldRenames.has(fieldKey) ? `{${fieldRenames.get(fieldKey)}}` : placeholder
      )
      const notes = item.notes.trim()
      return {
        ...item,
        id: stepIds[index],
        title: item.title.trim() || `步骤 ${index + 1}`,
        notes,
        implementation_notes: notes,
        commandTemplate,
        command_template: commandTemplate,
        sourceScript,
        source_script: sourceScript
          ? {
              ...(item.source_script && typeof item.source_script === 'object'
                ? (item.source_script as Record<string, unknown>)
                : {}),
              relative_path: sourceScript.relativePath,
              filename: sourceScript.filename
            }
          : undefined
      }
    })
    const savedProject = {
      ...draft,
      key,
      internal_key: key,
      name,
      category: draft.category.trim() || '自定义',
      fields: savedFields,
      input_schema: inputSchema,
      steps: savedSteps
    } as ExecutionProject
    const previous = config.projects.find((project) => project.key === editingOriginalKey)
    const nextProjects = previous
      ? config.projects.map((project) => (project.key === editingOriginalKey ? savedProject : project))
      : [savedProject, ...config.projects]
    const nextCustomCommands = { ...config.customCommands }
    if (editingOriginalKey) {
      for (const oldStep of previous?.steps ?? []) delete nextCustomCommands[`${editingOriginalKey}::${oldStep.id}`]
    }
    const existingParams = config.paramValues[key] ?? {}
    const nextParams = { ...existingParams }
    for (const [oldKey] of fieldRenames) delete nextParams[oldKey]
    for (const field of normalizedFields) {
      const oldKey = field._95OriginalKey
      const newKey = field.key
      if (oldKey && oldKey !== newKey && existingParams[oldKey] !== undefined)
        nextParams[newKey] = existingParams[oldKey]
    }
    const savedFieldKeys = new Set(normalizedFields.map((field) => field.key))
    for (const oldField of previous?.fields ?? []) {
      if (!savedFieldKeys.has(oldField.key) && !fieldRenames.has(oldField.key)) delete nextParams[oldField.key]
    }
    const nextConfig: ExecutionConfig = {
      ...config,
      projects: nextProjects,
      customCommands: nextCustomCommands,
      paramValues: { ...config.paramValues, [key]: nextParams }
    }
    const currentStepIds = new Set(savedSteps.map((item) => item.id))
    const nextMemos = { ...memos }
    if (editingOriginalKey) {
      for (const oldStep of previous?.steps ?? []) {
        if (!currentStepIds.has(oldStep.id)) delete nextMemos[memoId(key, oldStep.id)]
      }
    }
    saveExecution(nextConfig)
    saveProjects(readCatalogue(nextConfig, true))
    if (Object.keys(nextMemos).length !== Object.keys(memos).length) saveMemos(nextMemos)
    const selectedStepId = savedSteps.find((item) => item.id === activeStepId)?.id ?? savedSteps[0].id
    onSelectProject(key, selectedStepId)
    const refreshed = cloneForEdit(nextConfig, savedProject)
    setDraft(refreshed)
    setEditingOriginalKey(key)
    setActiveStepId(selectedStepId)
    setError('')
    setNotice(`已保存项目：${name}`)
  }

  function copyProject(project: ExecutionProject) {
    const key = createKey(config.projects)
    const copy = {
      ...project,
      key,
      internal_key: key,
      name: `${project.name}（副本）`,
      fields: project.fields.map((field) => ({ ...field })),
      steps: project.steps.map((step) => ({
        ...step,
        sourceScript: step.sourceScript ? { ...step.sourceScript } : undefined
      }))
    }
    const overrides = { ...config.customCommands }
    for (const step of project.steps) {
      const oldKey = `${project.key}::${step.id}`
      if (typeof overrides[oldKey] === 'string') overrides[`${key}::${step.id}`] = overrides[oldKey]
    }
    const next: ExecutionConfig = {
      ...config,
      projects: [copy, ...config.projects],
      customCommands: overrides,
      paramValues: { ...config.paramValues, [key]: { ...(config.paramValues[project.key] ?? {}) } }
    }
    saveExecution(next)
    saveProjects(readCatalogue(next, true))
    setNotice(`已复制项目：${copy.name}`)
  }

  function confirmDelete() {
    if (!pendingDelete) return
    const project = pendingDelete
    const next: ExecutionConfig = {
      ...config,
      projects: config.projects.filter((item) => item.key !== project.key),
      customCommands: Object.fromEntries(
        Object.entries(config.customCommands).filter(([key]) => !key.startsWith(`${project.key}::`))
      ),
      paramValues: Object.fromEntries(Object.entries(config.paramValues).filter(([key]) => key !== project.key))
    }
    const nextMemos = { ...memos }
    project.steps.forEach((item) => delete nextMemos[memoId(project.key, item.id)])
    saveExecution(next)
    saveProjects(readCatalogue(next, true))
    saveMemos(nextMemos)
    if (editingOriginalKey === project.key) {
      setDraft(null)
      setEditingOriginalKey(null)
    }
    setPendingDelete(null)
    setNotice(`已删除项目：${project.name}`)
  }

  async function exportConfig() {
    setExporting(true)
    try {
      const result = await exportTools95Configuration(JSON.stringify(config, null, 2), 'config')
      setNotice(
        result.kind === 'saved'
          ? `已导出：${result.path}`
          : result.kind === 'cancelled'
            ? '已取消导出'
            : '完整配置已下载'
      )
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '配置导出失败。')
    } finally {
      setExporting(false)
    }
  }

  const modal = (
    <div
      className="modal-backdrop n95-manager-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <section
        ref={dialogRef}
        className="modal-card manager-modal connection-manager-modal n95-manager-modal"
        role="dialog"
        aria-modal="true"
        aria-label="95 管理器"
        tabIndex={-1}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className="connection-manager-header n95-manager-header">
          <div className="connection-manager-title">
            <AppIcon name="folder" />
            <span>95 管理器</span>
          </div>
          {!draft ? (
            <>
              <label className="connection-manager-search n95-manager-search">
                <AppIcon name="search" />
                <input
                  ref={searchRef}
                  type="search"
                  aria-label="筛选95项目"
                  placeholder="筛选项目、步骤、命令或脚本"
                  value={query}
                  onChange={(event) => setQuery(event.currentTarget.value)}
                />
              </label>
              <div className="connection-manager-header-actions">
                <button type="button" className="n95-manager-primary" onClick={openCreate}>
                  <AppIcon name="plus" /> 新建项目
                </button>
                <button
                  type="button"
                  className="n95-manager-button"
                  disabled={exporting}
                  onClick={() => void exportConfig()}
                >
                  <AppIcon name="download" /> 导出配置
                </button>
              </div>
            </>
          ) : (
            <div className="n95-manager-header-actions">
              <span className="n95-manager-crumb">{editingOriginalKey ? '编辑项目' : '新建项目'}</span>
              <button type="button" className="n95-manager-button" onClick={() => setDraft(null)}>
                返回项目列表
              </button>
            </div>
          )}
          <button type="button" className="n95-manager-close" aria-label="关闭95管理器" onClick={onClose}>
            <AppIcon name="close" />
          </button>
        </header>
        {draft ? (
          <div className="n95-manager-editor">
            <ScrollArea label="95 项目编辑">
              <div className="n95-manager-form">
                <div className="n95-manager-project-fields">
                  <label className="n95-manager-field">
                    <span>项目名称 *</span>
                    <input
                      ref={projectNameRef}
                      aria-label="项目名称"
                      value={draft.name}
                      onChange={(event) => {
                        const name = event.currentTarget.value
                        updateDraft((current) => ({ ...current, name }))
                      }}
                    />
                  </label>
                  <label className="n95-manager-field">
                    <span>项目分类</span>
                    <DropdownSelect
                      ariaLabel="项目分类"
                      value={draft.category}
                      options={categoryOptions}
                      onChange={(category) => updateDraft((current) => ({ ...current, category }))}
                    />
                  </label>
                  <label className="n95-manager-field">
                    <span>项目标识 Key</span>
                    <input aria-label="项目标识 Key" value={draft.key} readOnly />
                    <small>标识用于关联参数、步骤命令和本地笔记，保存后保持稳定。</small>
                  </label>
                </div>
                <section className="n95-manager-section" aria-label="项目参数">
                  <div className="n95-manager-section-heading">
                    <div>
                      <strong>项目参数</strong>
                      <small>命令模板使用 {'{字段名}'} 引用参数。</small>
                    </div>
                    <button type="button" className="n95-manager-button" onClick={addField}>
                      <AppIcon name="plus" />
                      新增字段
                    </button>
                  </div>
                  {draft.fields.length ? (
                    <div className="n95-manager-fields">
                      {draft.fields.map((field, index) => (
                        <article className="n95-manager-field-card" key={`${field._95OriginalKey ?? 'new'}-${index}`}>
                          <label className="n95-manager-field">
                            <span>字段名</span>
                            <input
                              aria-label={`字段名 ${index + 1}`}
                              value={field.key}
                              onChange={(event) => {
                                const key = event.currentTarget.value
                                updateDraft((current) => ({
                                  ...current,
                                  fields: current.fields.map((item, itemIndex) =>
                                    itemIndex === index ? { ...item, key } : item
                                  )
                                }))
                              }}
                            />
                          </label>
                          <label className="n95-manager-field">
                            <span>显示名称</span>
                            <input
                              aria-label={`字段说明 ${index + 1}`}
                              value={field.label}
                              onChange={(event) => {
                                const label = event.currentTarget.value
                                updateDraft((current) => ({
                                  ...current,
                                  fields: current.fields.map((item, itemIndex) =>
                                    itemIndex === index ? { ...item, label } : item
                                  )
                                }))
                              }}
                            />
                          </label>
                          <label className="n95-manager-field">
                            <span>默认值</span>
                            <input
                              aria-label={`字段默认值 ${index + 1}`}
                              value={field.defaultValue}
                              onChange={(event) => {
                                const defaultValue = event.currentTarget.value
                                updateDraft((current) => ({
                                  ...current,
                                  fields: current.fields.map((item, itemIndex) =>
                                    itemIndex === index ? { ...item, defaultValue } : item
                                  )
                                }))
                              }}
                            />
                          </label>
                          <label className="n95-manager-field">
                            <span>帮助说明</span>
                            <input
                              aria-label={`字段帮助 ${index + 1}`}
                              value={String(field.help ?? field.help_text ?? '')}
                              onChange={(event) => {
                                const help = event.currentTarget.value
                                updateDraft((current) => ({
                                  ...current,
                                  fields: current.fields.map((item, itemIndex) =>
                                    itemIndex === index ? { ...item, help } : item
                                  )
                                }))
                              }}
                            />
                          </label>
                          <label className="n95-manager-required">
                            <SelectionControl
                              type="checkbox"
                              checked={field.required === true}
                              aria-label={`字段必填 ${index + 1}`}
                              onChange={(event) => {
                                const required = event.currentTarget.checked
                                updateDraft((current) => ({
                                  ...current,
                                  fields: current.fields.map((item, itemIndex) =>
                                    itemIndex === index ? { ...item, required } : item
                                  )
                                }))
                              }}
                            />
                            必填
                          </label>
                          <button
                            type="button"
                            className="n95-manager-button n95-manager-remove"
                            aria-label={`删除字段 ${index + 1}`}
                            onClick={() => setPendingFieldDelete({ index, key: field.key })}
                          >
                            <AppIcon name="trash" />
                            删除
                          </button>
                        </article>
                      ))}
                    </div>
                  ) : (
                    <p className="n95-manager-empty-hint">暂无参数字段。</p>
                  )}
                </section>
                <section className="n95-manager-section" aria-label="执行步骤">
                  <div className="n95-manager-section-heading">
                    <div>
                      <strong>执行步骤（{draft.steps.length}）</strong>
                      <small>步骤标识用于保留独立笔记和核对状态。</small>
                    </div>
                    <button type="button" className="n95-manager-button" onClick={addStep}>
                      <AppIcon name="plus" />
                      新增步骤
                    </button>
                  </div>
                  <div className="n95-manager-step-tabs" role="tablist" aria-label="项目步骤">
                    {draft.steps.map((item, index) => (
                      <button
                        key={item.id}
                        type="button"
                        role="tab"
                        aria-selected={step?.id === item.id}
                        onClick={() => setActiveStepId(item.id)}
                      >
                        {String(index + 1).padStart(2, '0')} · {item.title || '未命名步骤'}
                      </button>
                    ))}
                  </div>
                  {step && (
                    <div className="n95-manager-step-editor">
                      <div className="n95-manager-section-heading">
                        <strong>步骤标识：{step.id}</strong>
                        <button
                          type="button"
                          className="n95-manager-button n95-manager-remove"
                          disabled={draft.steps.length <= 1}
                          onClick={() => setPendingStepDelete(step)}
                        >
                          <AppIcon name="trash" />
                          删除此步骤
                        </button>
                      </div>
                      <label className="n95-manager-field">
                        <span>步骤名称</span>
                        <input
                          aria-label="步骤名称"
                          value={step.title}
                          onChange={(event) => {
                            const title = event.currentTarget.value
                            updateStep((current) => ({ ...current, title }))
                          }}
                        />
                      </label>
                      <label className="n95-manager-field">
                        <span>命令模板</span>
                        <textarea
                          aria-label="管理器命令模板"
                          rows={4}
                          spellCheck={false}
                          value={step.commandTemplate}
                          onChange={(event) => {
                            const commandTemplate = event.currentTarget.value
                            updateStep((current) => ({ ...current, commandTemplate }))
                          }}
                        />
                        <small>保存会将当前有效模板（含此前自定义命令）写回步骤，并清除该项目旧的命令覆盖。</small>
                      </label>
                      <label className="n95-manager-field">
                        <span>步骤说明</span>
                        <textarea
                          aria-label="步骤说明"
                          rows={3}
                          value={step.notes}
                          onChange={(event) => {
                            const notes = event.currentTarget.value
                            updateStep((current) => ({ ...current, notes }))
                          }}
                        />
                      </label>
                      <label className="n95-manager-field">
                        <span>关联脚本路径</span>
                        <input
                          aria-label="关联脚本路径"
                          value={step.sourceScript?.relativePath ?? ''}
                          placeholder="例如 目录/script.py；留空表示不关联脚本"
                          onChange={(event) => {
                            const path = event.currentTarget.value
                            updateStep((current) => ({
                              ...current,
                              sourceScript: path ? { relativePath: path, filename: basename(path) } : undefined
                            }))
                          }}
                        />
                      </label>
                    </div>
                  )}
                </section>
              </div>
            </ScrollArea>
            <footer className="n95-manager-footer">
              <span role={error ? 'alert' : 'status'}>{error || notice || executionError}</span>
              <button type="button" className="n95-manager-button" onClick={() => setDraft(null)}>
                取消
              </button>
              <button type="button" className="n95-manager-primary" onClick={saveDraft}>
                保存项目
              </button>
            </footer>
          </div>
        ) : (
          <>
            <div className="n95-manager-list-summary">
              <span>{config.projects.length} 个项目</span>
              <span>{notice || executionError || '创建并维护项目、执行步骤、参数和脚本关联。'}</span>
            </div>
            <ScrollArea label="95 项目列表">
              {visibleProjects.length ? (
                <div className="n95-manager-list">
                  {visibleProjects.map((project) => (
                    <article className="n95-manager-project-row" key={project.key}>
                      <button type="button" className="n95-manager-project-name" onClick={() => openEdit(project)}>
                        <strong>{project.name}</strong>
                        <span>
                          {project.category} · {project.steps.length} 步骤 · {project.fields.length} 参数
                        </span>
                      </button>
                      <div className="n95-manager-row-actions">
                        <button
                          type="button"
                          className="n95-manager-button"
                          aria-label={`编辑项目 ${project.name}`}
                          onClick={() => openEdit(project)}
                        >
                          <AppIcon name="square-pen" />
                          编辑
                        </button>
                        <button
                          type="button"
                          className="n95-manager-button"
                          aria-label={`复制项目 ${project.name}`}
                          onClick={() => copyProject(project)}
                        >
                          <AppIcon name="copy" />
                          复制
                        </button>
                        <button
                          type="button"
                          className="n95-manager-button n95-manager-remove"
                          aria-label={`删除项目 ${project.name}`}
                          onClick={() => setPendingDelete(project)}
                        >
                          <AppIcon name="trash" />
                          删除
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              ) : (
                <div className="n95-manager-empty">
                  {config.projects.length ? '没有匹配的项目。' : '还没有项目，点击“新建项目”开始管理。'}
                </div>
              )}
            </ScrollArea>
            <footer className="n95-manager-footer">
              <span role={error ? 'alert' : 'status'}>{error || notice || executionError}</span>
              <button type="button" className="n95-manager-button" onClick={() => void searchRef.current?.focus()}>
                查找项目
              </button>
              <button type="button" className="n95-manager-button" onClick={onClose}>
                关闭
              </button>
            </footer>
          </>
        )}
      </section>
      {pendingDelete && (
        <ConfirmActionDialog
          title="删除 95 项目"
          description={<>确定删除“{pendingDelete.name}”及其步骤、参数和本地笔记吗？此操作无法撤销。</>}
          confirmLabel="删除项目"
          onClose={() => setPendingDelete(null)}
          onConfirm={confirmDelete}
        />
      )}
      {pendingFieldDelete && (
        <ConfirmActionDialog
          title="删除参数字段"
          description={<>确认删除字段「{pendingFieldDelete.key}」？保存项目后会移除对应字段定义和已保存值。</>}
          confirmLabel="删除字段"
          onClose={() => setPendingFieldDelete(null)}
          onConfirm={confirmRemoveField}
        />
      )}
      {pendingStepDelete && (
        <ConfirmActionDialog
          title="删除执行步骤"
          description={<>确认删除步骤「{pendingStepDelete.title}」？保存项目后会一并删除该步骤的本地笔记和命令覆盖。</>}
          confirmLabel="删除步骤"
          onClose={() => setPendingStepDelete(null)}
          onConfirm={confirmRemoveStep}
        />
      )}
    </div>
  )

  return typeof document === 'undefined' ? modal : createPortal(modal, document.body)
}
