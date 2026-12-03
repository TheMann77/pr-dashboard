import type { CustomStatus } from '../customCards'
import { parseTitle } from '../logic/tickets'

/** A Copilot app session read from the local database, before matching against PRs. */
export interface CopilotChat {
  sessionId: string
  name: string
  repo: string
  branch: string
  defaultBranch: string
  createdAt: string
  hasPr: boolean
  running: boolean
  needsInput: boolean
}

export type ChatStatus = 'needsInput' | 'waiting' | 'inProgress'

export const CHAT_STATUS: Record<ChatStatus, CustomStatus> = {
  needsInput: { label: 'Needs input', colour: '#fbbf24', emphasis: 'action' },
  inProgress: { label: 'In progress', colour: '#a78bfa', emphasis: 'normal' },
  waiting: { label: 'Waiting on Copilot', colour: '#64748b', emphasis: 'dim' },
}

export interface ChatCard {
  id: string
  ticket: string
  description: string
  branch: string
  status: CustomStatus
  createdAt: string
}

export const chatStatus = (c: Pick<CopilotChat, 'needsInput' | 'running'>): ChatStatus =>
  c.needsInput ? 'needsInput' : c.running ? 'waiting' : 'inProgress'

/**
 * Chats for the dashboard's repos with a ticket in their name, that are on a branch of their own and don't have a PR
 * yet (one the chat opened, one of mine with the same ticket, or one of mine from the same branch).
 */
export function chatCards(
  chats: CopilotChat[],
  { repos, ticketPrefix, myTickets, myBranches }: { repos: string[]; ticketPrefix: string; myTickets: string[]; myBranches: string[] },
): ChatCard[] {
  const lower = (s: string) => s.toLowerCase()
  const repoSet = new Set(repos.map(lower))
  const tickets = new Set(myTickets)
  const branches = new Set(myBranches.map(lower))
  return chats.flatMap((c) => {
    if (!repoSet.has(lower(c.repo)) || c.hasPr) return []
    if (['main', 'master', lower(c.defaultBranch)].includes(lower(c.branch))) return []
    const { ticket, title } = parseTitle(c.name.trim(), ticketPrefix)
    if (!ticket || branches.has(`${lower(c.repo)}:${lower(c.branch)}`)) return []
    // Placeholders like PDJB-NONE are shared by unrelated work, so only numbered tickets match a PR.
    if (/\d$/.test(ticket) && tickets.has(ticket)) return []
    return [{ id: c.sessionId, ticket, description: title, branch: c.branch, status: CHAT_STATUS[chatStatus(c)], createdAt: c.createdAt }]
  })
}

const ASK_TOOLS = new Set(['ask_user'])

/**
 * Whether a session's event log (or the tail of it) ends waiting on me: a question or a permission prompt that hasn't
 * been answered. A question left open when the app closed still needs answering; a new message or stopping the chat
 * moves on from it.
 */
export function awaitingInput(log: string): boolean {
  const open = new Set<string>()
  for (const line of log.split('\n')) {
    if (!line.startsWith('{')) continue
    let e: { type?: string; data?: Record<string, unknown> }
    try {
      e = JSON.parse(line)
    } catch {
      continue
    }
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
