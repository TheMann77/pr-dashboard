import { useCallback, useEffect, useRef, useState } from 'react'
import { config } from '../config'
import { GitHubAuthError, RateLimitError } from '../github/client'
import { fetchDashboard, fetchViewer } from '../github/fetchDashboard'
import { workingWindowStart } from '../logic/dates'
import { buildDashboard, type Dashboard } from '../logic/dashboard'

interface State {
  data?: Dashboard
  error?: string
  loading: boolean
  updatedAt?: Date
  pausedUntil?: Date
}

export function useDashboard(token: string, onAuthError: () => void) {
  const [state, setState] = useState<State>({ loading: true })
  const me = useRef<string | null>(null)
  const inFlight = useRef(false)
  const pausedUntil = useRef(0)

  const refresh = useCallback(async () => {
    if (inFlight.current || Date.now() < pausedUntil.current) return
    inFlight.current = true
    setState((s) => ({ ...s, loading: true }))
    try {
      me.current ??= await fetchViewer(token)
      const now = new Date()
      const historyStart = workingWindowStart(now, config.ratioWindowWorkingDays + config.ratioHistoryWorkingDays)
      const raw = await fetchDashboard(token, me.current, historyStart, config)
      setState({ data: buildDashboard(raw, now, config), loading: false, updatedAt: now })
    } catch (e) {
      if (e instanceof GitHubAuthError) onAuthError()
      // Requests made while rate limited still fail, so wait for the reset rather than retrying every minute.
      const paused = e instanceof RateLimitError ? e.resetAt : undefined
      pausedUntil.current = paused?.getTime() ?? 0
      setState((s) => ({ ...s, loading: false, pausedUntil: paused, error: e instanceof Error ? e.message : String(e) }))
    } finally {
      inFlight.current = false
    }
  }, [token, onAuthError])

  useEffect(() => {
    let last = 0
    const run = (minGapMs: number) => {
      if (document.visibilityState !== 'visible' || Date.now() - last < minGapMs) return
      last = Date.now()
      refresh()
    }
    run(0)
    const id = setInterval(() => run(0), config.refreshMs)
    const onFocus = () => run(60_000)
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
