import { afterEach, describe, expect, it, vi } from 'vitest'
import { GitHubAuthError, graphql, SsoError } from './client'

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

describe('graphql', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('retries transient failures, then succeeds', async () => {
    vi.useFakeTimers()
    const fetch = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(json({ errors: [{ message: 'Something went wrong while executing your query.' }] }))
      .mockResolvedValueOnce(json({ data: { ok: true } }))
    vi.stubGlobal('fetch', fetch)
    const result = graphql('t', 'q')
    await vi.runAllTimersAsync()
    await expect(result).resolves.toEqual({ ok: true })
    expect(fetch).toHaveBeenCalledTimes(3)
  })

  it('does not retry auth or query errors', async () => {
    const fetch = vi.fn().mockResolvedValue(new Response('', { status: 401 }))
    vi.stubGlobal('fetch', fetch)
    await expect(graphql('t', 'q')).rejects.toBeInstanceOf(GitHubAuthError)
    fetch.mockResolvedValue(json({ errors: [{ message: "Field 'x' doesn't exist" }] }))
    await expect(graphql('t', 'q')).rejects.toThrow("Field 'x'")
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('reports SSO failures with the link GitHub sends for authorising the token', async () => {
    const url = 'https://github.com/orgs/acme/sso?authorization_request=abc'
    const body = { data: { repo0: null }, errors: [{ message: 'Resource protected by organization SAML enforcement.', extensions: { saml_failure: true } }] }
    const headers = { 'X-GitHub-SSO': `required; url=${url}` }
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status: 200, headers })))
    const error = (await graphql('t', 'q').catch((e: unknown) => e)) as SsoError
    expect(error).toBeInstanceOf(SsoError)
    expect(error.url).toBe(url)
  })
})
