import { LoaderCircle, Trash2, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { isBuiltinStatus, type CardColumn, type CustomCard, type CustomStatus } from '../customCards'
import { exactTicket, type TicketPr } from '../github/ticketPr'
import { STATUS_LABEL, type Emphasis, type MyStatus, type OtherStatus } from '../logic/status'

const MY_STATUSES: MyStatus[] = ['draft', 'waiting', 'toAddress', 'queued', 'ready']
const OTHER_STATUSES: OtherStatus[] = ['requested', 'available', 'reviewing', 'inReview', 'reviewed', 'responses', 'awaiting']
const PALETTE = ['#5eead4', '#38bdf8', '#a78bfa', '#f472b6', '#f87171', '#fb923c', '#fbbf24', '#4ade80', '#64748b']
const EMPHASIS: { value: Emphasis; label: string }[] = [
  { value: 'action', label: 'Needs action' },
  { value: 'normal', label: 'Normal' },
  { value: 'dim', label: 'Dimmed' },
]

interface Props {
  card?: CustomCard
  column: CardColumn
  users: string[]
  customStatuses: CustomStatus[]
  onSave: (card: CustomCard) => void
  onDelete: (id: string) => void
  onDeleteStatus: (label: string) => void
  onClose: () => void
  // The latest merged PR for a ticket, to suggest a description and (on others' cards) a user.
  findTicket?: (ticket: string) => Promise<TicketPr | null>
  ticketPrefix: string
  // A ticket's link is this with the ticket added; empty for no link.
  ticketUrl: string
}

export function CardEditor({ card, column: initialColumn, users, customStatuses, onSave, onDelete, onDeleteStatus, onClose, findTicket, ticketPrefix, ticketUrl }: Props) {
  const [column, setColumn] = useState<CardColumn>(card?.column ?? initialColumn)
  const [ticket, setTicket] = useState(card?.ticket ?? '')
  const [user, setUser] = useState(card?.user ?? '')
  const [description, setDescription] = useState(card?.description ?? '')
  const [link, setLink] = useState(card?.link ?? '')
  // New cards start without a status, so one has to be picked.
  const [status, setStatus] = useState<CustomCard['status'] | null>(card?.status ?? null)
  const [statusMissing, setStatusMissing] = useState(false)
  // Kept separately so switching to a built-in status and back doesn't lose the custom one being edited.
  const [custom, setCustom] = useState<CustomStatus>(
    card && !isBuiltinStatus(card.status) ? card.status : { label: '', colour: PALETTE[2], emphasis: 'normal' },
  )
  const isCustom = status !== null && !isBuiltinStatus(status)

  // What was last filled in automatically, so it can be replaced when the ticket changes but typed text never is.
  const autoLink = useRef('')
  const autoDescription = useRef('')
  const autoUser = useRef('')
  // Who raised the ticket's PR. Only filled in on others' cards, so it's kept in case the column changes.
  const [foundAuthor, setFoundAuthor] = useState<string | null>(null)
  const [searching, setSearching] = useState(false)
  const [initialTicket] = useState(() => exactTicket(card?.ticket ?? '', ticketPrefix))
  const ticketKey = exactTicket(ticket, ticketPrefix)

  const changeTicket = (value: string) => {
    setTicket(value)
    const t = exactTicket(value, ticketPrefix)
    if (t && ticketUrl.trim() && (!link.trim() || link === autoLink.current)) {
      autoLink.current = ticketUrl.trim() + t
      setLink(autoLink.current)
    }
  }

  useEffect(() => {
    if (!ticketKey || ticketKey === initialTicket || !findTicket) return
    let cancelled = false
    const id = setTimeout(() => {
      setSearching(true)
      findTicket(ticketKey)
        .then((found) => {
          if (cancelled) return
          setFoundAuthor(found?.author ?? null)
          const title = found?.title
          if (!title) return
          setDescription((d) => (!d.trim() || d === autoDescription.current ? title : d))
          autoDescription.current = title
        })
        .catch(() => {})
        .finally(() => !cancelled && setSearching(false))
    }, 400)
    return () => {
      cancelled = true
      clearTimeout(id)
      setSearching(false)
    }
  }, [ticketKey, initialTicket, findTicket])

  useEffect(() => {
    const next = column === 'others' ? (foundAuthor ?? '') : ''
    setUser((u) => {
      if (u.trim() && u !== autoUser.current) return u
      autoUser.current = next
      return next
    })
  }, [foundAuthor, column])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  const setCustomStatus = (s: CustomStatus) => {
    setCustom(s)
    setStatus(s)
  }
  const valid = (ticket.trim() || description.trim()) && (!isCustom || custom.label.trim())
  const save = () => {
    if (!valid) return
    if (!status) return setStatusMissing(true)
    onSave({
      id: card?.id ?? crypto.randomUUID(),
      createdAt: card?.createdAt ?? new Date().toISOString(),
      column,
      ticket: ticket.trim(),
      user: user.trim().replace(/^@/, ''),
      description: description.trim(),
      link: link.trim(),
      status: isCustom ? { ...custom, label: custom.label.trim() } : status,
    })
  }

  const statusChip = (s: MyStatus | OtherStatus) => (
    <button key={s} type="button" className={`chip pick status-${s} ${status === s ? 'on' : ''}`} onClick={() => setStatus(s)}>
      {STATUS_LABEL[s]}
    </button>
  )
  const saved = customStatuses.filter((s) => !isCustom || s.label !== custom.label)

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form
        className="modal card-editor"
        role="dialog"
        aria-label={card ? 'Edit card' : 'Add card'}
        onSubmit={(e) => {
          e.preventDefault()
          save()
        }}
      >
        <div className="modal-head">
          <h2>{card ? 'Edit card' : 'Add card'}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="pref-list">
          <Field label="Column">
            <div className="segmented">
              {(['mine', 'others'] as const).map((c) => (
                <button key={c} type="button" className={column === c ? 'on' : ''} onClick={() => setColumn(c)}>
                  {c === 'mine' ? 'My PRs' : "Others' PRs"}
                </button>
              ))}
            </div>
          </Field>
          <div className="field-row">
            <Field label="Ticket">
              <input className="text-input mono" value={ticket} onChange={(e) => changeTicket(e.target.value)} placeholder={ticketPrefix ? `${ticketPrefix}-1234` : 'Ticket'} autoFocus />
            </Field>
            <Field
              label={
                <>
                  User
                  {searching && column === 'others' && <LoaderCircle className="field-loading" aria-label="Looking for a merged PR" />}
                </>
              }
            >
              <input className="text-input" value={user} onChange={(e) => setUser(e.target.value)} list="card-users" placeholder="Pick or type a name" />
              <datalist id="card-users">
                {users.map((u) => (
                  <option key={u} value={u} />
                ))}
              </datalist>
            </Field>
          </div>
          <Field
            label={
              <>
                Description
                {searching && <LoaderCircle className="field-loading" aria-label="Looking for a merged PR" />}
              </>
            }
          >
            <textarea className="text-input" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What's this about?" />
          </Field>
          <Field label="Link (optional)">
            <input className="text-input" type="url" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://…" />
          </Field>
          <Field label="Status">
            <div className="chip-picks">
              {MY_STATUSES.map(statusChip)}
              <span className="chip-break" />
              {OTHER_STATUSES.map(statusChip)}
              <span className="chip-break" />
              {saved.map((s) => (
                <span key={s.label} className="saved-status" style={{ '--s': s.colour } as React.CSSProperties}>
                  <button type="button" className="chip pick" onClick={() => setCustomStatus(s)}>
                    {s.label}
                  </button>
                  <button type="button" className="forget" title={`Forget "${s.label}"`} aria-label={`Forget status ${s.label}`} onClick={() => onDeleteStatus(s.label)}>
                    <X />
                  </button>
                </span>
              ))}
              <button
                type="button"
                className={`chip pick custom-pick ${isCustom ? 'on' : ''}`}
                style={{ '--s': custom.colour } as React.CSSProperties}
                onClick={() => setStatus(custom)}
              >
                {isCustom ? custom.label || 'Custom' : '+ Custom'}
              </button>
            </div>
            {statusMissing && !status && (
              <span className="field-error" role="alert">
                Choose a status
              </span>
            )}
          </Field>
          {isCustom && (
            <div className="custom-status">
              <input
                className="text-input"
                value={custom.label}
                onChange={(e) => setCustomStatus({ ...custom, label: e.target.value })}
                placeholder="Status name"
                autoFocus
              />
              <div className="swatches">
                {PALETTE.map((c) => (
                  <button
                    key={c}
                    type="button"
                    className={`swatch ${custom.colour === c ? 'on' : ''}`}
                    style={{ background: c }}
                    aria-label={`Colour ${c}`}
                    onClick={() => setCustomStatus({ ...custom, colour: c })}
                  />
                ))}
                <input
                  type="color"
                  className="swatch picker"
                  value={custom.colour}
                  title="Any colour"
                  onChange={(e) => setCustomStatus({ ...custom, colour: e.target.value })}
                />
              </div>
              <div className="segmented">
                {EMPHASIS.map((o) => (
                  <button key={o.value} type="button" className={custom.emphasis === o.value ? 'on' : ''} onClick={() => setCustomStatus({ ...custom, emphasis: o.value })}>
                    {o.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="modal-foot">
          {card && (
            <button type="button" className="btn-ghost danger" onClick={() => onDelete(card.id)}>
              <Trash2 size={14} /> Delete
            </button>
          )}
          <span className="spacer" />
          <button type="button" className="btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn-primary" disabled={!valid} title={valid ? undefined : 'Add a ticket or description' + (isCustom ? ', and a status name' : '')}>
            {card ? 'Save' : 'Add card'}
          </button>
        </div>
      </form>
    </div>
  )
}

function Field({ label, children }: { label: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="field">
      <span className="field-label">{label}</span>
      {children}
    </div>
  )
}
