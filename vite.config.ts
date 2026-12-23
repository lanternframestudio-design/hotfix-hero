import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  // GitHub Pages serves the site from https://<owner>.github.io/hotfix-hero/
  base: '/hotfix-hero/',
  plugins: [react(), tailwindcss()],
})
