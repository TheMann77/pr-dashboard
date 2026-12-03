import { defaultRules, type Rules } from '../config'
import type { Comment, PullRequest, Reaction, Review } from '../types'
import { toMs } from './dates'

const SUMMARY_WINDOW_MS = 2 * 60 * 60 * 1000

export type MyStatus = 'draft' | 'queued' | 'toAddress' | 'ready' | 'waiting'
export type OtherStatus = 'requested' | 'available' | 'reviewing' | 'inReview' | 'reviewed' | 'responses' | 'awaiting'
export type Emphasis = 'action' | 'normal' | 'dim'

export const STATUS_LABEL: Record<MyStatus | OtherStatus, string> = {
  draft: 'Draft',
  queued: 'Queued',
  toAddress: 'Comments to address',
  ready: 'Ready',
  waiting: 'Waiting on review',
  requested: 'Review requested',
  available: 'Available to review',
  reviewing: 'Reviewing',
  inReview: 'In review',
  reviewed: 'Reviewed',
  responses: 'Responses to my review',
  awaiting: 'Reviewed · no responses',
}

export function emphasisOf(status: MyStatus | OtherStatus): Emphasis {
  if (status === 'toAddress' || status === 'responses' || status === 'requested') return 'action'
  if (status === 'waiting' || status === 'awaiting' || status === 'reviewed' || status === 'inReview') return 'dim'
  return 'normal'
}

const reactedBy = (reactions: Reaction[], user: string) => reactions.some((r) => r.user === user)

function isApproved(pr: PullRequest): boolean {
  if (pr.reviewDecision) return pr.reviewDecision === 'APPROVED'
  // No branch protection: fall back to each reviewer's latest opinionated review.
  const latest = new Map<string, string>()
  for (const r of pr.reviews) {
    if (r.author === pr.author || r.isBot || !r.submittedAt) continue
    if (r.state === 'APPROVED' || r.state === 'CHANGES_REQUESTED' || r.state === 'DISMISSED') latest.set(r.author, r.state)
  }
  const states = [...latest.values()]
  return states.includes('APPROVED') && !states.includes('CHANGES_REQUESTED')
}

export function hasUnaddressedComments(pr: PullRequest, me: string, rules: Rules = defaultRules): boolean {
  const addressed = (reactions: Reaction[]) => rules.reactionAddresses && reactedBy(reactions, me)
  for (const thread of pr.threads) {
    if (rules.ignoreResolved && thread.isResolved) continue
    const comments = rules.draftReplies ? thread.comments : thread.comments.filter((c) => c.author !== me || !isDraft(c))
    const last = comments[comments.length - 1]
    if (!last || last.author === me || addressed(last.reactions)) continue
    if (last.isBot && !rules.botThreads) continue
    return true
  }

  const myLatestTopLevel = Math.max(-Infinity, ...pr.comments.filter((c) => c.author === me).map((c) => toMs(c.createdAt)))
  const threadComments = pr.threads.flatMap((t) => t.comments)
  // Reviewers often post a summary then inline comments as separate reviews, so look for nearby threads too.
  const hasInlineThreads = (r: Review) =>
    threadComments.some(
      (c) =>
        (r.id && c.reviewId === r.id) ||
        (c.author === r.author && Math.abs(toMs(c.reviewSubmittedAt ?? c.createdAt) - toMs(r.submittedAt!)) <= SUMMARY_WINDOW_MS),
    )
  const laterApprovalBy = (author: string, at: string) =>
    pr.reviews.some((r) => r.author === author && r.state === 'APPROVED' && r.submittedAt && toMs(r.submittedAt) > toMs(at))
  // Review summary bodies only count when there are no inline threads alongside them (those are tracked per thread)
  // and the reviewer hasn't approved since. Bot summaries (e.g. Copilot's overview) never count; their threads do.
  const topLevelFromOthers = [
    ...pr.comments.filter((c) => c.author !== me).map((c) => ({ at: c.createdAt, reactions: c.reactions })),
    ...pr.reviews
      .filter(
        (r) =>
          r.author !== me &&
          !r.isBot &&
          r.submittedAt &&
          (r.state === 'COMMENTED' || r.state === 'CHANGES_REQUESTED') &&
          r.body.trim() !== '' &&
          !hasInlineThreads(r) &&
          !laterApprovalBy(r.author, r.submittedAt),
      )
      .map((r) => ({ at: r.submittedAt as string, reactions: r.reactions })),
  ]
  return topLevelFromOthers.some((c) => !addressed(c.reactions) && myLatestTopLevel < toMs(c.at))
}

export function myPrStatus(pr: PullRequest, me: string, rules: Rules = defaultRules): MyStatus {
  if (pr.isDraft) return 'draft'
  if (pr.inMergeQueue) return 'queued'
  if (hasUnaddressedComments(pr, me, rules)) return 'toAddress'
  if (isApproved(pr)) return 'ready'
  return 'waiting'
}

const commentTime = (c: Comment) => toMs(c.reviewSubmittedAt ?? c.createdAt)
// Part of a review I haven't submitted yet, so only I can see it.
const isDraft = (c: Comment) => !!c.reviewId && !c.reviewSubmittedAt

/**
 * Approvals, change requests and comment reviews with summary text. GitHub records single inline comments and
 * thread replies as COMMENTED reviews with no body; those are just comments.
 */
export const isSubmittedReview = (r: { state: string; body: string }) =>
  r.state !== 'PENDING' && (r.state !== 'COMMENTED' || r.body.trim() !== '')

/** Whether one of my reviews counts as reviewing the PR (for statuses, the ratio and Due to review). */
export const countsAsReview = (r: { state: string; body: string }, rules: Rules = defaultRules) =>
  r.state !== 'PENDING' && (rules.commentsCountAsReview || isSubmittedReview(r))

export function otherPrStatus(pr: PullRequest, me: string, rules: Rules = defaultRules): OtherStatus {
  const myReviews = pr.reviews.filter((r) => r.author === me && r.submittedAt && countsAsReview(r, rules))

  // Only replies to my review comments count, and only until I reply in that thread, react to the reply,
  // or submit another review. Reactions to my comments and top-level comments don't count.
  const myLatestReview = Math.max(-Infinity, ...myReviews.map((r) => toMs(r.submittedAt as string)))
  const hasUnansweredReply = pr.threads.some((thread) => {
    if (rules.ignoreResolved && thread.isResolved) return false
    const mine = thread.comments.filter((c) => c.author === me)
    // Nobody can reply to my draft comments; a draft reply only counts as replying if the rule says so.
    if (!mine.some((c) => !isDraft(c))) return false
    const seenAt = Math.max(myLatestReview, ...mine.filter((c) => rules.draftReplies || !isDraft(c)).map(commentTime))
    const answered = (c: Comment) => rules.reactionAnswersReply && reactedBy(c.reactions, me)
    return thread.comments.some((c) => c.author !== me && !c.isBot && commentTime(c) > seenAt && !answered(c))
  })
  if (hasUnansweredReply) return 'responses'

  const requested = pr.requestedReviewers.includes(me)
  // GitHub clears my pending request when I review, so a request alongside a review is a re-request.
  if (myReviews.length === 0 || (requested && rules.rereviewRequests)) {
    if (requested && rules.reviewRequested) return 'requested'
    const reviewedByOthers = pr.reviews.some(
      (r) => r.author !== pr.author && r.author !== me && !r.isBot && r.submittedAt && r.state !== 'PENDING' && r.state !== 'DISMISSED',
    )
    if (reviewedByOthers && rules.reviewedByOthersDims) return 'reviewed'
    if (pr.assignees.includes(me)) return 'reviewing'
    // Assigned to someone else to review.
    return pr.assignees.some((a) => a !== pr.author) && rules.assignedDims ? 'inReview' : 'available'
  }
  return 'awaiting'
}
