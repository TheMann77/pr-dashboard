import type { Category } from '../config'
import type { LeaderboardEntry } from '../logic/leaderboard'
import { SectionSettings } from './PrColumn'

const CATEGORY_LABEL: Record<Category, string> = { team: 'team', dev: 'dev', nonDev: 'lead' }

const openPrsUrl = (login: string, repos: string[]) =>
  `https://github.com/search?type=pullrequests&q=${encodeURIComponent(
    `is:pr is:open author:${login} ${repos.map((r) => `repo:${r}`).join(' ')}`,
  )}`

export function Leaderboard({ entries, repos, onSettings }: { entries: LeaderboardEntry[]; repos: string[]; onSettings: () => void }) {
  return (
    <footer className="leaderboard">
      <div className="lb-head">
        <span className="section-label">Days since you reviewed</span>
        <SectionSettings onClick={onSettings} title="people" />
      </div>
      <div className="lb-row">
        {entries.map((e) => (
          <a
            key={e.login}
            className={`lb-item heat-${e.heat}`}
            href={openPrsUrl(e.login, repos)}
            target="_blank"
            rel="noreferrer"
            title={`${e.login} (${CATEGORY_LABEL[e.category]}) – open PRs`}
          >
            <div className="lb-days">{e.days ?? '∞'}</div>
            <div className="lb-name">{e.login}</div>
            <div className={`lb-cat cat-${e.category}`}>{CATEGORY_LABEL[e.category]}</div>
          </a>
        ))}
      </div>
    </footer>
  )
}
