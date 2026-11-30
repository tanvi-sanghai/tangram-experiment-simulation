import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { coachPlugin } from './server/coachPlugin'

export default defineConfig(({ mode }) => {
  // Server-only settings (no VITE_ prefix, so never exposed to the page): the AI coach's
  // key in .env.local, OPENAI_API_KEY (optionally OPENAI_MODEL) or ANTHROPIC_API_KEY.
  const env = loadEnv(mode, process.cwd(), '')
  return {
    plugins: [
      react(),
      coachPlugin({ anthropicKey: env.ANTHROPIC_API_KEY, openaiKey: env.OPENAI_API_KEY, openaiModel: env.OPENAI_MODEL }),
    ],
    // Relative asset paths, so the build works at any address or sub-folder.
    base: './',
  }
})
