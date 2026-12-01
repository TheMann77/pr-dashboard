const DAY_MS = 24 * 60 * 60 * 1000

export function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate())
}

export function isWeekday(d: Date): boolean {
  const day = d.getDay()
  return day !== 0 && day !== 6
}

export function addDays(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)
}

/** Start (midnight) of the window covering the last `n` working days, including today if it's a weekday. */
export function workingWindowStart(now: Date, n: number): Date {
  let d = startOfDay(now)
  let count = 0
  for (;;) {
    if (isWeekday(d)) count++
    if (count >= n) return d
    d = addDays(d, -1)
  }
}

/** Number of weekdays after `from`'s day, up to and including `now`'s day. Same day = 0. */
export function workingDaysSince(from: Date, now: Date): number {
  const end = startOfDay(now)
  let d = addDays(startOfDay(from), 1)
  let count = 0
  while (d.getTime() <= end.getTime()) {
    if (isWeekday(d)) count++
    d = addDays(d, 1)
  }
  return count
}

export function relativeTime(iso: string, now: Date): string {
  const diff = now.getTime() - Date.parse(iso)
  const mins = Math.round(diff / 60000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins}m ago`
  const hours = Math.round(mins / 60)
  if (hours < 24) return `${hours}h ago`
  const days = Math.round(diff / DAY_MS)
  if (days < 14) return `${days}d ago`
  return `${Math.round(days / 7)}w ago`
}

export const toMs = (iso: string) => Date.parse(iso)

export type Inactivity = 'ok' | 'amber' | 'red'

/** Colour level for working days without any activity on a PR. */
export function inactivity(lastActivity: string, now: Date, { amber, red }: { amber: number; red: number }): Inactivity {
  const days = workingDaysSince(new Date(lastActivity), now)
  return days >= red ? 'red' : days >= amber ? 'amber' : 'ok'
}
