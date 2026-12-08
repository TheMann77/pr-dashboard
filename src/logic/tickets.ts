export interface ParsedTitle {
  ticket: string | null
  title: string
}

// "PDJB-2156", "pdjb 2030", "PDJB_2030", or a named placeholder like "PDJB-NONE". The prefix mustn't be part of a longer word.
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const ticketPattern = (prefix: string, flags: string) =>
  new RegExp(`(?<![A-Za-z0-9])${escape(prefix)}(?:[^A-Za-z0-9]*(\\d+)|-([A-Za-z]+)(?![A-Za-z0-9]))`, flags)

const formatTicket = (prefix: string, m: RegExpExecArray) => `${prefix}-${m[1] ?? m[2]}`.toUpperCase()

export function parseTitle(title: string, prefix: string): ParsedTitle {
  if (!prefix) return { ticket: null, title }
  const match = ticketPattern(prefix, 'i').exec(title)
  if (!match) return { ticket: null, title }
  const ticket = formatTicket(prefix, match)
  // Strip the ticket when it leads the title, allowing a branch-style prefix such as "Feat/" or a "[" before it.
  const before = title.slice(0, match.index)
  if (/\s/.test(before.trim())) return { ticket, title }
  const rest = title.slice(match.index + match[0].length).replace(/^[\]\s:\-–_/]+/, '')
  return { ticket, title: rest || title }
}

/** Highest numeric ticket mentioned anywhere in the titles, e.g. "PDJB-2280". */
export function highestTicket(titles: string[], prefix: string): string | null {
  if (!prefix) return null
  const re = ticketPattern(prefix, 'gi')
  let max = -1
  for (const t of titles) {
    for (const m of t.matchAll(re)) if (m[1]) max = Math.max(max, Number(m[1]))
  }
  return max < 0 ? null : `${prefix}-${max}`
}
