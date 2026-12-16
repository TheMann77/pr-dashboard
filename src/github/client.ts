export class GitHubAuthError extends Error {}

/** The token isn't authorised for an organisation's SAML single sign-on. */
export class SsoError extends Error {
  // GitHub's link for authorising this token, when it sends one.
  readonly url: string | null
  constructor(message: string, url: string | null) {
    super(message)
    this.url = url
  }
}

const ssoUrl = (res: Response) => res.headers.get('x-github-sso')?.match(/url=([^;\s]+)/)?.[1] ?? null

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

const RETRY_DELAYS_MS = [1000, 3000]
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Network failures, gateway errors and GraphQL timeouts are usually transient on GitHub's side. */
class TransientError extends Error {}

export async function graphql<T>(token: string, query: string, variables: Record<string, unknown> = {}): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await graphqlOnce<T>(token, query, variables)
    } catch (e) {
      if (!(e instanceof TransientError) || attempt >= RETRY_DELAYS_MS.length) throw e
      await sleep(RETRY_DELAYS_MS[attempt])
    }
  }
}

async function graphqlOnce<T>(token: string, query: string, variables: Record<string, unknown>): Promise<T> {
  let res: Response
  try {
    res = await fetch('https://api.github.com/graphql', {
      method: 'POST',
      headers: { Authorization: `bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ query, variables }),
    })
  } catch (e) {
    throw new TransientError(`Network error: ${e instanceof Error ? e.message : String(e)}`)
  }
  if (res.status === 401) throw new GitHubAuthError('GitHub rejected the token (401).')
  if (!res.ok) {
    const message = `GitHub API error ${res.status}: ${await res.text()}`
    if (res.status >= 500) throw new TransientError(message)
    if (res.status === 403 && res.headers.get('x-github-sso')?.startsWith('required')) throw new SsoError(message, ssoUrl(res))
    throw (res.status === 403 || res.status === 429 ? rateLimitError(res, message) : null) ?? new Error(message)
  }
  const json = (await res.json()) as { data?: T; errors?: { message: string; extensions?: { saml_failure?: boolean } }[] }
  if (json.errors?.length) {
    const message = json.errors.map((e) => e.message).join('; ')
    if (json.errors.some((e) => e.extensions?.saml_failure)) throw new SsoError(message, ssoUrl(res))
    if (/something went wrong|timed? ?out/i.test(message)) throw new TransientError(message)
    throw (/rate limit/i.test(message) ? rateLimitError(res, message) : null) ?? new Error(message)
  }
  if (!json.data) throw new TransientError('GitHub API returned no data')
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
