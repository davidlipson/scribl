import { useEffect, useState } from 'react'
import { api } from './data/index.js'
import { useRoute } from './lib/util.js'
import { Auth } from './components/Auth.jsx'
import { AccountMenu } from './components/AccountMenu.jsx'
import { ModeSwitch } from './components/ModeSwitch.jsx'
import { Browse } from './components/Feed.jsx'
import { ComposeDock } from './components/Composer.jsx'
import { People, Profile } from './components/Profile.jsx'

export default function App() {
  const route = useRoute()
  const [user, setUser] = useState(undefined) // undefined = still checking
  const [today, setToday] = useState(null) // { day, hasPosted }
  const [version, setVersion] = useState(0) // bump to refetch lists
  const [toast, setToast] = useState(null)

  useEffect(() => {
    api.getUser().then(setUser).catch(() => setUser(null))
    return api.onAuthChange(setUser)
  }, [])

  const userId = user?.id
  useEffect(() => {
    if (userId) api.today().then(setToday).catch(() => {})
  }, [userId, version])

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 3200)
    return () => clearTimeout(t)
  }, [toast])

  // Deleting today's post frees today up again, so re-read today's status.
  const postDeleted = () => { setToast('Post deleted'); api.today().then(setToday).catch(() => {}) }

  if (user === undefined) return <div className="boot" aria-busy="true" />
  if (!user) return <Auth />

  return (
    <>
      <header className="topbar">
        <a className="wordmark" href="#home" aria-label="up2 home">up2</a>
        <div id="topbar-slot" className="topbar-slot" />
        <nav>
          <ModeSwitch user={user} />
          <AccountMenu user={user} />
        </nav>
      </header>

      <main>
        {route.name === 'home' && <Home today={today} version={version} onPostDeleted={postDeleted} />}
        {route.name === 'profile' && today && (
          <Profile username={route.username} today={today.day} version={version} onPostDeleted={postDeleted}
            onProfileSaved={(saved) => {
              setUser((u) => ({ ...u, ...saved, colorMode: undefined })) // the mode switch already holds the current mode
              setVersion((v) => v + 1) // names on cards and comments
              setToast('Saved')
              if (saved.username !== route.username) location.hash = `u-${saved.username}`
            }} />
        )}
        {route.name === 'people' && <People username={route.username} kind={route.kind} />}
      </main>

      <ComposeDock today={today} onPublished={() => { setVersion((v) => v + 1); setToast('Published') }} />
      {toast && <div className="toast" role="status">{toast}</div>}
    </>
  )
}

// The feed. Writing lives in the pencil button in the corner.
function Home({ today, version, onPostDeleted }) {
  return (
    <div className="page home">
      <h1 className="sr-only">Your feed</h1>
      {today && (
        <Browse scope="following" today={today.day} version={version} onPostDeleted={onPostDeleted}
          emptyHint="Nothing here yet. Posts from people you follow show up here." />
      )}
    </div>
  )
}
