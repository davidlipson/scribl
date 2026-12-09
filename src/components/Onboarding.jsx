import { useEffect, useState } from 'react'
import { api } from '../data/index.js'
import { Avatar, FollowButton, LockIcon } from './ui.jsx'

const STEPS = ['Welcome to up2', 'Who can read you?', 'Find your people']

const CHOICES = [
  { isPrivate: false, title: 'Public', text: 'Anyone can follow you and read your posts straight away.' },
  { isPrivate: true, title: 'Private', text: 'People ask to follow you, and only those you approve can read your posts.' },
]

// First run, shown in place of the app until it is finished: confirm your name
// and handle, choose who can read you, follow a few people.
export function Onboarding({ user, onDone }) {
  const [step, setStep] = useState(0)
  const [displayName, setDisplayName] = useState(user.displayName)
  const [username, setUsername] = useState(user.username)
  const [isPrivate, setIsPrivate] = useState(false)
  const [people, setPeople] = useState(null) // suggestions: the most-followed people you do not follow yet
  const [search, setSearch] = useState('')
  const [found, setFound] = useState(null) // search results, or null when not searching
  const [states, setStates] = useState({}) // follow states changed here, so both lists agree
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  useEffect(() => {
    let live = true
    api.suggestedPeople().then((list) => live && setPeople(list)).catch(() => live && setPeople([]))
    return () => { live = false }
  }, [])

  // Search by name or handle, a moment after typing stops.
  useEffect(() => {
    const q = search.trim()
    if (q.length < 2) { setFound(null); return }
    let live = true
    const t = setTimeout(() => {
      api.searchPeople(q).then((list) => live && setFound(list.filter((x) => !x.isMe))).catch(() => live && setFound([]))
    }, 250)
    return () => { live = false; clearTimeout(t) }
  }, [search])

  const shown = found ?? people
  const last = step === STEPS.length - 1
  const ready = displayName.trim() && username.length >= 2

  const next = async (e) => {
    e.preventDefault()
    setError(null)
    if (!last) { setStep(step + 1); return }
    setBusy(true)
    try {
      const saved = await api.completeOnboarding({ displayName, username, isPrivate })
      location.hash = 'home'
      onDone(saved)
    } catch (err) {
      // Name and handle problems are fixed on the first step.
      setError(err.message); setStep(0); setBusy(false)
    }
  }

  return (
    <main className="auth onboard">
      <form className="auth-card onboard-card" onSubmit={next}>
        <p className="wordmark">up2</p>
        <ol className="onboard-steps" aria-label={`Step ${step + 1} of ${STEPS.length}`}>
          {STEPS.map((s, i) => <li key={s} className={i <= step ? 'is-on' : ''} aria-current={i === step ? 'step' : undefined} />)}
        </ol>
        <h1>{STEPS[step]}</h1>

        {step === 0 && (
          <>
            <p className="auth-lede">One post a day, for the people who follow you. First, check how you will appear.</p>
            <div className="profile-form onboard-form">
              <label htmlFor="onboard-name">Name</label>
              <input id="onboard-name" value={displayName} onChange={(e) => setDisplayName(e.target.value)} maxLength={60} required autoFocus />
              <label htmlFor="onboard-handle">Handle</label>
              <div className="handle-field">
                <span aria-hidden="true">@</span>
                <input id="onboard-handle" value={username} onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9]/g, ''))} maxLength={20} required autoComplete="off" />
              </div>
              <p className="field-help">2 to 20 lowercase letters or numbers.</p>
            </div>
          </>
        )}

        {step === 1 && (
          <>
            <p className="auth-lede">You can change this later from your profile.</p>
            <div className="choice-cards" role="radiogroup" aria-label="Who can read you?">
              {CHOICES.map((c) => (
                <button type="button" key={c.title} role="radio" aria-checked={isPrivate === c.isPrivate}
                  className={`choice-card${isPrivate === c.isPrivate ? ' is-on' : ''}`} onClick={() => setIsPrivate(c.isPrivate)}>
                  <span className="choice-mark" aria-hidden="true" />
                  <strong>{c.title}{c.isPrivate && <LockIcon />}</strong>
                  <span>{c.text}</span>
                </button>
              ))}
            </div>
          </>
        )}

        {step === 2 && (
          <>
            <p className="auth-lede">You only see posts from people you follow. Search for someone you know, or start with a few suggestions.</p>
            <div className="onboard-search">
              <label className="sr-only" htmlFor="onboard-search">Search by name or handle</label>
              <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><circle cx="11" cy="11" r="6.500" fill="none" stroke="currentColor" strokeWidth="1.8" /><path d="M16 16l4.500 4.500" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
              {/* Enter here must not submit the form, which would finish the flow. */}
              <input id="onboard-search" value={search} onChange={(e) => setSearch(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()}
                placeholder="Search by name or handle" autoComplete="off" />
            </div>
            <p className="onboard-list-title">{found ? (found.length ? 'People matching your search' : `No one matches “${search.trim()}”.`) : (people?.length ? 'Suggested, most followed first' : '')}</p>
            {!found && people && !people.length && <p className="muted">No one to suggest yet.</p>}
            <ul className="people onboard-people">
              {shown?.map((p) => {
                const person = { ...p, followState: states[p.id] ?? p.followState }
                return (
                  <li key={p.id}>
                    <span className="byline">
                      <Avatar user={p} size={40} />
                      <span>
                        <strong>{p.displayName}{p.isPrivate && <LockIcon />}</strong>
                        <small>@{p.username}</small>
                        {p.bio && <small className="people-bio">{p.bio}</small>}
                      </span>
                    </span>
                    <FollowButton key={person.followState} person={person} onChange={(state) => setStates((s) => ({ ...s, [p.id]: state }))} />
                  </li>
                )
              })}
            </ul>
          </>
        )}

        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="onboard-actions">
          {step > 0 && <button type="button" className="btn btn-quiet" disabled={busy} onClick={() => { setError(null); setStep(step - 1) }}>Back</button>}
          <button className="btn btn-primary" disabled={busy || !ready}>{last ? (busy ? 'Finishing' : 'Finish') : 'Continue'}</button>
        </div>
        <p className="auth-legal"><button type="button" className="link" onClick={() => api.signOut()}>Sign out</button></p>
      </form>
    </main>
  )
}
