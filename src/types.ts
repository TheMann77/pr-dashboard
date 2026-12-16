// Domain model. Ignored-user activity is stripped out before it gets here. Bot review threads and reviews
// are kept (flagged with isBot); bot top-level comments are dropped.

export interface Reaction {
  user: string
  createdAt: string
}

export interface Comment {
  author: string
  createdAt: string
  // For review-thread comments: when the containing review was submitted (pending drafts are created earlier).
  reviewSubmittedAt: string | null
  reviewId?: string | null
  isBot?: boolean
  reactions: Reaction[]
}

export interface Thread {
  isResolved: boolean
  resolvedBy: string | null
  comments: Comment[]
}

export type ReviewState = 'APPROVED' | 'CHANGES_REQUESTED' | 'COMMENTED' | 'DISMISSED' | 'PENDING'

export interface Review {
  id?: string
  author: string
  state: ReviewState
  body: string
  // When the review was started: the first draft comment, or the moment of submission for a standalone comment.
  createdAt?: string
  submittedAt: string | null
  isBot?: boolean
  reactions: Reaction[]
}

export type CiState = 'success' | 'failure' | 'pending' | 'none'

export type ReviewDecision = 'APPROVED' | 'CHANGES_REQUESTED' | 'REVIEW_REQUIRED' | null

export interface ReviewRequest {
  reviewer: string
  createdAt: string
}

export interface PullRequest {
  repo: string
  number: number
  title: string
  url: string
  author: string
  authorIsBot: boolean
  isDraft: boolean
  createdAt: string
  // Last activity of any kind (comments, reviews, commits, CI...). Reactions don't count.
  updatedAt: string
  reviewDecision: ReviewDecision
  ci: CiState
  inMergeQueue: boolean
  // GitHub computes mergeability lazily, so an unknown state counts as no conflicts until a later refresh.
  conflicts: boolean
  assignees: string[]
  // Users with a pending review request (GitHub removes a request once that person reviews).
  requestedReviewers: string[]
  // I've started a review that isn't submitted yet (only visible to me). Missing in older cached entries.
  pendingReview?: boolean
  // Lines added and removed. Missing in older cached entries.
  additions?: number
  deletions?: number
  reviews: Review[]
  threads: Thread[]
  comments: Comment[]
  reviewRequests: ReviewRequest[]
}

export interface ReviewedPr {
  author: string
  authorIsBot: boolean
  // Submitted times of my reviews on this PR, and of lone review comments (not a submitted review).
  myReviewTimes: string[]
  myCommentTimes: string[]
}

export interface WindowPr {
  isDraft: boolean
  state: 'OPEN' | 'CLOSED' | 'MERGED'
  createdAt: string
}

// Branches of every open PR, used to detect stacks.
export interface OpenBranch {
  repo: string
  number: number
  baseRef: string
  headRef: string
}

export interface RawDashboard {
  me: string
  repoLatest: { repo: string; latestPr: number | null; recentTitles: string[] }[]
  // Repos GitHub search can't see (so the counts, ratio and Due to review are missing them).
  searchBlocked: string[]
  allTime: { raised: number }
  myRecentPrs: WindowPr[]
  reviewedPrs: ReviewedPr[]
  openPrs: PullRequest[]
  openBranches: OpenBranch[]
}
