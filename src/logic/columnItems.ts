import type { ChatCard, PrChat } from '../copilot/chats'
import { statusEmphasis, type CustomCard } from '../customCards'
import { EMPHASIS_ORDER, type Card } from './dashboard'
import { toMs } from './dates'
import { orderStack, prKey, type StackNode } from './stacks'

// One card in a stack. `on` is the ticket it's built on when that isn't the card directly below it.
export type StackEntry = ({ kind: 'pr'; card: Card } | { kind: 'chat'; chat: ChatCard }) & { on: string | null }

// A stack is a PR stack with any Copilot chats built on it, or a chain of chats; most are a single card. Tip first.
export type ColumnItem = { kind: 'stack'; entries: StackEntry[] } | { kind: 'custom'; card: CustomCard }

type Key = [number, number]
type Entry = { kind: 'pr'; card: Card } | { kind: 'chat'; chat: ChatCard }

const node = (e: Entry): StackNode<Entry> =>
  e.kind === 'pr'
    ? { item: e, key: prKey(e.card.pr.repo, e.card.pr.number), parent: e.card.parent ?? null, rank: [0, toMs(e.card.pr.createdAt)] }
    : { item: e, key: e.chat.id, parent: e.chat.parent, rank: [1, toMs(e.chat.createdAt)] }
const ticketOf = (e: Entry) => (e.kind === 'pr' ? (e.card.ticket ?? `#${e.card.pr.number}`) : e.chat.ticket)

/**
 * Mixes custom cards and Copilot chats in with a column's PR groups using the usual order: action → normal → dimmed, then by when
 * they were raised (oldest first unless newestFirst). A stack sorts by its best full card or chat, and groups keep
 * their relative order. Chats go in the stack of the PR they're built on (directly or via other chats); PRs continue
 * a stack before chats where both are built on the same card. A PR card sorts by the more urgent of its own status and
 * those of the chats inside it.
 */
export function columnItems(
  groups: Card[][],
  custom: CustomCard[],
  newestFirst = false,
  chats: ChatCard[] = [],
  prChats: Map<string, PrChat[]> = new Map(),
): ColumnItem[] {
  const better = (a: Key, b: Key) => a[0] - b[0] || (newestFirst ? b[1] - a[1] : a[1] - b[1])
  const chatKey = (chat: ChatCard): Key => [EMPHASIS_ORDER[chat.status.emphasis], toMs(chat.createdAt)]
  const cardKey = (card: Card): Key => [
    Math.min(EMPHASIS_ORDER[card.emphasis], ...(prChats.get(prKey(card.pr.repo, card.pr.number)) ?? []).map((c) => EMPHASIS_ORDER[c.status.emphasis])),
    toMs(card.pr.createdAt),
  ]
  const groupOf = new Map(groups.flatMap((cards, i) => cards.map((c): [string, number] => [prKey(c.pr.repo, c.pr.number), i])))
  const stacks: Entry[][] = groups.map((cards) => cards.map((card) => ({ kind: 'pr', card })))
  const chains = new Map<string, Entry[]>()
  for (const chat of chats) {
    const i = chat.stackedOn === null ? undefined : groupOf.get(chat.stackedOn)
    if (i !== undefined) stacks[i].push({ kind: 'chat', chat })
    else chains.set(chat.chainRoot, [...(chains.get(chat.chainRoot) ?? []), { kind: 'chat', chat }])
  }
  const keyed: { item: ColumnItem; key: Key }[] = [
    ...[...stacks, ...chains.values()].map((stack) => ({
      item: {
        kind: 'stack' as const,
        entries: orderStack(stack.map(node)).map(({ item, on }) => ({ ...item, on: on && ticketOf(on) })),
      },
      key:
        stack
          .flatMap((e): Key[] =>
            e.kind === 'chat' ? [chatKey(e.chat)] : e.card.linked ? [] : [cardKey(e.card)],
          )
          .sort(better)[0] ?? ([3, 0] as Key),
    })),
    ...custom.map((card) => ({ item: { kind: 'custom' as const, card }, key: [EMPHASIS_ORDER[statusEmphasis(card.status)], toMs(card.createdAt)] as Key })),
  ]
  return keyed.sort((a, b) => better(a.key, b.key)).map((k) => k.item)
}
