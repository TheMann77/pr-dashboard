import type { Rules } from '../config'
import { myPrStatus, otherPrStatus } from '../logic/status'
import type { PullRequest } from '../types'

// Bump when the PullRequest shape or mapping changes so stale entries are discarded.
const STORAGE_KEY = 'pr-dashboard.details.v3'

export interface CachedDetail {
  updatedAt: string
  fetchedAt: number
  pr: PullRequest
}

const MINUTE = 60 * 1000

/**
 * How long cached details stay valid while the PR's updatedAt is unchanged. Reactions and (possibly) thread
 * resolutions don't bump updatedAt, so PRs where those matter are re-checked on a timer:
 * - PRs needing my action: reacting clears them, so re-check on every refresh (review requests come from the
 *   summary query, so they're always fresh);
 * - my PRs: my own reactions mark comments as addressed, so check often;
 * - others' PRs I've reviewed/commented on: re-check occasionally as a safety net;
 * - others' PRs I'm not involved in: status only depends on reviews, which do bump updatedAt.
 */
export function recheckAfterMs(pr: PullRequest, me: string, rules?: Rules): number {
  const needsAction = pr.author === me ? myPrStatus(pr, me, rules) === 'toAddress' : otherPrStatus(pr, me, rules) === 'responses'
  if (needsAction) return 0
  if (pr.author === me) return 5 * MINUTE
  const involved =
    pr.reviews.some((r) => r.author === me) ||
    pr.comments.some((c) => c.author === me) ||
    pr.threads.some((t) => t.comments.some((c) => c.author === me))
  return involved ? 30 * MINUTE : Infinity
}

// `live` holds the fields fetched fresh on every refresh; entries saved by older versions may lack them.
export function isFresh(
  entry: CachedDetail | undefined,
  updatedAt: string,
  me: string,
  now: number,
  rules?: Rules,
  live: Partial<PullRequest> = {},
): entry is CachedDetail {
  return !!entry && entry.updatedAt === updatedAt && now - entry.fetchedAt < recheckAfterMs({ ...entry.pr, ...live }, me, rules)
}

export function loadDetailCache(): Map<string, CachedDetail> {
  try {
    for (const old of ['v1', 'v2']) localStorage.removeItem(`pr-dashboard.details.${old}`)
    const raw = localStorage.getItem(STORAGE_KEY)
    return new Map(raw ? (JSON.parse(raw) as [string, CachedDetail][]) : [])
  } catch {
    return new Map()
  }
}

export function saveDetailCache(cache: Map<string, CachedDetail>): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([...cache]))
  } catch {
    // Storage full or unavailable: the in-memory cache still works.
  }
}

export function clearDetailCache(): void {
  localStorage.removeItem(STORAGE_KEY)
}
