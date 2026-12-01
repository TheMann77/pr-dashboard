import { describe, expect, it } from 'vitest'
import type { PullRequest } from '../types'
import { isFresh } from './detailCache'

const ME = 'me'
const MIN = 60 * 1000
const pr = (overrides: Partial<PullRequest> = {}): PullRequest => ({
  repo: 'o/r',
  number: 1,
  title: '',
  url: '',
  author: 'alice',
  authorIsBot: false,
  isDraft: false,
  createdAt: '',
  updatedAt: '',
  reviewDecision: null,
  ci: 'none',
  inMergeQueue: false,
  assignees: [],
  reviews: [],
  threads: [],
  comments: [],
  reviewRequests: [],
  ...overrides,
})
const entry = (p: PullRequest, ageMin: number) => ({ updatedAt: 'u1', fetchedAt: 1_000_000_000 - ageMin * MIN, pr: p })
const NOW = 1_000_000_000

describe('detail cache freshness', () => {
  it('always refetches when updatedAt changes', () => {
    expect(isFresh(entry(pr(), 0), 'u2', ME, NOW)).toBe(false)
  })

  it('keeps uninvolved PRs until updatedAt changes, but re-checks ones where reactions matter', () => {
    expect(isFresh(entry(pr(), 600), 'u1', ME, NOW)).toBe(true)
    const reviewedByMe = pr({ reviews: [{ author: ME, state: 'COMMENTED', body: '', submittedAt: 'x', reactions: [] }] })
    expect(isFresh(entry(reviewedByMe, 20), 'u1', ME, NOW)).toBe(true)
    expect(isFresh(entry(reviewedByMe, 31), 'u1', ME, NOW)).toBe(false)
    expect(isFresh(entry(pr({ author: ME }), 4), 'u1', ME, NOW)).toBe(true)
    expect(isFresh(entry(pr({ author: ME }), 6), 'u1', ME, NOW)).toBe(false)
  })
})
