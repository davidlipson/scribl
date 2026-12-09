import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { api, QUESTION } from '../data/index.js'
import { countWords, longDate, MAX_WORDS, MIN_WORDS, store } from '../lib/util.js'

const DRAFT_KEY = 'up2-draft'

// The writing box. Once you have posted today it is replaced by a short
// note until tomorrow.
export function Composer({ today, onPublished }) {
  const [body, setBody] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  // Draft: 'idle' (nothing to say), 'saving', 'saved' or 'failed'.
  const [draft, setDraft] = useState('idle')
  const loaded = useRef(false) // do not save until the stored draft has been read
  const lastSaved = useRef('')

  // Pick up where you left off: the draft on your account, or failing that
  // the copy kept in this browser.
  useEffect(() => {
    if (!today || today.hasPosted) return
    let live = true
    api.getDraft().catch(() => '').then((saved) => {
      if (!live) return
      const text = saved || store.get(DRAFT_KEY) || ''
      lastSaved.current = saved || ''
      loaded.current = true
      if (text) { setBody((current) => current || text); setDraft(saved ? 'saved' : 'idle') }
    })
    return () => { live = false }
  }, [today?.day, today?.hasPosted])

  // Save a moment after you stop typing, every time, until you publish.
  useEffect(() => {
    if (!loaded.current || body === lastSaved.current) return
    store.set(DRAFT_KEY, body || null)
    setDraft('saving')
    const t = setTimeout(() => {
      api.saveDraft(body).then(() => { lastSaved.current = body; setDraft(body.trim() ? 'saved' : 'idle') }).catch(() => setDraft('failed'))
    }, 700)
    return () => clearTimeout(t)
  }, [body])

  // The box grows with the text, up to the max-height set in CSS, then scrolls.
  const box = useRef(null)
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight + 2}px`
  }, [body, today])

  if (!today) return <div className="composer" aria-busy="true" />
  if (today.hasPosted) return <p className="posted-note">{today.streak >= 2 ? `You posted today. That is ${today.streak} days in a row.` : 'You posted today. See you tomorrow.'}</p>

  const words = countWords(body)
  const ready = words >= MIN_WORDS && words <= MAX_WORDS
  const over = words > MAX_WORDS
  const toGo = MIN_WORDS - words

  const publish = async (e) => {
    e.preventDefault()
    if (!ready || busy) return
    setBusy(true); setError(null)
    try {
      await api.createPost({ body })
      loaded.current = false // publishing uses up the draft
      lastSaved.current = ''
      store.set(DRAFT_KEY, null)
      setBody('')
      setDraft('idle')
      onPublished()
    } catch (err) { setError(err.message) } finally { setBusy(false) }
  }

  const label = busy ? 'Publishing'
    : over ? `Cut ${words - MAX_WORDS} ${words - MAX_WORDS === 1 ? 'word' : 'words'}`
      : ready ? 'Publish'
        : `${toGo} ${toGo === 1 ? 'word' : 'words'} to go`

  return (
    <form className="composer" onSubmit={publish}>
      <label htmlFor="post-body" className="sr-only">Your post</label>
      <textarea id="post-body" ref={box} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Start anywhere." rows={4} />
      <p className="composer-note">You can delete a post later, but not edit it.</p>
      <div className="composer-foot">
        <p className="draft-status" role="status">
          {draft === 'saving' ? 'Saving draft' : draft === 'saved' ? 'Draft saved' : draft === 'failed' ? 'Could not save the draft. It is kept in this browser.' : ''}
        </p>
        {/* The button is the progress: it fills toward 100 words, then becomes Publish. */}
        <button className={`btn fill-btn${ready ? ' is-ready' : ''}${over ? ' is-over' : ''}`} disabled={!ready || busy}
          style={{ '--fill': `${Math.min(100, (words / MIN_WORDS) * 100)}%` }}>
          <span role="status">{label}</span>
        </button>
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
    </form>
  )
}

const PencilIcon = () => (
  <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M4.500 19.500l.900-4L16 4.900a2 2 0 0 1 2.800 0l.300.300a2 2 0 0 1 0 2.800L8.500 18.600z M14 7l3 3" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
)
const DoneIcon = () => (
  <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M5.500 12.500l4.500 4.500 8.500-9.500" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
)

// A pencil button pinned to the bottom-right corner. It slides the writing
// box up from the bottom as a floating panel that stays put while the feed
// scrolls behind it. The box stays mounted when closed, so a draft survives.
export function ComposeDock({ today, onPublished }) {
  const [open, setOpen] = useState(false)
  const panel = useRef(null)
  const posted = !!today?.hasPosted

  useEffect(() => {
    if (panel.current) panel.current.inert = !open
    if (!open) return
    const escape = (e) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('keydown', escape)
    const t = setTimeout(() => (panel.current?.querySelector('textarea') || panel.current?.querySelector('.dock-close'))?.focus(), 60)
    return () => { document.removeEventListener('keydown', escape); clearTimeout(t) }
  }, [open])

  return (
    <>
      <button className={`fab${open ? ' is-away' : ''}${posted ? ' is-done' : ''}`} onClick={() => setOpen(true)}
        aria-expanded={open} aria-label={posted ? 'You posted today' : "Write today's post"}>
        {posted ? <DoneIcon /> : <PencilIcon />}
      </button>
      <section className={`dock panel${open ? ' is-open' : ''}`} ref={panel} aria-label="Write today's post">
        <header className="dock-head">
          <div>
            <p className="question-date">{today ? longDate(today.day) : '\u00a0'}</p>
            <h2 className="question">{QUESTION}</h2>
          </div>
          <button className="icon-btn dock-close" onClick={() => setOpen(false)} aria-label="Close">✕</button>
        </header>
        <Composer today={today} onPublished={() => { setOpen(false); onPublished() }} />
      </section>
    </>
  )
}
