export interface ParsedTitle {
  ticket: string | null
  title: string
}

export function parseTitle(title: string, prefix: string): ParsedTitle {
  const match = new RegExp(`^\\s*\\[?(${prefix}-[A-Za-z0-9]+)\\]?\\s*[:\\-–]?\\s*`, 'i').exec(title)
  if (!match) return { ticket: null, title }
  return { ticket: match[1].toUpperCase(), title: title.slice(match[0].length) || title }
}

/** Highest numeric ticket mentioned anywhere in the titles, e.g. "PDJB-2280". */
export function highestTicket(titles: string[], prefix: string): string | null {
  const re = new RegExp(`${prefix}-(\\d+)`, 'gi')
  let max = -1
  for (const t of titles) {
    for (const m of t.matchAll(re)) max = Math.max(max, Number(m[1]))
  }
  return max < 0 ? null : `${prefix}-${max}`
}
