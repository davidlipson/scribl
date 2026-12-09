import { createRoot } from 'react-dom/client'
import { MotionConfig } from 'motion/react'
import App from './App.jsx'
import { applyMode, savedMode } from './components/ModeSwitch.jsx'
import './styles.css'
import './styles/social.css'
import './styles/share.css'

applyMode(savedMode()) // before first paint, so there is no flash of the wrong colours

createRoot(document.getElementById('root')).render(
  <MotionConfig reducedMotion="user">
    <App />
  </MotionConfig>,
)
