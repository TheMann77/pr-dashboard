/** Describes why GitHub search can't see a repo with this token, from GitHub's REST search response. */
export async function diagnoseSearch(token: string, repo: string): Promise<string> {
  const kind = token.startsWith('ghp_') ? 'classic token' : token.startsWith('github_pat_') ? 'fine-grained token' : 'token'
  const q = encodeURIComponent(`is:pr repo:${repo}`)
  const res = await fetch(`https://api.github.com/search/issues?q=${q}&per_page=1`, { headers: { Authorization: `bearer ${token}` } })
  const scopes = res.headers.get('x-oauth-scopes')
  const parts = [scopes === null ? kind : `${kind}, scopes: ${scopes.trim() || 'none'}`]
  const body = (await res.json().catch(() => ({}))) as { total_count?: number; message?: string; errors?: { message?: string }[] }
  if (res.ok) parts.push(`REST search sees ${body.total_count ?? 0} PRs in ${repo}`)
  else parts.push(`REST search ${res.status}: ${body.errors?.[0]?.message ?? body.message ?? res.statusText}`)
  const sso = res.headers.get('x-github-sso')
  if (sso) parts.push(`SSO: ${sso.split(';')[0]}`)
  return parts.join(' · ')
}