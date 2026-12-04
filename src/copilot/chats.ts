import type { CustomStatus } from '../customCards'
import type { OpenBranch } from '../types'
import { parseTitle } from '../logic/tickets'

/** A Copilot app session read from the local database, before matching against PRs. */
export interface CopilotChat {
  sessionId: string
  name: string
  repo: string
  branch: string
  // The branch the chat's branch was made from.
  baseBranch: string
  defaultBranch: string
  createdAt: string
  hasPr: boolean
  // The PR the chat opened, if it's still open.
  openPrNumber: number | null
  running: boolean
  needsInput: boolean
  // Local changes that aren't on GitHub yet: changes not committed, and commits not pushed.
  uncommitted: boolean
  unpushed: boolean
  // The repo's main checkout on this computer.
  repoPath: string
}

export type ChatStatus = 'needsInput' | 'waiting' | 'inProgress'

export const CHAT_STATUS: Record<ChatStatus, CustomStatus> = {
  needsInput: { label: 'Needs input', colour: '#fbbf24', emphasis: 'action' },
  inProgress: { label: 'In progress', colour: '#a78bfa', emphasis: 'normal' },
  waiting: { label: 'Waiting on Copilot', colour: '#64748b', emphasis: 'dim' },
}

export interface ChatCard {
  id: string
  repo: string
  ticket: string
  description: string
  branch: string
  status: CustomStatus
  createdAt: string
  // Chats branched from each other form a chain. chainRoot is the chat at the bottom of it (its own id if it wasn't made
  // from another chat's branch) and depth how many chats are below this one. stackedOn is the open PR ("owner/repo#123")
  // whose branch the bottom chat was made from, if any.
  chainRoot: string
  depth: number
  stackedOn: string | null
  // The chat directly below this one in its chain, else the PR it's stacked on.
  parent: string | null
}

export const chatStatus = (c: Pick<CopilotChat, 'needsInput' | 'running'>): ChatStatus =>
  c.needsInput ? 'needsInput' : c.running ? 'waiting' : 'inProgress'

/**
 * Chats for the dashboard's repos with a ticket in their name, that are on a branch of their own without a PR yet
 * (one the chat opened, or any open PR from the same branch). A PR for the same ticket on another branch doesn't
 * count, since a ticket can have several PRs. Chats made from another shown chat's branch are chained onto it.
 */
export function chatCards(
  chats: CopilotChat[],
  { repos, ticketPrefix, openBranches }: { repos: string[]; ticketPrefix: string; openBranches: OpenBranch[] },
): ChatCard[] {
  const lower = (s: string) => s.toLowerCase()
  const repoSet = new Set(repos.map(lower))
  const prByHead = new Map(openBranches.map((b) => [`${lower(b.repo)}:${b.headRef}`, `${b.repo}#${b.number}`]))
  const shown = chats.flatMap((c) => {
    if (!repoSet.has(lower(c.repo)) || c.hasPr || prByHead.has(`${lower(c.repo)}:${c.branch}`)) return []
    if (['main', 'master', lower(c.defaultBranch)].includes(lower(c.branch))) return []
    const { ticket, title } = parseTitle(c.name.trim(), ticketPrefix)
    if (!ticket) return []
    return [
      {
        id: c.sessionId,
        repo: c.repo,
        ticket,
        description: title,
        branch: c.branch,
        status: CHAT_STATUS[chatStatus(c)],
        createdAt: c.createdAt,
        base: `${lower(c.repo)}:${c.baseBranch.replace(/^origin\//, '')}`,
      },
    ]
  })
  const byBranch = new Map(shown.map((c) => [`${lower(c.repo)}:${c.branch}`, c]))
  return shown.map(({ base, ...card }) => {
    let bottom = { ...card, base }
    let depth = 0
    const seen = new Set([card.id])
    for (let below = byBranch.get(base); below && !seen.has(below.id); below = byBranch.get(below.base)) {
      seen.add(below.id)
      bottom = below
      depth++
    }
    const stackedOn = prByHead.get(bottom.base) ?? null
    return { ...card, chainRoot: bottom.id, depth, stackedOn, parent: byBranch.get(base)?.id ?? (depth === 0 ? stackedOn : null) }
  })
}

/** A chat working on an open PR's branch, shown inside that PR's card while it's doing something or has local changes. */
export interface PrChat {
  id: string
  // The chat's name, for the tooltip.
  description: string
  branch: string
  status: CustomStatus
  // Why it's shown besides its status, e.g. 'unpushed commits'.
  notes: string[]
}

/**
 * Chats on an open PR's branch (the PR the chat opened, or any open PR from the same branch), keyed by the PR
 * ("owner/repo#123"). Only chats that need input, are running, or have changes that aren't pushed are included.
 * A chat on the default branch (e.g. a review run from the main checkout) goes on the open PRs for the ticket in its
 * name, preferring its own repo, while it needs input or is running; the checkout's local changes aren't its own.
 */
export function prChats(
  chats: CopilotChat[],
  {
    repos,
    ticketPrefix,
    openBranches,
    prTickets = new Map(),
  }: { repos: string[]; ticketPrefix: string; openBranches: OpenBranch[]; prTickets?: Map<string, string | null> },
): Map<string, PrChat[]> {
  const lower = (s: string) => s.toLowerCase()
  const repoSet = new Set(repos.map(lower))
  const prByHead = new Map(openBranches.map((b) => [`${lower(b.repo)}:${b.headRef}`, `${b.repo}#${b.number}`]))
  const prByNumber = new Map(openBranches.map((b) => [`${lower(b.repo)}#${b.number}`, `${b.repo}#${b.number}`]))
  const prsByTicket = new Map<string, string[]>()
  for (const [pr, ticket] of prTickets) if (ticket) prsByTicket.set(ticket, [...(prsByTicket.get(ticket) ?? []), pr])
  const out = new Map<string, PrChat[]>()
  for (const c of [...chats].sort((a, b) => a.createdAt.localeCompare(b.createdAt))) {
    if (!repoSet.has(lower(c.repo))) continue
    const name = c.name.trim()
    let prs: string[]
    let notes: string[] = []
    if (['main', 'master', lower(c.defaultBranch)].includes(lower(c.branch))) {
      const { ticket } = parseTitle(name, ticketPrefix)
      if (!ticket || !(c.needsInput || c.running)) continue
      const all = prsByTicket.get(ticket) ?? []
      const own = all.filter((pr) => lower(pr).startsWith(`${lower(c.repo)}#`))
      prs = own.length ? own : all
    } else {
      const pr = prByHead.get(`${lower(c.repo)}:${c.branch}`) ?? (c.openPrNumber === null ? undefined : prByNumber.get(`${lower(c.repo)}#${c.openPrNumber}`))
      if (!pr || !(c.needsInput || c.running || c.unpushed || c.uncommitted)) continue
      prs = [pr]
      notes = [c.unpushed && 'unpushed commits', c.uncommitted && 'uncommitted changes'].filter((n): n is string => !!n)
    }
    const chat = { id: c.sessionId, description: name, branch: c.branch, status: CHAT_STATUS[chatStatus(c)], notes }
    for (const pr of prs) out.set(pr, [...(out.get(pr) ?? []), chat])
  }
  return out
}

const ASK_TOOLS = new Set(['ask_user'])

/**
 * Whether a session's event log (or the tail of it) ends waiting on me: a question or a permission prompt that hasn't
 * been answered. A question left open when the app closed still needs answering; a new message or stopping the chat
 * moves on from it.
 */
export function awaitingInput(log: string): boolean {
  const open = new Set<string>()
  for (const e of logEvents(log)) {
    const d = e.data ?? {}
    switch (e.type) {
      case 'tool.execution_start':
        if (ASK_TOOLS.has(d.toolName as string)) open.add(`tool:${d.toolCallId}`)
        break
      case 'tool.execution_complete':
        open.delete(`tool:${d.toolCallId}`)
        break
      case 'permission.requested':
        open.add(`perm:${d.requestId}`)
        break
      case 'permission.completed':
        open.delete(`perm:${d.requestId}`)
        break
      case 'user.message':
      case 'abort':
        open.clear()
    }
  }
  return open.size > 0
}

/**
 * Whether a session's event log (or the tail of it) shows Copilot mid-run. The app's own running flag can be left
 * unset when a message is sent while Copilot is working, so the log is the more reliable signal. A run ends with a
 * turn whose reply asks for no more tools, or when the chat is stopped or the app shuts down.
 */
export function runningFromLog(log: string): boolean {
  let running = false
  let finalReply = false
  for (const e of logEvents(log)) {
    switch (e.type) {
      case 'user.message':
      case 'assistant.turn_start':
        running = true
        finalReply = false
        break
      case 'assistant.message':
        finalReply = !(e.data?.toolRequests as unknown[] | undefined)?.length
        break
      case 'assistant.turn_end':
        if (finalReply) running = false
        break
      case 'abort':
      case 'session.shutdown':
        running = false
    }
  }
  return running
}

// Git commands that change what a branch points at locally, so leave commits to push.
const GIT_CHANGES = new Set(['commit', 'rebase', 'merge', 'cherry-pick', 'reset', 'revert', 'am'])

/** The git subcommands in a shell command line, in order: `git -C dir commit -m x; git push` gives commit, push. */
export function gitSubcommands(command: string): string[] {
  return command.split(/;|&&|\|\||\||\n/).flatMap((part) => {
    const words = part.trim().replace(/^&\s*/, '').split(/\s+/)
    if (words[0] !== 'git') return []
    for (let i = 1; i < words.length; i++) {
      if (words[i] === '-C' || words[i] === '-c') i++
      else if (!words[i].startsWith('-')) return [words[i]]
    }
    return []
  })
}

/**
 * A guess, from a session's event log (or the tail of it), at whether Copilot has left commits unpushed: it ran a
 * command that commits (or rebases, resets etc.) after its last successful push. Misses commits made outside the
 * chat, so the branch's git refs are used instead when the dashboard can read them.
 */
export function unpushedFromLog(log: string): boolean {
  const pending = new Map<string, string[]>()
  let unpushed = false
  for (const e of logEvents(log)) {
    const d = e.data ?? {}
    const id = d.toolCallId as string
    if (e.type === 'tool.execution_start') {
      const command = (d.arguments as { command?: unknown } | undefined)?.command
      const subs = typeof command === 'string' ? gitSubcommands(command) : []
      if (subs.some((s) => s === 'push' || GIT_CHANGES.has(s))) pending.set(id, subs)
    } else if (e.type === 'tool.execution_complete' && pending.has(id)) {
      const ok = d.success !== false && ((d.shellExecution as { exitCode?: number } | undefined)?.exitCode ?? 0) === 0
      const subs = pending.get(id)!
      // A failed command most likely failed at its last step, e.g. a commit with nothing to commit.
      for (const s of ok || !GIT_CHANGES.has(subs[subs.length - 1]) ? subs : subs.slice(0, -1)) {
        if (GIT_CHANGES.has(s)) unpushed = true
        else if (s === 'push' && ok) unpushed = false
      }
      pending.delete(id)
    }
  }
  return unpushed
}

function* logEvents(log: string): Generator<{ type?: string; data?: Record<string, unknown> }> {
  for (const line of log.split('\n')) {
    if (!line.startsWith('{')) continue
    try {
      yield JSON.parse(line)
    } catch {
      continue
    }
  }
}
