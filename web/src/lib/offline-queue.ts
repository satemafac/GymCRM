// Offline write-queue foundation (IndexedDB). Phase 0 ships the plumbing; Phase 2
// workout logging enqueues set-logs here and drains them on reconnect so a logged
// set is never lost. Dependency-free, browser-only.

const DB_NAME = 'up-offline'
const STORE = 'outbox'
const DB_VERSION = 1

export type QueuedWrite<T = unknown> = {
  id?: number
  kind: string // e.g. 'workout_log'
  payload: T
  createdAt: number
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'))
      return
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: 'id', autoIncrement: true })
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

function tx<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const t = db.transaction(STORE, mode)
        const req = run(t.objectStore(STORE))
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => reject(req.error)
      }),
  )
}

export function enqueue<T>(kind: string, payload: T): Promise<number> {
  const record: QueuedWrite<T> = { kind, payload, createdAt: Date.now() }
  return tx('readwrite', (s) => s.add(record) as IDBRequest<number>)
}

export function allQueued(): Promise<QueuedWrite[]> {
  return tx('readonly', (s) => s.getAll() as IDBRequest<QueuedWrite[]>)
}

export function removeQueued(id: number): Promise<void> {
  return tx('readwrite', (s) => s.delete(id) as unknown as IDBRequest<void>)
}

// Drain the outbox: send each queued write; keep failures for the next attempt.
export async function drain(send: (item: QueuedWrite) => Promise<void>): Promise<void> {
  const items = await allQueued()
  for (const item of items) {
    try {
      await send(item)
      if (item.id != null) await removeQueued(item.id)
    } catch {
      // Leave it queued; a later drain (on reconnect) retries.
    }
  }
}
