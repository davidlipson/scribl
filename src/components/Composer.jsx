import { useEffect, useRef, useState } from 'react'
import { api, QUESTION } from '../data/index.js'
import { countWords, longDate, MAX_WORDS, MIN_WORDS, store } from '../lib/util.js'
import { plainText } from '../lib/rich.js'
import { Editor } from './Editor.jsx'
import { preparePhoto, PHOTO_TYPES } from '../lib/photo.js'

const DRAFT_KEY = 'scribl-draft'

// The writing box. Once you have posted today it is replaced by a short
// note until tomorrow.
export function Composer({ today, onPublished }) {
  const [body, setBody] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  // Draft: 'idle' (nothing to say), 'saving', 'saved' or 'failed'.
  const [draft, setDraft] = useState('idle')
  const draftNow = useRef(draft); draftNow.current = draft
  // One optional photo. It is shrunk as soon as it is chosen and uploaded only
  // when you publish, so an abandoned post leaves nothing behind. It is not
  // part of the saved draft: close the page and you choose it again.
  const [photo, setPhoto] = useState(null) // { blob, width, height, bytes, preview }
  const [photoBusy, setPhotoBusy] = useState(false)
  const picker = useRef(null)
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
    // Not on every keystroke: asking React to set the same value over and over while
    // typing fast adds up to its limit on back-to-back updates.
    if (draftNow.current !== 'saving') setDraft('saving')
    const t = setTimeout(() => {
      api.saveDraft(body).then(() => { lastSaved.current = body; setDraft(body.trim() ? 'saved' : 'idle') }).catch(() => setDraft('failed'))
    }, 700)
    return () => clearTimeout(t)
  }, [body])


  if (!today) return <div className="composer" aria-busy="true" />
  if (today.hasPosted) return <p className="posted-note">{today.streak >= 2 ? `You posted today. That is ${today.streak} days in a row.` : 'You posted today. See you tomorrow.'}</p>

  const words = countWords(plainText(body))
  const ready = words >= MIN_WORDS && words <= MAX_WORDS
  const over = words > MAX_WORDS
  const toGo = MIN_WORDS - words

  const dropPhoto = () => setPhoto((p) => { if (p) URL.revokeObjectURL(p.preview); return null })
  const choosePhoto = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setPhotoBusy(true); setError(null)
    try {
      const ready = await preparePhoto(file, 'post')
      dropPhoto()
      setPhoto({ ...ready, preview: URL.createObjectURL(ready.blob) })
    } catch (err) { setError(err.message) } finally { setPhotoBusy(false) }
  }
  const kb = (n) => (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1000))} KB`)

  const publish = async (e) => {
    e.preventDefault()
    if (!ready || busy) return
    setBusy(true); setError(null)
    try {
      await api.createPost({ body, photo })
      dropPhoto()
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
      {/* The writing area fills the window (see .dock in the styles) and scrolls inside itself. */}
      <Editor id="post-body" label="Your post" value={body} onChange={setBody} placeholder="Start anywhere." extra={
        <>
          <input ref={picker} type="file" accept={PHOTO_TYPES} hidden onChange={choosePhoto} />
          <button type="button" className={`editor-tool is-photo${photo ? ' is-on' : ''}`} aria-label={photo ? 'Change the photo' : 'Add a photo'} title={photo ? 'Change the photo' : 'Add a photo'}
            disabled={photoBusy} onClick={() => picker.current?.click()}>
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><rect x="3.500" y="5" width="17" height="14" rx="3" fill="none" stroke="currentColor" strokeWidth="1.800" /><circle cx="9" cy="10" r="1.600" fill="currentColor" /><path d="M5 17l4.500-4.500 3.500 3.500 2.500-2.500L20 17" fill="none" stroke="currentColor" strokeWidth="1.800" strokeLinejoin="round" strokeLinecap="round" /></svg>
          </button>
        </>
      } />
      {(photo || photoBusy) && (
        <div className="composer-photo">
          {photo ? <img src={photo.preview} alt="The photo for this post" width={photo.width} height={photo.height} /> : <span className="composer-photo-wait" aria-hidden="true" />}
          <span role="status">{photoBusy ? 'Preparing the photo' : <>Photo added <small>{kb(photo.bytes)}{photo.originalBytes > photo.bytes * 1.5 ? `, shrunk from ${kb(photo.originalBytes)}` : ''}</small></>}</span>
          {photo && <button type="button" className="delete-btn" onClick={dropPhoto}>Remove</button>}
        </div>
      )}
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

// A pencil button pinned to the bottom-right corner. It opens a full-screen
// window for writing, which rises over the feed. The box stays mounted when
// closed, so a draft survives.
export function ComposeDock({ today, onPublished }) {
  const [open, setOpen] = useState(false)
  const panel = useRef(null)
  const posted = !!today?.hasPosted

  useEffect(() => {
    if (panel.current) panel.current.inert = !open
    if (!open) return
    document.documentElement.classList.add('writing-open')
    const escape = (e) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('keydown', escape)
    const t = setTimeout(() => (panel.current?.querySelector('.editor') || panel.current?.querySelector('.dock-close'))?.focus(), 60)
    return () => { document.documentElement.classList.remove('writing-open'); document.removeEventListener('keydown', escape); clearTimeout(t) }
  }, [open])

  return (
    <>
      <button className={`fab${open ? ' is-away' : ''}${posted ? ' is-done' : ''}`} onClick={() => setOpen(true)}
        aria-expanded={open} aria-label={posted ? 'You posted today' : "Write today's post"}>
        {posted ? <DoneIcon /> : <PencilIcon />}
      </button>
      <section className={`dock${open ? ' is-open' : ''}`} ref={panel} role="dialog" aria-modal="true" aria-label="Write today's post">
        <div className="dock-page">
        <header className="dock-head">
          <div>
            <p className="question-date">{today ? longDate(today.day) : '\u00a0'}</p>
            <h2 className="question">{QUESTION}</h2>
          </div>
          <button className="icon-btn dock-close" onClick={() => setOpen(false)} aria-label="Close">✕</button>
        </header>
        <Composer today={today} onPublished={() => { setOpen(false); onPublished() }} />
        </div>
      </section>
    </>
  )
}
