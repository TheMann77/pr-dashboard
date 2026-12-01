import type { OpenBranch } from '../types'

type HasPr = { pr: { repo: string; number: number } }

const prKey = (repo: string, number: number) => `${repo}#${number}`

/**
 * Groups items into stacks: PRs whose base branch is another open PR's head branch. Links go through any open PR,
 * including ones that aren't shown. Groups keep the order of their first member in the (already sorted) input;
 * within a group the tip of the stack comes first and the PR nearest the default branch last.
 */
export function groupStacks<T extends HasPr>(items: T[], branches: OpenBranch[]): T[][] {
  const byHead = new Map(branches.map((b) => [`${b.repo}:${b.headRef}`, b]))
  const parentOf = new Map<string, string>()
  for (const b of branches) {
    const parent = byHead.get(`${b.repo}:${b.baseRef}`)
    if (parent && parent !== b) parentOf.set(prKey(b.repo, b.number), prKey(parent.repo, parent.number))
  }

  const rootAndDepth = (key: string) => {
    const seen = new Set([key])
    let depth = 0
    for (let next = parentOf.get(key); next && !seen.has(next); next = parentOf.get(key)) {
      seen.add(next)
      key = next
      depth++
    }
    return { root: key, depth }
  }

  const groups = new Map<string, { item: T; depth: number }[]>()
  for (const item of items) {
    const { root, depth } = rootAndDepth(prKey(item.pr.repo, item.pr.number))
    if (!groups.has(root)) groups.set(root, [])
    groups.get(root)!.push({ item, depth })
  }
  return [...groups.values()].map((g) => g.sort((a, b) => b.depth - a.depth).map((x) => x.item))
}
