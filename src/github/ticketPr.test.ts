import { describe, expect, it } from 'vitest'
import { exactTicket, latestMergedTitle } from './ticketPr'

describe('ticketPr', () => {
  it('accepts only an exact ticket', () => {
    expect(exactTicket(' pdjb 1234 ', 'PDJB')).toBe('PDJB-1234')
    expect(exactTicket('PDJB-12', 'PDJB')).toBe('PDJB-12')
    expect(exactTicket('PDJB-', 'PDJB')).toBeNull()
    expect(exactTicket('PDJB-1234 fix', 'PDJB')).toBeNull()
  })

  it('picks the latest merged PR for exactly that ticket, without the ticket', () => {
    const prs = [
      { title: 'PDJB-1234: Old change', mergedAt: '2026-11-01T00:00:00Z' },
      { title: 'PDJB-1234: Change user page', mergedAt: '2026-11-20T00:00:00Z' },
      { title: 'PDJB-12345: Other ticket', mergedAt: '2026-11-25T00:00:00Z' },
      { title: 'PDJB-1234: Never merged', mergedAt: null },
    ]
    expect(latestMergedTitle(prs, 'PDJB-1234', 'PDJB')).toBe('Change user page')
    expect(latestMergedTitle(prs, 'PDJB-999', 'PDJB')).toBeNull()
  })
})
