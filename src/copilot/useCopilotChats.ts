import { useCallback, useEffect, useState } from 'react'
import type { CopilotChat } from './chats'
import {
  folderPermission,
  folderPickerSupported,
  loadFolder,
  pickFolder,
  readChats,
  requestFolderPermission,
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
}

/** Polls the chosen .copilot folder (read-only) for chats while enabled. */
export function useCopilotChats(enabled: boolean): CopilotChatsState {
  const supported = folderPickerSupported()
  const [dir, setDir] = useState<ReadableDirectory | null>(null)
  const [permission, setPermission] = useState<PermissionState | null>(null)
  const [chats, setChats] = useState<CopilotChat[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!supported) return
    let cancelled = false
    loadFolder().then(async (d) => {
      if (cancelled || !d) return
      setDir(d)
      setPermission(await folderPermission(d).catch(() => 'prompt' as const))
    })
    return () => {
      cancelled = true
    }
  }, [supported])

  useEffect(() => {
    if (!enabled || !dir || permission !== 'granted') return
    let cancelled = false
    const poll = () =>
      readChats(dir)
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
  }, [enabled, dir, permission])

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
    setPermission(await requestFolderPermission(dir).catch(() => 'denied' as const))
  }, [dir, choose])

  return {
    supported,
    folderName: dir?.name ?? null,
    needsConnect: enabled && supported && (!dir || permission !== 'granted'),
    chats: enabled ? chats : null,
    error: enabled ? error : null,
    choose,
    connect,
  }
}
