// Express app (tanpa app.listen) supaya bisa dipakai di server lokal / Azure App Service (server.js)
// maupun di test (test/api.test.js).
require('dotenv').config({ quiet: true })
const express = require('express')
const cors = require('cors')

const apiRoutes = require('./routes')
const errorHandler = require('./middleware/errorHandler')
const { fail } = require('./utils/response')

const app = express()

const allowedOrigins = (process.env.CORS_ORIGIN || 'http://localhost:5173,http://localhost:4173')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean)

// Di Azure App Service request lewat proxy: ambil IP klien dari X-Forwarded-For (untuk rate limit)
if (process.env.WEBSITE_SITE_NAME || process.env.TRUST_PROXY === 'true') app.set('trust proxy', 1)

// Authorization (token warung pribadi) dan X-Warung-Mode (demo) dikirim frontend di setiap request
app.use(
  cors({
    origin: allowedOrigins,
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Warung-Mode']
  })
)
app.use(express.json())

// Data API selalu terbaru: larang browser/proxy menyimpan response di cache
app.use('/api', (req, res, next) => {
  res.set('Cache-Control', 'no-store')
  next()
})
app.use('/api', apiRoutes)

// Halaman root: info singkat (Health check Azure App Service bisa diarahkan ke /api/health)
app.get('/', (req, res) => {
  res.json({
    success: true,
    data: { name: 'Warung Kita API', status: 'ok', health: '/api/health' },
    meta: null
  })
})

app.use((req, res) => fail(res, 404, 'Endpoint tidak ditemukan'))
app.use(errorHandler)

module.exports = app
