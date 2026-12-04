import { readFileSync } from 'node:fs'
import initSqlJs from 'sql.js'
import { describe, expect, it } from 'vitest'
import { awaitingInput, chatCards, CHAT_STATUS, runningFromLog, type CopilotChat } from './chats'
import { applyWal } from './wal'

describe('applyWal', async () => {
  // Made by real SQLite (page size 1024): t = [0] in the database file, then three commits in the WAL, of one, two
  // and one frames: insert 1 into t; create table u; insert 'a' into u.
  const db = new Uint8Array(readFileSync(new URL('./fixtures/wal.db', import.meta.url)))
  const wal = new Uint8Array(readFileSync(new URL('./fixtures/wal.db-wal', import.meta.url)))
  const SQL = await initSqlJs()
  const FRAME = 24 + 1024
  const query = (bytes: Uint8Array, sql: string) => {
    const conn = new SQL.Database(bytes)
    try {
      return conn.exec(sql)[0]?.values.flat() ?? []
    } finally {
      conn.close()
    }
  }
  const tables = (bytes: Uint8Array) => query(bytes, "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")

  it('includes every committed change', () => {
    const merged = applyWal(db, wal)
    expect(query(merged, 'SELECT x FROM t')).toEqual([0, 1])
    expect(query(merged, 'SELECT y FROM u')).toEqual(['a'])
  })

  it('reads just the database file without a WAL', () => {
    expect(query(applyWal(db, null), 'SELECT x FROM t')).toEqual([0])
    expect(tables(applyWal(db, null))).toEqual(['t'])
  })

  it('drops a commit that was only partly written', () => {
    const merged = applyWal(db, wal.slice(0, 32 + 2 * FRAME))
    expect(query(merged, 'SELECT x FROM t')).toEqual([0, 1])
    expect(tables(merged)).toEqual(['t'])
  })

  it('stops at a frame with a bad checksum', () => {
    const torn = wal.slice()
    torn[32 + 2 * FRAME + 24 + 100] ^= 0xff
    expect(tables(applyWal(db, torn))).toEqual(['t'])
  })

  it('leaves its inputs alone', () => {
    const before = [db.slice(), wal.slice()]
    applyWal(db, wal)
    expect([db, wal]).toEqual(before)
  })
})

describe('awaitingInput', () => {
  const log = (...events: object[]) => events.map((e) => JSON.stringify(e)).join('\n')
  const ask = (id: string) => ({ type: 'tool.execution_start', data: { toolName: 'ask_user', toolCallId: id } })
  const done = (id: string) => ({ type: 'tool.execution_complete', data: { toolCallId: id } })

  it('is waiting on an unanswered question or permission prompt', () => {
    expect(awaitingInput(log(ask('a')))).toBe(true)
    expect(awaitingInput(log({ type: 'permission.requested', data: { requestId: 'p' } }))).toBe(true)
  })

  it('is not waiting once answered, or for other tools', () => {
    expect(awaitingInput(log(ask('a'), done('a')))).toBe(false)
    expect(awaitingInput(log({ type: 'permission.requested', data: { requestId: 'p' } }, { type: 'permission.completed', data: { requestId: 'p' } }))).toBe(false)
    expect(awaitingInput(log({ type: 'tool.execution_start', data: { toolName: 'powershell', toolCallId: 'x' } }))).toBe(false)
  })

  it('still waits on a question left open when the app closed', () => {
    expect(awaitingInput(log(ask('a'), { type: 'session.resume' }, { type: 'session.shutdown' }))).toBe(true)
  })

  it('moves on from a question after a new message or stopping', () => {
    expect(awaitingInput(log(ask('a'), { type: 'user.message' }))).toBe(false)
    expect(awaitingInput(log(ask('a'), { type: 'abort' }))).toBe(false)
    expect(awaitingInput(log(ask('a'), { type: 'abort' }, ask('b')))).toBe(true)
  })

  it('skips lines it cannot parse, like a cut-off first line', () => {
    expect(awaitingInput(`"toolCallId":"z"}}\n${log(ask('a'))}\n{"type":`)).toBe(true)
  })
})

describe('runningFromLog', () => {
  const log = (...events: object[]) => events.map((e) => JSON.stringify(e)).join('\n')
  const start = { type: 'assistant.turn_start' }
  const end = { type: 'assistant.turn_end' }
  const reply = (tools: number) => ({ type: 'assistant.message', data: { toolRequests: Array(tools).fill({}) } })

  it('is running mid-turn and between tool turns', () => {
    expect(runningFromLog(log({ type: 'user.message' }))).toBe(true)
    expect(runningFromLog(log(start, reply(1), end))).toBe(true)
  })

  it('stops after a final reply, even with compaction afterwards', () => {
    expect(runningFromLog(log(start, reply(1), end, start, reply(0), end, { type: 'session.compaction_complete' }))).toBe(false)
  })

  it('stops when the chat is stopped or the app shuts down', () => {
    expect(runningFromLog(log(start, reply(1), { type: 'abort' }))).toBe(false)
    expect(runningFromLog(log(start, reply(1), { type: 'session.shutdown' }))).toBe(false)
  })
})

describe('chatCards', () => {
  const chat = (over: Partial<CopilotChat>): CopilotChat => ({
    sessionId: 's',
    name: 'PDJB-100: Do a thing',
    repo: 'org/app',
    branch: 'feat/PDJB-100-thing',
    baseBranch: 'origin/main',
    defaultBranch: 'main',
    createdAt: '2026-12-01T00:00:00Z',
    hasPr: false,
    running: false,
    needsInput: false,
    ...over,
  })
  const openBranches = [
    { repo: 'org/app', number: 7, baseRef: 'main', headRef: 'feat/PDJB-100-first' },
    { repo: 'org/app', number: 8, baseRef: 'main', headRef: 'feat/other' },
  ]
  const opts = { repos: ['org/app'], ticketPrefix: 'PDJB', openBranches }
  const shown = (chats: CopilotChat[]) => chatCards(chats, opts).map((c) => c.id)

  it('makes a card from the ticket and description in the chat name', () => {
    expect(chatCards([chat({})], opts)).toEqual([
      {
        id: 's',
        repo: 'org/app',
        ticket: 'PDJB-100',
        description: 'Do a thing',
        branch: 'feat/PDJB-100-thing',
        status: CHAT_STATUS.inProgress,
        createdAt: '2026-12-01T00:00:00Z',
        chainRoot: 's',
        depth: 0,
        stackedOn: null,
        parent: null,
      },
    ])
  })

  it('needs a ticket, one of the repos and a branch of its own', () => {
    expect(shown([chat({ name: '1709: Manage users' })])).toEqual([])
    expect(shown([chat({ repo: 'org/other' })])).toEqual([])
    expect(shown([chat({ branch: 'main' }), chat({ branch: 'develop', defaultBranch: 'develop' })])).toEqual([])
    expect(shown([chat({ repo: 'Org/App' })])).toEqual(['s'])
  })

  it('leaves out chats that already have a PR, but not ones sharing a ticket with a PR on another branch', () => {
    expect(shown([chat({ hasPr: true })])).toEqual([])
    expect(shown([chat({ branch: 'feat/other' })])).toEqual([])
    expect(shown([chat({ branch: 'feat/PDJB-100-second' })])).toEqual(['s'])
  })

  it('stacks a chat on the open PR its branch was made from', () => {
    const stackedOn = (baseBranch: string) => chatCards([chat({ baseBranch })], opts)[0].stackedOn
    expect(stackedOn('origin/feat/PDJB-100-first')).toBe('org/app#7')
    expect(stackedOn('feat/PDJB-100-first')).toBe('org/app#7')
    expect(stackedOn('origin/main')).toBeNull()
  })

  it('chains chats made from each other, down to the PR under the bottom one', () => {
    const chain = (bottomBase: string) =>
      chatCards(
        [
          chat({ sessionId: 'top', branch: 'feat/PDJB-100-c', baseBranch: 'feat/PDJB-100-b' }),
          chat({ sessionId: 'mid', branch: 'feat/PDJB-100-b', baseBranch: 'origin/feat/PDJB-100-a' }),
          chat({ sessionId: 'bottom', branch: 'feat/PDJB-100-a', baseBranch: bottomBase }),
        ],
        opts,
      ).map((c) => [c.id, c.chainRoot, c.depth, c.stackedOn, c.parent])
    expect(chain('feat/PDJB-100-first')).toEqual([
      ['top', 'bottom', 2, 'org/app#7', 'mid'],
      ['mid', 'bottom', 1, 'org/app#7', 'bottom'],
      ['bottom', 'bottom', 0, 'org/app#7', 'org/app#7'],
    ])
    expect(chain('main').map(([, , , pr]) => pr)).toEqual([null, null, null])
  })

  it('survives chats branched from each other in a loop', () => {
    const loop = [chat({ sessionId: 'a', branch: 'x', baseBranch: 'y' }), chat({ sessionId: 'b', branch: 'y', baseBranch: 'x' })]
    expect(chatCards(loop, opts).map((c) => c.id)).toEqual(['a', 'b'])
  })

  it('shows input needed over Copilot working', () => {
    const status = (c: Partial<CopilotChat>) => chatCards([chat(c)], opts)[0].status
    expect(status({ needsInput: true, running: true })).toBe(CHAT_STATUS.needsInput)
    expect(status({ running: true })).toBe(CHAT_STATUS.waiting)
  })
})
