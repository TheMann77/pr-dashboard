import type { OpenBranch } from '../types'

type HasPr = { pr: { repo: string; number: number } }

export const prKey = (repo: string, number: number) => `${repo}#${number}`

/** Each open PR's parent: the open PR whose head branch is its base branch. */
export function parentPrs(branches: OpenBranch[]): Map<string, string> {
  const byHead = new Map(branches.map((b) => [`${b.repo}:${b.headRef}`, b]))
  const parentOf = new Map<string, string>()
  for (const b of branches) {
    const parent = byHead.get(`${b.repo}:${b.baseRef}`)
    if (parent && parent !== b) parentOf.set(prKey(b.repo, b.number), prKey(parent.repo, parent.number))
  }
  return parentOf
}

/**
 * Groups items into stacks: PRs whose base branch is another open PR's head branch. Links go through any open PR,
 * including ones that aren't shown. Groups keep the order of their first member in the (already sorted) input;
 * within a group the tip of the stack comes first and the PR nearest the default branch last.
 */
export function groupStacks<T extends HasPr>(items: T[], branches: OpenBranch[]): T[][] {
  const parentOf = parentPrs(branches)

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

export interface StackNode<T> {
  item: T
  key: string
  // What it's built on, if that's in the stack.
  parent: string | null
  // Lower comes first, so continues the stack when several things are built on the same one.
  rank: [number, number]
}

/**
 * Orders a stack for display, tip first, so everything sits directly on what it's built on where it can. Where several
 * things are built on the same one, the best ranked continues the stack and the others (each with what's built on them)
 * go above it, with `on` set to what they're built on.
 */
export function orderStack<T>(nodes: StackNode<T>[]): { item: T; on: T | null }[] {
  const byKey = new Map(nodes.map((n) => [n.key, n]))
  const children = new Map<string, StackNode<T>[]>()
  for (const n of nodes) if (n.parent !== null && byKey.has(n.parent)) children.set(n.parent, [...(children.get(n.parent) ?? []), n])
  const rank = (a: StackNode<T>, b: StackNode<T>) => a.rank[0] - b.rank[0] || a.rank[1] - b.rank[1]

  const upwards: { item: T; on: T | null }[] = []
  const seen = new Set<string>()
  // Adds n and everything built on it above `below`, returning the key of the new top.
  const visit = (n: StackNode<T>, below: string | null): string => {
    seen.add(n.key)
    const parent = n.parent === null ? undefined : byKey.get(n.parent)
    upwards.push({ item: n.item, on: parent && parent.key !== below ? parent.item : null })
    let top = n.key
    for (const child of (children.get(n.key) ?? []).sort(rank)) if (!seen.has(child.key)) top = visit(child, top)
    return top
  }
  let top: string | null = null
  for (const n of [...nodes].sort(rank)) if (!seen.has(n.key) && (n.parent === null || !byKey.has(n.parent))) top = visit(n, top)
  // Anything left is in a loop of things built on each other.
  for (const n of nodes) if (!seen.has(n.key)) top = visit(n, top)
  return upwards.reverse()
}
