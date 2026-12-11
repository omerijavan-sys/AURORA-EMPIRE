import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Older Android WebViews (Chrome 80) fail on newer syntax such as `||=` and show a blank screen.
  build: { target: ['chrome80', 'safari14', 'firefox78', 'edge88'] },
})
