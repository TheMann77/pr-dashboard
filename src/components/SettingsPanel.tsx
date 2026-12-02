import { useEffect, useState } from 'react'
import type { Category } from '../config'
import { defaultPrefs, defaultSettings, type Prefs, type Settings } from '../settings'

type Choice = Category | 'ignore'
type Tab = 'people' | 'display'

const PREFS: { key: keyof Prefs; label: string; hint: string }[] = [
  {
    key: 'splitFollowsRatio',
    label: 'Split follows the ratio',
    hint: 'Move the divider between my PRs and others’ PRs to the slider’s dot. Off keeps it in the middle.',
  },
]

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

export function SettingsPanel({ settings, seen, me, onSave, onClose }: Props) {
  const [tab, setTab] = useState<Tab>('people')
  const [rows, setRows] = useState(() => toRows(settings))
  const [prefs, setPrefs] = useState(settings.prefs)
  const [newLogin, setNewLogin] = useState('')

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
      <div className="modal" role="dialog" aria-label="Settings">
        <div className="modal-head">
          <div className="tabs" role="tablist">
            {(['people', 'display'] as const).map((t) => (
              <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>
                {t === 'people' ? 'People' : 'Display'}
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
              <label className="pref" key={p.key}>
                <span className="pref-text">
                  <span className="pref-label">{p.label}</span>
                  <span className="pref-hint">{p.hint}</span>
                </span>
                <input
                  type="checkbox"
                  className="switch"
                  checked={prefs[p.key]}
                  onChange={(e) => setPrefs({ ...prefs, [p.key]: e.target.checked })}
                />
              </label>
            ))}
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
            onClick={() => (tab === 'people' ? setRows(toRows(defaultSettings())) : setPrefs(defaultPrefs()))}
          >
            Reset to defaults
          </button>
          <span className="spacer" />
          <button className="btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="btn-primary" onClick={() => onSave({ ...fromRows(rows), prefs })}>
            Save
          </button>
        </div>
      </div>
    </div>
  )
}
