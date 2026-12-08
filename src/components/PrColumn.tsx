import { Bot, CornerLeftDown, ExternalLink, Plus, Settings } from 'lucide-react'
import { createContext, useContext } from 'react'
import type { ChatCard, PrChat } from '../copilot/chats'
import { isBuiltinStatus, statusEmphasis, statusLabel, type CustomCard } from '../customCards'
import { columnItems, type StackEntry } from '../logic/columnItems'
import { relativeTime } from '../logic/dates'
import { EMPHASIS_ORDER, type Card } from '../logic/dashboard'
import { repoLabel } from '../logic/repos'
import { prKey } from '../logic/stacks'
import { STATUS_LABEL } from '../logic/status'

// The dashboard's repos; the first is the main one, so only PRs from the others get a repo tag.
const Repos = createContext<{ repos: string[]; names: Record<string, string> }>({ repos: [], names: {} })
const RepoTag = ({ repo }: { repo: string }) => {
  const { repos, names } = useContext(Repos)
  return repo.toLowerCase() === repos[0]?.toLowerCase() ? null : <span className="repo-tag">{repoLabel(repo, repos, names)}</span>
}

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
  onSettings,
  chats = [],
  prChats = new Map(),
  onConnectChats,
  showNumber = false,
  showDiff = false,
  repos,
  repoNames,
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
  onSettings: () => void
  chats?: ChatCard[]
  // Copilot chats shown inside PR cards, by PR.
  prChats?: Map<string, PrChat[]>
  onConnectChats?: () => void
  // Show the PR number and lines added/removed after the ticket.
  showNumber?: boolean
  showDiff?: boolean
  repos: string[]
  repoNames: Record<string, string>
}) {
  const cards = groups.flat().filter((c) => !c.linked)
  const count = cards.length + custom.length + chats.length
  const actionCount =
    cards.filter((c) => c.emphasis === 'action').length +
    custom.filter((c) => statusEmphasis(c.status) === 'action').length +
    chats.filter((c) => c.status.emphasis === 'action').length +
    cards.filter((c) => c.emphasis !== 'action' && prChats.get(prKey(c.pr.repo, c.pr.number))?.some((p) => p.status.emphasis === 'action')).length
  const entryKey = (e: StackEntry) => (e.kind === 'chat' ? e.chat.id : `${e.card.pr.repo}#${e.card.pr.number}`)
  const renderEntry = (e: StackEntry) =>
    e.kind === 'chat' ? (
      <ChatCardView key={entryKey(e)} chat={e.chat} now={now} on={e.on} />
    ) : e.card.linked ? (
      <LinkedCard key={entryKey(e)} card={e.card} author={showAuthor ? 'Me' : e.card.pr.author} on={e.on} />
    ) : (
      <PrCard
        key={entryKey(e)}
        card={e.card}
        now={now}
        showAuthor={showAuthor}
        on={e.on}
        chats={prChats.get(entryKey(e)) ?? []}
        showNumber={showNumber}
        showDiff={showDiff}
      />
    )
  return (
    <Repos.Provider value={{ repos, names: repoNames }}>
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
        <SectionSettings onClick={onSettings} title={`${title} rules`} />
      </div>
      <div className="card-grid">
        {count === 0 && <div className="empty">Nothing here 🎉</div>}
        {columnItems(groups, custom, newestFirst, chats, prChats).map((item) => {
          if (item.kind === 'custom') return <CustomCardView key={item.card.id} card={item.card} now={now} onEdit={onEdit} />
          const entries = showLinked ? item.entries : item.entries.filter((e) => !(e.kind === 'pr' && e.card.linked))
          if (entries.length === 1) return renderEntry(entries[0])
          const prs = entries.filter((e) => e.kind === 'pr').length
          const chatCount = entries.length - prs
          const parts = [prs && `${prs} PR${prs > 1 ? 's' : ''}`, chatCount && `${chatCount} Copilot chat${chatCount > 1 ? 's' : ''}`]
          const cells = segments(entries)
          return (
            // Tip of the stack at the top, the card nearest main at the bottom. Spans one grid row per full card:
            // linked cards share a row with the card above them.
            <div key={entryKey(entries[0])} className="stack" style={{ gridRow: `span ${cells.length}` }} title={`Stack of ${parts.filter(Boolean).join(' and ')}`}>
              {cells.map(([head, ...linked]) =>
                linked.length === 0 ? (
                  renderEntry(head)
                ) : (
                  <div key={entryKey(head)} className="stack-cell">
                    {renderEntry(head)}
                    {linked.map(renderEntry)}
                  </div>
                ),
              )}
            </div>
          )
        })}
      </div>
    </section>
    </Repos.Provider>
  )
}

// Splits a stack into full cards, each followed by the linked cards below it.
function segments(entries: StackEntry[]): StackEntry[][] {
  const out: StackEntry[][] = []
  for (const e of entries) {
    if (e.kind === 'pr' && e.card.linked && out.length > 0) out[out.length - 1].push(e)
    else out.push([e])
  }
  return out
}

/** Marks a card that's built on something other than the card directly below it in its stack. */
function StackOn({ on }: { on: string | null }) {
  return on ? (
    <span className="stack-on mono" title={`Built on ${on}, not the card below`}>
      <CornerLeftDown aria-hidden />
      on {on}
    </span>
  ) : null
}

/** A minimal card for a PR from the other column that this stack is built on. */
function LinkedCard({ card, author, on }: { card: Card; author: string; on: string | null }) {
  const { pr } = card
  return (
    <a className={`card linked status-${card.status}`} href={pr.url} target="_blank" rel="noreferrer" title={`Stacked on: ${card.title}`}>
      <span className="ticket mono">{card.ticket ?? `#${pr.number}`}</span>
      <StackOn on={on} />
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
      <div className="card-title" title={card.description}>{card.description}</div>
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
function ChatCardView({ chat, now, on }: { chat: ChatCard; now: Date; on: string | null }) {
  const started = relativeTime(chat.createdAt, now)
  return (
    <div className={`card chat ${chat.status.emphasis}`} style={{ '--s': chat.status.colour } as React.CSSProperties} title={`Copilot chat · ${chat.branch}`}>
      <div className="card-top">
        <span className="ticket mono">{chat.ticket}</span>
        <RepoTag repo={chat.repo} />
        <StackOn on={on} />
        <span className="spacer" />
        <Bot className="chat-icon" aria-label="Copilot chat" />
      </div>
      <div className="card-title" title={chat.description}>{chat.description}</div>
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

// Line counts kept short, e.g. 1234 → 1.2k.
const lines = (n: number) => (n < 1000 ? String(n) : n < 10000 ? `${(n / 1000).toFixed(1).replace(/\.0$/, '')}k` : `${Math.round(n / 1000)}k`)

function PrCard({
  card,
  now,
  showAuthor,
  on,
  chats,
  showNumber,
  showDiff,
}: {
  card: Card
  now: Date
  showAuthor?: boolean
  on: string | null
  chats: PrChat[]
  showNumber: boolean
  showDiff: boolean
}) {
  const { pr } = card
  // A chat that needs more attention than the PR lifts the card to its emphasis, accented in the chat's colour.
  const raisedBy = chats
    .filter((c) => EMPHASIS_ORDER[c.status.emphasis] < EMPHASIS_ORDER[card.emphasis])
    .sort((a, b) => EMPHASIS_ORDER[a.status.emphasis] - EMPHASIS_ORDER[b.status.emphasis])[0]
  const emphasis = raisedBy?.status.emphasis ?? card.emphasis
  return (
    <a
      className={`card ${emphasis} status-${card.status}`}
      style={raisedBy ? ({ '--a': raisedBy.status.colour } as React.CSSProperties) : undefined}
      href={pr.url}
      target="_blank"
      rel="noreferrer"
    >
      <div className="card-top">
        <span className="ticket mono">{card.ticket ?? `#${pr.number}`}</span>
        <RepoTag repo={pr.repo} />
        {showNumber && card.ticket && <span className="pr-number mono">#{pr.number}</span>}
        {showDiff && pr.additions != null && pr.deletions != null && (
          <span className="diff mono" title={`${pr.additions} lines added, ${pr.deletions} removed`}>
            <span className="diff-add">+{lines(pr.additions)}</span>
            <span className="diff-del">−{lines(pr.deletions)}</span>
          </span>
        )}
        <StackOn on={on} />
        <span className="spacer" />
        {showAuthor && <span className="author">{pr.author}</span>}
        {pr.ci === 'failure' && (
          <span className="ci ci-failure" title="CI failed">
            !
          </span>
        )}
        {pr.ci === 'pending' && <span className="ci ci-pending" title="CI running" />}
      </div>
      <div className="card-title" title={card.title}>{card.title}</div>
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
      {chats.length > 0 && (
        <div className="pr-chats">
          {chats.map((c) => (
            <div
              key={c.id}
              className={`pr-chat ${c.status.emphasis}`}
              style={{ '--s': c.status.colour } as React.CSSProperties}
              title={['Copilot chat', c.description, c.branch, ...c.notes].join(' · ')}
            >
              <Bot className="chat-icon" aria-label="Copilot chat" />
              <span className="chip">{c.status.label}</span>
            </div>
          ))}
        </div>
      )}
    </a>
  )
}

export function SectionSettings({ onClick, title, small }: { onClick: () => void; title: string; small?: boolean }) {
  return (
    <button className={`section-cog ${small ? 'small' : ''}`} onClick={onClick} title={`Settings: ${title}`} aria-label={`Settings: ${title}`}>
      <Settings />
    </button>
  )
}
