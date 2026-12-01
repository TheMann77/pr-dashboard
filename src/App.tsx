import { useCallback, useState } from 'react'
import { config } from './config'
import { Header } from './components/Header'
import { useDashboard, useNow } from './components/hooks'
import { Leaderboard } from './components/Leaderboard'
import { PrColumn } from './components/PrColumn'
import { RatioGraph } from './components/RatioGraph'
import { RatioSlider } from './components/RatioSlider'
import { TokenGate } from './components/TokenGate'
import { clearDetailCache } from './github/detailCache'
import { columnSplit, ratioColour, sliderPosition } from './logic/ratio'

const TOKEN_KEY = 'pr-dashboard.token'

export default function App() {
  const [token, setToken] = useState(
    () => localStorage.getItem(TOKEN_KEY) ?? (import.meta.env.DEV ? (import.meta.env.VITE_DEV_TOKEN as string | undefined) : null) ?? null,
  )

  const signOut = useCallback(() => {
    localStorage.removeItem(TOKEN_KEY)
    clearDetailCache()
    setToken(null)
  }, [])

  if (!token) {
    return (
      <TokenGate
        onToken={(t) => {
          localStorage.setItem(TOKEN_KEY, t)
          setToken(t)
        }}
      />
    )
  }
  return <DashboardView token={token} onSignOut={signOut} />
}

function DashboardView({ token, onSignOut }: { token: string; onSignOut: () => void }) {
  const { data, error, loading, updatedAt, pausedUntil, refresh } = useDashboard(token, onSignOut)
  const now = useNow()
  const ratio = data?.window.ratio ?? null
  const split = columnSplit(ratio, config.splitClamp) * 100
  const atDot = Math.abs(sliderPosition(ratio) * 100 - split) < 0.01

  return (
    <div className="app" style={{ '--c': ratioColour(ratio) } as React.CSSProperties}>
      <Header data={data} now={now} updatedAt={updatedAt} loading={loading} error={error} pausedUntil={pausedUntil} onRefresh={refresh} onSignOut={onSignOut} />
      <RatioSlider
        ratio={ratio}
        reviewed={data?.window.reviewed ?? 0}
        raised={data?.window.raised ?? 0}
        days={config.ratioWindowWorkingDays}
      />
      <main className="columns" style={{ gridTemplateColumns: `${split}% ${100 - split}%` }}>
        <RatioGraph history={data?.ratioHistory ?? []} />
        <PrColumn title="My PRs" groups={data?.myGroups ?? []} now={now} />
        <div className={`divider ${atDot ? 'from-dot' : ''}`} style={{ left: `${split}%` }} />
        <PrColumn title="Others' PRs" groups={data?.otherGroups ?? []} now={now} showAuthor />
      </main>
      <Leaderboard entries={data?.leaderboard ?? []} repos={config.repos} />
    </div>
  )
}
