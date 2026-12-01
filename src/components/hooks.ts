import { useCallback, useEffect, useRef, useState } from 'react'
import { config } from '../config'
import { GitHubAuthError } from '../github/client'
import { fetchDashboard, fetchViewer } from '../github/fetchDashboard'
import { workingWindowStart } from '../logic/dates'
import { buildDashboard, type Dashboard } from '../logic/dashboard'

interface State {
  data?: Dashboard
  error?: string
  loading: boolean
  updatedAt?: Date
}

export function useDashboard(token: string, onAuthError: () => void) {
  const [state, setState] = useState<State>({ loading: true })
  const me = useRef<string | null>(null)
  const inFlight = useRef(false)

  const refresh = useCallback(async () => {
    if (inFlight.current) return
    inFlight.current = true
    setState((s) => ({ ...s, loading: true }))
    try {
      me.current ??= await fetchViewer(token)
      const now = new Date()
      const raw = await fetchDashboard(token, me.current, workingWindowStart(now, config.ratioWindowWorkingDays), config)
      setState({ data: buildDashboard(raw, now, config), loading: false, updatedAt: now })
    } catch (e) {
      if (e instanceof GitHubAuthError) onAuthError()
      setState((s) => ({ ...s, loading: false, error: e instanceof Error ? e.message : String(e) }))
    } finally {
      inFlight.current = false
    }
  }, [token, onAuthError])

  useEffect(() => {
    refresh()
    const id = setInterval(refresh, config.refreshMs)
    const onFocus = () => {
      if (document.visibilityState === 'visible') refresh()
    }
    document.addEventListener('visibilitychange', onFocus)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', onFocus)
    }
  }, [refresh])

  return { ...state, refresh }
}

export function useNow(intervalMs = 30_000): Date {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), intervalMs)
    return () => clearInterval(id)
  }, [intervalMs])
  return now
}
