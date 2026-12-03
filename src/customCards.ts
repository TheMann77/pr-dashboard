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
const STATUS_KEY = 'pr-dashboard.customStatuses.v2'
const LEGACY_STATUS_KEY = 'pr-dashboard.customStatuses.v1'

/** Offered until forgotten; colours and emphasis match their review equivalents. */
export const DEFAULT_STATUSES: CustomStatus[] = [
  { label: 'QA comments', colour: '#f472b6', emphasis: 'action' },
  { label: 'Waiting on QA', colour: '#64748b', emphasis: 'dim' },
  { label: 'QA requested', colour: '#38bdf8', emphasis: 'action' },
  { label: "QA'd · no responses", colour: '#64748b', emphasis: 'dim' },
]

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

function readStatuses(key: string): CustomStatus[] | null {
  try {
    const raw = JSON.parse(localStorage.getItem(key) ?? 'null') as unknown
    return Array.isArray(raw) ? (raw as CustomStatus[]).filter((s) => s && typeof s.label === 'string') : null
  } catch {
    return null
  }
}

const addMissing = (list: CustomStatus[], s: CustomStatus) => (list.some((x) => sameLabel(x, s)) ? list : [...list, s])

/**
 * Saved custom statuses. The first time, starts from the defaults plus the previously saved statuses, or the ones used
 * by existing cards (cards made before statuses were saved separately).
 */
export function loadCustomStatuses(cards: CustomCard[]): CustomStatus[] {
  const saved = readStatuses(STATUS_KEY)
  if (saved) return saved
  const legacy = readStatuses(LEGACY_STATUS_KEY) ?? cards.flatMap((c) => (isBuiltinStatus(c.status) ? [] : [c.status]))
  return [...DEFAULT_STATUSES, ...legacy].reduce(addMissing, [])
}

export function saveCustomStatuses(statuses: CustomStatus[]): void {
  localStorage.setItem(STATUS_KEY, JSON.stringify(statuses))
}
