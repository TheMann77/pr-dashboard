import { config } from '../config'
import { relativeTime } from '../logic/dates'
import type { Card } from '../logic/dashboard'
import { STATUS_LABEL } from '../logic/status'

const repoShort = (repo: string) => repo.split('/')[1].replace(/^prsdb-/, '')

export function PrColumn({ title, cards, now, showAuthor }: { title: string; cards: Card[]; now: Date; showAuthor?: boolean }) {
  const actionCount = cards.filter((c) => c.emphasis === 'action').length
  return (
    <section className="column">
      <div className="column-head">
        <span className="section-label">{title}</span>
        <span className="count">{cards.length}</span>
        {actionCount > 0 && <span className="count action">{actionCount} need action</span>}
      </div>
      <div className="card-grid">
        {cards.length === 0 && <div className="empty">Nothing here 🎉</div>}
        {cards.map((c) => (
          <PrCard key={`${c.pr.repo}#${c.pr.number}`} card={c} now={now} showAuthor={showAuthor} />
        ))}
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
