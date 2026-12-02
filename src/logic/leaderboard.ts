import type { Category, DashboardConfig } from '../config'
import type { ReviewedPr } from '../types'
import { workingDaysSince } from './dates'

export type Heat = 'green' | 'amber' | 'red'

export interface LeaderboardEntry {
  login: string
  category: Category
  /** Working days since my last review of their PRs; null = none found. */
  days: number | null
  heat: Heat
}

export function categoryOf(login: string, cfg: Pick<DashboardConfig, 'people' | 'defaultCategory'>): Category {
  return cfg.people[login] ?? cfg.defaultCategory
}

export function buildLeaderboard(
  reviewed: ReviewedPr[],
  me: string,
  now: Date,
  cfg: Pick<DashboardConfig, 'people' | 'defaultCategory' | 'ignoredUsers' | 'thresholds'>,
): LeaderboardEntry[] {
  const ignored = new Set([...cfg.ignoredUsers, me])
  const lastReview = new Map<string, number>()
  for (const login of Object.keys(cfg.people)) if (!ignored.has(login)) lastReview.set(login, -Infinity)

  for (const pr of reviewed) {
    if (pr.authorIsBot || ignored.has(pr.author) || pr.myReviewTimes.length === 0) continue
    const latest = Math.max(-Infinity, ...pr.myReviewTimes.map((t) => Date.parse(t)))
    lastReview.set(pr.author, Math.max(lastReview.get(pr.author) ?? -Infinity, latest))
  }

  const entries = [...lastReview.entries()].map(([login, at]) => {
    const category = categoryOf(login, cfg)
    const days = at === -Infinity ? null : workingDaysSince(new Date(at), now)
    const { green, amber } = cfg.thresholds[category]
    const heat: Heat = days === null || days > amber ? 'red' : days > green ? 'amber' : 'green'
    return { login, category, days, heat }
  })

  return entries.sort((a, b) => {
    const da = a.days ?? Infinity
    const db = b.days ?? Infinity
    return db - da || a.login.localeCompare(b.login)
  })
}
