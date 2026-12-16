import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { DashboardConfig } from '../config'
import { GitHubAuthError, RateLimitError, SsoError } from '../github/client'
import { fetchDashboard, fetchViewer, resetDetailCache } from '../github/fetchDashboard'
import { workingWindowStart } from '../logic/dates'
import { buildDashboard } from '../logic/dashboard'
import type { RawDashboard } from '../types'

interface State {
  raw?: RawDashboard
  error?: string
  loading: boolean
  updatedAt?: Date
  pausedUntil?: Date
  // Set when the last refresh failed because the token isn't authorised for an org's SSO.
  sso?: { url: string | null }
}

export function useDashboard(token: string, onAuthError: () => void, cfg: DashboardConfig) {
  const [state, setState] = useState<State>({ loading: true })
  const me = useRef<string | null>(null)
  const meToken = useRef<string | null>(null)
  const inFlight = useRef(false)
  const queued = useRef(false)
  const resetPending = useRef(false)
  const pausedUntil = useRef(0)
  const cfgRef = useRef(cfg)

  const refresh = useCallback(async () => {
    if (Date.now() < pausedUntil.current) return
    if (inFlight.current) {
      queued.current = true
      return
    }
    inFlight.current = true
    setState((s) => ({ ...s, loading: true }))
    try {
      // Reset only between fetches, so an in-flight fetch can't write old details back afterwards.
      if (resetPending.current) {
        resetPending.current = false
        resetDetailCache()
      }
      // A new token may belong to someone else, so look the viewer up again and drop details fetched with the old one.
      if (!me.current || meToken.current !== token) {
        if (meToken.current !== null && meToken.current !== token) resetDetailCache()
        me.current = await fetchViewer(token)
        meToken.current = token
      }
      const now = new Date()
      const c = cfgRef.current
      const historyStart = workingWindowStart(now, c.ratioWindowWorkingDays + c.ratioHistoryWorkingDays)
      const raw = await fetchDashboard(token, me.current!, historyStart, c)
      setState({ raw, loading: false, updatedAt: now })
    } catch (e) {
      if (e instanceof GitHubAuthError) onAuthError()
      // Requests made while rate limited still fail, so wait for the reset rather than retrying every minute.
      const paused = e instanceof RateLimitError ? e.resetAt : undefined
      pausedUntil.current = paused?.getTime() ?? 0
      const sso = e instanceof SsoError ? { url: e.url } : undefined
      setState((s) => ({ ...s, loading: false, pausedUntil: paused, sso, error: e instanceof Error ? e.message : String(e) }))
    } finally {
      inFlight.current = false
      if (queued.current) {
        queued.current = false
        refresh()
      }
    }
  }, [token, onAuthError])

  // Ignored users are filtered out while fetching (and in cached details), so changing them needs fresh details.
  // A longer ratio window needs PRs from further back, and other repos need fetching. Other settings only affect how fetched data is presented.
  const ignoredKey = cfg.ignoredUsers.join(',')
  const lastIgnoredKey = useRef(ignoredKey)
  const lastWindow = useRef(cfg.ratioWindowWorkingDays)
  const reposKey = cfg.repos.join(',')
  const lastRepos = useRef(reposKey)
  useEffect(() => {
    cfgRef.current = cfg
    const ignoredChanged = ignoredKey !== lastIgnoredKey.current
    const windowChanged = cfg.ratioWindowWorkingDays !== lastWindow.current
    const reposChanged = reposKey !== lastRepos.current
    if (!ignoredChanged && !windowChanged && !reposChanged) return
    lastIgnoredKey.current = ignoredKey
    lastWindow.current = cfg.ratioWindowWorkingDays
    lastRepos.current = reposKey
    if (ignoredChanged) resetPending.current = true
    refresh()
  }, [cfg, ignoredKey, reposKey, refresh])

  useEffect(() => {
    let last = 0
    const run = (minGapMs: number) => {
      if (document.visibilityState !== 'visible' || Date.now() - last < minGapMs) return
      last = Date.now()
      refresh()
    }
    run(0)
    const id = setInterval(() => run(0), cfgRef.current.refreshMs)
    const onFocus = () => run(60_000)
    document.addEventListener('visibilitychange', onFocus)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', onFocus)
    }
  }, [refresh])

  const { raw, updatedAt } = state
  const data = useMemo(() => (raw && updatedAt ? buildDashboard(raw, updatedAt, cfg) : undefined), [raw, updatedAt, cfg])
  return { ...state, data, refresh }
}

/** Width of an element, tracked as it resizes (0 until it's mounted). */
export function useWidth<T extends HTMLElement>(): [(el: T | null) => void, number] {
  const [width, setWidth] = useState(0)
  const observer = useRef<ResizeObserver | null>(null)
  const ref = useCallback((el: T | null) => {
    observer.current?.disconnect()
    if (!el) return
    observer.current = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width))
    observer.current.observe(el)
  }, [])
  return [ref, width]
}

export function useNow(intervalMs = 30_000): Date {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), intervalMs)
    return () => clearInterval(id)
  }, [intervalMs])
  return now
}
