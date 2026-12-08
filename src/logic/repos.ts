/** Short repo names for labels, dropping a prefix shared by all of them: prsdb-webapp, prsdb-infra → webapp, infra. */
export function repoLabel(repo: string, repos: string[]): string {
  const nameOf = (r: string) => r.split('/')[1] ?? r
  const name = nameOf(repo)
  const names = repos.map(nameOf)
  if (names.length < 2) return name
  let common = names.reduce((a, b) => {
    let i = 0
    while (i < a.length && i < b.length && a[i].toLowerCase() === b[i].toLowerCase()) i++
    return a.slice(0, i)
  })
  // Only drop whole words, e.g. not the "web" of webapp and website.
  common = common.slice(0, Math.max(common.lastIndexOf('-'), common.lastIndexOf('_'), common.lastIndexOf('.')) + 1)
  return name.slice(common.length) || name
}

/** "owner/name" from "owner/name" or a GitHub link to the repo; null if it isn't one. */
export function parseRepo(input: string): string | null {
  const m = /^(?:https?:\/\/)?(?:www\.)?(?:github\.com\/)?([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/i.exec(input.trim())
  return m ? `${m[1]}/${m[2]}` : null
}
