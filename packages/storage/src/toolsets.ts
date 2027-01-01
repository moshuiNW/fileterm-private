import type { ToolsetData, ToolsetId, ToolsetIndex } from '@fileterm/core'

export type ToolsetChange =
  { kind: 'add'; id: ToolsetId; data: ToolsetData } | { kind: 'delete'; id: ToolsetId; revision: number }

export interface ToolsetRepository {
  readIndex(): Promise<ToolsetIndex | undefined>
  readData(id: ToolsetId): Promise<ToolsetData | undefined>
  writeIndex(next: ToolsetIndex, change?: ToolsetChange): Promise<void>
  writeData(id: ToolsetId, next: ToolsetData): Promise<void>
}

export class ToolsetConflict extends Error {
  constructor() {
    super('工具集已在其他窗口更新，请检查最新内容后重试。')
  }
}

const INDEX = 'toolbar'
const BOOKS = 'toolsets'
const KEY = 'index'

/** Index and data share a transaction on creation/deletion. Reorders never rewrite project data. */
export class IndexedToolsetRepository implements ToolsetRepository {
  private opening?: Promise<IDBDatabase>

  private connect() {
    if (!this.opening) {
      this.opening = new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open('fileterm.toolsets', 1)
        request.onupgradeneeded = () => {
          request.result.createObjectStore(INDEX)
          request.result.createObjectStore(BOOKS)
        }
        request.onsuccess = () => {
          const db = request.result
          db.onversionchange = () => {
            db.close()
            this.opening = undefined
          }
          db.onclose = () => {
            this.opening = undefined
          }
          resolve(db)
        }
        request.onerror = () => reject(request.error)
      }).catch((error) => {
        this.opening = undefined
        throw error
      })
    }
    return this.opening
  }

  private async read<T>(store: string, key: string): Promise<T | undefined> {
    const db = await this.connect()
    return new Promise((resolve, reject) => {
      const request = db.transaction(store).objectStore(store).get(key)
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
  }

  readIndex() {
    return this.read<ToolsetIndex>(INDEX, KEY)
  }
  readData(id: ToolsetId) {
    return this.read<ToolsetData>(BOOKS, id)
  }

  private async commit(
    stores: string[],
    write: (
      tx: IDBTransaction,
      check: (store: string, key: string, revision: number, apply: () => void) => void
    ) => void
  ) {
    const db = await this.connect()
    return new Promise<void>((resolve, reject) => {
      const tx = db.transaction(stores, 'readwrite')
      let failure: unknown
      tx.oncomplete = () => resolve()
      tx.onabort = () => reject(failure ?? tx.error ?? new Error('保存失败'))
      const guard = (apply: () => void) => {
        try {
          apply()
        } catch (reason) {
          failure = reason
          tx.abort()
        }
      }
      guard(() =>
        write(tx, (store, key, expected, apply) => {
          const request = tx.objectStore(store).get(key)
          request.onsuccess = () =>
            guard(() => {
              if ((request.result?.revision ?? 0) !== expected) throw new ToolsetConflict()
              apply()
            })
        })
      )
    })
  }

  writeIndex(next: ToolsetIndex, change?: ToolsetChange) {
    return this.commit(change ? [INDEX, BOOKS] : [INDEX], (tx, check) => {
      check(INDEX, KEY, next.revision - 1, () => {
        tx.objectStore(INDEX).put(next, KEY)
        if (change?.kind === 'add') tx.objectStore(BOOKS).add(change.data, change.id)
        if (change?.kind === 'delete') {
          check(BOOKS, change.id, change.revision, () => tx.objectStore(BOOKS).delete(change.id))
        }
      })
    })
  }

  writeData(id: ToolsetId, next: ToolsetData) {
    return this.commit([BOOKS], (tx, check) => {
      check(BOOKS, id, next.revision - 1, () => {
        if (next.revision < 2) throw new ToolsetConflict()
        tx.objectStore(BOOKS).put(next, id)
      })
    })
  }
}
