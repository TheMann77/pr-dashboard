import { afterEach, describe, expect, it, vi } from 'vitest'
import { GitHubAuthError, graphql } from './client'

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
})
