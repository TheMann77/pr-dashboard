// Merged PRs for a ticket, to suggest a description for a custom card.
import { parseTitle } from '../logic/tickets'
import { graphql } from './client'

const JIRA_BROWSE = 'https://mhclgdigital.atlassian.net/browse/'

/** The ticket if the input is exactly one, e.g. "pdjb 1234" → "PDJB-1234". */
export function exactTicket(input: string, prefix: string): string | null {
  const m = new RegExp(`^${prefix}[^A-Za-z0-9]*(\\d+)$`, 'i').exec(input.trim())
  return m ? `${prefix}-${m[1]}` : null
}

export const ticketLink = (ticket: string) => JIRA_BROWSE + ticket

export interface MergedPr {
  title: string
  mergedAt: string | null
}

/** Title (without the ticket) of the most recently merged PR for the ticket. */
export function latestMergedTitle(prs: MergedPr[], ticket: string, prefix: string): string | null {
  const best = prs
    .filter((p) => p.mergedAt && parseTitle(p.title, prefix).ticket === ticket)
    .sort((a, b) => b.mergedAt!.localeCompare(a.mergedAt!))[0]
  return best ? parseTitle(best.title, prefix).title.trim() || null : null
}

const SEARCH_QUERY = `query($q: String!) {
  search(query: $q, type: ISSUE, first: 20) { nodes { ... on PullRequest { title mergedAt } } }
}`

export async function findMergedTitle(token: string, repos: string[], ticket: string, prefix: string): Promise<string | null> {
  const q = `"${ticket}" in:title is:pr is:merged sort:updated-desc ${repos.map((r) => `repo:${r}`).join(' ')}`
  const data = await graphql<{ search: { nodes: Partial<MergedPr>[] } }>(token, SEARCH_QUERY, { q })
  const prs = data.search.nodes.filter((n): n is MergedPr => typeof n.title === 'string')
  return latestMergedTitle(prs, ticket, prefix)
}