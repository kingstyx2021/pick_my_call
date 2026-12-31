import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import { tokenApi } from './dev/token-api.ts'

export default defineConfig(({ mode }) => ({
  // The empty prefix reads every name in .env, but only here on the server side.
  // Vite never puts a name without VITE_ in front into the browser's code.
  plugins: [react(), tailwindcss(), tokenApi(loadEnv(mode, process.cwd(), ''))],
  // Agora's library is one big file. It only loads when a call is about to start.
  build: { chunkSizeWarningLimit: 1700 },
}))
