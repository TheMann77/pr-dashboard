import { emphasisOf, STATUS_LABEL, type Emphasis, type MyStatus, type OtherStatus } from './logic/status'

export type CardColumn = 'mine' | 'others'

export interface CustomStatus {
  label: string
  colour: string
  emphasis: Emphasis
}

/** A hand-made card shown alongside PRs, stored per browser. */
export interface CustomCard {
  id: string
  column: CardColumn
  ticket: string
  user: string
  description: string
  status: MyStatus | OtherStatus | CustomStatus
  link: string
  createdAt: string
}

const STORAGE_KEY = 'pr-dashboard.customCards.v1'
const STATUS_KEY = 'pr-dashboard.customStatuses.v1'

export const isBuiltinStatus = (s: CustomCard['status']): s is MyStatus | OtherStatus => typeof s === 'string'

export const statusLabel = (s: CustomCard['status']) => (isBuiltinStatus(s) ? STATUS_LABEL[s] : s.label)

export const statusEmphasis = (s: CustomCard['status']): Emphasis => (isBuiltinStatus(s) ? emphasisOf(s) : s.emphasis)

export function loadCustomCards(): CustomCard[] {
  try {
    const cards = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]') as unknown
    return Array.isArray(cards) ? (cards as CustomCard[]).filter((c) => c && typeof c.id === 'string') : []
  } catch {
    return []
  }
}

export function saveCustomCards(cards: CustomCard[]): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(cards))
}

const sameLabel = (a: CustomStatus, b: CustomStatus) => a.label.trim().toLowerCase() === b.label.trim().toLowerCase()

/** Adds a custom status, or updates the colour and emphasis of one with the same name. */
export const upsertStatus = (list: CustomStatus[], s: CustomStatus): CustomStatus[] =>
  list.some((x) => sameLabel(x, s)) ? list.map((x) => (sameLabel(x, s) ? s : x)) : [...list, s]

/** Saved custom statuses, plus any used by existing cards (cards made before statuses were saved separately). */
export function loadCustomStatuses(cards: CustomCard[]): CustomStatus[] {
  let saved: CustomStatus[] | null = null
  try {
    const raw = JSON.parse(localStorage.getItem(STATUS_KEY) ?? 'null') as unknown
    if (Array.isArray(raw)) saved = (raw as CustomStatus[]).filter((s) => s && typeof s.label === 'string')
  } catch {
    // Fall back to the statuses used by cards.
  }
  if (saved) return saved
  return cards.reduce<CustomStatus[]>((list, c) => (isBuiltinStatus(c.status) || list.some((s) => sameLabel(s, c.status as CustomStatus)) ? list : [...list, c.status]), [])
}

export function saveCustomStatuses(statuses: CustomStatus[]): void {
  localStorage.setItem(STATUS_KEY, JSON.stringify(statuses))
}
