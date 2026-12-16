// Merged PRs for a ticket, to suggest a description for a custom card.
import { parseTitle } from '../logic/tickets'
import { graphql } from './client'

/** The ticket if the input is exactly one, e.g. "pdjb 1234" → "PDJB-1234". */
export function exactTicket(input: string, prefix: string): string | null {
  if (!/^[A-Za-z0-9]+$/.test(prefix)) return null
  const m = new RegExp(`^${prefix}[^A-Za-z0-9]*(\\d+)$`, 'i').exec(input.trim())
  return m ? `${prefix}-${m[1]}` : null
}


export interface MergedPr {
  title: string
  mergedAt: string | null
  author: { login: string; __typename: string } | null
}

/** What a ticket's PR suggests for a custom card: its title without the ticket, and who raised it (not bots). */
export interface TicketPr {
  title: string | null
  author: string | null
}

/** The most recently merged PR for exactly this ticket. */
export function latestMerged(prs: MergedPr[], ticket: string, prefix: string): TicketPr | null {
  const best = prs
    .filter((p) => p.mergedAt && parseTitle(p.title, prefix).ticket === ticket)
    .sort((a, b) => b.mergedAt!.localeCompare(a.mergedAt!))[0]
  if (!best) return null
  return {
    title: parseTitle(best.title, prefix).title.trim() || null,
    author: best.author && best.author.__typename !== 'Bot' ? best.author.login : null,
  }
}

const SEARCH_QUERY = `query($q: String!) {
  search(query: $q, type: ISSUE, first: 20) { nodes { ... on PullRequest { title mergedAt author { login __typename } } } }
}`

export async function findTicketPr(token: string, repos: string[], ticket: string, prefix: string): Promise<TicketPr | null> {
  const q = `"${ticket}" in:title is:pr is:merged sort:updated-desc ${repos.map((r) => `repo:${r}`).join(' ')}`
  const data = await graphql<{ search: { nodes: Partial<MergedPr>[] } }>(token, SEARCH_QUERY, { q })
  const prs = data.search.nodes.filter((n): n is MergedPr => typeof n.title === 'string')
  return latestMerged(prs, ticket, prefix)
}