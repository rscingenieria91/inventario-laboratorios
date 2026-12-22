import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// BASE_PATH permite publicar en una subcarpeta (GitHub Pages: /inventario-laboratorios/).
const base = process.env.BASE_PATH ?? '/'

export default defineConfig({
  base,
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icono-180.png'],
      manifest: {
        name: 'Inventario de Laboratorios',
        short_name: 'Inventario',
        description: 'Verificación de bienes por código de barras',
        lang: 'es',
        display: 'standalone',
        orientation: 'portrait',
        theme_color: '#0b4f4a',
        background_color: '#eef1f0',
        icons: [
          { src: 'icono-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icono-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icono-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      // El lector de códigos (.wasm) y Excel también deben funcionar sin internet.
      workbox: {
        globPatterns: ['**/*.{js,css,html,png,wasm}'],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
      },
    }),
  ],
})
