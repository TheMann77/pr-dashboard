import { useCallback, useEffect, useMemo, useState } from 'react'
import type { CopilotChat } from './chats'
import {
  folderPermission,
  folderPickerSupported,
  loadFolder,
  loadGitFolders,
  pickFolder,
  pickGitFolder,
  readChats,
  requestFolderPermission,
  saveGitFolders,
  type ReadableDirectory,
} from './readChats'

const POLL_MS = 30_000

export interface CopilotChatsState {
  supported: boolean
  folderName: string | null
  // Chrome forgets folder permission between visits, so it has to be granted again with a click.
  needsConnect: boolean
  chats: CopilotChat[] | null
  error: string | null
  choose: () => Promise<void>
  connect: () => Promise<void>
  // Optional folders holding the repos, to tell exactly when a chat's branch has unpushed commits.
  gitFolders: string[]
  addGitFolder: () => Promise<void>
  removeGitFolder: (index: number) => void
  // Read the chats again now (and restart the poll timer).
  refresh: () => void
}

/** Polls the chosen .copilot folder (read-only) for chats while enabled. */
export function useCopilotChats(enabled: boolean): CopilotChatsState {
  const supported = folderPickerSupported()
  const [dir, setDir] = useState<ReadableDirectory | null>(null)
  const [permission, setPermission] = useState<PermissionState | null>(null)
  const [chats, setChats] = useState<CopilotChat[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [refreshes, setRefreshes] = useState(0)
  const [gitDirs, setGitDirs] = useState<{ dir: ReadableDirectory; permission: PermissionState }[]>([])
  const gitGranted = useMemo(() => gitDirs.filter((g) => g.permission === 'granted').map((g) => g.dir), [gitDirs])

  useEffect(() => {
    if (!supported) return
    let cancelled = false
    loadFolder().then(async (d) => {
      if (cancelled || !d) return
      setDir(d)
      setPermission(await folderPermission(d).catch(() => 'prompt' as const))
    })
    loadGitFolders().then(async (dirs) => {
      const withPermission = await Promise.all(dirs.map(async (d) => ({ dir: d, permission: await folderPermission(d).catch(() => 'prompt' as const) })))
      if (!cancelled) setGitDirs(withPermission)
    })
    return () => {
      cancelled = true
    }
  }, [supported])

  useEffect(() => {
    if (!enabled || !dir || permission !== 'granted') return
    let cancelled = false
    const poll = () =>
      readChats(dir, gitGranted)
        .then((c) => {
          if (cancelled) return
          setChats(c)
          setError(null)
        })
        .catch(async (e: Error) => {
          if (cancelled) return
          const p = await folderPermission(dir).catch(() => 'prompt' as const)
          if (p !== 'granted') setPermission(p)
          else setError(`Couldn’t read Copilot chats: ${e.message}`)
        })
    poll()
    const id = setInterval(poll, POLL_MS)
    return () => {
      cancelled = true
      clearInterval(id)
    }
  }, [enabled, dir, permission, gitGranted, refreshes])

  const refresh = useCallback(() => setRefreshes((n) => n + 1), [])

  const choose = useCallback(async () => {
    try {
      const d = await pickFolder()
      setChats(null)
      setError(null)
      setDir(d)
      setPermission('granted')
    } catch (e) {
      if ((e as DOMException).name !== 'AbortError') setError((e as Error).message)
    }
  }, [])

  const connect = useCallback(async () => {
    if (!dir) return choose()
    if (permission !== 'granted') setPermission(await requestFolderPermission(dir).catch(() => 'denied' as const))
    // Each folder asks separately; any the browser won't ask about from this click are asked on the next one.
    const next = [...gitDirs]
    for (const [i, g] of next.entries()) {
      if (g.permission !== 'granted') next[i] = { ...g, permission: await requestFolderPermission(g.dir).catch(() => 'prompt' as const) }
    }
    setGitDirs(next)
  }, [dir, permission, gitDirs, choose])

  const addGitFolder = useCallback(async () => {
    try {
      const d = await pickGitFolder()
      const next = [...gitDirs.filter((g) => g.dir.name !== d.name), { dir: d, permission: 'granted' as const }]
      await saveGitFolders(next.map((g) => g.dir))
      setGitDirs(next)
    } catch (e) {
      if ((e as DOMException).name !== 'AbortError') setError((e as Error).message)
    }
  }, [gitDirs])

  const removeGitFolder = useCallback(
    (index: number) => {
      const next = gitDirs.filter((_, i) => i !== index)
      saveGitFolders(next.map((g) => g.dir))
      setGitDirs(next)
    },
    [gitDirs],
  )

  return {
    supported,
    folderName: dir?.name ?? null,
    needsConnect: enabled && supported && (!dir || permission !== 'granted' || gitGranted.length < gitDirs.length),
    chats: enabled ? chats : null,
    error: enabled ? error : null,
    choose,
    connect,
    gitFolders: gitDirs.map((g) => g.dir.name),
    addGitFolder,
    removeGitFolder,
    refresh,
  }
}
