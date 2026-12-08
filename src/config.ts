export type Category = 'team' | 'dev' | 'nonDev'

export interface Thresholds {
  green: number
  amber: number
}

/** What counts as needing action, a review, etc. Editable in the settings panel. */
export interface Rules {
  // My PRs: my reaction to a comment counts as addressing it.
  reactionAddresses: boolean
  // My PRs: bot (e.g. Copilot) review threads need addressing.
  botThreads: boolean
  // Both sides: resolved threads never need action.
  ignoreResolved: boolean
  // Others' PRs: my reaction to a reply counts as answering it.
  reactionAnswersReply: boolean
  // Both sides: reacting to the latest comment in a thread (or the PR conversation) covers earlier ones too.
  latestReactionCovers: boolean
  // Both sides: my draft replies (in a review I haven't submitted) count as replying.
  draftReplies: boolean
  // Lone review comments (not a submitted review) count as reviewing.
  commentsCountAsReview: boolean
  // Others' PRs: grey out once someone else has reviewed it.
  reviewedByOthersDims: boolean
  // Others' PRs: grey out when assigned to someone other than the author.
  assignedDims: boolean
  // Others' PRs: show Reviewing when I'm assigned (and haven't reviewed yet).
  assignedIsReviewing: boolean
  // Others' PRs: show Reviewing while I have an unsubmitted (pending) review.
  pendingReviewIsReviewing: boolean
  // Others' PRs: a pending review request for me needs action.
  reviewRequested: boolean
  // Others' PRs: a request after I've already reviewed counts too.
  rereviewRequests: boolean
}

export const defaultRules: Rules = {
  reactionAddresses: true,
  botThreads: true,
  ignoreResolved: true,
  reactionAnswersReply: true,
  latestReactionCovers: true,
  draftReplies: false,
  commentsCountAsReview: false,
  reviewedByOthersDims: true,
  assignedDims: true,
  pendingReviewIsReviewing: true,
  assignedIsReviewing: true,
  reviewRequested: true,
  rereviewRequests: true,
}

export interface DashboardConfig {
  repos: string[]
  ticketPrefix: string
  // Link for a ticket, with the ticket added to the end. Empty for none.
  ticketUrl: string
  // Custom short names for repos, by lowercase owner/name. Missing or empty uses the automatic one (see repoLabel).
  repoNames: Record<string, string>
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
  rules: Rules
}

export const config: DashboardConfig = {
  repos: ['communitiesuk/prsdb-webapp', 'communitiesuk/prsdb-infra'],
  ticketPrefix: 'PDJB',
  ticketUrl: 'https://mhclgdigital.atlassian.net/browse/',
  repoNames: {},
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
  rules: defaultRules,
}
