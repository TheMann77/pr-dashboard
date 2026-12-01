import { describe, expect, it } from 'vitest'
import { config } from '../config'
import { inactivity, workingDaysSince, workingWindowStart } from './dates'
import { ratioHistory } from './history'
import { buildLeaderboard } from './leaderboard'
import { columnSplit, computeRatio, ratioHue, sliderPosition } from './ratio'
import { highestTicket, parseTitle } from './tickets'

// 2026-11-30 is a Monday.
const MON = new Date(2026, 10, 30, 15)

describe('dates', () => {
  it('window of 5 working days on a Monday starts the previous Tuesday', () => {
    expect(workingWindowStart(MON, 5)).toEqual(new Date(2026, 10, 24))
  })

  it('window skips a weekend "today"', () => {
    expect(workingWindowStart(new Date(2026, 10, 29, 12), 5)).toEqual(new Date(2026, 10, 23))
  })

  it('counts working days since', () => {
    expect(workingDaysSince(new Date(2026, 10, 30, 9), MON)).toBe(0)
    expect(workingDaysSince(new Date(2026, 10, 27, 9), MON)).toBe(1)
    expect(workingDaysSince(new Date(2026, 10, 23, 9), MON)).toBe(5)
  })

  it('colours inactivity by working days', () => {
    const t = { amber: 3, red: 5 }
    expect(inactivity(new Date(2026, 10, 26, 9).toISOString(), MON, t)).toBe('ok')
    expect(inactivity(new Date(2026, 10, 25, 9).toISOString(), MON, t)).toBe('amber')
    expect(inactivity(new Date(2026, 10, 23, 9).toISOString(), MON, t)).toBe('red')
  })
})

describe('ratio history', () => {
  it('computes the rolling ratio now and at the end of each previous working day', () => {
    const at = (day: number) => new Date(2026, 10, day, 12).toISOString()
    const pr = (day: number, state: 'OPEN' | 'CLOSED' = 'OPEN') => ({ isDraft: false, state, createdAt: at(day) })
    const myPrs = [pr(30), pr(25), pr(20), pr(26, 'CLOSED')]
    const reviewed = [23, 26, 30].map((d) => ({ author: 'x', authorIsBot: false, myReviewTimes: [at(d)] }))
    // Now: Tue 24 onwards → 2/2. End of Fri 27: Mon 23–Fri 27 → 2/1. End of Thu 26: Fri 20–Thu 26 → 2/2.
    expect(ratioHistory(myPrs, reviewed, MON, 5, 2)).toEqual([1, 2, 1])
  })
})

describe('ratio', () => {
  it('handles edge cases', () => {
    expect(computeRatio(0, 0)).toBeNull()
    expect(computeRatio(3, 0)).toBe(Infinity)
    expect(computeRatio(3, 2)).toBe(1.5)
  })

  it('maps to a log-scale slider', () => {
    expect(sliderPosition(0.5)).toBe(0.25)
    expect(sliderPosition(1)).toBe(0.5)
    expect(sliderPosition(2)).toBe(0.75)
    expect(sliderPosition(16)).toBe(1)
    expect(sliderPosition(0)).toBe(0)
    expect(sliderPosition(null)).toBe(0.5)
    expect(sliderPosition(Infinity)).toBe(1)
  })

  it('colours green at 1 and red at the extremes', () => {
    expect(ratioHue(1)).toBe(140)
    expect(ratioHue(2)).toBe(30)
    expect(ratioHue(0.5)).toBe(30)
    expect(ratioHue(4)).toBe(0)
    expect(ratioHue(0)).toBe(0)
  })

  it('clamps the column split', () => {
    expect(columnSplit(0, [0.2, 0.8])).toBe(0.2)
    expect(columnSplit(Infinity, [0.2, 0.8])).toBe(0.8)
    expect(columnSplit(2, [0.2, 0.8])).toBe(0.75)
  })
})

describe('tickets', () => {
  it('parses ticket prefixes', () => {
    expect(parseTitle('PDJB-2156: Drop passcode table', 'PDJB')).toEqual({ ticket: 'PDJB-2156', title: 'Drop passcode table' })
    expect(parseTitle('PDJB-NONE: Creates thing', 'PDJB')).toEqual({ ticket: 'PDJB-NONE', title: 'Creates thing' })
    expect(parseTitle('Release main to nft #63', 'PDJB')).toEqual({ ticket: null, title: 'Release main to nft #63' })
  })

  it('finds the highest ticket', () => {
    expect(highestTicket(['PDJB-2156: a', 'PDJB-NONE: b', 'Release', 'PDJB-2280: c'], 'PDJB')).toBe('PDJB-2280')
    expect(highestTicket(['Release'], 'PDJB')).toBeNull()
  })
})

describe('leaderboard', () => {
  it('lists configured people, ignores me/ignored/bots, sorts by days with never first, and colours by category', () => {
    const entries = buildLeaderboard(
      [
        { author: 'AEPR', authorIsBot: false, myReviewTimes: ['2026-11-25T10:00:00Z'] },
        { author: 'AEPR', authorIsBot: false, myReviewTimes: ['2026-11-20T10:00:00Z'] },
        { author: 'rowanhill', authorIsBot: false, myReviewTimes: ['2026-11-23T10:00:00Z'] },
        { author: 'dependabot', authorIsBot: true, myReviewTimes: ['2026-11-01T10:00:00Z'] },
        { author: 'yiddisherkop', authorIsBot: false, myReviewTimes: ['2026-11-01T10:00:00Z'] },
      ],
      'TheMann77',
      MON,
      { ...config, people: { AEPR: 'team', rowanhill: 'nonDev', TomHanmer29: 'team', TheMann77: 'team' } },
    )
    expect(entries).toEqual([
      { login: 'TomHanmer29', category: 'team', days: null, heat: 'red' },
      { login: 'rowanhill', category: 'nonDev', days: 5, heat: 'green' },
      { login: 'AEPR', category: 'team', days: 3, heat: 'amber' },
    ])
  })
})
