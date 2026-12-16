import { ShieldAlert } from 'lucide-react'
import { useEffect, useState } from 'react'
import { diagnoseSearch } from '../github/diagnoseSearch'

const TOKENS_URL = 'https://github.com/settings/tokens'

const list = (items: string[]) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`)

/** Explains data that's missing because the token isn't authorised for an organisation's SSO. */
interface Props {
  token: string
  searchBlocked: string[]
  sso?: { url: string | null }
  onTokenSettings: () => void
}

export function SsoBanner({ token, searchBlocked, sso, onTokenSettings }: Props) {
  const blocked = searchBlocked[0]
  const [details, setDetails] = useState<{ for: string; text: string } | null>(null)
  useEffect(() => {
    if (!blocked) return
    let live = true
    const key = `${token}|${blocked}`
    diagnoseSearch(token, blocked)
      .catch((e: unknown) => `Couldn’t ask GitHub why: ${e instanceof Error ? e.message : String(e)}`)
      .then((text) => live && setDetails({ for: key, text }))
    return () => {
      live = false
    }
  }, [token, blocked])

  if (!sso && !blocked) return null
  if (sso) {
    const org = sso.url?.match(/\/orgs\/([^/?]+)/)?.[1]
    return (
      <div className="sso-banner" role="alert">
        <ShieldAlert />
        <span>
          {org ?? 'An organisation'} requires single sign-on and this token isn’t authorised for it, so the dashboard can’t refresh.
        </span>
        <a href={sso.url ?? TOKENS_URL} target="_blank" rel="noreferrer">
          Authorise token
        </a>
      </div>
    )
  }
  const orgs = [...new Set(searchBlocked.map((r) => r.split('/')[0]))]
  return (
    <div className="sso-banner" role="alert">
      <ShieldAlert />
      <span>
        GitHub search can’t see {list(orgs)}’s repos, so PRs raised, PRs reviewed, the review ratio and Due to review are missing.
        Authorise this token for {orgs.length > 1 ? 'their' : 'its'} single sign-on, then refresh.
        {details?.for === `${token}|${blocked}` && <span className="sso-details">{details.text}</span>}
      </span>
      <button onClick={onTokenSettings}>Token settings</button>
    </div>
  )
}
