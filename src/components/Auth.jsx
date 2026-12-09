import { useState } from 'react'
import { api, isDemo } from '../data/index.js'

// Each button shows the provider's official logo from public/sso/<provider>.svg.
// Until that file exists it shows a neutral key icon instead.
function ProviderIcon({ provider }) {
  const [loaded, setLoaded] = useState(false)
  return (
    <span className="sso-icon" aria-hidden="true">
      <img src={`${import.meta.env.BASE_URL}sso/${provider}.svg`} alt="" width="20" height="20"
        style={{ display: loaded ? 'block' : 'none' }} onLoad={() => setLoaded(true)} />
      {!loaded && (
        <svg viewBox="0 0 24 24" width="20" height="20">
          <circle cx="8" cy="15" r="4" fill="none" stroke="currentColor" strokeWidth="1.8" />
          <path d="M11 12l8.500-8.500M16.500 6.500l2.500 2.500M14 9l2 2" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )}
    </span>
  )
}

const LABELS = { google: 'Continue with Google', apple: 'Continue with Apple' }

export function Auth() {
  const [error, setError] = useState(null)

  const run = async (fn) => { setError(null); try { return await fn() } catch (e) { setError(e.message) } }

  return (
    <main className="auth">
      <div className="auth-card">
        <p className="wordmark wordmark-big">up2</p>
        <h1>Short reflections, every day.</h1>
        <p className="auth-lede">Share one piece of daily writing with your friends and family.</p>

        <div className="auth-buttons">
          {api.providers.map((p) => (
            <button key={p} className="btn btn-provider" onClick={() => run(() => api.signIn(p))}>
              <ProviderIcon provider={p} />
              <span>{LABELS[p]}</span>
            </button>
          ))}
        </div>

        {error && <p className="form-error" role="alert">Could not sign in. {error}</p>}
        {isDemo && <p className="auth-demo">Demo with sample data. Google signs you in as Noor, a made-up writer. Apple starts a brand-new account.</p>}
        <p className="auth-legal"><a href="#privacy">Privacy</a><a href="#terms">Terms</a></p>
      </div>
    </main>
  )
}
