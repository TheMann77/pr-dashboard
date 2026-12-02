import { config, type Category, type DashboardConfig } from './config'

/** Display preferences that don't affect what's fetched. */
export interface Prefs {
  // Move the split between my PRs and others' PRs with the ratio; otherwise it stays in the middle.
  splitFollowsRatio: boolean
}

/** Per-browser overrides of the built-in config, edited in the settings panel. */
export interface Settings {
  people: Record<string, Category>
  ignoredUsers: string[]
  prefs: Prefs
}

const STORAGE_KEY = 'pr-dashboard.settings.v1'

export const defaultPrefs = (): Prefs => ({ splitFollowsRatio: true })

export const defaultSettings = (): Settings => ({
  people: { ...config.people },
  ignoredUsers: [...config.ignoredUsers],
  prefs: defaultPrefs(),
})

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return defaultSettings()
    const s = JSON.parse(raw) as Partial<Settings>
    // Preferences added later fall back to their defaults.
    return { people: s.people ?? {}, ignoredUsers: s.ignoredUsers ?? [], prefs: { ...defaultPrefs(), ...s.prefs } }
  } catch {
    return defaultSettings()
  }
}

export function saveSettings(s: Settings): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(s))
}

export const applySettings = (cfg: DashboardConfig, s: Settings): DashboardConfig => ({
  ...cfg,
  people: s.people,
  ignoredUsers: s.ignoredUsers,
})
