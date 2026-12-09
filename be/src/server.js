// Entry point untuk menjalankan backend di lokal atau di Azure App Service (npm start).
// Azure App Service mengisi PORT sendiri; di lokal default 3000.
const app = require('./app')
const { today } = require('./utils/date')
const { settings } = require('./data/warungStore')

const PORT = process.env.PORT || 3000

app.listen(PORT, () => {
  console.log(`Backend Warung Kita berjalan di http://localhost:${PORT}`)
  console.log(`Mode demo: in-memory dari seed (kembali ke awal saat restart). Hari ini (WIB) = ${today()}`)
  console.log(`Warung pribadi: file JSON di ${settings().dataDir}`)
})
