export class GitHubAuthError extends Error {}

export class RateLimitError extends Error {
  readonly resetAt: Date
  constructor(message: string, resetAt: Date) {
    super(message)
    this.resetAt = resetAt
  }
}

function rateLimitError(res: Response, message: string): RateLimitError | null {
  if (res.headers.get('x-ratelimit-remaining') !== '0' && !/rate limit/i.test(message)) return null
  const reset = Number(res.headers.get('x-ratelimit-reset'))
  return new RateLimitError(message, new Date(reset > 0 ? reset * 1000 : Date.now() + 60_000))
}

export async function graphql<T>(token: string, query: string, variables: Record<string, unknown> = {}): Promise<T> {
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { Authorization: `bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, variables }),
  })
  if (res.status === 401) throw new GitHubAuthError('GitHub rejected the token (401).')
  if (!res.ok) {
    const message = `GitHub API error ${res.status}: ${await res.text()}`
    throw (res.status === 403 || res.status === 429 ? rateLimitError(res, message) : null) ?? new Error(message)
  }
  const json = (await res.json()) as { data?: T; errors?: { message: string }[] }
  if (json.errors?.length) {
    const message = json.errors.map((e) => e.message).join('; ')
    throw (/rate limit/i.test(message) ? rateLimitError(res, message) : null) ?? new Error(message)
  }
  if (!json.data) throw new Error('GitHub API returned no data')
  return json.data
}

/** Runs async tasks with limited concurrency, preserving order. */
export async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length)
  let next = 0
  const worker = async () => {
    while (next < items.length) {
      const i = next++
      results[i] = await fn(items[i])
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker))
  return results
}
