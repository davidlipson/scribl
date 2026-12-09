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
  const [people, setPeople] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  useEffect(() => {
    let live = true
    api.suggestedPeople().then((list) => live && setPeople(list)).catch(() => live && setPeople([]))
    return () => { live = false }
  }, [])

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
            <p className="auth-lede">You only see posts from people you follow. You can also search for people later from the top of your feed.</p>
            {people && !people.length && <p className="muted">No one to suggest yet.</p>}
            <ul className="people onboard-people">
              {people?.map((p) => (
                <li key={p.id}>
                  <span className="byline">
                    <Avatar user={p} size={40} />
                    <span>
                      <strong>{p.displayName}{p.isPrivate && <LockIcon />}</strong>
                      <small>@{p.username}</small>
                      {p.bio && <small className="people-bio">{p.bio}</small>}
                    </span>
                  </span>
                  <FollowButton person={p} />
                </li>
              ))}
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
