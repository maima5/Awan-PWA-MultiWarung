import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'icons/apple-touch-icon.png'],
      manifest: {
        name: 'Warung Kita',
        short_name: 'Warung Kita',
        description: 'Dashboard stok dan kasbon warung',
        lang: 'id',
        theme_color: '#ea580c', // = --orange-600 (manifest tidak bisa membaca CSS variable)
        background_color: '#f5f5f4', // = --stone-100
        display: 'standalone',
        start_url: '/',
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
        ]
      },
      workbox: {
        runtimeCaching: [
          {
            // Data API: coba jaringan dulu, jatuh ke cache saat offline.
            // Cache hanya dibedakan per URL (bukan header token/mode), jadi cache ini dihapus
            // setiap ganti warung / keluar / hapus warung (API_CACHE di src/services/workspace.js).
            urlPattern: ({ url }) => url.pathname.startsWith('/api/'),
            handler: 'NetworkFirst',
            options: {
              cacheName: 'api-cache',
              networkTimeoutSeconds: 5,
              expiration: { maxEntries: 50, maxAgeSeconds: 60 * 60 * 24 }
            }
          }
        ]
      }
    })
  ]
})
