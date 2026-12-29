import { cpSync } from 'node:fs'
import { relative } from 'node:path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), {
    name: 'ship-current-artwork',
    apply: 'build',
    writeBundle({dir}) {
      // Keep the original PNGs available for editing without shipping two artwork sets.
      cpSync('public', dir ?? 'dist', {recursive:true, filter(source) {
        const key=relative('public', source).replaceAll('\\','/')
        return !/^(poses\/|ranks\/|(?:arena-portal|hunter|hunter-female)\.png$)/.test(key)
      }})
    },
  }],
  build: {
    outDir: 'dist',
    copyPublicDir: false,
    chunkSizeWarningLimit: 1000,
  },
})
