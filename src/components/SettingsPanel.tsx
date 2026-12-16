import { useEffect, useRef, useState } from 'react'
import { defaultRules, type Category, type Rules } from '../config'
import { GitHubAuthError } from '../github/client'
import { parseRepo, repoLabel } from '../logic/repos'
import { defaultLimits, defaultPrefs, defaultProject, defaultSettings, type Prefs, type Settings } from '../settings'
import { TOKEN_URL } from './TokenGate'

type Choice = Category | 'ignore'
type Tab = 'rules' | 'display' | 'timings' | 'people' | 'repos'
const TABS: { value: Tab; label: string }[] = [
  { value: 'rules', label: 'Rules' },
  { value: 'display', label: 'Display' },
  { value: 'timings', label: 'Timings' },
  { value: 'people', label: 'People' },
  { value: 'repos', label: 'Repos' },
]
type RuleSection = 'mine' | 'others' | 'both'
/** Where to open settings: a tab, and optionally a section or setting on it to scroll to and highlight. */
export type SettingsTarget = { tab: Tab; section?: RuleSection | 'ratioWindow' | 'token' }

const PREFS: { key: 'splitFollowsRatio' | 'linkedStacks' | 'newestFirst'; label: string; hint: string }[] = [
  {
    key: 'splitFollowsRatio',
    label: 'Split follows the ratio',
    hint: 'Move the divider between my PRs and others’ PRs to the slider’s dot. Off keeps it in the middle.',
  },
  {
    key: 'linkedStacks',
    label: 'Show cross-stacked PRs',
    hint: 'When a PR is stacked on one from the other column, show that PR as a slim card underneath it.',
  },
  {
    key: 'newestFirst',
    label: 'Newest first',
    hint: 'Within each priority, list the most recently raised PRs and cards first. Off lists the oldest first.',
  },
]

const RULES: { id: RuleSection; group: string; items: { key: keyof Rules; label: string; hint: string }[] }[] = [
  {
    id: 'mine',
    group: 'My PRs',
    items: [
      { key: 'reactionAddresses', label: 'Reactions address comments', hint: 'Reacting to a comment (e.g. 👍) counts as dealing with it.' },
      { key: 'botThreads', label: 'Bot comments need addressing', hint: 'Unresolved Copilot and other bot threads count as comments to address.' },
    ],
  },
  {
    id: 'others',
    group: 'Others’ PRs',
    items: [
      { key: 'reviewRequested', label: 'Review requests need action', hint: 'Show Review requested when someone asks for my review.' },
      { key: 'rereviewRequests', label: 'Re-requests reopen a review', hint: 'A request after I’ve reviewed means it needs reviewing again.' },
      { key: 'reactionAnswersReply', label: 'Reactions answer replies', hint: 'Reacting to a reply to my review comment counts as responding.' },
      { key: 'reviewedByOthersDims', label: 'Grey out PRs others have reviewed', hint: 'Show Reviewed once someone else has submitted a review.' },
      { key: 'assignedIsReviewing', label: 'Assigned to me shows Reviewing', hint: 'Show Reviewing when I’m assigned and haven’t reviewed yet.' },
      { key: 'pendingReviewIsReviewing', label: 'Pending reviews show Reviewing', hint: 'Show Reviewing while I have a review started but not submitted.' },
      { key: 'assignedDims', label: 'Grey out PRs assigned to others', hint: 'Show In review when someone other than the author is assigned.' },
    ],
  },
  {
    id: 'both',
    group: 'Both',
    items: [
      { key: 'ignoreResolved', label: 'Ignore resolved threads', hint: 'Resolved conversations never need action.' },
      {
        key: 'latestReactionCovers',
        label: 'Reacting to the latest covers earlier',
        hint: 'Reacting to the most recent comment in a thread (or the PR conversation) also counts for the ones before it.',
      },
      { key: 'draftReplies', label: 'Draft replies count', hint: 'A reply in a review I haven’t submitted yet counts as addressing or answering.' },
      {
        key: 'commentsCountAsReview',
        label: 'Lone comments count as reviews',
        hint: 'Count review comments made without submitting a review, in statuses, the ratio and Days since you reviewed.',
      },
    ],
  },
]

// Card details that can be shown separately on my PRs and others'.
const CARD_PREFS: { label: string; hint: string; mine: keyof Prefs; others: keyof Prefs }[] = [
  { label: 'PR numbers', hint: 'Show the PR number after the ticket.', mine: 'numberMine', others: 'numberOthers' },
  { label: 'Line changes', hint: 'Show the lines added (+) and removed (−) after the ticket.', mine: 'diffMine', others: 'diffOthers' },
]

const CATEGORY_LABEL: Record<Category, string> = { team: 'Team', dev: 'Dev', nonDev: 'Lead' }

function Toggle({
  label,
  hint,
  checked,
  onChange,
  disabled,
}: {
  label: string
  hint: string
  checked: boolean
  onChange: (v: boolean) => void
  disabled?: boolean
}) {
  return (
    <label className={`pref ${disabled ? 'disabled' : ''}`}>
      <span className="pref-text">
        <span className="pref-label">{label}</span>
        <span className="pref-hint">{hint}</span>
      </span>
      <input type="checkbox" className="switch" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
    </label>
  )
}

/** Whole number of days; keeps its own text so the field can be cleared while typing. */
function DaysInput({ value, onChange, caption }: { value: number; onChange: (v: number) => void; caption?: string }) {
  const [text, setText] = useState(String(value))
  useEffect(() => setText(String(value)), [value])
  return (
    <label className="days">
      {caption && <span className="days-caption">{caption}</span>}
      <input
        type="number"
        min={1}
        max={60}
        value={text}
        onChange={(e) => {
          setText(e.target.value)
          const n = Number(e.target.value)
          if (Number.isInteger(n) && n >= 1 && n <= 60) onChange(n)
        }}
        onBlur={() => setText(String(value))}
      />
    </label>
  )
}

const withoutKey = (names: Record<string, string>, key: string) => Object.fromEntries(Object.entries(names).filter(([k]) => k !== key))
const cleanNames = (names: Record<string, string>) =>
  Object.fromEntries(Object.entries(names).flatMap(([k, v]) => (v.trim() ? [[k, v.trim()]] : [])))

function Row({ label, hint, focus, children }: { label: string; hint: string; focus?: boolean; children: React.ReactNode }) {
  return (
    <div className={`pref ${focus ? 'focus' : ''}`}>
      <span className="pref-text">
        <span className="pref-label">{label}</span>
        <span className="pref-hint">{hint}</span>
      </span>
      {children}
    </div>
  )
}

const CHOICES: { value: Choice; label: string }[] = [
  { value: 'team', label: 'Team' },
  { value: 'dev', label: 'Dev' },
  { value: 'nonDev', label: 'Lead' },
  { value: 'ignore', label: 'Ignore' },
]
const ORDER: Record<Choice, number> = { team: 0, dev: 1, nonDev: 2, ignore: 3 }

interface Props {
  settings: Settings
  // Logins seen on the dashboard (open PR authors and people I've reviewed), offered as quick adds.
  seen: string[]
  me?: string
  chats: {
    supported: boolean
    folderName: string | null
    error: string | null
    choose: () => void
    gitFolders: string[]
    addGitFolder: () => void
    removeGitFolder: (index: number) => void
  }
  target?: SettingsTarget
  // The repo's canonical "owner/name"; throws if the token can't read it.
  checkRepo: (repo: string) => Promise<string>
  /** Switches to a new token straight away, returning whose it is; throws if GitHub rejects it. */
  changeToken: (token: string) => Promise<string>
  onSave: (s: Settings) => void
  onClose: () => void
}

function toRows(s: Settings): Map<string, Choice> {
  const rows = new Map<string, Choice>(Object.entries(s.people))
  for (const login of s.ignoredUsers) rows.set(login, 'ignore')
  return rows
}

function fromRows(rows: Map<string, Choice>): Pick<Settings, 'people' | 'ignoredUsers'> {
  const people: Record<string, Category> = {}
  const ignoredUsers: string[] = []
  for (const [login, choice] of rows) {
    if (choice === 'ignore') ignoredUsers.push(login)
    else people[login] = choice
  }
  return { people, ignoredUsers }
}

export function SettingsPanel({ settings, seen, me, chats, target, checkRepo, changeToken, onSave, onClose }: Props) {
  const [tab, setTab] = useState<Tab>(target?.tab ?? 'rules')
  const modalRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    modalRef.current?.querySelector('.focus')?.scrollIntoView({ block: 'start' })
  }, [])
  const [rows, setRows] = useState(() => toRows(settings))
  const [prefs, setPrefs] = useState(settings.prefs)
  const [rules, setRules] = useState(settings.rules)
  const [limits, setLimits] = useState(settings.limits)
  const [newLogin, setNewLogin] = useState('')
  const [project, setProject] = useState(settings.project)
  const [newRepo, setNewRepo] = useState('')
  const [repoError, setRepoError] = useState<string | null>(null)
  const [checking, setChecking] = useState(false)
  const [newToken, setNewToken] = useState('')
  const [tokenStatus, setTokenStatus] = useState<{ busy?: boolean; error?: string; login?: string }>({})

  const replaceToken = async () => {
    setTokenStatus({ busy: true })
    try {
      const login = await changeToken(newToken.trim())
      setNewToken('')
      setTokenStatus({ login })
    } catch (e) {
      setTokenStatus({ error: e instanceof GitHubAuthError ? 'That token was rejected by GitHub.' : e instanceof Error ? e.message : String(e) })
    }
  }

  const addRepo = async () => {
    const repo = parseRepo(newRepo)
    if (!repo) return setRepoError('Use owner/name, e.g. communitiesuk/prsdb-webapp, or a link to the repo.')
    if (project.repos.some((r) => r.toLowerCase() === repo.toLowerCase())) return setRepoError(`${repo} is already added.`)
    setRepoError(null)
    setChecking(true)
    try {
      const name = await checkRepo(repo)
      setProject((p) => ({ ...p, repos: [...p.repos, name] }))
      setNewRepo('')
    } catch (e) {
      const reason = e instanceof Error && e.message ? ` GitHub said: “${e.message}”` : ''
      setRepoError(`Couldn’t open ${repo}. Check the name, and that your token can read it.${reason}`)
    } finally {
      setChecking(false)
    }
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  const set = (login: string, choice: Choice | null) =>
    setRows((r) => {
      const next = new Map(r)
      if (choice) next.set(login, choice)
      else next.delete(login)
      return next
    })

  const add = (login: string) => {
    const l = login.trim().replace(/^@/, '')
    if (l && l !== me && !rows.has(l)) set(l, 'dev')
    setNewLogin('')
  }

  const sorted = [...rows].sort(([a, ca], [b, cb]) => ORDER[ca] - ORDER[cb] || a.localeCompare(b, undefined, { sensitivity: 'base' }))
  const suggestions = [...new Set(seen)].filter((l) => l !== me && !rows.has(l)).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }))

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-label="Settings" ref={modalRef}>
        <div className="modal-head">
          <div className="tabs" role="tablist">
            {TABS.map((t) => (
              <button key={t.value} role="tab" aria-selected={tab === t.value} className={tab === t.value ? 'on' : ''} onClick={() => setTab(t.value)}>
                {t.label}
              </button>
            ))}
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>

        {tab === 'display' && (
          <div className="pref-list">
            {PREFS.map((p) => (
              <Toggle key={p.key} label={p.label} hint={p.hint} checked={prefs[p.key]} onChange={(v) => setPrefs({ ...prefs, [p.key]: v })} />
            ))}
            <section className="pref-group">
              <h3>Cards</h3>
              {CARD_PREFS.map((p) => (
                <Row key={p.label} label={p.label} hint={p.hint}>
                  <span className="side-toggles">
                    {(['mine', 'others'] as const).map((side) => (
                      <label key={side} className="side-toggle">
                        {side === 'mine' ? 'My PRs' : 'Others’'}
                        <input type="checkbox" className="switch" checked={prefs[p[side]]} onChange={(e) => setPrefs({ ...prefs, [p[side]]: e.target.checked })} />
                      </label>
                    ))}
                  </span>
                </Row>
              ))}
            </section>
            <section className="pref-group">
              <h3>Copilot chats</h3>
              <Toggle
                label="Show Copilot chats"
                hint={
                  chats.supported
                    ? 'Show Copilot app chats named after a ticket that has no PR yet in My PRs, and chats on a PR’s branch inside its card while they need input, are running or have changes that aren’t pushed. Read-only: the dashboard can never change your chats.'
                    : 'Needs Chrome or Edge, which can give a website read-only access to a folder.'
                }
                checked={prefs.copilotChats}
                disabled={!chats.supported}
                onChange={(v) => setPrefs({ ...prefs, copilotChats: v })}
              />
              {chats.supported && (
                <Row label="Copilot folder" hint={chats.error ?? 'The .copilot folder in your user folder, e.g. C:\\Users\\you\\.copilot. Stays on this computer.'}>
                  <button className="btn-ghost folder-btn" onClick={chats.choose} title="Choose the folder (read-only access)">
                    {chats.folderName ? `${chats.folderName} · Change` : 'Choose folder'}
                  </button>
                </Row>
              )}
              {chats.supported && (
                <Row
                  label="Git folders (optional)"
                  hint="The folder holding your repos (e.g. C:\Users\you\IdeaProjects), or each repo’s folder, to tell exactly when a chat has unpushed commits. Without it, the chat’s log is used to guess. Read-only."
                >
                  <span className="git-folders">
                    {chats.gitFolders.map((name, i) => (
                      <span key={name} className="git-folder">
                        {name}
                        <button onClick={() => chats.removeGitFolder(i)} title={`Stop using ${name}`} aria-label={`Remove ${name}`}>
                          ✕
                        </button>
                      </span>
                    ))}
                    <button className="btn-ghost folder-btn" onClick={chats.addGitFolder} title="Add a folder (read-only access)">
                      Add folder
                    </button>
                  </span>
                </Row>
              )}
            </section>
          </div>
        )}

        {tab === 'rules' && (
          <div className="pref-list">
            {RULES.map((g) => (
              <section className={`pref-group ${target?.section === g.id ? 'focus' : ''}`} key={g.id}>
                <h3>{g.group}</h3>
                {g.items.map((r) => (
                  <Toggle key={r.key} label={r.label} hint={r.hint} checked={rules[r.key]} onChange={(v) => setRules({ ...rules, [r.key]: v })} />
                ))}
              </section>
            ))}
          </div>
        )}

        {tab === 'timings' && (
          <div className="pref-list">
            <p className="modal-hint">All in working days.</p>
            <Row label="Ratio window" hint="How far back the review ratio counts." focus={target?.section === 'ratioWindow'}>
              <DaysInput value={limits.ratioWindowWorkingDays} onChange={(v) => setLimits({ ...limits, ratioWindowWorkingDays: v })} />
            </Row>
            <Row label="Card age" hint="Days since a PR’s last activity at which its age turns amber, then red.">
              <DaysInput caption="amber" value={limits.inactivityDays.amber} onChange={(v) => setLimits({ ...limits, inactivityDays: { ...limits.inactivityDays, amber: v } })} />
              <DaysInput caption="red" value={limits.inactivityDays.red} onChange={(v) => setLimits({ ...limits, inactivityDays: { ...limits.inactivityDays, red: v } })} />
            </Row>
            <section className="pref-group">
              <h3>Days since you reviewed</h3>
              {(Object.keys(CATEGORY_LABEL) as Category[]).map((cat) => {
                const th = limits.thresholds[cat]
                const setTh = (t: Partial<typeof th>) => setLimits({ ...limits, thresholds: { ...limits.thresholds, [cat]: { ...th, ...t } } })
                return (
                  <Row key={cat} label={CATEGORY_LABEL[cat]} hint="Days since I last reviewed their PRs at which they turn amber, then red.">
                    {/* Thresholds are the last green and last amber day, so the inputs show the day after. */}
                    <DaysInput caption="amber" value={th.green + 1} onChange={(v) => setTh({ green: v - 1 })} />
                    <DaysInput caption="red" value={th.amber + 1} onChange={(v) => setTh({ amber: v - 1 })} />
                  </Row>
                )
              })}
            </section>
          </div>
        )}

        {tab === 'repos' && (
          <div className="pref-list">
            <section className="pref-group">
              <h3>Repositories</h3>
              <p className="modal-hint">PRs from these repos are shown. PRs from any but the main one get a small tag with the repo’s name. Type a name to change it, or leave it blank for the automatic one.</p>
              <div className="people-list">
                {project.repos.map((repo, i) => (
                  <div className="person" key={repo}>
                    <span className="person-name mono">{repo}</span>
                    <input
                      className="text-input repo-name-input"
                      value={project.repoNames[repo.toLowerCase()] ?? ''}
                      onChange={(e) => setProject({ ...project, repoNames: { ...project.repoNames, [repo.toLowerCase()]: e.target.value } })}
                      placeholder={repoLabel(repo, project.repos)}
                      aria-label={`Name for ${repo}`}
                      title="Name shown on tags and in the header"
                    />
                    <span className="repo-role">
                      {i === 0 ? (
                        <span className="repo-main">Main</span>
                      ) : (
                        <button className="btn-ghost small" onClick={() => setProject({ ...project, repos: [repo, ...project.repos.filter((r) => r !== repo)] })}>
                          Make main
                        </button>
                      )}
                    </span>
                    <button
                      className="icon-btn"
                      disabled={project.repos.length === 1}
                      onClick={() => setProject({ ...project, repos: project.repos.filter((r) => r !== repo), repoNames: withoutKey(project.repoNames, repo.toLowerCase()) })}
                      title={project.repos.length === 1 ? 'Add another repo before removing this one' : 'Remove'}
                      aria-label={`Remove ${repo}`}
                    >
                      ✕
                    </button>
                  </div>
                ))}
              </div>
              <form
                className="add-person"
                onSubmit={(e) => {
                  e.preventDefault()
                  addRepo()
                }}
              >
                <input
                  value={newRepo}
                  onChange={(e) => {
                    setNewRepo(e.target.value)
                    setRepoError(null)
                  }}
                  placeholder="owner/name or a link to the repo"
                />
                <button type="submit" disabled={!newRepo.trim() || checking}>
                  {checking ? 'Checking…' : 'Add'}
                </button>
              </form>
              {repoError && (
                <span className="field-error" role="alert">
                  {repoError}
                </span>
              )}
            </section>
            <section className="pref-group">
              <h3>Tickets</h3>
              <Row label="Ticket prefix" hint="Tickets in PR titles look like this plus a number, e.g. PDJB-1234. Leave empty if PRs don’t have tickets.">
                <input
                  className="text-input mono prefix-input"
                  value={project.ticketPrefix}
                  onChange={(e) => setProject({ ...project, ticketPrefix: e.target.value.replace(/[^A-Za-z0-9]/g, '').toUpperCase() })}
                  placeholder="None"
                  aria-label="Ticket prefix"
                />
              </Row>
              <Row label="Ticket link" hint="A ticket’s link is this with the ticket added to the end. Filled in on new cards. Leave empty for no link.">
                <input
                  className="text-input url-input"
                  value={project.ticketUrl}
                  onChange={(e) => setProject({ ...project, ticketUrl: e.target.value })}
                  placeholder="https://…/browse/"
                  aria-label="Ticket link"
                />
              </Row>
            </section>
            <section className={`pref-group ${target?.section === 'token' ? 'focus' : ''}`}>
              <h3>GitHub token</h3>
              <p className="modal-hint">
                {me ? <>Connected as <strong>{me}</strong>. </> : null}
                Paste a new token below and press Use token. It’s checked with GitHub and used straight away, and stored only in this browser. Make a{' '}
                <a href={TOKEN_URL} target="_blank" rel="noreferrer">
                  fine-grained token
                </a>{' '}
                or a{' '}
                <a href="https://github.com/settings/tokens" target="_blank" rel="noreferrer">
                  classic token
                </a>{' '}
                with no scopes. If an organisation uses single sign-on, authorise the token for it too.
              </p>
              <form
                className="add-person"
                onSubmit={(e) => {
                  e.preventDefault()
                  replaceToken()
                }}
              >
                <input
                  type="password"
                  value={newToken}
                  onChange={(e) => {
                    setNewToken(e.target.value)
                    setTokenStatus({})
                  }}
                  placeholder="Paste a new token (github_pat_… or ghp_…)"
                  aria-label="New GitHub token"
                  spellCheck={false}
                  autoComplete="off"
                />
                <button type="submit" disabled={!newToken.trim() || tokenStatus.busy}>
                  {tokenStatus.busy ? 'Checking…' : 'Use token'}
                </button>
              </form>
              {tokenStatus.error && (
                <span className="field-error" role="alert">
                  {tokenStatus.error}
                </span>
              )}
              {tokenStatus.login && <span className="field-ok">Now using {tokenStatus.login}’s token. Refreshing the dashboard with it.</span>}
            </section>
          </div>
        )}

        {tab === 'people' && (
          <>
            <p className="modal-hint">
              <strong>Team</strong> for people in your team, <strong>Dev</strong> for other devs, <strong>Lead</strong> for
              tech leads, and <strong>Ignore</strong> for anyone you don't want to see. Saved in this browser only.
            </p>

            <div className="people-list">
              {sorted.map(([login, choice]) => (
                <div className="person" key={login}>
                  <span className="person-name">{login}</span>
                  <div className="segmented">
                    {CHOICES.map((c) => (
                      <button key={c.value} className={choice === c.value ? `on choice-${c.value}` : ''} onClick={() => set(login, c.value)}>
                        {c.label}
                      </button>
                    ))}
                  </div>
                  <button className="icon-btn" onClick={() => set(login, null)} title="Remove from list" aria-label={`Remove ${login}`}>
                    ✕
                  </button>
                </div>
              ))}
            </div>

            <form
              className="add-person"
              onSubmit={(e) => {
                e.preventDefault()
                add(newLogin)
              }}
            >
              <input value={newLogin} onChange={(e) => setNewLogin(e.target.value)} placeholder="Add GitHub username" />
              <button type="submit" disabled={!newLogin.trim()}>
                Add
              </button>
            </form>

            {suggestions.length > 0 && (
              <div className="suggestions">
                <span className="muted">Seen on the dashboard:</span>
                {suggestions.map((l) => (
                  <button key={l} className="suggest" onClick={() => add(l)}>
                    + {l}
                  </button>
                ))}
              </div>
            )}
          </>
        )}

        <div className="modal-foot">
          <button
            className="btn-ghost"
            onClick={() => {
              if (tab === 'people') setRows(toRows(defaultSettings()))
              if (tab === 'rules') setRules({ ...defaultRules })
              if (tab === 'timings') setLimits(defaultLimits())
              if (tab === 'display') setPrefs(defaultPrefs())
              if (tab === 'repos') setProject(defaultProject())
            }}
          >
            Reset to defaults
          </button>
          <span className="spacer" />
          <button className="btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="btn-primary" onClick={() => onSave({ ...fromRows(rows), prefs, rules, limits, project: { ...project, repoNames: cleanNames(project.repoNames), ticketUrl: project.ticketUrl.trim() } })}>
            Save
          </button>
        </div>
      </div>
    </div>
  )
}
