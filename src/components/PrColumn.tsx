import { config } from '../config'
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
}: {
  title: string
  groups: Card[][]
  now: Date
  showAuthor?: boolean
  showLinked: boolean
}) {
  const visible = groups.map((g) => (showLinked ? g : g.filter((c) => !c.linked)))
  const cards = visible.flat().filter((c) => !c.linked)
  const actionCount = cards.filter((c) => c.emphasis === 'action').length
  const cardKey = (c: Card) => `${c.pr.repo}#${c.pr.number}`
  return (
    <section className="column">
      <div className="column-head">
        <span className="section-label">{title}</span>
        <span className="count">{cards.length}</span>
        {actionCount > 0 && <span className="count action">{actionCount} need action</span>}
      </div>
      <div className="card-grid">
        {cards.length === 0 && <div className="empty">Nothing here 🎉</div>}
        {visible.map((g) =>
          g.length === 1 ? (
            <PrCard key={cardKey(g[0])} card={g[0]} now={now} showAuthor={showAuthor} />
          ) : (
            // Tip of the stack at the top, the PR nearest main at the bottom. Spans one grid row per full card:
            // linked cards share a row with the card above them.
            <div
              key={cardKey(g[0])}
              className="stack"
              style={{ gridRow: `span ${g.filter((c) => !c.linked).length}` }}
              title={`Stack of ${g.length} PRs`}
            >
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
          ),
        )}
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
