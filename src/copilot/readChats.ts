import type { Database, SqlJsStatic } from 'sql.js'
import { awaitingInput, runningFromLog, type CopilotChat } from './chats'
import { applyWal } from './wal'

// File System Access API pieces that TypeScript's DOM types don't include yet. Only read access is ever requested.
type ReadMode = { mode: 'read' }
interface ReadableDirectory extends FileSystemDirectoryHandle {
  queryPermission(opts: ReadMode): Promise<PermissionState>
  requestPermission(opts: ReadMode): Promise<PermissionState>
}
declare global {
  interface Window {
    showDirectoryPicker?: (opts: ReadMode & { id?: string }) => Promise<FileSystemDirectoryHandle>
  }
}

export const folderPickerSupported = () => typeof window !== 'undefined' && typeof window.showDirectoryPicker === 'function'

const DB_NAME = 'pr-dashboard'
const STORE = 'handles'
const KEY = 'copilotFolder'

function idb<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest): Promise<T> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(DB_NAME, 1)
    open.onupgradeneeded = () => open.result.createObjectStore(STORE)
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const tx = open.result.transaction(STORE, mode)
      const req = run(tx.objectStore(STORE))
      req.onsuccess = () => resolve(req.result as T)
      req.onerror = () => reject(req.error)
      tx.oncomplete = () => open.result.close()
    }
  })
}

export const loadFolder = () => idb<ReadableDirectory | undefined>('readonly', (s) => s.get(KEY)).catch(() => undefined)

/** Asks for the .copilot folder, read-only. Must be called from a click. */
export async function pickFolder(): Promise<ReadableDirectory> {
  const dir = (await window.showDirectoryPicker!({ mode: 'read', id: 'copilot' })) as ReadableDirectory
  await dir.getFileHandle('data.db').catch(() => {
    throw new Error('That folder has no data.db. Choose the .copilot folder in your user folder.')
  })
  await idb('readwrite', (s) => s.put(dir, KEY))
  return dir
}

export const folderPermission = (dir: ReadableDirectory) => dir.queryPermission({ mode: 'read' })
export const requestFolderPermission = (dir: ReadableDirectory) => dir.requestPermission({ mode: 'read' })
export type { ReadableDirectory }

let sqlJs: Promise<SqlJsStatic> | null = null
function loadSqlJs(): Promise<SqlJsStatic> {
  sqlJs ??= Promise.all([import('sql.js'), import('sql.js/dist/sql-wasm.wasm?url')]).then(([m, wasm]) =>
    m.default({ locateFile: () => wasm.default }),
  )
  return sqlJs
}

async function readFile(dir: FileSystemDirectoryHandle, name: string): Promise<Uint8Array | null> {
  // The app writes while we read, which can make a read fail; a retry gets a fresh snapshot.
  for (let attempt = 0; ; attempt++) {
    try {
      const file = await (await dir.getFileHandle(name)).getFile()
      return new Uint8Array(await file.arrayBuffer())
    } catch (e) {
      if ((e as DOMException).name === 'NotFoundError') return null
      if (attempt >= 3) throw e
      await new Promise((r) => setTimeout(r, 150))
    }
  }
}

const EVENTS_TAIL_BYTES = 1_000_000

async function readTail(dir: FileSystemDirectoryHandle, path: string[]): Promise<string> {
  try {
    let d = dir
    for (const p of path.slice(0, -1)) d = await d.getDirectoryHandle(p)
    const file = await (await d.getFileHandle(path[path.length - 1])).getFile()
    const text = await file.slice(Math.max(0, file.size - EVENTS_TAIL_BYTES)).text()
    return file.size > EVENTS_TAIL_BYTES ? text.slice(text.indexOf('\n') + 1) : text
  } catch {
    return ''
  }
}

const QUERY = `
  SELECT s.id, COALESCE(NULLIF(w.name, ''), s.title, '') AS name, p.github_owner || '/' || p.github_repo AS repo,
         w.branch, COALESCE(w.last_diff_base_ref, w.provisional_base_ref, '') AS base_branch, p.default_branch, w.created_at, w.created_pr_number IS NOT NULL AS has_pr, s.is_running
  FROM workspaces w
  JOIN sessions s ON s.id = w.session_id
  JOIN projects p ON p.id = w.project_id
  WHERE w.archived_at IS NULL AND s.archived_at IS NULL AND p.github_repo IS NOT NULL`

/** Reads the non-archived repository chats from a read-only snapshot of the Copilot app's database. */
export async function readChats(dir: FileSystemDirectoryHandle): Promise<CopilotChat[]> {
  const [SQL, db, wal] = await Promise.all([loadSqlJs(), readFile(dir, 'data.db'), readFile(dir, 'data.db-wal')])
  if (!db) throw new Error('data.db not found in the chosen folder.')
  let conn: Database | null = null
  let rows: unknown[][]
  try {
    conn = new SQL.Database(applyWal(db, wal))
    rows = conn.exec(QUERY)[0]?.values ?? []
  } finally {
    conn?.close()
  }
  const chats = rows.map(
    ([sessionId, name, repo, branch, baseBranch, defaultBranch, createdAt, hasPr, running]): CopilotChat => ({
      sessionId: String(sessionId),
      name: String(name),
      repo: String(repo),
      branch: String(branch),
      baseBranch: String(baseBranch ?? ''),
      defaultBranch: String(defaultBranch ?? 'main'),
      createdAt: String(createdAt),
      hasPr: !!hasPr,
      running: !!running,
      needsInput: false,
    }),
  )
  const candidates = chats.filter((c) => !c.hasPr && !['main', 'master', c.defaultBranch].includes(c.branch))
  await Promise.all(
    candidates.map(async (c) => {
      const log = await readTail(dir, ['session-state', c.sessionId, 'events.jsonl'])
      c.needsInput = awaitingInput(log)
      c.running ||= runningFromLog(log)
    }),
  )
  return chats
}
