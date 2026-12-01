import type { ReviewedPr, WindowPr } from '../types'
import { addDays, isWeekday, startOfDay, toMs, workingWindowStart } from './dates'
import { computeRatio } from './ratio'

export interface WindowCounts {
  raised: number
  reviewed: number
  ratio: number | null
}

/** Raised (non-draft, not closed) and reviewed PR counts in [start, endMs). */
export function windowCounts(myPrs: WindowPr[], reviewedPrs: ReviewedPr[], start: Date, endMs: number): WindowCounts {
  const startMs = start.getTime()
  const inWindow = (iso: string) => {
    const t = toMs(iso)
    return t >= startMs && t < endMs
  }
  const raised = myPrs.filter((p) => !p.isDraft && p.state !== 'CLOSED' && inWindow(p.createdAt)).length
  const reviewed = reviewedPrs.filter((p) => p.myReviewTimes.some(inWindow)).length
  return { raised, reviewed, ratio: computeRatio(reviewed, raised) }
}

/**
 * Rolling `windowDays` ratio as of now (index 0) and at the end of each of the previous `historyDays` working days.
 */
export function ratioHistory(
  myPrs: WindowPr[],
  reviewedPrs: ReviewedPr[],
  now: Date,
  windowDays: number,
  historyDays: number,
): (number | null)[] {
  const out: (number | null)[] = []
  let day = startOfDay(now)
  while (!isWeekday(day)) day = addDays(day, -1)
  for (let i = 0; i <= historyDays; i++) {
    const endMs = i === 0 ? Infinity : addDays(day, 1).getTime()
    out.push(windowCounts(myPrs, reviewedPrs, workingWindowStart(day, windowDays), endMs).ratio)
    do day = addDays(day, -1)
    while (!isWeekday(day))
  }
  return out
}
