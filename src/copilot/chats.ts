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
  repo: string
  ticket: string
  description: string
  branch: string
  status: CustomStatus
  createdAt: string
  // The open PR ("owner/repo#123") whose branch this chat's branch was made from, if any.
  stackedOn: string | null
}

export const chatStatus = (c: Pick<CopilotChat, 'needsInput' | 'running'>): ChatStatus =>
  c.needsInput ? 'needsInput' : c.running ? 'waiting' : 'inProgress'

/**
 * Chats for the dashboard's repos with a ticket in their name, that are on a branch of their own without a PR yet
 * (one the chat opened, or any open PR from the same branch). A PR for the same ticket on another branch doesn't
 * count, since a ticket can have several PRs.
 */
export function chatCards(
  chats: CopilotChat[],
  { repos, ticketPrefix, openBranches }: { repos: string[]; ticketPrefix: string; openBranches: OpenBranch[] },
): ChatCard[] {
  const lower = (s: string) => s.toLowerCase()
  const repoSet = new Set(repos.map(lower))
  const prByHead = new Map(openBranches.map((b) => [`${lower(b.repo)}:${b.headRef}`, `${b.repo}#${b.number}`]))
  return chats.flatMap((c) => {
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
        stackedOn: prByHead.get(`${lower(c.repo)}:${c.baseBranch.replace(/^origin\//, '')}`) ?? null,
      },
    ]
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
