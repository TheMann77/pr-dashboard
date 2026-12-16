import type { DashboardConfig } from '../config'
import type { OpenBranch, PullRequest, RawDashboard } from '../types'
import { inactivity, toMs, workingWindowStart, type Inactivity } from './dates'
import { ratioHistory, windowCounts } from './history'
import { buildLeaderboard, type LeaderboardEntry } from './leaderboard'
import { groupStacks, parentPrs, prKey } from './stacks'
import { emphasisOf, myPrStatus, otherPrStatus, type Emphasis, type MyStatus, type OtherStatus } from './status'
import { highestTicket, parseTitle } from './tickets'

export interface Card {
  pr: PullRequest
  ticket: string | null
  title: string
  status: MyStatus | OtherStatus
  emphasis: Emphasis
  inactivity: Inactivity
  // A PR from the other column that this column's PR is stacked on, shown as a minimal card.
  linked?: boolean
  // The nearest PR in its stack ("owner/repo#123") that it's built on.
  parent?: string | null
}

export interface Dashboard {
  me: string
  currentTicket: string | null
  latestPrs: { repo: string; number: number | null }[]
  // Repos GitHub search can't see, usually because the token isn't authorised for the org's SSO.
  searchBlocked: string[]
  allTime: { raised: number; reviewed: number }
  window: { start: Date; raised: number; reviewed: number; ratio: number | null }
  // Rolling ratio now (index 0) and at the end of each previous working day.
  ratioHistory: (number | null)[]
  // Stacked PRs are grouped together; a group is a single card for unstacked PRs.
  myGroups: Card[][]
  otherGroups: Card[][]
  // Base and head branches of every open PR.
  openBranches: OpenBranch[]
  leaderboard: LeaderboardEntry[]
}

export const EMPHASIS_ORDER: Record<Emphasis, number> = { action: 0, normal: 1, dim: 2 }

function sortCards(cards: Card[]): Card[] {
  return cards.sort(
    (a, b) => EMPHASIS_ORDER[a.emphasis] - EMPHASIS_ORDER[b.emphasis] || toMs(b.pr.createdAt) - toMs(a.pr.createdAt),
  )
}

/**
 * Groups a column's cards into stacks. PRs from the other column that a card here is stacked on (directly or
 * further down) are included as linked cards below it.
 */
export function stackGroups(own: Card[], other: Card[], branches: OpenBranch[]): Card[][] {
  const parentOf = parentPrs(branches)
  const key = (c: Card) => prKey(c.pr.repo, c.pr.number)
  const ancestors = (k: string) => {
    const out: string[] = []
    for (let p = parentOf.get(k); p && !out.includes(p) && p !== k; p = parentOf.get(p)) out.push(p)
    return out
  }
  const linked = other.map((c) => ({ ...c, linked: true }))
  return groupStacks([...sortCards(own), ...linked], branches)
    .filter((g) => g.some((c) => !c.linked))
    .map((g) => {
      const below = new Set(g.filter((c) => !c.linked).flatMap((c) => ancestors(key(c))))
      const kept = g.filter((c) => !c.linked || below.has(key(c)))
      const inStack = new Set(kept.map(key))
      return kept.map((c) => ({ ...c, parent: ancestors(key(c)).find((k) => inStack.has(k)) ?? null }))
    })
}

export function buildDashboard(raw: RawDashboard, now: Date, cfg: DashboardConfig): Dashboard {
  const { me } = raw
  const { rules } = cfg
  const start = workingWindowStart(now, cfg.ratioWindowWorkingDays)
  const reviewedPrs = rules.commentsCountAsReview
    ? raw.reviewedPrs.map((p) => ({ ...p, myReviewTimes: [...p.myReviewTimes, ...p.myCommentTimes] }))
    : raw.reviewedPrs
  const window = windowCounts(raw.myRecentPrs, reviewedPrs, start, Infinity)

  const ignored = new Set(cfg.ignoredUsers)
  const toCard = (pr: PullRequest, status: MyStatus | OtherStatus): Card => ({
    pr,
    ...parseTitle(pr.title, cfg.ticketPrefix),
    status,
    emphasis: emphasisOf(status),
    inactivity: inactivity(pr.updatedAt, now, cfg.inactivityDays),
  })

  const myCards = raw.openPrs.filter((pr) => pr.author === me).map((pr) => toCard(pr, myPrStatus(pr, me, rules)))
  const otherCards = raw.openPrs
    .filter((pr) => pr.author !== me && !pr.isDraft && !ignored.has(pr.author))
    .map((pr) => toCard(pr, otherPrStatus(pr, me, rules)))

  return {
    me,
    currentTicket: highestTicket(
      raw.repoLatest.flatMap((r) => r.recentTitles),
      cfg.ticketPrefix,
    ),
    latestPrs: raw.repoLatest.map((r) => ({ repo: r.repo, number: r.latestPr })),
    searchBlocked: raw.searchBlocked,
    allTime: { raised: raw.allTime.raised, reviewed: reviewedPrs.filter((p) => p.myReviewTimes.length > 0).length },
    window: { start, ...window },
    ratioHistory: ratioHistory(raw.myRecentPrs, reviewedPrs, now, cfg.ratioWindowWorkingDays, cfg.ratioHistoryWorkingDays),
    myGroups: stackGroups(myCards, otherCards, raw.openBranches),
    otherGroups: stackGroups(otherCards, myCards, raw.openBranches),
    openBranches: raw.openBranches,
    leaderboard: buildLeaderboard(reviewedPrs, me, now, cfg),
  }
}
