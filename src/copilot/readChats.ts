import type { Database, SqlJsStatic } from 'sql.js'
import { awaitingInput, runningFromLog, unpushedFromLog, type CopilotChat } from './chats'
import { gitUnpushed } from './git'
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

const GIT_KEY = 'gitFolders'
export const loadGitFolders = () => idb<ReadableDirectory[] | undefined>('readonly', (s) => s.get(GIT_KEY)).then((d) => d ?? [], () => [])
export const saveGitFolders = (dirs: ReadableDirectory[]) => idb('readwrite', (s) => s.put(dirs, GIT_KEY))

/** Asks for a folder holding repos (or a repo), read-only. Must be called from a click. */
export const pickGitFolder = async () => (await window.showDirectoryPicker!({ mode: 'read', id: 'git' })) as ReadableDirectory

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

type LogFlags = Pick<CopilotChat, 'needsInput' | 'running' | 'unpushed'>
// What each session's event log said, by session, so a log is only read again once it changes.
const logCache = new Map<string, { size: number; modified: number; flags: LogFlags }>()

async function readLogFlags(dir: FileSystemDirectoryHandle, sessionId: string): Promise<LogFlags> {
  try {
    const events = await (await dir.getDirectoryHandle('session-state')).getDirectoryHandle(sessionId)
    const file = await (await events.getFileHandle('events.jsonl')).getFile()
    const cached = logCache.get(sessionId)
    if (cached && cached.size === file.size && cached.modified === file.lastModified) return cached.flags
    const tail = await file.slice(Math.max(0, file.size - EVENTS_TAIL_BYTES)).text()
    const log = file.size > EVENTS_TAIL_BYTES ? tail.slice(tail.indexOf('\n') + 1) : tail
    const flags = { needsInput: awaitingInput(log), running: runningFromLog(log), unpushed: unpushedFromLog(log) }
    logCache.set(sessionId, { size: file.size, modified: file.lastModified, flags })
    return flags
  } catch {
    return { needsInput: false, running: false, unpushed: false }
  }
}

const QUERY = `
  SELECT s.id, COALESCE(NULLIF(w.name, ''), s.title, '') AS name, p.github_owner || '/' || p.github_repo AS repo,
         w.branch, COALESCE(w.last_diff_base_ref, w.provisional_base_ref, '') AS base_branch, p.default_branch, w.created_at, w.created_pr_number IS NOT NULL AS has_pr, s.is_running,
         CASE WHEN w.created_pr_state = 'open' THEN w.created_pr_number END AS open_pr, cc.stats_json, b.repo_path
  FROM workspaces w
  JOIN sessions s ON s.id = w.session_id
  JOIN projects p ON p.id = w.project_id
  LEFT JOIN workspace_changes_counts cc ON cc.workspace_id = w.id
  LEFT JOIN workspace_checkout_bindings b ON b.workspace_id = w.id
  WHERE w.archived_at IS NULL AND s.archived_at IS NULL AND p.github_repo IS NOT NULL`

const hasUncommitted = (stats: unknown) => {
  try {
    return !!JSON.parse(String(stats)).hasUncommitted
  } catch {
    return false
  }
}

/**
 * Reads the non-archived repository chats from a read-only snapshot of the Copilot app's database, plus their event
 * logs. gitRoots are optional folders holding the repos, to check for unpushed commits exactly rather than from the log.
 */
export async function readChats(dir: FileSystemDirectoryHandle, gitRoots: FileSystemDirectoryHandle[] = []): Promise<CopilotChat[]> {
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
    ([sessionId, name, repo, branch, baseBranch, defaultBranch, createdAt, hasPr, running, openPr, stats, repoPath]): CopilotChat => ({
      sessionId: String(sessionId),
      name: String(name),
      repo: String(repo),
      branch: String(branch),
      baseBranch: String(baseBranch ?? ''),
      defaultBranch: String(defaultBranch ?? 'main'),
      createdAt: String(createdAt),
      hasPr: !!hasPr,
      openPrNumber: openPr == null ? null : Number(openPr),
      running: !!running,
      needsInput: false,
      uncommitted: hasUncommitted(stats),
      unpushed: false,
      repoPath: String(repoPath ?? ''),
    }),
  )
  // Chats without a PR yet, or with one that's still open. Chats on the default branch (e.g. reviews run from the main
  // checkout) can show on a PR for their ticket, but its unpushed changes aren't theirs.
  const isDefault = (c: CopilotChat) => ['main', 'master', c.defaultBranch].includes(c.branch)
  const candidates = chats.filter((c) => !c.hasPr || c.openPrNumber !== null)
  await Promise.all(
    candidates.map(async (c) => {
      const [flags, unpushed] = await Promise.all([
        readLogFlags(dir, c.sessionId),
        isDefault(c) ? false : gitUnpushed(gitRoots, c.repoPath, c.branch),
      ])
      c.needsInput = flags.needsInput
      c.running ||= flags.running
      c.unpushed = unpushed ?? flags.unpushed
    }),
  )
  return chats
}
