import { useCallback, useMemo, useState } from 'react'
import { config } from './config'
import { Header } from './components/Header'
import { useDashboard, useNow } from './components/hooks'
import { Leaderboard } from './components/Leaderboard'
import { PrColumn } from './components/PrColumn'
import { RatioGraph } from './components/RatioGraph'
import { RatioSlider } from './components/RatioSlider'
import { SettingsPanel } from './components/SettingsPanel'
import { TokenGate } from './components/TokenGate'
import { resetDetailCache } from './github/fetchDashboard'
import { columnSplit, ratioColour, sliderPosition } from './logic/ratio'
import { applySettings, loadSettings, saveSettings, type Settings } from './settings'

const TOKEN_KEY = 'pr-dashboard.token'

export default function App() {
  const [token, setToken] = useState(
    () => localStorage.getItem(TOKEN_KEY) ?? (import.meta.env.DEV ? (import.meta.env.VITE_DEV_TOKEN as string | undefined) : null) ?? null,
  )

  const signOut = useCallback(() => {
    localStorage.removeItem(TOKEN_KEY)
    resetDetailCache()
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
  const [settings, setSettings] = useState(loadSettings)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const cfg = useMemo(() => applySettings(config, settings), [settings])
  const { data, error, loading, updatedAt, pausedUntil, refresh } = useDashboard(token, onSignOut, cfg)
  const now = useNow()
  const ratio = data?.window.ratio ?? null
  const split = settings.prefs.splitFollowsRatio ? columnSplit(ratio, config.splitClamp) * 100 : 50
  const atDot = Math.abs(sliderPosition(ratio) * 100 - split) < 0.01
  const closeSettings = useCallback(() => setSettingsOpen(false), [])
  const seen = [
    ...(data?.leaderboard.map((e) => e.login) ?? []),
    ...(data?.otherGroups.flat().filter((c) => !c.pr.authorIsBot).map((c) => c.pr.author) ?? []),
  ]

  return (
    <div className="app" style={{ '--c': ratioColour(ratio) } as React.CSSProperties}>
      <Header
        data={data}
        now={now}
        updatedAt={updatedAt}
        loading={loading}
        error={error}
        pausedUntil={pausedUntil}
        onRefresh={refresh}
        onSettings={() => setSettingsOpen(true)}
        onSignOut={onSignOut}
      />
      <RatioSlider
        ratio={ratio}
        reviewed={data?.window.reviewed ?? 0}
        raised={data?.window.raised ?? 0}
        days={cfg.ratioWindowWorkingDays}
      />
      <main className="columns" style={{ gridTemplateColumns: `${split}% ${100 - split}%` }}>
        <RatioGraph history={data?.ratioHistory ?? []} />
        <PrColumn title="My PRs" groups={data?.myGroups ?? []} now={now} showLinked={settings.prefs.linkedStacks} />
        <div className={`divider ${atDot ? 'from-dot' : ''}`} style={{ left: `${split}%` }} />
        <PrColumn title="Others' PRs" groups={data?.otherGroups ?? []} now={now} showAuthor showLinked={settings.prefs.linkedStacks} />
      </main>
      <Leaderboard entries={data?.leaderboard ?? []} repos={config.repos} />
      {settingsOpen && (
        <SettingsPanel
          settings={settings}
          seen={seen}
          me={data?.me}
          onClose={closeSettings}
          onSave={(s: Settings) => {
            saveSettings(s)
            setSettings(s)
            setSettingsOpen(false)
          }}
        />
      )}
    </div>
  )
}
