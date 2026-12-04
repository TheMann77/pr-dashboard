import { Bot, ExternalLink, Plus } from 'lucide-react'
import { config } from '../config'
import type { ChatCard } from '../copilot/chats'
import { isBuiltinStatus, statusEmphasis, statusLabel, type CustomCard } from '../customCards'
import { columnItems } from '../logic/columnItems'
import { relativeTime } from '../logic/dates'
import type { Card } from '../logic/dashboard'
import { STATUS_LABEL } from '../logic/status'

const repoShort = (repo: string) => repo.split('/')[1].replace(/^prsdb-/, '')

export function PrColumn({
  title,
  groups,
  now,
  showAuthor,
  showLinked,
  newestFirst,
  custom,
  onAdd,
  onEdit,
  chats = [],
  onConnectChats,
}: {
  title: string
  groups: Card[][]
  now: Date
  showAuthor?: boolean
  showLinked: boolean
  newestFirst: boolean
  custom: CustomCard[]
  onAdd: () => void
  onEdit: (card: CustomCard) => void
  chats?: ChatCard[]
  onConnectChats?: () => void
}) {
  const visible = groups.map((g) => (showLinked ? g : g.filter((c) => !c.linked)))
  const cards = visible.flat().filter((c) => !c.linked)
  const count = cards.length + custom.length + chats.length
  const actionCount =
    cards.filter((c) => c.emphasis === 'action').length +
    custom.filter((c) => statusEmphasis(c.status) === 'action').length +
    chats.filter((c) => c.status.emphasis === 'action').length
  const cardKey = (c: Card) => `${c.pr.repo}#${c.pr.number}`
  return (
    <section className="column">
      <div className="column-head">
        <span className="section-label">{title}</span>
        <span className="count">{count}</span>
        {actionCount > 0 && <span className="count action">{actionCount} need action</span>}
        {onConnectChats && (
          <button className="chat-connect" onClick={onConnectChats} title="Allow the dashboard to read your Copilot chats again">
            <Bot /> Connect chats
          </button>
        )}
        <button className="col-add" onClick={onAdd} title="Add a card" aria-label={`Add a card to ${title}`}>
          <Plus />
        </button>
      </div>
      <div className="card-grid">
        {count === 0 && <div className="empty">Nothing here 🎉</div>}
        {columnItems(visible, custom, newestFirst, chats).map((item) => {
          if (item.kind === 'chats')
            return item.chats.length === 1 ? (
              <ChatCardView key={item.chats[0].id} chat={item.chats[0]} now={now} />
            ) : (
              <div
                key={item.chats[0].id}
                className="stack"
                style={{ gridRow: `span ${item.chats.length}` }}
                title={`Stack of ${item.chats.length} Copilot chats`}
              >
                {item.chats.map((chat) => (
                  <ChatCardView key={chat.id} chat={chat} now={now} />
                ))}
              </div>
            )
          if (item.kind === 'custom') return <CustomCardView key={item.card.id} card={item.card} now={now} onEdit={onEdit} />
          const g = item.cards
          return g.length === 1 && item.chats.length === 0 ? (
            <PrCard key={cardKey(g[0])} card={g[0]} now={now} showAuthor={showAuthor} />
          ) : (
            // Tip of the stack at the top, the PR nearest main at the bottom. Spans one grid row per full card:
            // linked cards share a row with the card above them.
            <div
              key={cardKey(g[0])}
              className="stack"
              style={{ gridRow: `span ${g.filter((c) => !c.linked).length + item.chats.length}` }}
              title={`Stack of ${g.length} PRs${item.chats.length ? ` and ${item.chats.length} Copilot chat${item.chats.length > 1 ? 's' : ''}` : ''}`}
            >
              {item.chats.map((chat) => (
                <ChatCardView key={chat.id} chat={chat} now={now} />
              ))}
              {segments(g).map(([head, ...linked]) =>
                linked.length === 0 ? (
                  <PrCard key={cardKey(head)} card={head} now={now} showAuthor={showAuthor} />
                ) : (
                  <div key={cardKey(head)} className="stack-cell">
                    <PrCard card={head} now={now} showAuthor={showAuthor} />
                    {linked.map((c) => (
                      <LinkedCard key={cardKey(c)} card={c} author={showAuthor ? 'Me' : c.pr.author} />
                    ))}
                  </div>
                ),
              )}
            </div>
          )
        })}
      </div>
    </section>
  )
}

// Splits a stack into full cards, each followed by the linked cards below it.
function segments(g: Card[]): Card[][] {
  const out: Card[][] = []
  for (const c of g) {
    if (c.linked && out.length > 0) out[out.length - 1].push(c)
    else out.push([c])
  }
  return out
}

/** A minimal card for a PR from the other column that this stack is built on. */
function LinkedCard({ card, author }: { card: Card; author: string }) {
  const { pr } = card
  return (
    <a className={`card linked status-${card.status}`} href={pr.url} target="_blank" rel="noreferrer" title={`Stacked on: ${card.title}`}>
      <span className="ticket mono">{card.ticket ?? `#${pr.number}`}</span>
      <span className="chip">{STATUS_LABEL[card.status]}</span>
      <span className="spacer" />
      <span className="author">{author}</span>
    </a>
  )
}

function CustomCardView({ card, now, onEdit }: { card: CustomCard; now: Date; onEdit: (card: CustomCard) => void }) {
  const { status } = card
  const builtin = isBuiltinStatus(status)
  const added = relativeTime(card.createdAt, now)
  return (
    <div
      className={`card custom ${statusEmphasis(status)} ${builtin ? `status-${status}` : ''}`}
      style={builtin ? undefined : ({ '--s': status.colour } as React.CSSProperties)}
      role="button"
      tabIndex={0}
      title="Custom card · click to edit"
      onClick={() => onEdit(card)}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onEdit(card))}
    >
      <div className="card-top">
        {card.ticket && <span className="ticket mono">{card.ticket}</span>}
        <span className="spacer" />
        {card.user && <span className="author">{card.user}</span>}
        {card.link && (
          <a className="card-link" href={card.link} target="_blank" rel="noreferrer" title={card.link} onClick={(e) => e.stopPropagation()}>
            <ExternalLink />
          </a>
        )}
      </div>
      <div className="card-title">{card.description}</div>
      <div className="card-bottom">
        <span className="chip">{statusLabel(status)}</span>
        <span className="spacer" />
        <span className="meta" title={`Added ${added}`}>
          {added}
        </span>
      </div>
    </div>
  )
}

/** A Copilot app chat for a ticket that doesn't have a PR yet. Read-only, so not clickable. */
function ChatCardView({ chat, now }: { chat: ChatCard; now: Date }) {
  const started = relativeTime(chat.createdAt, now)
  return (
    <div className={`card chat ${chat.status.emphasis}`} style={{ '--s': chat.status.colour } as React.CSSProperties} title={`Copilot chat · ${chat.branch}`}>
      <div className="card-top">
        <span className="ticket mono">{chat.ticket}</span>
        <span className="spacer" />
        <Bot className="chat-icon" aria-label="Copilot chat" />
      </div>
      <div className="card-title">{chat.description}</div>
      <div className="card-bottom">
        <span className="chip">{chat.status.label}</span>
        <span className="spacer" />
        <span className="meta" title={`Chat started ${started}`}>
          {started}
        </span>
      </div>
    </div>
  )
}

function PrCard({ card, now, showAuthor }: { card: Card; now: Date; showAuthor?: boolean }) {
  const { pr } = card
  return (
    <a className={`card ${card.emphasis} status-${card.status}`} href={pr.url} target="_blank" rel="noreferrer">
      <div className="card-top">
        <span className="ticket mono">{card.ticket ?? `#${pr.number}`}</span>
        {pr.repo !== config.repos[0] && <span className="repo-tag">{repoShort(pr.repo)}</span>}
        <span className="spacer" />
        {showAuthor && <span className="author">{pr.author}</span>}
        {pr.ci === 'failure' && (
          <span className="ci ci-failure" title="CI failed">
            !
          </span>
        )}
        {pr.ci === 'pending' && <span className="ci ci-pending" title="CI running" />}
      </div>
      <div className="card-title">{card.title}</div>
      <div className="card-bottom">
        <span className="chip">{STATUS_LABEL[card.status]}</span>
        {!showAuthor && pr.conflicts && <span className="chip conflicts">Conflicts</span>}
        <span className="spacer" />
        <span
          className={`meta inactivity-${card.inactivity}`}
          title={`Raised ${relativeTime(pr.createdAt, now)} · last activity ${relativeTime(pr.updatedAt, now)}`}
        >
          {relativeTime(pr.createdAt, now)}
        </span>
      </div>
    </a>
  )
}
