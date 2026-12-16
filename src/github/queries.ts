const REACTIONS = `reactions(first: 10) { nodes { user { login } createdAt } }`
const ACTOR = `author { login __typename }`

export const SUMMARY_QUERY = (repos: string[], me: string, windowStart: string) => {
  const repoQ = repos.map((r) => `repo:${r}`).join(' ')
  const repoBlocks = repos
    .map((r, i) => {
      const [owner, name] = r.split('/')
      return `
    repo${i}: repository(owner: "${owner}", name: "${name}") {
      latest: pullRequests(first: 50, orderBy: { field: CREATED_AT, direction: DESC }) { nodes { number title } }
      open: pullRequests(first: 100, states: OPEN, orderBy: { field: CREATED_AT, direction: DESC }) {
        nodes { number isDraft isInMergeQueue mergeable assignees(first: 10) { nodes { login } } reviewRequests(first: 10) { nodes { requestedReviewer { ... on User { login } } } } myPending: reviews(first: 1, states: PENDING, author: "${me}") { totalCount } updatedAt additions deletions baseRefName headRefName author { login } commits(last: 1) { nodes { commit { statusCheckRollup { state } } } } }
      }
    }`
    })
    .join('\n')

  return `query {
    ${repoBlocks}
    ${repos.map((r, i) => `searchable${i}: search(type: ISSUE, first: 0, query: "is:pr repo:${r}") { issueCount }`).join('\n    ')}
    merged: search(type: ISSUE, first: 0, query: "is:pr author:${me} is:merged ${repoQ}") { issueCount }
    openReady: search(type: ISSUE, first: 0, query: "is:pr author:${me} is:open draft:false ${repoQ}") { issueCount }
    myRecent: search(type: ISSUE, first: 100, query: "is:pr author:${me} created:>=${windowStart} ${repoQ}") {
      nodes { ... on PullRequest { isDraft state createdAt } }
    }
  }`
}

export const REVIEWED_QUERY = (repos: string[], me: string) => `query($after: String) {
  reviewed: search(type: ISSUE, first: 100, after: $after, query: "is:pr reviewed-by:${me} -author:${me} ${repos
    .map((r) => `repo:${r}`)
    .join(' ')} sort:updated-desc") {
    pageInfo { hasNextPage endCursor }
    nodes { ... on PullRequest { ${ACTOR} reviews(last: 20, author: "${me}") { nodes { state body createdAt submittedAt } } } }
  }
}`

// Kept small: GraphQL cost scales with the product of nested `first` values (threads × comments dominates).
export const PR_DETAIL_QUERY = `query($owner: String!, $name: String!, $number: Int!) {
  repository(owner: $owner, name: $name) {
    pullRequest(number: $number) {
      number title url isDraft createdAt reviewDecision
      ${ACTOR}
      reviews(first: 40) { nodes { id ${ACTOR} state body createdAt submittedAt ${REACTIONS} } }
      reviewThreads(first: 40) {
        nodes {
          isResolved
          resolvedBy { login }
          comments(first: 15) { nodes { ${ACTOR} createdAt pullRequestReview { id submittedAt } ${REACTIONS} } }
        }
      }
      comments(first: 40) { nodes { ${ACTOR} createdAt ${REACTIONS} } }
      timelineItems(itemTypes: [REVIEW_REQUESTED_EVENT], last: 20) {
        nodes { ... on ReviewRequestedEvent { createdAt requestedReviewer { ... on User { login } } } }
      }
    }
  }
}`
