import { describe, expect, it } from 'vitest'
import { parseRepo, repoLabel } from './repos'

describe('repos', () => {
  it('drops a whole-word prefix shared by every repo', () => {
    const repos = ['communitiesuk/prsdb-webapp', 'communitiesuk/prsdb-infra']
    expect(repos.map((r) => repoLabel(r, repos))).toEqual(['webapp', 'infra'])
    expect(repoLabel('org/webapp', ['org/webapp', 'org/website'])).toBe('webapp')
    expect(repoLabel('org/prsdb-webapp', ['org/prsdb-webapp'])).toBe('prsdb-webapp')
  })

  it('uses a custom name when one is set', () => {
    const repos = ['org/prsdb-webapp', 'org/prsdb-infra']
    const names = { 'org/prsdb-infra': ' Terraform ', 'org/prsdb-webapp': ' ' }
    expect(repos.map((r) => repoLabel(r, repos, names))).toEqual(['webapp', 'Terraform'])
    expect(repoLabel('Org/PRSDB-infra', repos, names)).toBe('Terraform')
  })

  it('reads owner/name or a GitHub link', () => {
    expect(parseRepo(' org/my.repo ')).toBe('org/my.repo')
    expect(parseRepo('https://github.com/org/repo/')).toBe('org/repo')
    expect(parseRepo('github.com/org/repo.git')).toBe('org/repo')
    expect(parseRepo('repo')).toBeNull()
    expect(parseRepo('https://github.com/org/repo/tree/main?tab=x')).toBe('org/repo')
    expect(parseRepo('org/repo/pull/1')).toBeNull()
  })
})
