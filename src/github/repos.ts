import { graphql } from './client'

/** The repo's canonical "owner/name", or throws if it doesn't exist or the token can't read it. */
export async function checkRepo(token: string, repo: string): Promise<string> {
  const [owner, name] = repo.split('/')
  const data = await graphql<{ repository: { nameWithOwner: string } | null }>(
    token,
    'query($owner: String!, $name: String!) { repository(owner: $owner, name: $name) { nameWithOwner } }',
    { owner, name },
  )
  if (!data.repository) throw new Error('Repository not found')
  return data.repository.nameWithOwner
}
