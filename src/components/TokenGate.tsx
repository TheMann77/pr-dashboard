import { useState } from 'react'
import { GitHubAuthError } from '../github/client'
import { fetchViewer } from '../github/fetchDashboard'

export const TOKEN_URL =
  'https://github.com/settings/personal-access-tokens/new?name=PR%20dashboard&description=Read-only%20token%20for%20my%20PR%20dashboard'

export function TokenGate({ onToken }: { onToken: (token: string) => void }) {
  const [value, setValue] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await fetchViewer(value.trim())
      onToken(value.trim())
    } catch (err) {
      setError(err instanceof GitHubAuthError ? 'That token was rejected by GitHub.' : String(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="gate">
      <form className="gate-card" onSubmit={submit}>
        <h1>PR Dashboard</h1>
        <p>
          Paste a GitHub token. A{' '}
          <a href={TOKEN_URL} target="_blank" rel="noreferrer">
            fine-grained token
          </a>{' '}
          with <em>public repositories (read-only)</em> access is enough. If your organisation uses single sign-on, authorise the token for it too. It's stored only in this browser.
        </p>
        <input
          type="password"
          placeholder="github_pat_…"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          autoFocus
          spellCheck={false}
        />
        <button type="submit" disabled={busy || !value.trim()}>
          {busy ? 'Checking…' : 'Connect'}
        </button>
        {error && <div className="gate-error">{error}</div>}
      </form>
    </div>
  )
}
