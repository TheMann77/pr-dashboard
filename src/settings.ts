import { config, type Category, type DashboardConfig } from './config'

/** Per-browser overrides of the built-in config, edited in the settings panel. */
export interface Settings {
  people: Record<string, Category>
  ignoredUsers: string[]
}

const STORAGE_KEY = 'pr-dashboard.settings.v1'

export const defaultSettings = (): Settings => ({ people: { ...config.people }, ignoredUsers: [...config.ignoredUsers] })

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return defaultSettings()
    const s = JSON.parse(raw) as Partial<Settings>
    return { people: s.people ?? {}, ignoredUsers: s.ignoredUsers ?? [] }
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
