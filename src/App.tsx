import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { config } from './config'
import { CardEditor } from './components/CardEditor'
import {
  isBuiltinStatus,
  loadCustomCards,
  loadCustomStatuses,
  saveCustomCards,
  saveCustomStatuses,
  upsertStatus,
  type CardColumn,
  type CustomCard,
  type CustomStatus,
} from './customCards'
import { Header } from './components/Header'
import { useDashboard, useNow, useWidth } from './components/hooks'
import { Leaderboard } from './components/Leaderboard'
import { PrColumn } from './components/PrColumn'
import { RatioGraph } from './components/RatioGraph'
import { RatioSlider } from './components/RatioSlider'
import { SettingsPanel, type SettingsTarget } from './components/SettingsPanel'
import { SsoBanner } from './components/SsoBanner'
import { TokenGate } from './components/TokenGate'
import { chatCards, prChats } from './copilot/chats'
import { useCopilotChats } from './copilot/useCopilotChats'
import { fetchViewer, resetDetailCache } from './github/fetchDashboard'
import { checkRepo } from './github/repos'
import { findMergedTitle } from './github/ticketPr'
import { columnSplit, ratioColour, sliderPosition } from './logic/ratio'
import { prKey } from './logic/stacks'
import { applySettings, loadSettings, saveSettings, type Settings } from './settings'

const CARD_MIN_WIDTH = 250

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

  // Bumped when the same token is pasted again (e.g. after authorising it for SSO), which wouldn't otherwise refresh.
  const [tokenRetry, setTokenRetry] = useState(0)
  // Checks the token with GitHub before switching to it, and returns whose it is.
  const changeToken = useCallback(
    async (t: string) => {
      const login = await fetchViewer(t)
      localStorage.setItem(TOKEN_KEY, t)
      if (t === token) setTokenRetry((n) => n + 1)
      else setToken(t)
      return login
    },
    [token],
  )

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
  return <DashboardView token={token} tokenRetry={tokenRetry} onSignOut={signOut} onChangeToken={changeToken} />
}

interface ViewProps {
  token: string
  tokenRetry: number
  onSignOut: () => void
  onChangeToken: (t: string) => Promise<string>
}

function DashboardView({ token, tokenRetry, onSignOut, onChangeToken }: ViewProps) {
  const [settings, setSettings] = useState(loadSettings)
  const [settingsOpen, setSettingsOpen] = useState<SettingsTarget | null>(null)
  const cfg = useMemo(() => applySettings(config, settings), [settings])
  const { data, error, loading, updatedAt, pausedUntil, sso, refresh } = useDashboard(token, onSignOut, cfg)
  // A changed token refreshes by itself; the same one pasted again needs asking.
  const lastRetry = useRef(tokenRetry)
  useEffect(() => {
    if (tokenRetry === lastRetry.current) return
    lastRetry.current = tokenRetry
    refresh()
  }, [tokenRetry, refresh])
  const now = useNow()
  const ratio = data?.window.ratio ?? null
  const split = settings.prefs.splitFollowsRatio ? columnSplit(ratio, config.splitClamp) * 100 : 50
  const atDot = Math.abs(sliderPosition(ratio) * 100 - split) < 0.01
  // Stack the columns when the narrower one can't fit a card (min width in .card-grid, plus column padding).
  // Stacking doesn't change the width, so this can't flip back and forth.
  const [columnsRef, columnsWidth] = useWidth<HTMLElement>()
  const stacked = columnsWidth > 0 && (Math.min(split, 100 - split) / 100) * columnsWidth - 14 < CARD_MIN_WIDTH
  const closeSettings = useCallback(() => setSettingsOpen(null), [])
  const [customCards, setCustomCards] = useState(loadCustomCards)
  const [editing, setEditing] = useState<{ column: CardColumn; card?: CustomCard } | null>(null)
  const closeEditor = useCallback(() => setEditing(null), [])
  const updateCustomCards = (next: CustomCard[]) => {
    saveCustomCards(next)
    setCustomCards(next)
    setEditing(null)
  }
  const [customStatuses, setCustomStatuses] = useState(() => loadCustomStatuses(customCards))
  const updateCustomStatuses = (next: CustomStatus[]) => {
    saveCustomStatuses(next)
    setCustomStatuses(next)
  }
  const copilot = useCopilotChats(settings.prefs.copilotChats)
  // Wait for the PRs so chats that already have one don't flash up.
  const chats = useMemo(
    () =>
      data && copilot.chats
        ? chatCards(copilot.chats, {
            repos: cfg.repos,
            ticketPrefix: cfg.ticketPrefix,
            openBranches: data.openBranches,
          })
        : [],
    [data, copilot.chats, cfg.repos, cfg.ticketPrefix],
  )
  const findTitle = useCallback((ticket: string) => findMergedTitle(token, cfg.repos, ticket, cfg.ticketPrefix), [token, cfg])
  const chatsInPrs = useMemo(
    () =>
      data && copilot.chats
        ? prChats(copilot.chats, {
            repos: cfg.repos,
            ticketPrefix: cfg.ticketPrefix,
            openBranches: data.openBranches,
            prTickets: new Map([...data.myGroups, ...data.otherGroups].flat().map((c) => [prKey(c.pr.repo, c.pr.number), c.ticket])),
          })
        : undefined,
    [data, copilot.chats, cfg.repos, cfg.ticketPrefix],
  )
  const seen = [
    ...(data?.leaderboard.map((e) => e.login) ?? []),
    ...(data?.otherGroups.flat().filter((c) => !c.pr.authorIsBot).map((c) => c.pr.author) ?? []),
  ]

  return (
    <div className={`app ${stacked ? 'stacked' : ''}`} style={{ '--c': ratioColour(ratio) } as React.CSSProperties}>
      <Header
        data={data}
        now={now}
        updatedAt={updatedAt}
        loading={loading}
        error={error}
        pausedUntil={pausedUntil}
        ssoBlocked={!!sso}
        repoNames={cfg.repoNames}
        onRefresh={() => {
          refresh()
          copilot.refresh()
        }}
        onSettings={() => setSettingsOpen({ tab: 'rules' })}
        onSignOut={onSignOut}
      />
      <RatioSlider
        ratio={ratio}
        reviewed={data?.window.reviewed ?? 0}
        raised={data?.window.raised ?? 0}
        days={cfg.ratioWindowWorkingDays}
        onSettings={() => setSettingsOpen({ tab: 'timings', section: 'ratioWindow' })}
      />
      <main ref={columnsRef} className="columns" style={stacked ? undefined : { gridTemplateColumns: `${split}% ${100 - split}%` }}>
        <RatioGraph history={data?.ratioHistory ?? []} />
        <PrColumn
          title="My PRs"
          groups={data?.myGroups ?? []}
          now={now}
          showLinked={settings.prefs.linkedStacks}
          newestFirst={settings.prefs.newestFirst}
          custom={customCards.filter((c) => c.column === 'mine')}
          onAdd={() => setEditing({ column: 'mine' })}
          onEdit={(card) => setEditing({ column: card.column, card })}
          onSettings={() => setSettingsOpen({ tab: 'rules', section: 'mine' })}
          chats={chats}
          prChats={chatsInPrs}
          onConnectChats={copilot.needsConnect ? copilot.connect : undefined}
          repos={cfg.repos}
          repoNames={cfg.repoNames}
          showNumber={settings.prefs.numberMine}
          showDiff={settings.prefs.diffMine}
        />
        {!stacked && <div className={`divider ${atDot ? 'from-dot' : ''}`} style={{ left: `${split}%` }} />}
        <PrColumn
          title="Others' PRs"
          groups={data?.otherGroups ?? []}
          now={now}
          showAuthor
          showLinked={settings.prefs.linkedStacks}
          newestFirst={settings.prefs.newestFirst}
          custom={customCards.filter((c) => c.column === 'others')}
          onAdd={() => setEditing({ column: 'others' })}
          onEdit={(card) => setEditing({ column: card.column, card })}
          onSettings={() => setSettingsOpen({ tab: 'rules', section: 'others' })}
          prChats={chatsInPrs}
          repos={cfg.repos}
          repoNames={cfg.repoNames}
          showNumber={settings.prefs.numberOthers}
          showDiff={settings.prefs.diffOthers}
        />
      </main>
      <SsoBanner token={token} searchBlocked={data?.searchBlocked ?? []} sso={sso} onTokenSettings={() => setSettingsOpen({ tab: 'repos', section: 'token' })} />
      <Leaderboard entries={data?.leaderboard ?? []} repos={cfg.repos} onSettings={() => setSettingsOpen({ tab: 'people' })} />
      {editing && (
        <CardEditor
          card={editing.card}
          column={editing.column}
          users={[...new Set([...(data ? [data.me] : []), ...Object.keys(settings.people), ...seen])].sort((a, b) =>
            a.localeCompare(b, undefined, { sensitivity: 'base' }),
          )}
          customStatuses={customStatuses}
          onDeleteStatus={(label) => updateCustomStatuses(customStatuses.filter((s) => s.label !== label))}
          onSave={(card) => {
            if (!isBuiltinStatus(card.status)) updateCustomStatuses(upsertStatus(customStatuses, card.status))
            updateCustomCards(editing.card ? customCards.map((c) => (c.id === card.id ? card : c)) : [...customCards, card])
          }}
          onDelete={(id) => updateCustomCards(customCards.filter((c) => c.id !== id))}
          findTitle={findTitle}
          ticketPrefix={cfg.ticketPrefix}
          ticketUrl={cfg.ticketUrl}
          onClose={closeEditor}
        />
      )}
      {settingsOpen && (
        <SettingsPanel
          settings={settings}
          seen={seen}
          me={data?.me}
          chats={copilot}
          target={settingsOpen}
          checkRepo={(repo) => checkRepo(token, repo)}
          changeToken={onChangeToken}
          onClose={closeSettings}
          onSave={(s: Settings) => {
            saveSettings(s)
            setSettings(s)
            setSettingsOpen(null)
          }}
        />
      )}
    </div>
  )
}
