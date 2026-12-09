// Profil warung & identitas per browser.
//   POST   /api/profile          buat warung pribadi (kosong) -> { profile, token }. Token HANYA dikirim di sini.
//   POST   /api/profile/recover  { token } -> profil, untuk membuka warung di browser/HP lain
//   GET    /api/profile          profil warung aktif (demo atau pribadi)
//   PUT    /api/profile          edit profil (warung pribadi saja)
//   DELETE /api/profile          hapus warung pribadi beserta filenya
const store = require('../data/warungStore')
const { ok, created } = require('../utils/response')
const { HttpError, badRequest } = require('../utils/httpError')
const { isBlank, requireText, requirePhone, getBody } = require('../utils/validate')

// ---------- Rate limit sederhana (in-memory) untuk membuat warung ----------
const HOUR = 60 * 60 * 1000
const createdAt = new Map() // ip -> [waktu pembuatan warung dalam 1 jam terakhir]

const createLimit = () => {
  const n = Number.parseInt(process.env.PROFILE_CREATE_LIMIT, 10)
  return Number.isInteger(n) && n > 0 ? n : 5
}

// Azure meneruskan IP klien sebagai "1.2.3.4:5678" -> buang port-nya
const clientIp = (req) => String(req.ip || 'unknown').replace(/^(\d+\.\d+\.\d+\.\d+):\d+$/, '$1')

function recentCreates(ip, now = Date.now()) {
  const list = (createdAt.get(ip) || []).filter((t) => now - t < HOUR)
  if (list.length) createdAt.set(ip, list)
  else createdAt.delete(ip)
  return list
}

function checkRateLimit(ip) {
  if (recentCreates(ip).length >= createLimit()) {
    throw new HttpError(429, 'Terlalu banyak warung dibuat dari jaringan ini. Coba lagi dalam 1 jam', null, 'RATE_LIMITED')
  }
}

const resetRateLimit = () => createdAt.clear() // untuk test

// ---------- Validasi ----------
function maxLength(text, max, field, label) {
  if (text.length > max) throw badRequest(`${label} maksimal ${max} karakter`, field)
  return text
}

function validateProfile(body) {
  return {
    owner_name: maxLength(requireText(body.owner_name, 'owner_name', 'Nama pemilik'), 60, 'owner_name', 'Nama pemilik'),
    warung_name: maxLength(requireText(body.warung_name, 'warung_name', 'Nama warung'), 60, 'warung_name', 'Nama warung'),
    phone: isBlank(body.phone) ? null : requirePhone(body.phone),
    address: isBlank(body.address)
      ? null
      : maxLength(requireText(body.address, 'address', 'Alamat'), 200, 'address', 'Alamat')
  }
}

const profileView = (ws) => ({ mode: ws.mode, ...ws.profile })

function requirePersonal(ws) {
  if (ws.mode !== 'personal') {
    throw new HttpError(403, 'Profil warung demo tidak bisa diubah. Buat warung sendiri untuk memakai profil pribadi', null, 'DEMO_READONLY')
  }
}

// ---------- Handler ----------
exports.create = (req, res) => {
  const data = validateProfile(getBody(req))
  const ip = clientIp(req)
  checkRateLimit(ip)
  const { workspace, token } = store.createWarung(data)
  createdAt.set(ip, [...recentCreates(ip), Date.now()]) // hanya yang berhasil dihitung
  created(res, { profile: profileView(workspace), token })
}

exports.recover = (req, res) => {
  const body = getBody(req)
  const token = requireText(body.token, 'token', 'Kode pemulihan')
  const ws = store.findByToken(token)
  if (!ws) {
    throw new HttpError(401, 'Kode pemulihan tidak dikenali. Periksa lagi kodenya', 'token', 'INVALID_TOKEN')
  }
  ok(res, { profile: profileView(ws) })
}

exports.detail = (req, res) => {
  ok(res, profileView(req.workspace))
}

exports.update = (req, res) => {
  const ws = req.workspace
  requirePersonal(ws)
  const data = validateProfile(getBody(req))
  Object.assign(ws.profile, data, { updated_at: new Date().toISOString() })
  ok(res, profileView(ws)) // disimpan ke disk oleh middleware resolveWorkspace
}

exports.remove = (req, res) => {
  const ws = req.workspace
  requirePersonal(ws)
  const view = profileView(ws)
  store.deleteWarung(ws)
  ok(res, view)
}

exports.resetRateLimit = resetRateLimit
