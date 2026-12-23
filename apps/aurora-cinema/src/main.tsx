// Fill-ins for older Android System WebViews (Chrome 80+); without them the app stopped on a blank screen.
import '../../../compat.js'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { LibraryProvider } from './lib/library.tsx'

// The website can open offline, for downloaded films. The Android app carries its own files.
if (import.meta.env.PROD && 'serviceWorker' in navigator && location.hostname !== 'appassets.androidplatform.net') {
  addEventListener('load', () => { navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {}) })
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <LibraryProvider>
      <App />
    </LibraryProvider>
  </StrictMode>,
)
