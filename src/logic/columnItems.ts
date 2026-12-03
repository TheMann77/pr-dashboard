import type { ChatCard } from '../copilot/chats'
import { statusEmphasis, type CustomCard } from '../customCards'
import { EMPHASIS_ORDER, type Card } from './dashboard'
import { toMs } from './dates'

export type ColumnItem = { kind: 'prs'; cards: Card[] } | { kind: 'custom'; card: CustomCard } | { kind: 'chat'; chat: ChatCard }

type Key = [number, number]

/**
 * Mixes custom cards and Copilot chats in with a column's PR groups using the usual order: action → normal → dimmed, then by when
 * they were raised (oldest first unless newestFirst). A PR stack sorts by its best full card, and groups keep their
 * relative order.
 */
export function columnItems(groups: Card[][], custom: CustomCard[], newestFirst = false, chats: ChatCard[] = []): ColumnItem[] {
  const better = (a: Key, b: Key) => a[0] - b[0] || (newestFirst ? b[1] - a[1] : a[1] - b[1])
  const keyed: { item: ColumnItem; key: Key }[] = [
    ...groups.map((cards) => ({
      item: { kind: 'prs' as const, cards },
      key: cards
        .filter((c) => !c.linked)
        .map((c): Key => [EMPHASIS_ORDER[c.emphasis], toMs(c.pr.createdAt)])
        .sort(better)[0] ?? [3, 0],
    })),
    ...custom.map((card) => ({ item: { kind: 'custom' as const, card }, key: [EMPHASIS_ORDER[statusEmphasis(card.status)], toMs(card.createdAt)] as Key })),
    ...chats.map((chat) => ({ item: { kind: 'chat' as const, chat }, key: [EMPHASIS_ORDER[chat.status.emphasis], toMs(chat.createdAt)] as Key })),
  ]
  return keyed.sort((a, b) => better(a.key, b.key)).map((k) => k.item)
}
