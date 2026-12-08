import { config, defaultRules, type Category, type DashboardConfig, type Rules } from './config'

/** Display preferences that don't affect what's fetched. */
export interface Prefs {
  // Move the split between my PRs and others' PRs with the ratio; otherwise it stays in the middle.
  splitFollowsRatio: boolean
  // Show the other column's PRs that a stack is built on as minimal cards.
  linkedStacks: boolean
  // Within each emphasis band, list the most recently raised PRs first; otherwise the oldest first.
  newestFirst: boolean
  // Show my Copilot app chats for tickets that don't have a PR yet, read from the local .copilot folder.
  copilotChats: boolean
  // Show the PR number and the lines added/removed on PR cards, separately for my PRs and others'.
  numberMine: boolean
  numberOthers: boolean
  diffMine: boolean
  diffOthers: boolean
}

/** Numeric settings: the ratio window and colour thresholds. */
export type Limits = Pick<DashboardConfig, 'ratioWindowWorkingDays' | 'inactivityDays' | 'thresholds'>

/** Which repos to show and how their tickets look. */
export type Project = Pick<DashboardConfig, 'repos' | 'repoNames' | 'ticketPrefix' | 'ticketUrl'>

/** Per-browser overrides of the built-in config, edited in the settings panel. */
export interface Settings {
  people: Record<string, Category>
  ignoredUsers: string[]
  prefs: Prefs
  rules: Rules
  limits: Limits
  project: Project
}

const STORAGE_KEY = 'pr-dashboard.settings.v1'

export const defaultPrefs = (): Prefs => ({
  splitFollowsRatio: true,
  linkedStacks: true,
  newestFirst: false,
  copilotChats: false,
  numberMine: false,
  numberOthers: false,
  diffMine: false,
  diffOthers: false,
})

export const defaultLimits = (): Limits => ({
  ratioWindowWorkingDays: config.ratioWindowWorkingDays,
  inactivityDays: { ...config.inactivityDays },
  thresholds: {
    team: { ...config.thresholds.team },
    dev: { ...config.thresholds.dev },
    nonDev: { ...config.thresholds.nonDev },
  },
})

export const defaultProject = (): Project => ({ repos: [...config.repos], repoNames: { ...config.repoNames }, ticketPrefix: config.ticketPrefix, ticketUrl: config.ticketUrl })

export const defaultSettings = (): Settings => ({
  people: { ...config.people },
  ignoredUsers: [...config.ignoredUsers],
  prefs: defaultPrefs(),
  rules: { ...defaultRules },
  limits: defaultLimits(),
  project: defaultProject(),
})

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return defaultSettings()
    const s = JSON.parse(raw) as Partial<Settings>
    // Settings added later fall back to their defaults.
    const d = defaultLimits()
    const l: Partial<Limits> = s.limits ?? {}
    return {
      people: s.people ?? {},
      ignoredUsers: s.ignoredUsers ?? [],
      prefs: { ...defaultPrefs(), ...s.prefs },
      rules: { ...defaultRules, ...s.rules },
      limits: {
        ratioWindowWorkingDays: l.ratioWindowWorkingDays ?? d.ratioWindowWorkingDays,
        inactivityDays: { ...d.inactivityDays, ...l.inactivityDays },
        thresholds: {
          team: { ...d.thresholds.team, ...l.thresholds?.team },
          dev: { ...d.thresholds.dev, ...l.thresholds?.dev },
          nonDev: { ...d.thresholds.nonDev, ...l.thresholds?.nonDev },
        },
      },
      project: { ...defaultProject(), ...s.project, ...(s.project?.repos?.length ? {} : { repos: defaultProject().repos }) },
    }
  } catch {
    return defaultSettings()
  }
}

export function saveSettings(s: Settings): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(s))
}

export const applySettings = (cfg: DashboardConfig, s: Settings): DashboardConfig => ({
  ...cfg,
  ...s.limits,
  people: s.people,
  ignoredUsers: s.ignoredUsers,
  rules: s.rules,
  ...s.project,
})
