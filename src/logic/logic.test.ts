import { describe, expect, it } from 'vitest'
import { config } from '../config'
import { inactivity, workingDaysSince, workingWindowStart } from './dates'
import { ratioHistory } from './history'
import { buildLeaderboard } from './leaderboard'
import { columnSplit, computeRatio, ratioHue, sliderPosition } from './ratio'
import type { ChatCard } from '../copilot/chats'
import type { CustomCard } from '../customCards'
import { columnItems } from './columnItems'
import { stackGroups, type Card } from './dashboard'
import { groupStacks } from './stacks'
import { highestTicket, parseTitle } from './tickets'

describe('groupStacks', () => {
  const branch = (number: number, baseRef: string, headRef: string, repo = 'o/r') => ({ repo, number, baseRef, headRef })
  const item = (number: number, repo = 'o/r') => ({ pr: { repo, number } })
  const numbers = (groups: { pr: { number: number } }[][]) => groups.map((g) => g.map((i) => i.pr.number))

  it('groups a chain tip-first, keeping the position of its first-sorted member', () => {
    const branches = [branch(1, 'main', 'a'), branch(2, 'a', 'b'), branch(3, 'b', 'c'), branch(4, 'main', 'd')]
    expect(numbers(groupStacks([item(4), item(1), item(3), item(2)], branches))).toEqual([[4], [3, 2, 1]])
  })

  it('links through open PRs that are not shown', () => {
    const branches = [branch(1, 'main', 'a'), branch(2, 'a', 'b'), branch(3, 'b', 'c')]
    expect(numbers(groupStacks([item(1), item(3)], branches))).toEqual([[3, 1]])
  })

  it('does not link branches across repos', () => {
    const branches = [branch(1, 'main', 'a', 'o/x'), branch(2, 'a', 'b', 'o/y')]
    expect(numbers(groupStacks([item(1, 'o/x'), item(2, 'o/y')], branches))).toEqual([[1], [2]])
  })

  it('puts branching stacks in one group, and ignores bases that are not PR branches', () => {
    const branches = [branch(1, 'main', 'a'), branch(2, 'a', 'b'), branch(3, 'a', 'c'), branch(4, 'release', 'd')]
    expect(numbers(groupStacks([item(2), item(3), item(1), item(4)], branches))).toEqual([[2, 3, 1], [4]])
  })
})

describe('columnItems', () => {
  const pr = (number: number, emphasis: Card['emphasis'], day: number, linked = false, parent: number | null = null) =>
    ({ pr: { repo: 'o/r', number, createdAt: `2026-12-0${day}T00:00:00Z` }, emphasis, linked, parent: parent && `o/r#${parent}` }) as unknown as Card
  const custom = (id: string, status: CustomCard['status'], day: number) => ({ id, status, createdAt: `2026-12-0${day}T00:00:00Z` }) as CustomCard
  const ids = (items: ReturnType<typeof columnItems>) =>
    items.map((i) =>
      i.kind === 'custom'
        ? i.card.id
        : i.entries.map((e) => (e.kind === 'chat' ? e.chat.id : e.card.pr.number) + (e.on ? `(on ${e.on})` : '')).join('+'),
    )

  it('mixes custom cards in by emphasis then oldest, sorting stacks by their best full card', () => {
    const groups = [[pr(1, 'action', 2)], [pr(2, 'dim', 3, false, 3), pr(3, 'normal', 1, false, 9), pr(9, 'action', 9, true)], [pr(4, 'dim', 2)]]
    const cards = [
      custom('toAddress', 'toAddress', 1),
      custom('newNormal', { label: 'Blocked', colour: '#f87171', emphasis: 'normal' }, 5),
      custom('oldDim', 'waiting', 1),
    ]
    expect(ids(columnItems(groups, cards))).toEqual(['toAddress', '1', '2+3+9', 'newNormal', 'oldDim', '4'])
  })

  it('can list the newest first instead', () => {
    const groups = [[pr(1, 'action', 2)], [pr(2, 'dim', 3, false, 3), pr(3, 'normal', 1, false, 9), pr(9, 'action', 9, true)], [pr(4, 'dim', 2)]]
    const cards = [
      custom('toAddress', 'toAddress', 1),
      custom('newNormal', { label: 'Blocked', colour: '#f87171', emphasis: 'normal' }, 5),
      custom('oldDim', 'waiting', 1),
    ]
    expect(ids(columnItems(groups, cards, true))).toEqual(['1', 'toAddress', 'newNormal', '2+3+9', '4', 'oldDim'])
  })

  it('mixes Copilot chats in by their status emphasis', () => {
    const chat = (id: string, emphasis: Card['emphasis'], day: number) =>
      ({ id, status: { label: id, colour: '#fff', emphasis }, createdAt: `2026-12-0${day}T00:00:00Z`, chainRoot: id, depth: 0, stackedOn: null, parent: null }) as ChatCard
    const groups = [[pr(1, 'action', 2)], [pr(2, 'normal', 2)]]
    expect(ids(columnItems(groups, [], false, [chat('input', 'action', 3), chat('coding', 'normal', 1), chat('waiting', 'dim', 1)]))).toEqual([
      '1',
      'input',
      'coding',
      '2',
      'waiting',
    ])
  })

  const chat = (id: string, emphasis: Card['emphasis'], chainRoot: string, stackedOn: string | null, parent: string | null) =>
    ({ id, ticket: id, status: { label: id, colour: '#fff', emphasis }, createdAt: '2026-12-09T00:00:00Z', chainRoot, depth: 0, stackedOn, parent }) as ChatCard

  it('puts chains of chats on top of the PR stack they branch from, sorting the stack by them too', () => {
    const chats = [chat('c', 'action', 'c', 'o/r#2', 'o/r#2'), chat('d', 'dim', 'c', 'o/r#2', 'c'), chat('e', 'dim', 'e', null, null), chat('f', 'dim', 'e', null, 'e')]
    expect(ids(columnItems([[pr(1, 'normal', 1)], [pr(2, 'dim', 2)]], [], false, chats))).toEqual(['d+c+2', '1', 'f+e'])
  })

  it('labels forks, continuing the stack with PRs before chats', () => {
    // 3 and 4 are built on 2, and chat c on 2 too; chat d is built on 3.
    const group = [pr(4, 'normal', 4, false, 2), pr(3, 'normal', 3, false, 2), pr(2, 'normal', 2)]
    const chats = [chat('c', 'normal', 'c', 'o/r#2', 'o/r#2'), chat('d', 'normal', 'd', 'o/r#3', 'o/r#3')]
    expect(ids(columnItems([group], [], false, chats))).toEqual(['c(on #2)+4(on #2)+d+3+2'])
  })
})

describe('stackGroups', () => {
  const branch = (number: number, baseRef: string, headRef: string) => ({ repo: 'o/r', number, baseRef, headRef })
  const card = (number: number) => ({ pr: { repo: 'o/r', number, createdAt: `2026-11-${10 + number}T00:00:00Z` }, emphasis: 'normal' }) as unknown as Card
  const shown = (groups: Card[][]) => groups.map((g) => g.map((c) => (c.linked ? `(${c.pr.number})` : c.pr.number)))

  it('adds PRs from the other column that a card is stacked on, below it', () => {
    // 1 <- 2 <- 3 <- 4, with 2 and 4 mine.
    const branches = [branch(1, 'main', 'a'), branch(2, 'a', 'b'), branch(3, 'b', 'c'), branch(4, 'c', 'd'), branch(5, 'main', 'e')]
    expect(shown(stackGroups([card(2), card(4)], [card(1), card(3), card(5)], branches))).toEqual([[4, '(3)', 2, '(1)']])
    expect(shown(stackGroups([card(1), card(3), card(5)], [card(2), card(4)], branches))).toEqual([[5], [3, '(2)', 1]])
  })

  it('only adds PRs from the other column that a card here is built on, and records what each card is built on', () => {
    // 2 (theirs) and 3 (mine) are both built on 1 (mine).
    const branches = [branch(1, 'main', 'a'), branch(2, 'a', 'b'), branch(3, 'a', 'c')]
    const groups = stackGroups([card(1), card(3)], [card(2)], branches)
    expect(shown(groups)).toEqual([[3, 1]])
    expect(groups[0].map((c) => c.parent)).toEqual(['o/r#1', null])
  })
})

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
    const reviewed = [23, 26, 30].map((d) => ({ author: 'x', authorIsBot: false, myReviewTimes: [at(d)], myCommentTimes: [] }))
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
    expect(parseTitle('Feat/pdjb 2030 remove journey', 'PDJB')).toEqual({ ticket: 'PDJB-2030', title: 'remove journey' })
    expect(parseTitle('[PDJB_1785] Update footer', 'PDJB')).toEqual({ ticket: 'PDJB-1785', title: 'Update footer' })
    expect(parseTitle('Follow-up to PDJB-12 fix', 'PDJB')).toEqual({ ticket: 'PDJB-12', title: 'Follow-up to PDJB-12 fix' })
    expect(parseTitle('pdjb fix thing', 'PDJB')).toEqual({ ticket: null, title: 'pdjb fix thing' })
    expect(parseTitle('XPDJB-1: thing', 'PDJB').ticket).toBeNull()
    expect(parseTitle('PDJB-1: thing', '')).toEqual({ ticket: null, title: 'PDJB-1: thing' })
  })

  it('finds the highest ticket', () => {
    expect(highestTicket(['PDJB-2156: a', 'PDJB-NONE: b', 'Release', 'PDJB-2280: c'], 'PDJB')).toBe('PDJB-2280')
    expect(highestTicket(['Release'], 'PDJB')).toBeNull()
    expect(highestTicket(['PDJB-2156: a', 'Fix/pdjb 2300 b'], 'PDJB')).toBe('PDJB-2300')
  })
})

describe('leaderboard', () => {
  it('lists configured people, ignores me/ignored/bots, sorts by days with never first, and colours by category', () => {
    const entries = buildLeaderboard(
      [
        { author: 'AEPR', authorIsBot: false, myReviewTimes: ['2026-11-25T10:00:00Z'], myCommentTimes: [] },
        { author: 'AEPR', authorIsBot: false, myReviewTimes: ['2026-11-20T10:00:00Z'], myCommentTimes: [] },
        { author: 'rowanhill', authorIsBot: false, myReviewTimes: ['2026-11-23T10:00:00Z'], myCommentTimes: [] },
        { author: 'dependabot', authorIsBot: true, myReviewTimes: ['2026-11-01T10:00:00Z'], myCommentTimes: [] },
        { author: 'yiddisherkop', authorIsBot: false, myReviewTimes: ['2026-11-01T10:00:00Z'], myCommentTimes: [] },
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

  it('ignores PRs where I only commented without submitting a review', () => {
    const entries = buildLeaderboard(
      [{ author: 'alice', authorIsBot: false, myReviewTimes: [], myCommentTimes: [] }],
      'TheMann77',
      MON,
      { ...config, people: { TomHanmer29: 'team' } },
    )
    expect(entries.map((e) => e.login)).toEqual(['TomHanmer29'])
  })
})
