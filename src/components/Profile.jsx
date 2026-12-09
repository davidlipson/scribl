import { useEffect, useState } from 'react'
import { api } from '../data/index.js'
import { Avatar, FollowButton } from './ui.jsx'
import { Browse } from './Feed.jsx'

function useProfile(username, version) {
  const [state, setState] = useState({ loading: true, profile: null })
  useEffect(() => {
    let live = true
    setState({ loading: true, profile: null })
    api.getProfile(username).then((profile) => live && setState({ loading: false, profile })).catch(() => live && setState({ loading: false, profile: null }))
    return () => { live = false }
  }, [username, version])
  return state
}

const NotFound = ({ username }) => (
  <div className="page narrow"><p className="empty">There is no one called @{username}. <a href="#home">Back to the feed</a></p></div>
)

export function Profile({ username, today, version, onProfileSaved, onPostDeleted }) {
  const [bump, setBump] = useState(0)
  const [editing, setEditing] = useState(false)
  const { loading, profile } = useProfile(username, version + bump)
  if (loading && !profile) return <div className="page" aria-busy="true" />
  if (!profile) return <NotFound username={username} />
  const canRead = profile.isMe || profile.followedByMe
  return (
    <div className="page">
      <header className="profile-head">
        <div className="profile-avatar">
          <Avatar user={profile} size={84} />
          {profile.isMe && !editing && (
            <button className="avatar-edit" onClick={() => setEditing(true)} aria-label="Edit profile" title="Edit profile">
              <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path d="M4.500 19.500l.900-4L16 4.900a2 2 0 0 1 2.800 0l.300.300a2 2 0 0 1 0 2.800L8.500 18.600z M14 7l3 3" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </button>
          )}
        </div>
        {editing ? (
          <ProfileForm profile={profile} onCancel={() => setEditing(false)}
            onSaved={(saved) => { setEditing(false); setBump((n) => n + 1); onProfileSaved(saved) }} />
        ) : (
          <>
            <div className="profile-id">
              <h1>{profile.displayName}</h1>
              <p className="muted">@{profile.username}</p>
              {profile.bio && <p className="profile-bio">{profile.bio}</p>}
              <p className="profile-stats">
                {canRead && <span><strong>{profile.postCount}</strong> {profile.postCount === 1 ? 'post' : 'posts'}</span>}
                <a href={`#u-${profile.username}-followers`}><strong>{profile.followerCount}</strong> {profile.followerCount === 1 ? 'follower' : 'followers'}</a>
                <a href={`#u-${profile.username}-following`}><strong>{profile.followingCount}</strong> following</a>
              </p>
            </div>
            <FollowButton key={profile.id} person={profile} onChange={() => setBump((n) => n + 1)} />
          </>
        )}
      </header>
      {canRead
        ? <Browse scope="user" username={profile.username} today={today} version={version}
            onPostDeleted={() => { setBump((n) => n + 1); onPostDeleted() }}
            emptyHint={profile.isMe ? 'You have not posted yet.' : `${profile.displayName} has not posted yet.`}
            emptyDayHint={profile.isMe ? 'You did not post that month.' : `${profile.displayName.split(' ')[0]} did not post that month.`} />
        : <p className="empty">Follow {profile.displayName.split(' ')[0]} to read their posts.</p>}
    </div>
  )
}

// Edit your own name, handle and bio, in place of the profile header text.
function ProfileForm({ profile, onCancel, onSaved }) {
  const [displayName, setDisplayName] = useState(profile.displayName)
  const [username, setUsername] = useState(profile.username)
  const [bio, setBio] = useState(profile.bio)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  const save = async (e) => {
    e.preventDefault()
    setBusy(true); setError(null)
    try { onSaved(await api.updateProfile({ displayName, username, bio })) } catch (err) { setError(err.message); setBusy(false) }
  }

  return (
    <form className="profile-form" onSubmit={save}>
      <label htmlFor="profile-name">Name</label>
      <input id="profile-name" value={displayName} onChange={(e) => setDisplayName(e.target.value)} maxLength={60} required autoFocus />
      <label htmlFor="profile-handle">Handle</label>
      <div className="handle-field">
        <span aria-hidden="true">@</span>
        <input id="profile-handle" value={username} onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9]/g, ''))} maxLength={20} required autoComplete="off" />
      </div>
      <label htmlFor="profile-bio">Bio <small>{bio.length} / 200</small></label>
      <textarea id="profile-bio" value={bio} onChange={(e) => setBio(e.target.value)} maxLength={200} rows={3} />
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="profile-actions">
        <button className="btn btn-primary" disabled={busy || !displayName.trim() || username.length < 2}>{busy ? 'Saving' : 'Save'}</button>
        <button type="button" className="btn btn-quiet" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  )
}

export function People({ username, kind }) {
  const { loading, profile } = useProfile(username, 0)
  const [people, setPeople] = useState(null)
  useEffect(() => {
    let live = true
    setPeople(null)
    api.listPeople(username, kind).then((list) => live && setPeople(list)).catch(() => live && setPeople([]))
    return () => { live = false }
  }, [username, kind])
  if (!loading && !profile) return <NotFound username={username} />
  return (
    <div className="page narrow">
      <p><a href={`#u-${username}`}>← {profile ? profile.displayName : `@${username}`}</a></p>
      <div className="tabs" role="tablist">
        <a role="tab" aria-selected={kind === 'followers'} className={kind === 'followers' ? 'is-on' : ''} href={`#u-${username}-followers`}>Followers{profile ? ` ${profile.followerCount}` : ''}</a>
        <a role="tab" aria-selected={kind === 'following'} className={kind === 'following' ? 'is-on' : ''} href={`#u-${username}-following`}>Following{profile ? ` ${profile.followingCount}` : ''}</a>
      </div>
      {people && !people.length && <p className="empty">{kind === 'followers' ? 'No followers yet.' : 'Not following anyone yet.'}</p>}
      <ul className="people">
        {people?.map((p) => (
          <li key={p.id}>
            <a className="byline" href={`#u-${p.username}`}>
              <Avatar user={p} size={44} />
              <span>
                <strong>{p.displayName}</strong>
                <small>@{p.username}</small>
                {p.bio && <small className="people-bio">{p.bio}</small>}
              </span>
            </a>
            <FollowButton person={p} />
          </li>
        ))}
      </ul>
    </div>
  )
}
