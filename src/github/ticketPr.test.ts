import { describe, expect, it } from 'vitest'
import { exactTicket, latestMerged, type MergedPr } from './ticketPr'

describe('ticketPr', () => {
  it('accepts only an exact ticket', () => {
    expect(exactTicket(' pdjb 1234 ', 'PDJB')).toBe('PDJB-1234')
    expect(exactTicket('PDJB-12', 'PDJB')).toBe('PDJB-12')
    expect(exactTicket('PDJB-', 'PDJB')).toBeNull()
    expect(exactTicket('PDJB-1234 fix', 'PDJB')).toBeNull()
  })

  it('picks the latest merged PR for exactly that ticket, with its title (without the ticket) and author', () => {
    const user = (login: string) => ({ login, __typename: 'User' })
    const prs = [
      { title: 'PDJB-1234: Old change', mergedAt: '2026-11-01T00:00:00Z', author: user('bob') },
      { title: 'PDJB-1234: Change user page', mergedAt: '2026-11-20T00:00:00Z', author: user('alice') },
      { title: 'PDJB-12345: Other ticket', mergedAt: '2026-11-25T00:00:00Z', author: user('carol') },
      { title: 'PDJB-1234: Never merged', mergedAt: null, author: user('dave') },
    ]
    expect(latestMerged(prs, 'PDJB-1234', 'PDJB')).toEqual({ title: 'Change user page', author: 'alice' })
    expect(latestMerged(prs, 'PDJB-999', 'PDJB')).toBeNull()
  })

  it('does not suggest bots or deleted users as the author', () => {
    const merged = (author: MergedPr['author']) => [{ title: 'PDJB-1: Bump', mergedAt: '2026-11-01T00:00:00Z', author }]
    expect(latestMerged(merged({ login: 'dependabot', __typename: 'Bot' }), 'PDJB-1', 'PDJB')?.author).toBeNull()
    expect(latestMerged(merged(null), 'PDJB-1', 'PDJB')?.author).toBeNull()
  })
})
