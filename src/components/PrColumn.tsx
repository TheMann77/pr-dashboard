import { config } from '../config'
import { relativeTime } from '../logic/dates'
import type { Card } from '../logic/dashboard'
import { STATUS_LABEL } from '../logic/status'

const repoShort = (repo: string) => repo.split('/')[1].replace(/^prsdb-/, '')

export function PrColumn({ title, groups, now, showAuthor }: { title: string; groups: Card[][]; now: Date; showAuthor?: boolean }) {
  const cards = groups.flat()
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
        {groups.map((g) =>
          g.length === 1 ? (
            <PrCard key={cardKey(g[0])} card={g[0]} now={now} showAuthor={showAuthor} />
          ) : (
            // Tip of the stack at the top, the PR nearest main at the bottom. Spans one grid row per PR.
            <div key={cardKey(g[0])} className="stack" style={{ gridRow: `span ${g.length}` }} title={`Stack of ${g.length} PRs`}>
              {g.map((c) => (
                <PrCard key={cardKey(c)} card={c} now={now} showAuthor={showAuthor} />
              ))}
            </div>
          ),
        )}
      </div>
    </section>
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
