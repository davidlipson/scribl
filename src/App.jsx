import { useEffect, useRef, useState } from 'react'
import { api } from './data/index.js'
import { usePhone, useRoute, captureInvite, invitedBy, clearInvite } from './lib/util.js'
import { Auth, NewPassword, Unsubscribe } from './components/Auth.jsx'
import { AccountMenu } from './components/AccountMenu.jsx'
import { ModeSwitch, useColorMode } from './components/ModeSwitch.jsx'
import { Browse, LinkedPost } from './components/Feed.jsx'
import { ComposeDock } from './components/Composer.jsx'
import { People, Profile } from './components/Profile.jsx'
import { Notifications } from './components/Notifications.jsx'
import { Onboarding } from './components/Onboarding.jsx'
import { Photos, SubmitPhotoDialog } from './components/Photos.jsx'
import { savedFeed } from './components/Today.jsx'
import { PhotoFeed } from './components/PhotoFeed.jsx'

export default function App() {
  const route = useRoute()
  const [user, setUser] = useState(undefined) // undefined = still checking
  const phone = usePhone()
  const [mode, chooseMode] = useColorMode(user)
  const [today, setToday] = useState(null) // { day, hasPosted }
  const [version, setVersion] = useState(0) // bump to refetch lists
  const [toast, setToast] = useState(null)

  useEffect(() => {
    api.getUser().then(setUser).catch(() => setUser(null))
    return api.onAuthChange(setUser)
  }, [])
  // Arrived from the link in a password reset email: ask for the new password first.
  const [recovering, setRecovering] = useState(false)
  useEffect(() => api.onPasswordRecovery(() => setRecovering(true)), [])

  const userId = user?.id

  // Invite links (#invite-<handle>). A brand-new account that came in through
  // one follows the person who invited them as soon as its first run is done
  // (or asks to, if they are private). Someone who already had an account is
  // simply shown that person's profile.
  const firstRun = useRef(null) // id of the account seen going through its first run in this visit
  if (user && !user.onboarded) firstRun.current = user.id
  const ready = !!user && user.onboarded
  const readyNow = useRef(false); readyNow.current = ready
  useEffect(() => {
    // Someone already signed in who opens an invite link is not being invited: nothing to remember.
    const capture = () => { if (!readyNow.current) captureInvite() }
    capture()
    window.addEventListener('hashchange', capture)
    return () => window.removeEventListener('hashchange', capture)
  }, [])
  useEffect(() => {
    const handle = invitedBy()
    if (!ready || !handle) return
    clearInvite()
    if (firstRun.current !== user.id || handle === user.username) return
    api.getProfile(handle).then(async (p) => {
      if (!p || p.followState !== 'none') return
      const state = await api.setFollow(p.id, true)
      setToast(state === 'requested' ? `Asked to follow ${p.displayName}` : `You now follow ${p.displayName}`)
      setVersion((v) => v + 1)
      location.hash = `#u-${handle}`
    }).catch(() => {})
  }, [ready])
  // "Today" follows the time zone the person is in, so tell the server the
  // browser's zone once per sign-in, before the first read of today.
  const zone = useRef({ id: null, sent: null })
  useEffect(() => {
    if (!userId) return
    if (zone.current.id !== userId) {
      zone.current = { id: userId, sent: Promise.resolve().then(() => api.setTimezone(Intl.DateTimeFormat().resolvedOptions().timeZone)).catch(() => {}) }
    }
    zone.current.sent.then(() => api.today()).then(setToday).catch(() => {})
  }, [userId, version])

  // A link to one post (#post-<handle>-<id>): undefined while looking it up,
  // null when it is gone or I am not allowed to read it.
  const linkedId = route.name === 'post' ? route.postId : null
  const [linked, setLinked] = useState(undefined)
  useEffect(() => {
    setLinked(undefined)
    if (!linkedId || !userId) return
    let live = true
    api.getPost(linkedId).then((p) => live && setLinked(p)).catch(() => live && setLinked(null))
    return () => { live = false }
  }, [linkedId, userId])

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 3200)
    return () => clearTimeout(t)
  }, [toast])

  // Deleting today's post frees today up again, so re-read today's status.
  const postDeleted = () => { setToast('Post deleted'); api.today().then(setToday).catch(() => {}) }

  // The Unsubscribe link in a daily email, signed in or not.
  if (route.name === 'unsubscribe') return <Unsubscribe token={route.token} />
  if (user === undefined) return <div className="boot" aria-busy="true" />
  if (recovering && user) return <NewPassword onDone={() => setRecovering(false)} />
  if (!user) return <Auth />
  if (!user.onboarded) return <Onboarding key={user.id} user={user} onDone={setUser} />

  return (
    <>
      <header className="topbar">
        <a className="wordmark" href="#home" aria-label="scribl home">scribl</a>
        <div id="topbar-slot" className="topbar-slot" />
        <nav>
          <Notifications key={user.id} user={user} onChange={() => setVersion((v) => v + 1)} />
          {/* On a phone the colour modes move into the avatar menu to save room. */}
          {!phone && <ModeSwitch mode={mode} onChoose={chooseMode} />}
          <AccountMenu user={user} mode={phone ? mode : null} onChooseMode={chooseMode}
            onInvited={(copied, link) => setToast(copied ? 'Invite link copied' : `Your invite link: ${link}`)} />
        </nav>
      </header>

      <main>
        {/* A linked post opens over the feed, and closing it leaves the feed in place. */}
        {(route.name === 'home' || (route.name === 'post' && linked)) && <Home today={today} version={version} onPostDeleted={postDeleted} />}
        {route.name === 'post' && linked && today && (
          <LinkedPost key={linked.id} post={linked} today={today.day}
            onChanged={() => setVersion((v) => v + 1)} onDeleted={() => { setVersion((v) => v + 1); postDeleted() }} />
        )}
        {route.name === 'post' && linked === null && today && (
          <Profile username={route.username} today={today.day} version={version} onPostDeleted={postDeleted}
            note={(name) => `Follow ${name} to read this post.`} />
        )}
        {route.name === 'profile' && today && (
          <Profile username={route.username} today={today.day} version={version} onPostDeleted={postDeleted}
            onProfileSaved={(saved) => {
              setUser((u) => ({ ...u, ...saved, colorMode: undefined })) // the mode switch already holds the current mode
              setVersion((v) => v + 1) // names on cards and comments
              setToast('Saved')
              if (saved.username !== route.username) location.hash = `u-${saved.username}`
            }} />
        )}
        <SubmitPhotoDialog onToast={setToast} />
        {route.name === 'photos' && <Photos user={user} today={today?.day} onToast={(t) => { setToast(t); setVersion((v) => v + 1) }} />}
        {route.name === 'people' && <People username={route.username} kind={route.kind} version={version} />}
      </main>

      <ComposeDock today={today} onPublished={() => { setVersion((v) => v + 1); setToast('Published') }} />
      {toast && <div className="toast" role="status">{toast}</div>}
    </>
  )
}

// The day's photo fills the window, with its posts one at a time in the middle (PhotoFeed).
function Home({ today, version, onPostDeleted }) {
  const [feed, setFeed] = useState(savedFeed)
  // The photo fills the window here, so the top bar goes clear and its words white.
  useEffect(() => { document.documentElement.classList.add('on-photo'); return () => document.documentElement.classList.remove('on-photo') }, [])
  return (
    <div className="page home">
      <h1 className="sr-only">Today's photo and your feed</h1>
      {today && (
        <Browse scope={feed} onFeed={setFeed} todayInfo={today} view={PhotoFeed} today={today.day} version={version} onPostDeleted={onPostDeleted}
          emptyHint={feed === 'everyone' ? 'Nothing here yet. Be the first to write today.' : 'Nothing here yet. Posts from people you follow show up here. Everyone has more.'} />
      )}
    </div>
  )
}
