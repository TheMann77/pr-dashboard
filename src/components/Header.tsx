import { LogOut, RefreshCw, Settings } from 'lucide-react'
import { relativeTime } from '../logic/dates'
import type { Dashboard } from '../logic/dashboard'
import { repoLabel } from '../logic/repos'

interface Props {
  data?: Dashboard
  now: Date
  updatedAt?: Date
  loading: boolean
  error?: string
  pausedUntil?: Date
  ssoBlocked?: boolean
  onRefresh: () => void
  onSettings: () => void
  onSignOut: () => void
  repoNames: Record<string, string>
}

export function Header({ data, now, updatedAt, loading, error, pausedUntil, ssoBlocked, onRefresh, onSettings, onSignOut, repoNames }: Props) {
  const weekday = now.toLocaleDateString('en-GB', { weekday: 'long' })
  const date = now.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })

  return (
    <header className="header">
      <div className="header-side">
        <Stat label="Current ticket" value={data?.currentTicket ?? '—'} accent />
        <div className="stat">
          <div className="stat-label">Latest PR</div>
          <div className="stat-multi">
            {(data?.latestPrs ?? []).map((p) => (
              <span key={p.repo}>
                <span className="muted">{repoLabel(p.repo, data!.latestPrs.map((r) => r.repo), repoNames)}</span> <span className="mono">#{p.number ?? '—'}</span>
              </span>
            ))}
          </div>
        </div>
      </div>

      <div className="header-centre">
        <div className="weekday">{weekday}</div>
        <div className="date">{date}</div>
        <div className={`status-line ${error ? 'has-error' : ''}`}>
          <span className={`live-dot ${loading ? 'busy' : ''}`} />
          {error ? (
            <span title={error}>
              {ssoBlocked
                ? 'needs SSO authorisation'
                : pausedUntil
                ? `rate limited · resumes ${pausedUntil.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`
                : 'refresh failed'}
            </span>
          ) : (
            <span>{updatedAt ? `updated ${relativeTime(updatedAt.toISOString(), now)}` : 'loading…'}</span>
          )}
        </div>
      </div>

      <div className="header-side right">
        <div className="stat">
          <div className="stat-label" aria-hidden>&nbsp;</div>
          <div className="header-actions">
            <button className="hdr-btn" onClick={onRefresh} title="Refresh now" aria-label="Refresh now">
              <RefreshCw className={loading ? 'spin' : ''} />
            </button>
            <button className="hdr-btn" onClick={onSettings} title="Settings" aria-label="Settings">
              <Settings />
            </button>
            <button className="hdr-btn" onClick={onSignOut} title="Disconnect token" aria-label="Disconnect token">
              <LogOut />
            </button>
          </div>
        </div>
        {/* Search can't see blocked repos, so their counts would look like real zeros. */}
        <Stat label="PRs raised" value={data && !data.searchBlocked.length ? data.allTime.raised : '—'} />
        <Stat label="PRs reviewed" value={data && !data.searchBlocked.length ? data.allTime.reviewed : '—'} />
      </div>
    </header>
  )
}

function Stat({ label, value, accent }: { label: string; value: string | number; accent?: boolean }) {
  return (
    <div className="stat">
      <div className="stat-label">{label}</div>
      <div className={`stat-value ${accent ? 'accent-text' : ''}`}>{value}</div>
    </div>
  )
}
