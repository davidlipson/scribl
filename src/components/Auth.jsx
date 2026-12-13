import { useEffect, useState } from 'react'
import { api, isDemo, DEMO_LOGIN } from '../data/index.js'
import { captureInvite, invitedBy } from '../lib/util.js'

const MIN_PASSWORD = 8

// A password box with a Show / Hide toggle.
function Password({ id, label, value, onChange, autoComplete, hint, autoFocus }) {
  const [shown, setShown] = useState(false)
  return (
    <>
      <label htmlFor={id}>{label}{hint && <small>{hint}</small>}</label>
      <span className="password-field">
        <input id={id} type={shown ? 'text' : 'password'} value={value} onChange={(e) => onChange(e.target.value)}
          autoComplete={autoComplete} autoCapitalize="none" spellCheck={false} required autoFocus={autoFocus} />
        <button type="button" className="link" onClick={() => setShown((s) => !s)} aria-pressed={shown}>{shown ? 'Hide' : 'Show'}</button>
      </span>
    </>
  )
}

// A link in an email that has expired or already been used sends people back
// here with the reason in the address. Read it once and tidy the address.
function linkProblem() {
  const m = /error_description=([^&]+)/.exec(location.hash) || /error_description=([^&]+)/.exec(location.search)
  if (!m) return null
  history.replaceState(null, '', location.pathname)
  return 'That link has expired or was already used. Ask for a new one below.'
}

// Signed out. One card that moves between:
//   'in'      sign in
//   'up'      create an account
//   'confirm' "check your email" after creating one (when Supabase asks for confirmation)
//   'forgot'  ask for a password reset email
//   'sent'    "check your email" after asking
export function Auth() {
  // Arrived from someone's invite link: start on "create an account".
  const [inviter, setInviter] = useState(() => { captureInvite(); return invitedBy() })
  const [view, setView] = useState(inviter ? 'up' : 'in')
  useEffect(() => {
    const on = () => { captureInvite(); const by = invitedBy(); setInviter(by); if (by) { setView('up'); setEmail(''); setPassword('') } }
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  const [email, setEmail] = useState(isDemo && !inviter ? DEMO_LOGIN.email : '')
  const [password, setPassword] = useState(isDemo && !inviter ? DEMO_LOGIN.password : '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [note, setNote] = useState(null)
  const [unconfirmed, setUnconfirmed] = useState(false)

  useEffect(() => { const p = linkProblem(); if (p) { setError(p); setView('forgot') } }, [])

  const go = (v) => { setView(v); setError(null); setNote(null); setUnconfirmed(false); if (v === 'up' || v === 'forgot') setPassword('') }
  const run = async (fn) => {
    if (busy) return
    setBusy(true); setError(null); setNote(null); setUnconfirmed(false)
    try { await fn() } catch (e) {
      if (e.code === 'unconfirmed') setUnconfirmed(true)
      setError(e.message)
    } finally { setBusy(false) }
  }

  const signIn = (e) => { e.preventDefault(); run(() => api.signIn({ email: email.trim(), password })) }
  const signUp = (e) => {
    e.preventDefault()
    if (password.length < MIN_PASSWORD) return setError(`Use at least ${MIN_PASSWORD} characters for your password.`)
    run(async () => { const { needsConfirmation } = await api.signUp({ email: email.trim(), password }); if (needsConfirmation) go('confirm') })
  }
  const forgot = (e) => { e.preventDefault(); run(async () => { await api.requestPasswordReset(email.trim()); go('sent') }) }
  const resend = () => run(async () => { await api.resendConfirmation(email.trim()); setNote('Sent again. It can take a minute to arrive.') })
  const resendReset = () => run(async () => { await api.requestPasswordReset(email.trim()); setNote('Sent again. It can take a minute to arrive.') })

  const emailField = (autoFocus) => (
    <>
      <label htmlFor="auth-email">Email</label>
      <input id="auth-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" autoCapitalize="none" spellCheck={false} required autoFocus={autoFocus} />
    </>
  )
  const messages = (
    <>
      {error && <p className="form-error" role="alert">{error}</p>}
      {unconfirmed && <p><button type="button" className="link" onClick={resend}>Send the confirmation email again</button></p>}
      {note && <p className="auth-note" role="status">{note}</p>}
    </>
  )

  return (
    <main className="auth">
      <div className="auth-card">
        <p className="wordmark wordmark-big">scribl</p>

        {view === 'in' && (
          <>
            <h1>Short reflections, every day.</h1>
            <p className="auth-lede">Share one piece of daily writing with your friends and family.</p>
            <form className="auth-form" onSubmit={signIn}>
              {emailField(!isDemo)}
              <Password id="auth-password" label="Password" value={password} onChange={setPassword} autoComplete="current-password" />
              {messages}
              <button className="btn btn-primary" disabled={busy}>{busy ? 'Signing in' : 'Sign in'}</button>
            </form>
            <p className="auth-switch">
              <button type="button" className="link" onClick={() => go('forgot')}>Forgot password?</button>
              <button type="button" className="link" onClick={() => go('up')}>Create an account</button>
            </p>
            {isDemo && <p className="auth-demo">Demo with sample data. The details filled in sign you in as Noor, a made-up writer. Create an account to see a brand-new one.</p>}
          </>
        )}

        {view === 'up' && (
          <>
            <h1>{inviter ? <>@{inviter} invited you.</> : 'Create your account.'}</h1>
            <p className="auth-lede">{inviter ? `scribl is one piece of writing a day, 100 to 500 words, shared with the people who follow you. Create an account to follow @${inviter}.` : 'One post a day, 100 to 500 words, for the people who follow you.'}</p>
            <form className="auth-form" onSubmit={signUp}>
              {emailField(true)}
              <Password id="auth-new-password" label="Password" hint={`At least ${MIN_PASSWORD} characters`} value={password} onChange={setPassword} autoComplete="new-password" />
              {messages}
              <button className="btn btn-primary" disabled={busy}>{busy ? 'Creating your account' : 'Create account'}</button>
            </form>
            <p className="auth-switch"><span>Already have one? <button type="button" className="link" onClick={() => go('in')}>Sign in</button></span></p>
          </>
        )}

        {view === 'confirm' && (
          <>
            <h1>Check your email.</h1>
            <p className="auth-lede">We sent a link to <strong>{email.trim()}</strong>. Open it to confirm your address, and you will be signed in.</p>
            {messages}
            <p className="auth-switch">
              <button type="button" className="link" onClick={resend} disabled={busy}>Send it again</button>
              <button type="button" className="link" onClick={() => go('in')}>Back to sign in</button>
            </p>
          </>
        )}

        {view === 'forgot' && (
          <>
            <h1>Reset your password.</h1>
            <p className="auth-lede">Enter the email you signed up with and we will send you a link to choose a new password.</p>
            <form className="auth-form" onSubmit={forgot}>
              {emailField(true)}
              {messages}
              <button className="btn btn-primary" disabled={busy}>{busy ? 'Sending' : 'Send reset link'}</button>
            </form>
            <p className="auth-switch"><button type="button" className="link" onClick={() => go('in')}>Back to sign in</button></p>
          </>
        )}

        {view === 'sent' && (
          <>
            <h1>Check your email.</h1>
            <p className="auth-lede">If <strong>{email.trim()}</strong> has an account, a link to choose a new password is on its way. It works once, for about an hour.</p>
            {messages}
            <p className="auth-switch">
              <button type="button" className="link" onClick={resendReset} disabled={busy}>Send it again</button>
              <button type="button" className="link" onClick={() => go('in')}>Back to sign in</button>
            </p>
            {isDemo && <p className="auth-demo">The demo sends no email. <button type="button" className="link" onClick={() => api.demoOpenResetLink(email.trim())}>Open the reset link</button> to see the next step.</p>}
          </>
        )}
      </div>
    </main>
  )
}

// Reached from the Unsubscribe link in a daily email (#unsubscribe-<token>).
// It works whether or not you are signed in.
export function Unsubscribe({ token }) {
  const [state, setState] = useState('working') // 'working' | 'done' | 'bad'
  useEffect(() => {
    let live = true
    api.unsubscribeDailyEmail(token).then((ok) => live && setState(ok ? 'done' : 'bad')).catch(() => live && setState('bad'))
    return () => { live = false }
  }, [token])
  return (
    <main className="auth">
      <div className="auth-card">
        <p className="wordmark wordmark-big">scribl</p>
        {state === 'working' && <h1 aria-busy="true">One moment.</h1>}
        {state === 'done' && (
          <>
            <h1>You are unsubscribed.</h1>
            <p className="auth-lede">You will not get the daily email any more. You can switch it back on in your profile at any time.</p>
          </>
        )}
        {state === 'bad' && (
          <>
            <h1>That link did not work.</h1>
            <p className="auth-lede">It may be incomplete. You can switch the daily email off in your profile instead: open your profile, press the pencil on your picture, and turn off Daily email.</p>
          </>
        )}
        <p className="auth-switch"><a className="link" href="#home">Go to scribl</a></p>
      </div>
    </main>
  )
}

// Reached from the link in a reset email: choose the new password.
export function NewPassword({ onDone }) {
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const save = async (e) => {
    e.preventDefault()
    if (password.length < MIN_PASSWORD) return setError(`Use at least ${MIN_PASSWORD} characters.`)
    setBusy(true); setError(null)
    try { await api.updatePassword(password); onDone() } catch (err) { setError(err.message); setBusy(false) }
  }
  return (
    <main className="auth">
      <div className="auth-card">
        <p className="wordmark wordmark-big">scribl</p>
        <h1>Choose a new password.</h1>
        <form className="auth-form" onSubmit={save}>
          <Password id="auth-new-password" label="New password" hint={`At least ${MIN_PASSWORD} characters`} value={password} onChange={setPassword} autoComplete="new-password" autoFocus />
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="btn btn-primary" disabled={busy}>{busy ? 'Saving' : 'Save password'}</button>
        </form>
        <p className="auth-switch"><button type="button" className="link" onClick={onDone}>Not now</button></p>
      </div>
    </main>
  )
}

// In the profile editor: change your password while signed in.
export function ChangePassword() {
  const [open, setOpen] = useState(false)
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [done, setDone] = useState(false)
  const save = async () => {
    if (password.length < MIN_PASSWORD) return setError(`Use at least ${MIN_PASSWORD} characters.`)
    setBusy(true); setError(null)
    try { await api.updatePassword(password); setPassword(''); setOpen(false); setDone(true) } catch (err) { setError(err.message) } finally { setBusy(false) }
  }
  if (!open) return (
    <p className="change-password-open">
      <button type="button" className="delete-btn" onClick={() => { setOpen(true); setDone(false) }}>Change password</button>
      {done && <span role="status">Password changed.</span>}
    </p>
  )
  return (
    // Enter here must not save the profile form around it.
    <div className="delete-account change-password" onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); save() } }}>
      <strong>Change password</strong>
      <Password id="change-password" label="New password" hint={`At least ${MIN_PASSWORD} characters`} value={password} onChange={setPassword} autoComplete="new-password" autoFocus />
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="profile-actions">
        <button type="button" className="btn btn-primary" disabled={busy || !password} onClick={save}>{busy ? 'Saving' : 'Save password'}</button>
        <button type="button" className="btn btn-quiet" onClick={() => { setOpen(false); setPassword(''); setError(null) }}>Cancel</button>
      </div>
    </div>
  )
}
