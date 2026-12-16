import type { DashboardConfig } from '../config'
import type { CiState, Comment, PullRequest, RawDashboard, Reaction, Review, ReviewedPr, Thread, WindowPr } from '../types'
import { GitHubAuthError, graphql, mapLimit, RateLimitError, SsoError } from './client'
import { isSubmittedReview } from '../logic/status'
import { clearDetailCache, isFresh, loadDetailCache, saveDetailCache, type CachedDetail } from './detailCache'
import { PR_DETAIL_QUERY, REVIEWED_QUERY, SUMMARY_QUERY } from './queries'

type Actor = { login: string; __typename?: string } | null
type Nodes<T> = { nodes: T[] }
type RawReaction = { user: { login: string } | null; createdAt: string }

interface SummaryRepo {
  latest: Nodes<{ number: number; title: string }>
  open: Nodes<{
    number: number
    isDraft: boolean
    isInMergeQueue: boolean
    mergeable: 'MERGEABLE' | 'CONFLICTING' | 'UNKNOWN'
    assignees: Nodes<{ login: string }>
    reviewRequests: Nodes<{ requestedReviewer: { login?: string } | null }>
  myPending: { totalCount: number }
    updatedAt: string
    additions: number
    deletions: number
    baseRefName: string
    headRefName: string
    author: Actor
    commits: Nodes<{ commit: { statusCheckRollup: { state: string } | null } }>
  }>
}

interface RawPr {
  number: number
  title: string
  url: string
  isDraft: boolean
  createdAt: string
  reviewDecision: PullRequest['reviewDecision']
  author: Actor
  reviews: Nodes<{ id: string; author: Actor; state: Review['state']; body: string; createdAt: string; submittedAt: string | null; reactions: Nodes<RawReaction> }>
  reviewThreads: Nodes<{
    isResolved: boolean
    resolvedBy: { login: string } | null
    comments: Nodes<{
      author: Actor
      createdAt: string
      pullRequestReview: { id: string; submittedAt: string | null } | null
      reactions: Nodes<RawReaction>
    }>
  }>
  comments: Nodes<{ author: Actor; createdAt: string; reactions: Nodes<RawReaction> }>
  timelineItems: Nodes<{ createdAt?: string; requestedReviewer?: { login?: string } | null }>
}

type RawReviewedPr = { author: Actor; reviews: Nodes<{ state: string; body: string; createdAt: string; submittedAt: string | null }> }

const isBot = (a: Actor) => !a || a.__typename === 'Bot' || a.login.endsWith('[bot]')

let detailCache: Map<string, CachedDetail> | null = null

/** Forget cached PR details (in memory and stored), e.g. after sign-out or when ignored users change. */
export function resetDetailCache(): void {
  detailCache = null
  clearDetailCache()
}

export function mapCi(state: string | undefined): CiState {
  switch (state) {
    case 'SUCCESS':
      return 'success'
    case 'FAILURE':
    case 'ERROR':
      return 'failure'
    case 'PENDING':
    case 'EXPECTED':
      return 'pending'
    default:
      return 'none'
  }
}

export function mapPr(repo: string, raw: RawPr, ignoredUsers: string[], ci: CiState = 'none'): Omit<PullRequest, 'updatedAt' | 'inMergeQueue' | 'conflicts' | 'assignees' | 'requestedReviewers' | 'pendingReview'> {
  const ignored = new Set(ignoredUsers)
  const keep = (a: Actor): a is { login: string } => !isBot(a) && !ignored.has(a!.login)
  const keepIncludingBots = (a: Actor): a is { login: string } => !!a && !ignored.has(a.login)
  const reactions = (r: Nodes<RawReaction>): Reaction[] =>
    r.nodes.filter((x) => x.user && !ignored.has(x.user.login)).map((x) => ({ user: x.user!.login, createdAt: x.createdAt }))

  const threads: Thread[] = raw.reviewThreads.nodes.map((t) => ({
    isResolved: t.isResolved,
    resolvedBy: t.resolvedBy?.login ?? null,
    comments: t.comments.nodes
      .filter((c) => keepIncludingBots(c.author))
      .map(
        (c): Comment => ({
          author: c.author!.login,
          createdAt: c.createdAt,
          reviewSubmittedAt: c.pullRequestReview?.submittedAt ?? null,
          reviewId: c.pullRequestReview?.id ?? null,
          isBot: isBot(c.author),
          reactions: reactions(c.reactions),
        }),
      ),
  }))

  return {
    repo,
    number: raw.number,
    title: raw.title,
    url: raw.url,
    author: raw.author?.login ?? 'ghost',
    authorIsBot: isBot(raw.author),
    isDraft: raw.isDraft,
    createdAt: raw.createdAt,
    reviewDecision: raw.reviewDecision,
    ci,
    reviews: raw.reviews.nodes
      .filter((r) => keepIncludingBots(r.author))
      .map((r) => ({
        id: r.id,
        author: r.author!.login,
        state: r.state,
        body: r.body,
        createdAt: r.createdAt,
        submittedAt: r.submittedAt,
        isBot: isBot(r.author),
        reactions: reactions(r.reactions),
      })),
    threads: threads.filter((t) => t.comments.length > 0),
    comments: raw.comments.nodes
      .filter((c) => keep(c.author))
      .map((c) => ({ author: c.author!.login, createdAt: c.createdAt, reviewSubmittedAt: null, reactions: reactions(c.reactions) })),
    reviewRequests: raw.timelineItems.nodes
      .filter((n) => n.createdAt && n.requestedReviewer?.login)
      .map((n) => ({ reviewer: n.requestedReviewer!.login!, createdAt: n.createdAt! })),
  }
}

const isoDate = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

export async function fetchViewer(token: string): Promise<string> {
  const data = await graphql<{ viewer: { login: string } }>(token, 'query { viewer { login } }')
  return data.viewer.login
}

async function fetchReviewed(token: string, cfg: DashboardConfig, me: string): Promise<ReviewedPr[]> {
  const out: ReviewedPr[] = []
  let after: string | null = null
  for (let page = 0; page < 5; page++) {
    const data: { reviewed: { pageInfo: { hasNextPage: boolean; endCursor: string }; nodes: RawReviewedPr[] } } = await graphql(
      token,
      REVIEWED_QUERY(cfg.repos, me),
      { after },
    )
    for (const n of data.reviewed.nodes) {
      if (!n.author) continue
      const mine = n.reviews.nodes.filter((r) => r.submittedAt && r.state !== 'PENDING')
      out.push({
        author: n.author.login,
        authorIsBot: isBot(n.author),
        myReviewTimes: mine.filter((r) => isSubmittedReview(r)).map((r) => r.submittedAt!),
        myCommentTimes: mine.filter((r) => !isSubmittedReview(r)).map((r) => r.submittedAt!),
      })
    }
    if (!data.reviewed.pageInfo.hasNextPage) break
    after = data.reviewed.pageInfo.endCursor
  }
  return out
}

export async function fetchDashboard(token: string, me: string, windowStart: Date, cfg: DashboardConfig): Promise<RawDashboard> {
  const [summary, reviewedPrs] = await Promise.all([
    graphql<Record<string, unknown>>(token, SUMMARY_QUERY(cfg.repos, me, isoDate(windowStart))),
    fetchReviewed(token, cfg, me),
  ])
  const repos = cfg.repos.map((repo, i) => ({ repo, data: summary[`repo${i}`] as SummaryRepo }))
  const count = (k: string) => (summary[k] as { issueCount: number }).issueCount
  const ignored = new Set(cfg.ignoredUsers)

  const wanted = repos.flatMap(({ repo, data }) =>
    data.open.nodes
      .filter((p) => p.author?.login === me || (!p.isDraft && !ignored.has(p.author?.login ?? '')))
      .map((p) => ({
        repo,
        number: p.number,
        updatedAt: p.updatedAt,
        ci: mapCi(p.commits.nodes[0]?.commit.statusCheckRollup?.state),
        inMergeQueue: p.isInMergeQueue,
        conflicts: p.mergeable === 'CONFLICTING',
        assignees: p.assignees.nodes.map((a) => a.login),
        requestedReviewers: p.reviewRequests.nodes.flatMap((r) => r.requestedReviewer?.login ?? []),
        pendingReview: p.myPending.totalCount > 0,
        additions: p.additions,
        deletions: p.deletions,
      })),
  )

  // Detail queries are the expensive part, so reuse them (across reloads too) until the PR could have changed.
  const cache = (detailCache ??= loadDetailCache())
  const fetchedAt = Date.now()
  const openKeys = new Set(wanted.map((w) => `${w.repo}#${w.number}`))
  for (const key of cache.keys()) if (!openKeys.has(key)) cache.delete(key)
  let openPrs: PullRequest[]
  try {
    openPrs = await mapLimit(wanted, 8, async ({ repo, number, updatedAt, ci, inMergeQueue, conflicts, assignees, requestedReviewers, pendingReview, additions, deletions }) => {
      const key = `${repo}#${number}`
      const cached = cache.get(key)
      const previous = cached
      const live = { ci, updatedAt, inMergeQueue, conflicts, assignees, requestedReviewers, pendingReview, additions, deletions }
      if (isFresh(cached, updatedAt, me, fetchedAt, cfg.rules, live)) return { ...cached.pr, ...live }
      const [owner, name] = repo.split('/')
      let data: { repository: { pullRequest: RawPr } }
      try {
        data = await graphql(token, PR_DETAIL_QUERY, { owner, name, number })
      } catch (e) {
        // One PR failing shouldn't fail the whole refresh: show its last known details until the next one.
        if (!previous || e instanceof GitHubAuthError || e instanceof RateLimitError || e instanceof SsoError) throw e
        return { ...previous.pr, ...live }
      }
      const pr = { ...mapPr(repo, data.repository.pullRequest, cfg.ignoredUsers, ci), ...live }
      cache.set(key, { updatedAt, fetchedAt, pr })
      return pr
    })
  } finally {
    // Save even after a failure (e.g. rate limited part-way) so completed fetches aren't repeated after a reload.
    saveDetailCache(cache)
  }

  return {
    me,
    repoLatest: repos.map(({ repo, data }) => ({
      repo,
      latestPr: data.latest.nodes[0]?.number ?? null,
      recentTitles: data.latest.nodes.map((n) => n.title),
    })),
    // Search silently leaves out repos in orgs whose SSO the token isn't authorised for, so a repo with PRs that
    // search finds none of is blocked.
    searchBlocked: repos.filter(({ data }, i) => data.latest.nodes.length > 0 && count(`searchable${i}`) === 0).map(({ repo }) => repo),
    allTime: { raised: count('merged') + count('openReady') },
    myRecentPrs: (summary.myRecent as Nodes<WindowPr>).nodes,
    reviewedPrs,
    openPrs,
    openBranches: repos.flatMap(({ repo, data }) =>
      data.open.nodes.map((p) => ({ repo, number: p.number, baseRef: p.baseRefName, headRef: p.headRefName })),
    ),
  }
}
