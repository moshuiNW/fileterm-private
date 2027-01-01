import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'
import ts from 'typescript'

function load(relative, dependencies = {}) {
  const exports = {}
  const source = readFileSync(new URL(relative + '.ts', import.meta.url), 'utf8')
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
  })
  vm.runInNewContext(outputText, {
    exports,
    require: (name) => dependencies[name] ?? {},
    structuredClone,
    crypto,
    Error,
    Set,
    Map
  })
  return exports
}
const features = '../../src/renderer/features/'
const notes = load(features + 'tools95/notes-model')
const configModel = load(features + 'tools95/execution-model', { './notes-model': notes })
const model = load(features + 'toolsets/toolset-model', {
  '../tools95/notes-model': notes,
  '../tools95/execution-model': configModel
})
const imports = load(features + 'toolsets/toolset-import', {
  '../tools95/notes-model': notes,
  '../tools95/execution-model': configModel,
  './toolset-model': model
})
const drafts = load(features + 'tools95/project-draft', { './notes-model': notes, './execution-model': configModel })
const storage = load('../../../../packages/storage/src/toolsets')
const { ToolsetLibrary } = load(features + 'toolsets/toolset-library', {
  '@fileterm/storage': storage,
  './toolset-model': model
})
const { toolsetFilename } = load(features + 'tools95/tools95-export')
const { initialTools, legacyId, availableTools, resolveView, blankData } = model
const id = notes.memoId('report', 'check')
const memo = { reviewed: true, text: '校对日期' }
const project = (key = 'report') => ({
  key,
  name: '交接清单',
  category: '文档',
  steps: [{ id: 'check', title: '核对版本' }],
  fields: [{ key: 'DATE', label: '日期' }]
})
const original = configModel.readExecutionConfig({
  projects: [project()],
  customCommands: { 'report::check': '{DATE}' },
  paramValues: { report: { DATE: '周一' } }
})
const legacy = {
  [configModel.EXECUTION_KEY]: original,
  'fileterm.notes95.catalogue.v1': notes.readCatalogue(original),
  'fileterm.notes95.memos.v1': { [id]: memo },
  'fileterm.notes95.choice.v1': { key: 'report', id: 'check' }
}
const from = (old) => ({ getItem: (key) => (key in old ? JSON.stringify(old[key]) : null) })
const plain = (value) => JSON.parse(JSON.stringify(value))

class MemoryRepository {
  records = new Map()
  reads = 0
  async readIndex() {
    return structuredClone(this.index)
  }
  async readData(key) {
    this.reads++
    return structuredClone(this.records.get(key))
  }
  async writeIndex(next, change) {
    if (this.fail) throw new Error('模拟事务中断')
    if ((this.index?.revision ?? 0) !== next.revision - 1) throw new storage.ToolsetConflict()
    if (change?.kind === 'add') {
      if (this.records.has(change.id)) throw new Error('duplicate')
      this.records.set(change.id, structuredClone(change.data))
    }
    if (change?.kind === 'delete') {
      if (this.records.get(change.id)?.revision !== change.revision) throw new storage.ToolsetConflict()
      this.records.delete(change.id)
    }
    this.index = structuredClone(next)
  }
  async writeData(key, data) {
    if (this.fail) throw Object.assign(new Error('quota'), { name: 'QuotaExceededError' })
    if (this.records.get(key)?.revision !== data.revision - 1) throw new storage.ToolsetConflict()
    this.records.set(key, structuredClone(data))
  }
}
async function mount(repo, old = legacy) {
  const library = new ToolsetLibrary(repo, () => from(old))
  await library.start()
  return library
}

test('95 migration reads all existing formats, preserves choices and keeps valid records on partial damage', () => {
  const { index, data } = model.migrate95(from(legacy))
  assert.equal(index.imported95, true)
  assert.equal(index.migrationWarning, undefined)
  assert.deepEqual(plain(model.projectsOf(data)), plain(legacy['fileterm.notes95.catalogue.v1']))
  assert.equal(data.config.paramValues.report.DATE, '周一')
  assert.deepEqual(plain(data.memos[id]), memo)
  assert.deepEqual(plain(data.initialChoice), { key: 'report', id: 'check' })
  const old = { ...legacy }
  delete old[configModel.EXECUTION_KEY]
  const catalogueOnly = model.migrate95(from(old))
  assert.equal(catalogueOnly.data.config, null)
  assert.equal(catalogueOnly.data.catalogue[0].steps[0].fields[0].label, '日期')
  assert.equal(catalogueOnly.data.memos[id].reviewed, true)
  const restored = imports.previewProjects(catalogueOnly.data, original, new Set(['report']), 'skip')
  assert.equal(restored.restored, 1)
  assert.equal(model.projectsOf(restored.next).length, 1)
  assert.equal(restored.next.memos[id].text, memo.text)
  const damaged = model.migrate95(
    from({ ...old, [configModel.EXECUTION_KEY]: { x: 2 }, 'fileterm.notes95.memos.v1': { [id]: memo, bad: 42 } })
  )
  assert.match(damaged.index.migrationWarning, /配置.*笔记/)
  assert.equal(damaged.data.memos[id].text, memo.text)
  assert.equal(damaged.data.catalogue.length, 1)
  assert.equal(model.migrate95(from({})).data.config, null)
})

test('interrupted upgrade retries, initializes once, lazily loads books and never revives renamed or deleted 95', async () => {
  const repo = new MemoryRepository()
  repo.fail = true
  const library = await mount(repo)
  assert.equal(library.snapshot().index, undefined)
  assert.match(library.snapshot().error, /中断/)
  assert.equal(repo.records.size, 0)
  repo.fail = false
  await Promise.all([library.start(), library.start()])
  assert.equal(repo.records.size, 1)
  const index = library.snapshot().index
  await library.changeTools(
    index,
    index.tools.map((tool) => (tool.id === legacyId ? { ...tool, name: '复核' } : tool))
  )
  const restored = await mount(repo)
  assert.equal(restored.snapshot().index.tools.at(-1).name, '复核')
  assert.equal(repo.reads, 0)
  const data = await restored.open(legacyId)
  const added = await restored.create(restored.snapshot().index, '96', model.copyStructure(data))
  const second = await restored.open(added)
  assert.equal(second.config.paramValues.report, undefined)
  assert.equal(second.config.projects[0].fields[0].label, '日期')
  assert.equal(second.initialChoice, undefined)
  assert.equal(second.memos[id], undefined)
  assert.notEqual(second.config.projects[0], data.config.projects[0])
  await restored.remove(restored.snapshot().index, legacyId, data)
  await assert.rejects(restored.save(legacyId, data, { ...data, memos: {} }), /变化/)
  const reload = await mount(repo)
  assert.equal(
    reload.snapshot().index.tools.some((t) => t.id === legacyId),
    false
  )
  const sameName = await reload.create(reload.snapshot().index, '95', blankData())
  assert.notEqual(sameName, legacyId)
  assert.equal((await reload.open(sameName)).config, null)
  assert.equal((await reload.open(added)).config.projects.length, 1)
})

test('atomic writes roll back on failure, including queued typing, creation, deletion and reordering', async () => {
  const repo = new MemoryRepository()
  const lib = await mount(repo)
  const index = lib.snapshot().index
  const previous = await lib.open(legacyId)
  repo.fail = true
  await assert.rejects(lib.create(index, '96', blankData()))
  await assert.rejects(lib.remove(index, legacyId, previous))
  await assert.rejects(lib.changeTools(index, [...index.tools].reverse()))
  await assert.rejects(lib.save(legacyId, previous, blankData()))
  assert.equal(lib.book(legacyId).data, previous)
  assert.match(lib.book(legacyId).error, /空间不足/)
  assert.equal(lib.snapshot().index, index)
  const change = lib.save(legacyId, previous, { ...previous, memos: {} }, true)
  const next = lib.book(legacyId).data
  const more = lib.save(legacyId, next, { ...next, memos: {} }, true)
  const results = await Promise.allSettled([change, more])
  assert.equal(results.filter((r) => r.status === 'rejected').length, 2)
  assert.equal(lib.book(legacyId).data, previous)
  assert.equal(lib.book(legacyId).saving, false)
  repo.fail = false
  const saved = await lib.save(legacyId, previous, { ...previous, memos: {} })
  assert.equal(saved.revision, 2)
  assert.equal((await (await mount(repo)).open(legacyId)).memos[id], undefined)
})

test('same project IDs stay isolated, stale writes from other windows cannot remove or overwrite a newer revision', async () => {
  const repo = new MemoryRepository()
  const lib = await mount(repo)
  const other = await mount(repo)
  const previous = await lib.open(legacyId)
  const stale = await other.open(legacyId)
  const added = await lib.create(lib.snapshot().index, '96', imports.fromConfig(original))
  const blank = await lib.open(added)
  await lib.save(added, blank, { ...blank, memos: { [id]: { text: '新笔记', reviewed: false } } })
  assert.equal((await lib.open(legacyId)).memos[id].text, memo.text)
  await lib.save(legacyId, previous, { ...previous, memos: {} })
  await assert.rejects(other.save(legacyId, stale, stale), storage.ToolsetConflict)
  await assert.rejects(lib.save(legacyId, previous, previous), /变化/)
  await assert.rejects(other.remove(other.snapshot().index, legacyId, stale))
  assert.equal((await repo.readData(legacyId)).memos[id], undefined)
  assert.equal((await repo.readData(added)).memos[id].text, '新笔记')
})

test('mixed toolbar ordering preserves unavailable slots, current selection and visible-neighbor fallback', () => {
  const extra = { id: 'toolset:96', name: '96', hidden: false }
  const all = [...initialTools, extra].map((t) => ({ ...t, hidden: t.id === 'command' }))
  const short = availableTools(all, 'adb', false)
  assert.deepEqual(plain(short.map((t) => t.id)), ['file', legacyId, extra.id])
  const next = model.reorderTools(
    all,
    short.map((t) => t.id),
    extra.id,
    'file',
    false
  )
  assert.deepEqual(plain(next.map((t) => t.id)), [extra.id, 'command', 'tunnel', 'file', legacyId])
  assert.equal(resolveView('command', all, short), legacyId)
  assert.equal(resolveView('tunnel', all, short), legacyId)
  assert.equal(resolveView(extra.id, all, short.slice(0, -1)), legacyId)
  assert.equal(resolveView('command', all, []), 'none')
  assert.equal(resolveView('none', all, short), 'file')
  assert.deepEqual(plain(availableTools(all, 'local', false).map((t) => t.id)), [legacyId, extra.id])
  assert.equal(model.reorderTools(all, ['file'], extra.id, 'file', false), all)
  const many = Array.from({ length: 20 }, (_, i) => ({ ...extra, id: 'toolset:' + i }))
  const shown = model.fitTabs(
    many,
    many[18].id,
    many.map(() => 80),
    215,
    30
  )
  assert.deepEqual(plain(shown.map((t) => t.id)), [many[0].id, many[18].id])
})

test('renaming protects aliases, hidden names and defaults, exported names are safe and backwards compatible', () => {
  const labels = { file: '文件', command: '命令', tunnel: '隧道' }
  const all = [
    { id: 'file', hidden: true, name: '目录' },
    { id: legacyId, name: 'Report', hidden: true }
  ]
  for (const invalid of ['  ', ' 文件 ', '目录', 'REPORT', 'Ｒｅｐｏｒｔ'])
    assert.ok(model.nameError(invalid, all, labels))
  assert.equal(model.nameError('Report', all, labels, legacyId), '')
  assert.equal(toolsetFilename('95', 'config'), 'fileterm-95tools-config.json')
  assert.equal(toolsetFilename(' 96 ', 'config'), 'fileterm-96-config.json')
  assert.equal(toolsetFilename('交接/检查?', 'notes'), 'fileterm-交接_检查_-notes.json')
})

test('selective import includes only selected project data, handles repeated copies and replacement memo impact', async () => {
  const current = { ...imports.fromConfig(original), memos: { [id]: memo } }
  const parsed = await imports.readToolFile({
    size: 100,
    text: async () =>
      '\uFEFF' +
      JSON.stringify({
        projects: [project(), project('second'), project('third')],
        paramValues: { report: { DATE: '周三' }, second: { DATE: '周二' }, third: { DATE: '周五' } },
        customCommands: { 'second::check': '日期 {DATE}', 'third::check': '{DATE}' }
      })
  })
  const selection = new Set(['report', 'second'])
  const result = imports.previewProjects(current, parsed.config, selection, 'skip')
  assert.equal(result.skipped, 1)
  assert.equal(result.next.config.projects.length, 2)
  assert.equal(result.next.config.paramValues.report.DATE, '周一')
  assert.equal(result.next.config.paramValues.second.DATE, '周二')
  assert.equal(result.next.config.paramValues.third, undefined)
  assert.equal(result.next.config.customCommands['third::check'], undefined)
  const copy = imports.previewProjects(result.next, parsed.config, selection, 'copy')
  assert.equal(copy.copies, 2)
  assert.equal(copy.next.config.paramValues['report-copy-1'].DATE, '周三')
  assert.equal(copy.next.config.customCommands['second-copy-1::check'], '日期 {DATE}')
  assert.equal(copy.next.memos[notes.memoId('report-copy-1', 'check')], undefined)
  assert.equal(imports.previewReplacement(current, parsed.config).lost, 0)
  assert.equal(imports.previewReplacement(current, parsed.config).values, 1)
  assert.equal(imports.previewReplacement(current, configModel.readExecutionConfig([project('other')])).lost, 1)
  assert.equal(current.config.projects.length, 1)
  assert.equal(current.memos[id], memo)
  await assert.rejects(imports.readToolFile({ size: 8388609 }), /8 MB/)
  await assert.rejects(imports.readToolFile({ size: 2, text: async () => '{}' }), /未找到项目/)
  await assert.rejects(imports.readToolFile({ size: 2, text: async () => '[' }), /JSON/)
  const input = await imports.readToolFile({
    size: 40,
    text: async () => JSON.stringify(notes.exportMemos(model.projectsOf(current), current.memos))
  })
  assert.equal(input.kind, 'notes')
})

test('the project editor preserves metadata and cleans only the removed project’s records', () => {
  const draft = drafts.cloneForEdit(original, original.projects[0])
  draft.name = '新名称'
  const saved = drafts.prepareDraft(draft, 'report', original, { [id]: memo })
  assert.equal(saved.config.projects[0].name, '新名称')
  assert.equal(saved.memos[id], memo)
  assert.equal(saved.config.paramValues.report.DATE, '周一')
  const copy = drafts.duplicateProject(saved.config, saved.project)
  assert.notEqual(copy.project.key, 'report')
  const remaining = drafts.removeProject(copy.config, saved.project, saved.memos)
  assert.equal(remaining.memos[id], undefined)
  assert.equal(remaining.config.projects.length, 1)
  assert.equal(remaining.config.projects[0].key, copy.project.key)
  assert.throws(() => drafts.prepareDraft({ ...draft, name: ' ' }, 'report', original, {}), /项目名称/)
})

test('rapid note edits coalesce pending snapshots and preserve the latest text in each toolset', async () => {
  const repo = new MemoryRepository()
  const lib = await mount(repo)
  const second = await lib.create(lib.snapshot().index, '96', imports.fromConfig(original))
  await Promise.all([lib.open(legacyId), lib.open(second)])
  const calls = []
  const write = repo.writeData.bind(repo)
  repo.writeData = async (key, data) => {
    calls.push([key, data.revision])
    await write(key, data)
  }
  const saves = []
  for (let n = 0; n < 80; n++) {
    const key = n % 2 === 0 ? legacyId : second
    const data = lib.book(key).data
    saves.push(lib.save(key, data, { ...data, memos: { [id]: { ...memo, text: '记录' + n } } }, true))
  }
  assert.equal(lib.book(legacyId).data.memos[id].text, '记录78')
  assert.equal(lib.book(second).data.memos[id].text, '记录79')
  assert.equal(lib.book(second).saving, true)
  const latest = await lib.open(second)
  await Promise.all(saves)
  assert.equal(latest, lib.book(second).data)
  assert.equal(lib.book(second).saving, false)
  assert.deepEqual(calls, [
    [legacyId, 2],
    [second, 2],
    [legacyId, 3],
    [second, 3]
  ])
  const restored = await mount(repo)
  assert.equal((await restored.open(legacyId)).memos[id].text, '记录78')
  assert.equal((await restored.open(second)).memos[id].text, '记录79')
})

test('a later transaction failure rolls back to the most recent commit, never to the start of the typing batch', async () => {
  const repo = new MemoryRepository()
  const lib = await mount(repo)
  const previous = await lib.open(legacyId)
  const write = repo.writeData.bind(repo)
  repo.writeData = async (key, data) => {
    if (data.revision === 3) throw Object.assign(new Error('quota'), { name: 'QuotaExceededError' })
    await write(key, data)
  }
  const first = lib.save(legacyId, previous, { ...previous, memos: { [id]: { ...memo, text: '提交成功' } } }, true)
  const draft = lib.book(legacyId).data
  const more = lib.save(legacyId, draft, { ...draft, memos: {} }, true)
  const result = await Promise.allSettled([first, more])
  assert.ok(result.every((r) => r.status === 'rejected'))
  assert.equal(lib.book(legacyId).data.memos[id].text, '提交成功')
  assert.equal(lib.book(legacyId).saving, false)
  assert.match(lib.book(legacyId).error, /空间不足/)
  assert.deepEqual(structuredClone(lib.book(legacyId).data), await repo.readData(legacyId))
})

test('a cross-window update during the first load is reread after the slow read finishes', async () => {
  const repo = new MemoryRepository()
  const lib = await mount(repo)
  const other = await mount(repo)
  const old = await other.open(legacyId)
  const read = repo.readData.bind(repo)
  let finish
  const wait = new Promise((resolve) => {
    finish = resolve
  })
  repo.readData = async (key) => {
    const snapshot = await read(key)
    repo.readData = read
    await wait
    return snapshot
  }
  const loading = lib.open(legacyId)
  await other.save(legacyId, old, { ...old, memos: {} })
  const refresh = lib.refresh(legacyId)
  finish()
  await Promise.all([refresh, loading])
  assert.equal(lib.book(legacyId).data.revision, 2)
  assert.equal(lib.book(legacyId).data.memos[id], undefined)
})

test('unrelated updates preserve a draft while edits of the same fields or a removed step are detected', () => {
  const base = imports.fromConfig(original)
  const draft = drafts.cloneForEdit(original, original.projects[0])
  draft.name = '修改后的清单'
  const other = imports.previewProjects(
    base,
    configModel.readExecutionConfig([project('next')]),
    new Set(['next']),
    'skip'
  ).next
  other.memos = { [id]: memo }
  assert.ok(drafts.canSaveDraft(base, other, 'report', draft))
  const saved = drafts.prepareDraft(draft, 'report', other.config, other.memos)
  assert.equal(saved.config.projects[1].key, 'next')
  assert.equal(saved.memos[id].text, memo.text)
  assert.ok(!drafts.canSaveDraft(base, other, 'report', { ...draft, steps: [] }))
  assert.ok(!drafts.canSaveDraft(base, { ...other, config: saved.config }, 'report', draft))
  assert.ok(!drafts.canSaveDraft(base, blankData(), 'report', draft))
  assert.ok(drafts.canSaveDraft(base, other, null, drafts.blankProject([])))
})

test('tool list retry recovers after a transient read failure with an existing snapshot', async () => {
  const repo = new MemoryRepository()
  const lib = await mount(repo)
  const read = repo.readIndex.bind(repo)
  repo.readIndex = async () => {
    throw new Error('读取中断')
  }
  await lib.refresh()
  assert.ok(lib.snapshot().index)
  assert.match(lib.snapshot().error, /读取中断/)
  repo.readIndex = read
  await lib.start()
  assert.equal(lib.snapshot().error, '')
})
