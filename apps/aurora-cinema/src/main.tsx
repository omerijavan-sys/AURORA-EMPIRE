// Fill-ins for older Android System WebViews (Chrome 80+); without them the app stopped on a blank screen.
import '../../../compat.js'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { LibraryProvider } from './lib/library.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <LibraryProvider>
      <App />
    </LibraryProvider>
  </StrictMode>,
)
