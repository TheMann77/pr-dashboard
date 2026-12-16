import { ShieldAlert } from 'lucide-react'

const TOKENS_URL = 'https://github.com/settings/tokens'

const list = (items: string[]) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`)

/** Explains data that's missing because the token isn't authorised for an organisation's SSO. */
export function SsoBanner({ searchBlocked, sso }: { searchBlocked: string[]; sso?: { url: string | null } }) {
  if (!sso && searchBlocked.length === 0) return null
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
      </span>
      <a href={TOKENS_URL} target="_blank" rel="noreferrer">
        Token settings
      </a>
    </div>
  )
}
