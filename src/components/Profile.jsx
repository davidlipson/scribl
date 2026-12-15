import { useEffect, useState, useRef } from 'react'
import { api } from '../data/index.js'
import { Avatar, ConfirmButton, FollowButton, LockIcon } from './ui.jsx'
import { preparePhoto, PHOTO_TYPES } from '../lib/photo.js'
import { ChangePassword } from './Auth.jsx'
import { Browse } from './Feed.jsx'
import { ProfileShare } from './Share.jsx'

function useProfile(username, version) {
  const [state, setState] = useState({ loading: true, profile: null })
  useEffect(() => {
    let live = true
    // Refreshing the same person keeps what is on screen; only a different person starts blank.
    setState((s) => ({ loading: true, profile: s.profile?.username === username ? s.profile : null }))
    api.getProfile(username).then((profile) => live && setState({ loading: false, profile })).catch(() => live && setState({ loading: false, profile: null }))
    return () => { live = false }
  }, [username, version])
  return state
}

// What a profile says in place of posts you are not allowed to read.
function cannotRead(profile) {
  const first = profile.displayName.split(' ')[0]
  if (profile.followState === 'requested') return `Request sent. You will see ${first}'s posts once they approve.`
  if (profile.isPrivate) return `This account is private. Ask to follow ${first} to read their posts.`
  return `Follow ${first} to read their posts.`
}

const NotFound = ({ username }) => (
  <div className="page narrow"><p className="empty">There is no one called @{username}. <a href="#home">Back to the feed</a></p></div>
)

const FlameIcon = () => (
  <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path d="M12.500 3c.3 3.200 5 5.300 5 10.700a5.500 5.500 0 0 1-11 0c0-1.900.7-3.400 1.900-4.600.2 1.500.9 2.500 2 2.900C10 9 10.700 5.500 12.500 3z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
)

// `note` is for a link to one post you cannot read: given the person's first
// name, it returns a line shown above the usual explanation.
export function Profile({ username, today, version, note, onProfileSaved, onPostDeleted }) {
  const [bump, setBump] = useState(0)
  const [editing, setEditing] = useState(false)
  const { loading, profile } = useProfile(username, version + bump)
  if (loading && !profile) return <div className="page" aria-busy="true" />
  if (!profile) return <NotFound username={username} />
  const canRead = profile.canRead ?? (profile.isMe || profile.followedByMe)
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
              <h1>{profile.displayName}{profile.isPrivate && <LockIcon />}</h1>
              <p className="muted">@{profile.username}</p>
              {profile.bio && <p className="profile-bio">{profile.bio}</p>}
              <p className="profile-stats">
                {canRead && <span><strong>{profile.postCount}</strong> {profile.postCount === 1 ? 'post' : 'posts'}</span>}
                {canRead && profile.streak > 0 && <span className="streak"><FlameIcon /><strong>{profile.streak}-day</strong>&nbsp;streak</span>}
                <a href={`#u-${profile.username}-followers`}><strong>{profile.followerCount}</strong> {profile.followerCount === 1 ? 'follower' : 'followers'}</a>
                <a href={`#u-${profile.username}-following`}><strong>{profile.followingCount}</strong> following</a>
              </p>
            </div>
            <FollowButton key={profile.id} person={profile} onChange={() => setBump((n) => n + 1)} />
            <ProfileShare key={`share-${profile.username}`} username={profile.username} invite={profile.isMe} />
          </>
        )}
      </header>
      {canRead
        ? <Browse scope="user" username={profile.username} today={today} version={version}
            onPostDeleted={() => { setBump((n) => n + 1); onPostDeleted() }}
            emptyHint={profile.isMe ? 'You have not posted yet.' : `${profile.displayName} has not posted yet.`}
            emptyDayHint={profile.isMe ? 'You did not post that month.' : `${profile.displayName.split(' ')[0]} did not post that month.`} />
        : <>
            {note && <p className="link-note">{note(profile.displayName.split(' ')[0])}</p>}
            <p className="empty">{cannotRead(profile)}</p>
          </>}
    </div>
  )
}

// Edit your own name, handle, bio and who can read you, in place of the
// profile header text. Deleting the account lives at the bottom.
// The daily email summary, on or off. Unlike the rest of the form it saves the
// moment you flip it.
function DailyEmailSwitch() {
  const [on, setOn] = useState(null)
  useEffect(() => { let live = true; api.getDailyEmail().then((v) => live && setOn(v)).catch(() => live && setOn(true)); return () => { live = false } }, [])
  const flip = async () => {
    const next = !on
    setOn(next)
    try { await api.setDailyEmail(next) } catch { setOn(!next) }
  }
  return (
    <div className="switch-row">
      <span>
        <strong id="profile-daily-email">Daily email</strong>
        <small id="profile-daily-email-help">A morning summary of likes and comments on your posts, and new posts from people you follow. Only sent when there is something new.</small>
      </span>
      <button type="button" className="switch" role="switch" aria-checked={!!on} disabled={on === null} aria-labelledby="profile-daily-email" aria-describedby="profile-daily-email-help" onClick={flip} />
    </div>
  )
}

function ProfileForm({ profile, onCancel, onSaved }) {
  const [displayName, setDisplayName] = useState(profile.displayName)
  const [username, setUsername] = useState(profile.username)
  const [bio, setBio] = useState(profile.bio)
  const [isPrivate, setIsPrivate] = useState(profile.isPrivate)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  // The profile picture: undefined = leave as it is, null = remove, or a newly chosen (already shrunk) one.
  const [avatar, setAvatar] = useState(undefined)
  const [avatarBusy, setAvatarBusy] = useState(false)
  const picker = useRef(null)
  const preview = avatar === undefined ? profile.avatarUrl : avatar ? avatar.preview : null
  const chooseAvatar = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setAvatarBusy(true); setError(null)
    try {
      const ready = await preparePhoto(file, 'avatar')
      setAvatar((old) => { if (old?.preview) URL.revokeObjectURL(old.preview); return { ...ready, preview: URL.createObjectURL(ready.blob) } })
    } catch (err) { setError(err.message) } finally { setAvatarBusy(false) }
  }

  const save = async (e) => {
    e.preventDefault()
    setBusy(true); setError(null)
    try { onSaved(await api.updateProfile({ displayName, username, bio, isPrivate, avatar })) } catch (err) { setError(err.message); setBusy(false) }
  }

  return (
    <form className="profile-form" onSubmit={save}>
      <div className="avatar-row">
        <Avatar user={{ displayName: displayName || profile.displayName, avatarUrl: preview }} size={64} />
        <input ref={picker} type="file" accept={PHOTO_TYPES} hidden onChange={chooseAvatar} />
        <button type="button" className="btn btn-quiet" disabled={avatarBusy} onClick={() => picker.current?.click()}>{avatarBusy ? 'Preparing' : preview ? 'Change picture' : 'Add a picture'}</button>
        {preview && <button type="button" className="delete-btn" onClick={() => setAvatar(null)}>Remove</button>}
      </div>
      <label htmlFor="profile-name">Name</label>
      <input id="profile-name" value={displayName} onChange={(e) => setDisplayName(e.target.value)} maxLength={60} required autoFocus />
      <label htmlFor="profile-handle">Handle</label>
      <div className="handle-field">
        <span aria-hidden="true">@</span>
        <input id="profile-handle" value={username} onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9]/g, ''))} maxLength={20} required autoComplete="off" />
      </div>
      <label htmlFor="profile-bio">Bio <small>{bio.length} / 200</small></label>
      <textarea id="profile-bio" value={bio} onChange={(e) => setBio(e.target.value)} maxLength={200} rows={3} />
      <div className="switch-row">
        <span>
          <strong id="profile-private">Private account</strong>
          <small id="profile-private-help">Only people you approve can follow you and read your posts.</small>
        </span>
        <button type="button" className="switch" role="switch" aria-checked={isPrivate} aria-labelledby="profile-private" aria-describedby="profile-private-help"
          onClick={() => setIsPrivate((on) => !on)} />
      </div>
      <DailyEmailSwitch />
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="profile-actions">
        <button className="btn btn-primary" disabled={busy || !displayName.trim() || username.length < 2}>{busy ? 'Saving' : 'Save'}</button>
        <button type="button" className="btn btn-quiet" onClick={onCancel}>Cancel</button>
      </div>
      <ChangePassword />
      <DeleteAccount username={profile.username} />
    </form>
  )
}

// Quiet until opened. The red button only works once you have typed your handle.
function DeleteAccount({ username }) {
  const [open, setOpen] = useState(false)
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const matches = typed.trim().replace(/^@/, '').toLowerCase() === username

  const run = async () => {
    setBusy(true); setError(null)
    try { await api.deleteAccount(); location.hash = 'home' } catch (err) { setError(`Could not delete your account. ${err.message}`); setBusy(false) }
  }

  if (!open) return <button type="button" className="delete-btn delete-account-open" onClick={() => setOpen(true)}>Delete account</button>
  return (
    <div className="delete-account">
      <strong>Delete account</strong>
      <p>This deletes your profile, posts, comments and followers for good.</p>
      <label htmlFor="delete-handle">Type your handle, {username}, to confirm</label>
      <input id="delete-handle" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" autoCapitalize="none" spellCheck={false} autoFocus
        // Enter here must not save the profile form around it.
        onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault() }} />
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="profile-actions">
        <button type="button" className="btn btn-danger" disabled={!matches || busy} onClick={run}>{busy ? 'Deleting' : 'Delete my account'}</button>
        <button type="button" className="btn btn-quiet" onClick={() => { setOpen(false); setTyped(''); setError(null) }}>Keep my account</button>
      </div>
    </div>
  )
}

// Followers, following and (on your own page) the people asking to follow you.
export function People({ username, kind, version = 0 }) {
  const { loading, profile } = useProfile(username, 0)
  const [people, setPeople] = useState(null)
  const [requests, setRequests] = useState(null)
  const [gained, setGained] = useState(0) // followers approved or removed since the profile loaded
  const mine = !!profile?.isMe
  // Only you have a requests list; on anyone else that address shows their followers.
  const shown = kind === 'requests' && profile && !mine ? 'followers' : kind

  useEffect(() => { setGained(0) }, [username])
  useEffect(() => {
    let live = true
    setPeople(null)
    if (shown !== 'requests') api.listPeople(username, shown).then((list) => live && setPeople(list)).catch(() => live && setPeople([]))
    return () => { live = false }
  }, [username, shown, version])
  useEffect(() => {
    if (!mine) { setRequests(null); return }
    let live = true
    api.listRequests().then((list) => live && setRequests(list)).catch(() => live && setRequests([]))
    return () => { live = false }
  }, [mine, username, version])

  const answer = async (person, accept) => {
    try {
      await api.answerRequest(person.id, accept)
      setRequests((list) => list.filter((p) => p.id !== person.id))
      if (accept) setGained((n) => n + 1)
    } catch { /* the row stays, so they can try again */ }
  }
  const remove = async (person) => {
    try {
      await api.removeFollower(person.id)
      setPeople((list) => list.filter((p) => p.id !== person.id))
      setGained((n) => n - 1)
    } catch { /* the row stays, so they can try again */ }
  }

  if (!loading && !profile) return <NotFound username={username} />
  const list = shown === 'requests' ? requests : people
  const showRequests = mine && (profile.isPrivate || requests?.length > 0 || shown === 'requests')
  const tab = (key, label) => <a role="tab" aria-selected={shown === key} className={shown === key ? 'is-on' : ''} href={`#u-${username}-${key}`}>{label}</a>
  return (
    <div className="page narrow">
      <p><a href={`#u-${username}`}>← {profile ? profile.displayName : `@${username}`}</a></p>
      <div className="tabs" role="tablist">
        {tab('followers', `Followers${profile ? ` ${profile.followerCount + gained}` : ''}`)}
        {tab('following', `Following${profile ? ` ${profile.followingCount}` : ''}`)}
        {showRequests && tab('requests', `Requests${requests ? ` ${requests.length}` : ''}`)}
      </div>
      {list && !list.length && <p className="empty">{shown === 'followers' ? 'No followers yet.' : shown === 'following' ? 'Not following anyone yet.' : 'No one is waiting for an answer.'}</p>}
      <ul className="people people-page">
        {list?.map((p) => (
          <li key={p.id}>
            <a className="byline" href={`#u-${p.username}`}>
              <span>
                <strong>{p.displayName}{p.isPrivate && <LockIcon />}</strong>
                <small>@{p.username}</small>
                {p.bio && <small className="people-bio">{p.bio}</small>}
              </span>
            </a>
            <div className="people-actions">
              {shown === 'requests' ? (
                <>
                  <button className="btn btn-primary" onClick={() => answer(p, true)}>Approve</button>
                  <button className="btn btn-quiet" onClick={() => answer(p, false)}>Decline</button>
                </>
              ) : (
                <>
                  <FollowButton person={p} />
                  {mine && shown === 'followers' && <ConfirmButton className="delete-btn" label="Remove" confirmLabel="Remove follower?" onConfirm={() => remove(p)} />}
                </>
              )}
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}
