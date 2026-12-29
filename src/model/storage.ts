import { type State } from './types'
import { decodeState, encodeState } from './backup'

// Операций бывают тысячи — в localStorage им тесно, поэтому IndexedDB
const open = () => new Promise<IDBDatabase>((resolve, reject) => {
  const r = indexedDB.open('imoney', 1)
  r.onupgradeneeded = () => r.result.createObjectStore('files')
  r.onsuccess = () => resolve(r.result)
  r.onerror = () => reject(r.error)
})
let db: Promise<IDBDatabase> | undefined
async function run<T>(mode: IDBTransactionMode, action: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  db ??= open().then(d => {
    // iPhone может закрыть базу, пока приложение свёрнуто, — тогда откроем заново
    d.onclose = () => { db = undefined }
    d.onversionchange = () => { d.close(); db = undefined }
    return d
  })
  db.catch(() => { db = undefined })
  const make = (d: IDBDatabase) => new Promise<T>((resolve, reject) => {
    const tx = d.transaction('files', mode), request = action(tx.objectStore('files'))
    tx.oncomplete = () => resolve(request.result)
    tx.onerror = tx.onabort = () => reject(tx.error ?? request.error)
  })
  try { return await make(await db) } catch (e) {
    if (!(e instanceof DOMException && e.name === 'InvalidStateError')) throw e
    db = open()
    return make(await db)
  }
}

export async function loadState(): Promise<State | undefined> {
  const saved = await run('readonly', s => s.get('state'))
  if (saved === undefined) return undefined
  try { return decodeState(saved) } catch (e) {
    // Не читается — откладываем копию, чтобы следующее сохранение не стёрло данные насовсем
    await run('readwrite', s => s.put(saved, `broken-${Date.now()}`))
    throw e
  }
}
export const saveState = (state: State) => run('readwrite', s => s.put(encodeState(state), 'state'))

/** Мелкие настройки. У сайтов на одном адресе память общая, поэтому свой префикс */
export const settings = {
  frozen: false,
  get(key: string): string | undefined { try { return localStorage.getItem('imoney.' + key) ?? undefined } catch { return undefined } },
  set(key: string, value: string | undefined) {
    if (this.frozen) return
    try { if (value === undefined) localStorage.removeItem('imoney.' + key); else localStorage.setItem('imoney.' + key, value) } catch { /* приватный режим */ }
  },
}
