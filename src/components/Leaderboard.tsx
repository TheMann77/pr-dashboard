import type { Category } from '../config'
import type { LeaderboardEntry } from '../logic/leaderboard'

const CATEGORY_LABEL: Record<Category, string> = { team: 'team', dev: 'dev', nonDev: 'lead' }

export function Leaderboard({ entries }: { entries: LeaderboardEntry[] }) {
  return (
    <footer className="leaderboard">
      <div className="section-label">Due to review</div>
      <div className="lb-row">
        {entries.map((e) => (
          <div key={e.login} className={`lb-item heat-${e.heat}`} title={`${e.login} (${CATEGORY_LABEL[e.category]})`}>
            <div className="lb-days">{e.days ?? '∞'}</div>
            <div className="lb-name">{e.login}</div>
            <div className={`lb-cat cat-${e.category}`}>{CATEGORY_LABEL[e.category]}</div>
          </div>
        ))}
      </div>
    </footer>
  )
}
