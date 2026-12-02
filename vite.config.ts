import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

const BUILD_VERSION = Date.now().toString(36)

function emitVersionJson(): Plugin {
  return {
    name: 'sonic-emit-version',
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'version.json',
        source: JSON.stringify({ version: BUILD_VERSION }),
      })
    },
  }
}

export default defineConfig({
  plugins: [react(), emitVersionJson()],
  define: {
    __APP_VERSION__: JSON.stringify(BUILD_VERSION),
  },
})
