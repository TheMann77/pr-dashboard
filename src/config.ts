export type Category = 'team' | 'dev' | 'nonDev'

export interface Thresholds {
  green: number
  amber: number
}

export interface DashboardConfig {
  repos: string[]
  ticketPrefix: string
  ignoredUsers: string[]
  people: Record<string, Category>
  defaultCategory: Category
  thresholds: Record<Category, Thresholds>
  ratioWindowWorkingDays: number
  // How far back the background ratio graph goes.
  ratioHistoryWorkingDays: number
  // Working days without activity before a card's time turns amber/red.
  inactivityDays: { amber: number; red: number }
  refreshMs: number
  splitClamp: [number, number]
}

export const config: DashboardConfig = {
  repos: ['communitiesuk/prsdb-webapp', 'communitiesuk/prsdb-infra'],
  ticketPrefix: 'PDJB',
  ignoredUsers: ['yiddisherkop'],
  people: {
    AEPR: 'team',
    TomHanmer29: 'team',
    'bnjn-mt': 'team',
    'isobel-softwire': 'team',
    'Bill-Haigh': 'dev',
    JasminConterioSW: 'dev',
    'bethclarke-s': 'dev',
    'danielledias-MT': 'dev',
    'samyou-softwire': 'dev',
    'Travis-Softwire': 'nonDev',
    richmadetech: 'nonDev',
    rowanhill: 'nonDev',
  },
  // Anyone not listed above (and not ignored) is treated as this category.
  defaultCategory: 'dev',
  thresholds: {
    team: { green: 2, amber: 4 },
    dev: { green: 5, amber: 10 },
    nonDev: { green: 10, amber: 20 },
  },
  ratioWindowWorkingDays: 5,
  ratioHistoryWorkingDays: 20,
  inactivityDays: { amber: 3, red: 5 },
  refreshMs: 60 * 1000,
  splitClamp: [0.2, 0.8],
}
