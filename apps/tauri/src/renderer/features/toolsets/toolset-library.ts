import type { BottomTool, ToolsetData, ToolsetId, ToolsetIndex } from '@fileterm/core'
import { ToolsetConflict, type ToolsetChange, type ToolsetRepository } from '@fileterm/storage'
import { legacyId, migrate95, isToolset } from './toolset-model'

type LibraryState = { index?: ToolsetIndex; error: string }
type BookState = { data?: ToolsetData; error: string; saving: boolean }
type SaveBatch = { live: boolean; queued?: ToolsetData; done: Promise<ToolsetData> }
const emptyBook: BookState = { error: '', saving: false }
const changed = '目标工具集已发生变化，请检查最新内容后重试。'

export function messageOf(error: unknown) {
  if (error instanceof ToolsetConflict) return error.message
  if (error instanceof Error && error.name === 'QuotaExceededError')
    return '本机存储空间不足，本次更改未保存。请释放空间后重试。'
  return error instanceof Error && error.name === 'Error' ? error.message : '无法保存工具集，请检查本机存储后重试。'
}

/** One library per renderer. A book is fetched on demand and never identified by its display name. */
export class ToolsetLibrary {
  private state: LibraryState = { error: '' }
  private loading?: Promise<void>
  private records = new Map<ToolsetId, BookState>()
  private reads = new Map<ToolsetId, Promise<ToolsetData>>()
  private writes = new Map<ToolsetId, SaveBatch>()
  private listeners = new Set<() => void>()
  private repository: ToolsetRepository
  private legacy: () => Pick<Storage, 'getItem'>
  private notifyOthers: (id?: ToolsetId) => void

  constructor(
    repository: ToolsetRepository,
    legacy: () => Pick<Storage, 'getItem'>,
    notifyOthers: (id?: ToolsetId) => void = () => {}
  ) {
    this.repository = repository
    this.legacy = legacy
    this.notifyOthers = notifyOthers
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }
  snapshot = () => this.state
  book = (id: ToolsetId) => this.records.get(id) ?? emptyBook
  private publish() {
    this.listeners.forEach((listener) => listener())
  }
  private setBook(id: ToolsetId, record: BookState) {
    this.records.set(id, record)
    this.publish()
  }
  private apply(index: ToolsetIndex) {
    if (this.state.index && this.state.index.revision > index.revision) return
    this.state = { index, error: '' }
    const ids = new Set(index.tools.map((t) => t.id))
    for (const id of this.records.keys()) if (!ids.has(id)) this.records.delete(id)
    this.publish()
  }
  async start() {
    if (this.state.index && !this.state.error) return
    if (!this.loading)
      this.loading = this.loadIndex().finally(() => {
        this.loading = undefined
      })
    await this.loading
  }
  private async loadIndex() {
    try {
      let index = await this.repository.readIndex()
      if (!index) {
        const initial = migrate95(this.legacy())
        try {
          await this.repository.writeIndex(initial.index, { kind: 'add', id: legacyId, data: initial.data })
          index = initial.index
        } catch (error) {
          if (!(error instanceof ToolsetConflict)) throw error
          index = await this.repository.readIndex()
        }
      }
      if (!index?.imported95 || !Array.isArray(index.tools)) throw new Error('本机工具集列表损坏。')
      this.apply(index)
    } catch (error) {
      this.state = { ...this.state, error: '工具集加载失败。' + messageOf(error) }
      this.publish()
    }
  }
  async refresh(id?: ToolsetId) {
    if (!id) return this.loadIndex()
    if (!this.records.has(id) && !this.reads.has(id)) return
    try {
      await this.reads.get(id)
      await this.writes.get(id)?.done
      const data = await this.repository.readData(id)
      const current = this.book(id)
      if (!data) {
        await this.loadIndex()
        return
      }
      if (!current.saving && data.revision > (current.data?.revision ?? 0) && this.includes(id)) {
        this.setBook(id, { data, saving: false, error: '' })
      }
    } catch {
      if (this.includes(id) && !this.book(id).error)
        this.setBook(id, { ...this.book(id), error: '无法刷新工具集，请重试。' })
    }
  }
  private includes(id: ToolsetId) {
    return this.state.index?.tools.some((item) => item.id === id)
  }
  private async commitIndex(
    expected: ToolsetIndex,
    tools: BottomTool[],
    change?: ToolsetChange,
    warning = expected.migrationWarning
  ) {
    if (this.state.index !== expected) throw new Error(changed)
    const next = { ...expected, tools, revision: expected.revision + 1, migrationWarning: warning }
    try {
      await this.repository.writeIndex(next, change)
    } catch (error) {
      if (error instanceof ToolsetConflict) await this.refresh()
      throw error
    }
    this.apply(next)
    this.notifyOthers()
  }
  async changeTools(expected: ToolsetIndex, tools: BottomTool[]) {
    if (tools === expected.tools) return
    if (
      tools.length !== expected.tools.length ||
      new Set(tools.map((t) => t.id)).size !== tools.length ||
      !expected.tools.every((t) => tools.some((next) => next.id === t.id))
    )
      throw new Error(changed)
    await this.commitIndex(expected, tools)
  }
  async dismissWarning(expected: ToolsetIndex) {
    await this.commitIndex(expected, expected.tools, undefined, '')
  }
  async create(expected: ToolsetIndex, name: string, data: ToolsetData) {
    // Plain HTTP web workspaces may not expose randomUUID.
    const suffix = crypto.randomUUID?.() ?? crypto.getRandomValues(new Uint32Array(4)).join('-')
    const id: ToolsetId = `toolset:${suffix}`
    await this.commitIndex(expected, [...expected.tools, { id, name: name.trim(), hidden: false }], {
      kind: 'add',
      id,
      data: { ...data, revision: 1 }
    })
    return id
  }
  async remove(expected: ToolsetIndex, id: ToolsetId, previous: ToolsetData) {
    if (!isToolset(id) || !this.includes(id) || this.book(id).data !== previous || this.book(id).saving)
      throw new Error(changed)
    try {
      await this.commitIndex(
        expected,
        expected.tools.filter((t) => t.id !== id),
        { kind: 'delete', id, revision: previous.revision },
        id === legacyId ? '' : expected.migrationWarning
      )
    } catch (error) {
      if (error instanceof ToolsetConflict) await this.refresh(id)
      throw error
    }
  }
  async open(id: ToolsetId) {
    if (!this.includes(id)) throw new Error(changed)
    const pending = this.writes.get(id)
    if (pending) return pending.done
    const cached = this.book(id).data
    if (cached) return cached
    const current = this.reads.get(id)
    if (current) return current
    const read = this.repository
      .readData(id)
      .then((data) => {
        if (!this.includes(id)) throw new Error(changed)
        if (!data) throw new Error('未找到工具集数据，内容未更改。')
        this.setBook(id, { data, error: '', saving: false })
        return data
      })
      .catch((error) => {
        if (this.includes(id)) this.setBook(id, { ...emptyBook, error: '无法读取工具集，请重试。' })
        throw error
      })
      .finally(() => {
        this.reads.delete(id)
      })
    this.reads.set(id, read)
    return read
  }

  /** Keep the in-flight transaction and only the latest pending snapshot for rapid edits. */
  async save(id: ToolsetId, previous: ToolsetData, value: ToolsetData, live = false): Promise<ToolsetData> {
    if (!this.includes(id) || this.book(id).data !== previous) throw new Error(changed)
    const pending = this.writes.get(id)
    if (pending) {
      if (!live || !pending.live) throw new Error('正在保存工具集，请稍后重试。')
      const next = { ...value, revision: pending.queued?.revision ?? previous.revision + 1 }
      pending.queued = next
      this.setBook(id, { data: next, error: '', saving: true })
      return pending.done
    }

    const next = { ...value, revision: previous.revision + 1 }
    const batch: SaveBatch = {
      live,
      done: Promise.resolve().then(() => this.flush(id, previous, next, batch))
    }
    this.writes.set(id, batch)
    this.setBook(id, { data: live ? next : previous, error: '', saving: true })
    return batch.done
  }

  private async flush(id: ToolsetId, previous: ToolsetData, first: ToolsetData, batch: SaveBatch) {
    let committed = previous
    let next: ToolsetData | undefined = first
    try {
      while (next) {
        if (!this.includes(id)) throw new Error(changed)
        await this.repository.writeData(id, next)
        committed = next
        next = batch.queued
        batch.queued = undefined
      }
    } catch (error) {
      this.writes.delete(id)
      if (this.includes(id)) {
        this.setBook(id, { data: committed, error: messageOf(error), saving: false })
        if (error instanceof ToolsetConflict) void this.refresh(id)
      }
      if (committed !== previous) this.notifyOthers(id)
      throw error
    }
    this.writes.delete(id)
    if (this.includes(id)) this.setBook(id, { data: committed, error: '', saving: false })
    this.notifyOthers(id)
    return committed
  }
}
