import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { api } from '../data/index.js'
import { preparePhoto, PHOTO_TYPES } from '../lib/photo.js'
import { addDays, formatDay } from '../lib/util.js'

// Sending in a photo is a small dialog, opened from "Submit a photo" (the
// button under today's photo and the account menu). That is all anyone but an
// admin can do with photos: send one. Nobody sees what was sent, by themselves
// or by others, until an admin gives a photo a day.
export const openSubmitPhoto = () => window.dispatchEvent(new Event('scribl:submit-photo'))

export function SubmitPhotoDialog({ onToast }) {
  const [open, setOpen] = useState(false)
  const box = useRef(null)
  useEffect(() => {
    const on = () => setOpen(true)
    window.addEventListener('scribl:submit-photo', on)
    return () => window.removeEventListener('scribl:submit-photo', on)
  }, [])
  useEffect(() => {
    if (!open) return
    box.current?.focus()
    const key = (e) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); setOpen(false) } }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  }, [open])
  if (!open) return null
  return createPortal(
    <div className="likers-layer" onClick={() => setOpen(false)}>
      <div className="photo-dialog panel" role="dialog" aria-modal="true" aria-label="Submit a photo" tabIndex={-1} ref={box} onClick={(e) => e.stopPropagation()}>
        <header className="likers-head">
          <h2>Submit a photo</h2>
          <button type="button" className="icon-btn" onClick={() => setOpen(false)} aria-label="Close">
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
          </button>
        </header>
        <p className="photo-dialog-note">Each day everyone writes to one photo. Send in one of your own and it may be chosen for a day.</p>
        <SubmitPhoto onSent={() => { setOpen(false); onToast('Photo sent. Thank you.') }} />
      </div>
    </div>,
    document.body,
  )
}

// The admin's page (#photos): the days coming up and the photos waiting.
export function Photos({ user, today, onToast }) {
  const [version, setVersion] = useState(0)
  if (!user.isAdmin) return <div className="page narrow"><p className="empty">There is nothing here. <a href="#home">Back to today</a></p></div>
  return (
    <div className="page narrow photos">
      <h1 className="photos-title">Photos</h1>
      <p className="photos-lede">Choose which photo everyone writes to on each day. Only you can see this page.</p>
      {today && <Choosing today={today} version={version} onChanged={() => setVersion((v) => v + 1)} onToast={onToast} />}
    </div>
  )
}

function SubmitPhoto({ onSent }) {
  const [photo, setPhoto] = useState(null) // shrunk and ready, with a preview link
  const [credit, setCredit] = useState('')
  const [mineToShare, setMineToShare] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const picker = useRef(null)
  const clear = () => setPhoto((p) => { if (p) URL.revokeObjectURL(p.preview); return null })
  const choose = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setBusy(true); setError(null)
    try { const ready = await preparePhoto(file, 'post'); clear(); setPhoto({ ...ready, preview: URL.createObjectURL(ready.blob) }) }
    catch (err) { setError(err.message) } finally { setBusy(false) }
  }
  const send = async (e) => {
    e.preventDefault()
    if (!photo || !mineToShare || busy) return
    setBusy(true); setError(null)
    try { await api.submitPhoto({ photo, credit }); clear(); setCredit(''); setMineToShare(false); onSent() }
    catch (err) { setError(err.message) } finally { setBusy(false) }
  }
  return (
    <form className="photo-submit" onSubmit={send}>
      <input ref={picker} type="file" accept={PHOTO_TYPES} hidden onChange={choose} />
      <button type="button" className={`photo-drop${photo ? ' has-photo' : ''}`} onClick={() => picker.current?.click()} disabled={busy} aria-label={photo ? 'Choose a different photo' : 'Choose a photo'}>
        {photo ? <img src={photo.preview} alt="The photo you chose" width={photo.width} height={photo.height} /> : <span>{busy ? 'Preparing the photo' : 'Choose a photo'}</span>}
      </button>
      <div className="photo-submit-fields profile-form">
        <label htmlFor="photo-credit">Credit, as it should appear <small>{credit.length}/60</small></label>
        <input id="photo-credit" value={credit} maxLength={60} onChange={(e) => setCredit(e.target.value)} placeholder="Your name, or leave empty" autoComplete="off" />
        <label className="photo-check">
          <input type="checkbox" checked={mineToShare} onChange={(e) => setMineToShare(e.target.checked)} />
          <span>I took this photo, and scribl may show it to everyone as a day's photo.</span>
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="profile-actions">
          <button className="btn btn-primary" disabled={!photo || !mineToShare || busy}>{busy && photo ? 'Sending' : 'Send photo'}</button>
          {photo && <button type="button" className="delete-btn" onClick={clear}>Remove</button>}
        </div>
      </div>
    </form>
  )
}

// One photo in a list: the picture, a line or two about it, and its buttons.
function PhotoRow({ photo, note, children }) {
  return (
    <li className="photo-row">
      <img src={photo.url} alt="" width={photo.width} height={photo.height} loading="lazy" />
      <div className="photo-row-words">
        <strong>{note}</strong>
        <small>{photo.credit ? `Photo by ${photo.credit}` : 'No credit line'}{photo.by && photo.by.displayName !== photo.credit ? `, sent by ${photo.by.displayName}` : ''}</small>
      </div>
      <div className="photo-row-acts">{children}</div>
    </li>
  )
}

// A small button that does one thing to a photo and reports back.
function Act({ label, run, then, primary }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  return (
    <>
      <button className={`btn btn-small ${primary ? 'btn-primary' : 'btn-quiet'}`} disabled={busy}
        onClick={async () => { setBusy(true); setError(null); try { await run(); then() } catch (e) { setError(e.message); setBusy(false) } }}>{label}</button>
      {error && <small className="error" role="alert">{error}</small>}
    </>
  )
}

// Admins: the next two weeks, and the photos waiting. "Use next" gives a
// photo the first day that has none; a date can be picked instead.
function Choosing({ today, version, onChanged, onToast }) {
  const [days, setDays] = useState(null)
  const [pool, setPool] = useState(null)
  const [pick, setPick] = useState({}) // submission id -> a date chosen by hand
  useEffect(() => {
    let live = true
    Promise.all([api.listPhotoSchedule({ from: today, days: 14 }), api.listPhotoPool()])
      .then(([d, p]) => { if (live) { setDays(d); setPool(p) } }).catch(() => {})
    return () => { live = false }
  }, [today, version])
  if (!days || !pool) return null
  const nextFree = days.find((d) => !d.photo)?.day || addDays(today, days.length)
  const empty = days.filter((d) => !d.photo).length

  return (
    <>
      <h2 className="photos-head">The next two weeks <small>{empty === 0 ? 'every day has a photo' : `${empty} ${empty === 1 ? 'day has' : 'days have'} no photo yet`}</small></h2>
      <ul className="photo-days">
        {days.map((d) => (
          <li key={d.day} className={d.photo ? '' : 'is-empty'}>
            {d.photo ? <img src={d.photo.url} alt="" loading="lazy" /> : <span className="photo-days-none" aria-hidden="true" />}
            <strong>{formatDay(d.day, today)}</strong>
            {d.photo && <small>{d.photo.credit ? `Photo by ${d.photo.credit}` : 'No credit line'}</small>}
            {d.photo
              ? <Act label="Take off" run={() => api.unschedulePhoto(d.day)} then={() => { onChanged(); onToast('Photo taken off that day') }} />
              : <small>No photo</small>}
          </li>
        ))}
      </ul>

      <h2 className="photos-head">Waiting to be chosen <small>{pool.length}</small></h2>
      {pool.length === 0 && <p className="empty">No photos are waiting.</p>}
      <ul className="photo-list">
        {pool.map((p) => {
          const day = pick[p.id] || nextFree
          return (
            <PhotoRow key={p.id} photo={p} note={`Sent ${formatDay(p.createdAt.slice(0, 10), today, 'long')}`}>
              <input type="date" className="photo-date" aria-label="Day to use it on" min={today} value={day} onChange={(e) => setPick((m) => ({ ...m, [p.id]: e.target.value }))} />
              <Act primary label={`Use ${formatDay(day, today)}`} run={() => api.schedulePhoto(p.id, day)} then={() => { setPick((m) => ({ ...m, [p.id]: undefined })); onChanged(); onToast('Photo given a day') }} />
              <Act label="Decline" run={() => api.declinePhoto(p.id)} then={onChanged} />
            </PhotoRow>
          )
        })}
      </ul>
    </>
  )
}
