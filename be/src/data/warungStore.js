// Penyimpanan per WORKSPACE. Tidak ada database: hanya objek JavaScript + file .json (modul fs).
//
// Workspace = { id, mode, profile, db }
//   db = { categories, products, suppliers, customers, stock_entries, stock_outs, debts }
//
// Dua jenis workspace:
//   - DEMO     : satu untuk semua orang, diisi dari seed.js, hanya di memori,
//                kembali ke seed saat server restart. TIDAK PERNAH ditulis ke disk.
//   - PERSONAL : warung pribadi, mulai kosong, disimpan permanen di
//                ${DATA_DIR}/warungs/<warungId>.json. Hanya bisa dibuka dengan token miliknya.
//
// Index token: ${DATA_DIR}/tokens.json = { sha256(token): warungId }. Token mentah TIDAK disimpan.
//
// Semua fungsi di sini SINKRON (readFileSync / writeFileSync), supaya handler Express tetap
// sinkron dan satu request selesai penuh sebelum request lain diproses.
const fs = require('fs')
const path = require('path')
const crypto = require('crypto')
const buildSeed = require('./seed')
const { HttpError } = require('../utils/httpError')

const TABLES = ['categories', 'products', 'suppliers', 'customers', 'stock_entries', 'stock_outs', 'debts']
const FILE_VERSION = 1

const intEnv = (name, fallback) => {
  const n = Number.parseInt(process.env[name], 10)
  return Number.isInteger(n) && n > 0 ? n : fallback
}

// Dibaca setiap kali dipakai (bukan saat require) supaya test bisa mengatur env lebih dulu.
// DATA_DIR relatif dihitung dari folder be/, absolut dipakai apa adanya (mis. /home/data di Azure).
function settings() {
  return {
    dataDir: path.resolve(__dirname, '..', '..', process.env.DATA_DIR || 'data'),
    maxWarungs: intEnv('MAX_WARUNGS', 200),
    maxBytes: intEnv('MAX_WARUNG_BYTES', 2 * 1024 * 1024) // 2 MB per warung
  }
}

const warungsDir = () => path.join(settings().dataDir, 'warungs')
const warungFile = (id) => path.join(warungsDir(), `${id}.json`)
const tokensFile = () => path.join(settings().dataDir, 'tokens.json')

const storageError = (message, code) => new HttpError(500, message, null, code)

// ---------- Helper file ----------

// null jika file belum ada. File rusak -> log + 500, file TIDAK disentuh.
function readJson(file) {
  let text
  try {
    text = fs.readFileSync(file, 'utf8')
  } catch (err) {
    if (err.code === 'ENOENT') return null
    console.error(`[warungStore] Gagal membaca ${file}:`, err)
    throw storageError('Data warung tidak bisa dibaca dari server', 'STORAGE_ERROR')
  }
  try {
    return JSON.parse(text)
  } catch (err) {
    console.error(`[warungStore] File rusak (JSON tidak valid): ${file}:`, err.message)
    throw storageError('File data warung rusak. Hubungi pengelola server', 'STORAGE_CORRUPT')
  }
}

// Atomic write: tulis ke file sementara lalu rename. Jika proses mati di tengah jalan,
// file lama tetap utuh (rename di satu folder bersifat atomik).
function writeJsonAtomic(file, value) {
  const text = typeof value === 'string' ? value : JSON.stringify(value)
  const tmp = `${file}.${process.pid}.tmp`
  fs.mkdirSync(path.dirname(file), { recursive: true })
  try {
    fs.writeFileSync(tmp, text)
    fs.renameSync(tmp, file)
  } catch (err) {
    try { fs.rmSync(tmp, { force: true }) } catch { /* abaikan */ }
    console.error(`[warungStore] Gagal menulis ${file}:`, err)
    throw storageError('Data belum bisa disimpan di server. Coba lagi', 'STORAGE_ERROR')
  }
}

// ---------- Workspace demo ----------

const DEMO_PROFILE = Object.freeze({
  owner_name: 'Bu Santi',
  warung_name: 'Warung Bu Santi',
  phone: null,
  address: null,
  created_at: null,
  updated_at: null
})

const demo = { id: 'demo', mode: 'demo', profile: { ...DEMO_PROFILE }, db: {} }

// Kembalikan demo ke seed. Objek demo.db yang SAMA diisi ulang (test memegang referensinya).
function resetDemo() {
  for (const key of Object.keys(demo.db)) delete demo.db[key]
  Object.assign(demo.db, buildSeed())
}
resetDemo()

const getDemo = () => demo

// ---------- Index token ----------

let tokenIndex = null // { hash: warungId }, dimuat saat pertama dipakai

const hashToken = (token) => crypto.createHash('sha256').update(String(token)).digest('hex')

function loadIndex() {
  if (tokenIndex) return tokenIndex
  const data = readJson(tokensFile())
  if (data !== null && (typeof data !== 'object' || Array.isArray(data))) {
    console.error('[warungStore] tokens.json tidak berbentuk objek')
    throw storageError('File index warung rusak. Hubungi pengelola server', 'STORAGE_CORRUPT')
  }
  tokenIndex = data || {}
  return tokenIndex
}

function saveIndex(next) {
  writeJsonAtomic(tokensFile(), next)
  tokenIndex = next
}

const countWarungs = () => new Set(Object.values(loadIndex())).size

// ---------- Workspace pribadi ----------

const cache = new Map() // warungId -> workspace (sudah dimuat dari disk)

const emptyDb = () => Object.fromEntries(TABLES.map((t) => [t, []]))

// File -> workspace. Struktur salah dianggap rusak (tidak ditimpa).
function fromFile(id, data) {
  const ok =
    data && typeof data === 'object' && data.profile && typeof data.profile === 'object' &&
    data.db && typeof data.db === 'object' && TABLES.every((t) => Array.isArray(data.db[t]))
  if (!ok) {
    console.error(`[warungStore] Struktur file warung ${id} tidak valid`)
    throw storageError('File data warung rusak. Hubungi pengelola server', 'STORAGE_CORRUPT')
  }
  const db = {}
  for (const t of TABLES) db[t] = data.db[t]
  return { id, mode: 'personal', profile: data.profile, db }
}

const toFile = (ws) => ({ version: FILE_VERSION, profile: ws.profile, db: ws.db })

// Muat warung dari cache atau disk. null jika filenya tidak ada.
function loadWarung(id) {
  if (cache.has(id)) return cache.get(id)
  const data = readJson(warungFile(id))
  if (data === null) return null
  const ws = fromFile(id, data)
  cache.set(id, ws)
  return ws
}

// Token -> workspace pribadi, atau null jika token tidak dikenal.
function findByToken(token) {
  if (typeof token !== 'string' || !token) return null
  const id = loadIndex()[hashToken(token)]
  return id ? loadWarung(id) : null
}

// Tulis seluruh workspace ke disk. Ukuran dibatasi; jika terlalu besar -> 413.
function saveWarung(ws) {
  if (ws.mode !== 'personal' || ws.deleted) return // demo tidak pernah ditulis; warung terhapus tidak dibuat ulang
  const text = JSON.stringify(toFile(ws))
  if (Buffer.byteLength(text) > settings().maxBytes) {
    throw new HttpError(413, 'Data warung sudah melebihi batas ukuran penyimpanan. Hapus sebagian data lama', null, 'WARUNG_TOO_LARGE')
  }
  writeJsonAtomic(warungFile(ws.id), text)
}

// Buat warung baru (KOSONG, tanpa kategori bawaan). Mengembalikan { workspace, token }.
// Token mentah hanya dikembalikan di sini; yang disimpan hanya hash-nya.
function createWarung(profileData) {
  const index = loadIndex()
  if (countWarungs() >= settings().maxWarungs) {
    throw new HttpError(503, 'Kuota warung di server ini sudah penuh. Coba mode demo dulu', null, 'WARUNG_LIMIT')
  }

  let id
  do id = `w_${crypto.randomBytes(9).toString('base64url')}`
  while (fs.existsSync(warungFile(id)))
  const token = crypto.randomBytes(32).toString('base64url')

  const now = new Date().toISOString()
  const ws = { id, mode: 'personal', profile: { ...profileData, created_at: now, updated_at: now }, db: emptyDb() }

  saveWarung(ws)
  try {
    saveIndex({ ...index, [hashToken(token)]: id })
  } catch (err) {
    fs.rmSync(warungFile(id), { force: true }) // index gagal -> jangan tinggalkan file yatim
    throw err
  }
  cache.set(id, ws)
  return { workspace: ws, token }
}

// Hapus warung beserta filenya. Index ditulis dulu supaya token langsung tidak berlaku.
function deleteWarung(ws) {
  const index = loadIndex()
  const next = Object.fromEntries(Object.entries(index).filter(([, id]) => id !== ws.id))
  saveIndex(next)
  ws.deleted = true
  cache.delete(ws.id)
  fs.rmSync(warungFile(ws.id), { force: true })
}

// Buang dari cache supaya request berikutnya membaca ulang dari disk
// (dipakai jika penyimpanan gagal: memori kembali sama dengan isi file terakhir).
const evict = (id) => cache.delete(id)

// Lupakan semua yang sudah dimuat (simulasi server restart di test).
function clearCache() {
  cache.clear()
  tokenIndex = null
}

module.exports = {
  TABLES,
  settings,
  hashToken,
  getDemo,
  resetDemo,
  findByToken,
  loadWarung,
  saveWarung,
  createWarung,
  deleteWarung,
  countWarungs,
  evict,
  clearCache,
  warungFile,
  tokensFile
}
