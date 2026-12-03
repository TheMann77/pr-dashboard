import { describe, expect, it } from 'vitest'
import type { PullRequest } from '../types'
import { defaultRules } from '../config'
import { myPrStatus, otherPrStatus } from './status'

const ME = 'me'

function pr(overrides: Partial<PullRequest> = {}): PullRequest {
  return {
    repo: 'o/r',
    number: 1,
    title: 'PDJB-1: thing',
    url: '',
    author: 'alice',
    authorIsBot: false,
    isDraft: false,
    createdAt: '2026-11-01T00:00:00Z',
    updatedAt: '2026-11-01T00:00:00Z',
    reviewDecision: 'REVIEW_REQUIRED',
    ci: 'success',
    inMergeQueue: false,
    conflicts: false,
    assignees: [],
    requestedReviewers: [],
    reviews: [],
    threads: [],
    comments: [],
    reviewRequests: [],
    ...overrides,
  }
}

const t = (h: number) => `2026-11-10T${String(h).padStart(2, '0')}:00:00Z`
const c = (author: string, at: string, reactions: { user: string; createdAt: string }[] = [], reviewSubmittedAt: string | null = null) => ({
  author,
  createdAt: at,
  reviewSubmittedAt,
  reactions,
})
const review = (author: string, state: PullRequest['reviews'][number]['state'], at: string, body = '', reactions: { user: string; createdAt: string }[] = []) => ({
  author,
  state,
  body,
  submittedAt: at,
  reactions,
})

describe('myPrStatus', () => {
  const mine = (o: Partial<PullRequest> = {}) => pr({ author: ME, ...o })

  it('is draft when draft, regardless of comments', () => {
    expect(myPrStatus(mine({ isDraft: true, threads: [{ isResolved: false, resolvedBy: null, comments: [c('bob', t(1))] }] }), ME)).toBe('draft')
  })

  it('is waiting with no activity', () => {
    expect(myPrStatus(mine(), ME)).toBe('waiting')
  })

  it('needs addressing when a thread ends with someone else and no reaction', () => {
    expect(myPrStatus(mine({ threads: [{ isResolved: false, resolvedBy: null, comments: [c('bob', t(1))] }] }), ME)).toBe('toAddress')
  })

  it('treats threads I replied to, reacted to or that are resolved as addressed', () => {
    const p = mine({
      threads: [
        { isResolved: false, resolvedBy: null, comments: [c('bob', t(1)), c(ME, t(2))] },
        { isResolved: false, resolvedBy: null, comments: [c('bob', t(1), [{ user: ME, createdAt: t(2) }])] },
        { isResolved: true, resolvedBy: 'bob', comments: [c('bob', t(1))] },
      ],
    })
    expect(myPrStatus(p, ME)).toBe('waiting')
  })

  it('needs addressing for a top-level comment or review body not followed by my comment', () => {
    expect(myPrStatus(mine({ comments: [c('bob', t(1))] }), ME)).toBe('toAddress')
    expect(myPrStatus(mine({ comments: [c('bob', t(1)), c(ME, t(2))] }), ME)).toBe('waiting')
    expect(myPrStatus(mine({ reviews: [review('bob', 'CHANGES_REQUESTED', t(1), 'please fix')] }), ME)).toBe('toAddress')
    expect(myPrStatus(mine({ reviews: [review('bob', 'COMMENTED', t(1), 'hmm', [{ user: ME, createdAt: t(2) }])] }), ME)).toBe('waiting')
  })

  it('is queued when in the merge queue, even with comments outstanding', () => {
    expect(myPrStatus(mine({ inMergeQueue: true, comments: [c('bob', t(1))] }), ME)).toBe('queued')
  })

  it('ignores approval bodies and empty review bodies', () => {
    const p = mine({ reviewDecision: 'APPROVED', reviews: [review('bob', 'APPROVED', t(1), 'LGTM'), review('carol', 'COMMENTED', t(1), '')] })
    expect(myPrStatus(p, ME)).toBe('ready')
  })

  it('treats review summaries as addressed when the review has threads or the reviewer later approved', () => {
    const withThreads = mine({
      reviews: [{ ...review('bob', 'COMMENTED', t(1), 'A couple of comments'), id: 'r1' }],
      threads: [{ isResolved: true, resolvedBy: ME, comments: [{ ...c('bob', t(1)), reviewId: 'r1' }] }],
    })
    expect(myPrStatus(withThreads, ME)).toBe('waiting')
    const summaryThenSeparateInline = mine({
      reviews: [{ ...review('bob', 'COMMENTED', t(1), 'A couple of comments'), id: 'r1' }],
      threads: [{ isResolved: true, resolvedBy: ME, comments: [{ ...c('bob', t(1), [], t(2)), reviewId: 'r2' }] }],
    })
    expect(myPrStatus(summaryThenSeparateInline, ME)).toBe('waiting')
    const botWithThread = mine({
      reviews: [{ ...review('copilot', 'COMMENTED', t(1), 'Pull request overview'), isBot: true }],
      threads: [{ isResolved: false, resolvedBy: null, comments: [{ ...c('copilot', t(1)), isBot: true }] }],
    })
    expect(myPrStatus(botWithThread, ME)).toBe('toAddress')
    const botSummaryOnly = mine({ reviews: [{ ...review('copilot', 'COMMENTED', t(1), 'Generated no comments'), isBot: true }] })
    expect(myPrStatus(botSummaryOnly, ME)).toBe('waiting')
    const approvedLater = mine({ reviews: [review('bob', 'CHANGES_REQUESTED', t(1), 'fix this'), review('bob', 'APPROVED', t(3))] })
    expect(myPrStatus(approvedLater, ME)).toBe('waiting')
  })

  it('is not ready when approved but comments outstanding', () => {
    expect(myPrStatus(mine({ reviewDecision: 'APPROVED', comments: [c('bob', t(1))] }), ME)).toBe('toAddress')
  })

  it('falls back to latest reviews when there is no review decision', () => {
    expect(myPrStatus(mine({ reviewDecision: null, reviews: [review('bob', 'APPROVED', t(1))] }), ME)).toBe('ready')
    expect(
      myPrStatus(mine({ reviewDecision: null, reviews: [review('bob', 'APPROVED', t(1)), review('carol', 'CHANGES_REQUESTED', t(2))] }), ME),
    ).toBe('waiting')
  })
})

describe('otherPrStatus', () => {
  const myThread = (extra: ReturnType<typeof c>[] = [], resolved: { isResolved: boolean; resolvedBy: string | null } = { isResolved: false, resolvedBy: null }) => ({
    ...resolved,
    comments: [c(ME, t(1), [], t(2)), ...extra],
  })

  it('is available when I have not reviewed', () => {
    expect(otherPrStatus(pr({ comments: [c(ME, t(1))] }), ME)).toBe('available')
    expect(otherPrStatus(pr({ reviews: [review(ME, 'PENDING', t(1))] }), ME, { ...defaultRules, pendingReviewIsReviewing: false })).toBe('available')
  })

  it('is reviewed when someone else (not the author or a bot) has reviewed and I have not', () => {
    expect(otherPrStatus(pr({ reviews: [review('bob', 'APPROVED', t(1))] }), ME)).toBe('reviewed')
    expect(otherPrStatus(pr({ reviews: [review('alice', 'COMMENTED', t(1))] }), ME)).toBe('available')
    expect(otherPrStatus(pr({ reviews: [{ ...review('copilot', 'COMMENTED', t(1)), isBot: true }] }), ME)).toBe('available')
  })

  it('is in review when assigned to someone other than the author or me', () => {
    expect(otherPrStatus(pr({ assignees: ['bob'] }), ME)).toBe('inReview')
    expect(otherPrStatus(pr({ assignees: ['alice'] }), ME)).toBe('available')
    expect(otherPrStatus(pr({ assignees: ['bob'], reviews: [review('bob', 'APPROVED', t(1))] }), ME)).toBe('reviewed')
  })

  it('ignores replies to my draft (pending review) comments', () => {
    const draft = (at: string) => ({ ...c(ME, at), reviewId: 'R1' })
    const pending = review(ME, 'PENDING', t(1))
    const thread = (comments: ReturnType<typeof c>[]) => ({ isResolved: false, resolvedBy: null, comments })
    expect(otherPrStatus(pr({ reviews: [pending], threads: [thread([draft(t(1)), c('alice', t(2))])] }), ME)).toBe('reviewing')
    // A draft reply only answers a response when the rule is on.
    const published = { ...c(ME, t(1), [], t(1)), reviewId: 'R0' }
    const replied = pr({ threads: [thread([published, c('alice', t(2)), draft(t(3))])] })
    expect(otherPrStatus(replied, ME)).toBe('responses')
    expect(otherPrStatus(replied, ME, { ...defaultRules, draftReplies: true })).toBe('available')
  })

  it('counts a reaction to the latest comment as covering earlier ones, unless the rule is off', () => {
    const off = { ...defaultRules, latestReactionCovers: false }
    const liked = [{ user: ME, createdAt: t(3) }]
    const thread = (comments: ReturnType<typeof c>[]) => ({ isResolved: false, resolvedBy: null, comments })
    const myThread = pr({ author: ME, threads: [thread([c('alice', t(1)), c('alice', t(2), liked)])] })
    expect(myPrStatus(myThread, ME)).toBe('waiting')
    expect(myPrStatus(myThread, ME, off)).toBe('toAddress')
    const conversation = pr({ author: ME, comments: [c('alice', t(1)), c('bob', t(2), liked)] })
    expect(myPrStatus(conversation, ME)).toBe('waiting')
    expect(myPrStatus(conversation, ME, off)).toBe('toAddress')
    const replies = pr({ threads: [thread([c(ME, t(1), [], t(1)), c('alice', t(2)), c('alice', t(3), liked)])] })
    expect(otherPrStatus(replies, ME)).toBe('available')
    expect(otherPrStatus(replies, ME, off)).toBe('responses')
  })

  it('does not count my draft reply as addressing a comment on my PR, unless the rule is on', () => {
    const p = pr({ author: ME, threads: [{ isResolved: false, resolvedBy: null, comments: [c('alice', t(1)), { ...c(ME, t(2)), reviewId: 'R1' }] }] })
    expect(myPrStatus(p, ME)).toBe('toAddress')
    expect(myPrStatus(p, ME, { ...defaultRules, draftReplies: true })).toBe('waiting')
  })

  it('is reviewing when I am assigned and have not reviewed yet', () => {
    expect(otherPrStatus(pr({ assignees: ['alice', ME] }), ME)).toBe('reviewing')
    expect(otherPrStatus(pr({ assignees: ['bob', ME] }), ME)).toBe('reviewing')
    expect(otherPrStatus(pr({ assignees: [ME], reviews: [review(ME, 'APPROVED', t(1))] }), ME)).toBe('awaiting')
  })

  it('treats comments without a submitted review as not reviewed, unless someone replied', () => {
    const single = review(ME, 'COMMENTED', t(2))
    expect(otherPrStatus(pr({ reviews: [single], threads: [myThread()] }), ME)).toBe('available')
    expect(otherPrStatus(pr({ assignees: ['bob'], reviews: [single], threads: [myThread()] }), ME)).toBe('inReview')
    expect(otherPrStatus(pr({ reviews: [single], threads: [myThread([c('alice', t(3))])] }), ME)).toBe('responses')
    expect(otherPrStatus(pr({ reviews: [single], threads: [myThread([c('alice', t(3), [{ user: ME, createdAt: t(4) }])])] }), ME)).toBe('available')
  })

  it('is awaiting when nothing has happened since my review', () => {
    expect(otherPrStatus(pr({ reviews: [review(ME, 'COMMENTED', t(2), 'Summary')], threads: [myThread()] }), ME)).toBe('awaiting')
  })

  it('detects replies in my threads after my review', () => {
    expect(otherPrStatus(pr({ reviews: [review(ME, 'COMMENTED', t(2), 'Summary')], threads: [myThread([c('alice', t(3))])] }), ME)).toBe('responses')
  })

  it('ignores replies I have since responded to', () => {
    const p = pr({ reviews: [review(ME, 'COMMENTED', t(2), 'Summary'), review(ME, 'APPROVED', t(4))], threads: [myThread([c('alice', t(3))])] })
    expect(otherPrStatus(p, ME)).toBe('awaiting')
    const reacted = pr({ reviews: [review(ME, 'COMMENTED', t(2), 'Summary')], threads: [myThread([c('alice', t(3), [{ user: ME, createdAt: t(4) }])])] })
    expect(otherPrStatus(reacted, ME)).toBe('awaiting')
    const replied = pr({ reviews: [review(ME, 'COMMENTED', t(2), 'Summary')], threads: [myThread([c('alice', t(3)), c(ME, t(4))])] })
    expect(otherPrStatus(replied, ME)).toBe('awaiting')
  })

  it('does not count reactions to my comments', () => {
    const p = pr({
      reviews: [review(ME, 'COMMENTED', t(2), 'Summary')],
      threads: [{ isResolved: false, resolvedBy: null, comments: [c(ME, t(1), [{ user: 'alice', createdAt: t(3) }], t(2))] }],
    })
    expect(otherPrStatus(p, ME)).toBe('awaiting')
  })

  it('does not treat a thread resolved by someone else as a response', () => {
    const resolved = { isResolved: true, resolvedBy: 'alice' }
    expect(otherPrStatus(pr({ reviews: [review(ME, 'COMMENTED', t(2), 'Summary')], threads: [myThread([], resolved)] }), ME)).toBe('awaiting')
  })

  it('ignores unanswered replies in resolved threads', () => {
    const resolved = { isResolved: true, resolvedBy: 'alice' }
    expect(otherPrStatus(pr({ reviews: [review(ME, 'COMMENTED', t(2), 'Summary')], threads: [myThread([c('alice', t(3))], resolved)] }), ME)).toBe('awaiting')
  })

  it('does not count author top-level comments', () => {
    expect(otherPrStatus(pr({ reviews: [review(ME, 'APPROVED', t(2))], comments: [c('alice', t(3))] }), ME)).toBe('awaiting')
  })

  it('is review requested when my review is requested, including re-requests after reviewing', () => {
    expect(otherPrStatus(pr({ requestedReviewers: [ME], assignees: ['bob'], reviews: [review('bob', 'APPROVED', t(1))] }), ME)).toBe('requested')
    expect(otherPrStatus(pr({ requestedReviewers: ['bob'] }), ME)).toBe('available')
    const rerequested = pr({ requestedReviewers: [ME], reviews: [review(ME, 'APPROVED', t(2))] })
    expect(otherPrStatus(rerequested, ME)).toBe('requested')
    expect(otherPrStatus(rerequested, ME, { ...defaultRules, reviewRequested: false })).toBe('available')
    expect(otherPrStatus(rerequested, ME, { ...defaultRules, rereviewRequests: false })).toBe('awaiting')
    // Replies to my comments still come first.
    expect(otherPrStatus(pr({ requestedReviewers: [ME], reviews: [review(ME, 'COMMENTED', t(2), 'Summary')], threads: [myThread([c('alice', t(3))])] }), ME)).toBe('responses')
  })

  it('is reviewing while I have a pending review, unless the rule is off', () => {
    expect(otherPrStatus(pr({ pendingReview: true, requestedReviewers: [ME] }), ME)).toBe('reviewing')
    expect(otherPrStatus(pr({ pendingReview: true, reviews: [review(ME, 'APPROVED', t(2))] }), ME)).toBe('reviewing')
    expect(otherPrStatus(pr({ reviews: [review('bob', 'APPROVED', t(1)), { ...review(ME, 'PENDING', t(2)), submittedAt: null }] }), ME)).toBe('reviewing')
    expect(otherPrStatus(pr({ pendingReview: true }), ME, { ...defaultRules, pendingReviewIsReviewing: false })).toBe('available')
    expect(otherPrStatus(pr({ assignees: [ME] }), ME)).toBe('reviewing')
    expect(otherPrStatus(pr({ assignees: [ME] }), ME, { ...defaultRules, assignedIsReviewing: false })).toBe('available')
    const replied = pr({ pendingReview: true, reviews: [review(ME, 'COMMENTED', t(2), 'Summary')], threads: [myThread([c('alice', t(3))])] })
    expect(otherPrStatus(replied, ME)).toBe('responses')
  })
})

describe('configurable rules', () => {
  const off = (k: keyof typeof defaultRules) => ({ ...defaultRules, [k]: false })
  const on = (k: keyof typeof defaultRules) => ({ ...defaultRules, [k]: true })
  const mine = (o: Partial<PullRequest> = {}) => pr({ author: ME, ...o })
  const myThread = (extra: ReturnType<typeof c>[] = [], isResolved = false) => ({ isResolved, resolvedBy: null, comments: [c(ME, t(1), [], t(2)), ...extra] })
  const summary = review(ME, 'COMMENTED', t(2), 'Summary')

  it('my reactions only address comments when reactionAddresses is on', () => {
    const p = mine({ threads: [{ isResolved: false, resolvedBy: null, comments: [c('bob', t(1), [{ user: ME, createdAt: t(2) }])] }], comments: [c('carol', t(1), [{ user: ME, createdAt: t(2) }])] })
    expect(myPrStatus(p, ME)).toBe('waiting')
    expect(myPrStatus(p, ME, off('reactionAddresses'))).toBe('toAddress')
  })

  it('bot threads only need addressing when botThreads is on', () => {
    const p = mine({ threads: [{ isResolved: false, resolvedBy: null, comments: [{ ...c('copilot', t(1)), isBot: true }] }] })
    expect(myPrStatus(p, ME)).toBe('toAddress')
    expect(myPrStatus(p, ME, off('botThreads'))).toBe('waiting')
  })

  it('resolved threads need action when ignoreResolved is off', () => {
    expect(myPrStatus(mine({ threads: [{ isResolved: true, resolvedBy: 'bob', comments: [c('bob', t(1))] }] }), ME, off('ignoreResolved'))).toBe('toAddress')
    expect(otherPrStatus(pr({ reviews: [summary], threads: [myThread([c('alice', t(3))], true)] }), ME, off('ignoreResolved'))).toBe('responses')
  })

  it('my reactions only answer replies when reactionAnswersReply is on', () => {
    const p = pr({ reviews: [summary], threads: [myThread([c('alice', t(3), [{ user: ME, createdAt: t(4) }])])] })
    expect(otherPrStatus(p, ME)).toBe('awaiting')
    expect(otherPrStatus(p, ME, off('reactionAnswersReply'))).toBe('responses')
  })

  it('lone review comments count as reviewing when commentsCountAsReview is on', () => {
    const p = pr({ reviews: [review(ME, 'COMMENTED', t(2))], threads: [myThread()] })
    expect(otherPrStatus(p, ME)).toBe('available')
    expect(otherPrStatus(p, ME, on('commentsCountAsReview'))).toBe('awaiting')
  })

  it('counts a body-less comment review as a review when it was started before being submitted', () => {
    const started = { ...review(ME, 'COMMENTED', '2026-11-10T10:04:00Z'), createdAt: '2026-11-10T10:00:00Z' }
    const standalone = { ...review(ME, 'COMMENTED', '2026-11-10T10:00:02Z'), createdAt: '2026-11-10T10:00:00Z' }
    expect(otherPrStatus(pr({ assignees: [ME], reviews: [started] }), ME)).toBe('awaiting')
    expect(otherPrStatus(pr({ assignees: [ME], reviews: [standalone] }), ME)).toBe('reviewing')
  })

  it('others reviewing or being assigned only grey out a PR when their rules are on', () => {
    expect(otherPrStatus(pr({ reviews: [review('bob', 'APPROVED', t(1))] }), ME, off('reviewedByOthersDims'))).toBe('available')
    expect(otherPrStatus(pr({ assignees: ['bob'] }), ME, off('assignedDims'))).toBe('available')
  })
})
