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
