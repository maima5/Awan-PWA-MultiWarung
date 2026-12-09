// Menentukan workspace (data warung) untuk setiap request /api/*, lalu menyimpannya ke disk
// setelah request yang mengubah data berhasil.
//
//   X-Warung-Mode: demo          -> workspace demo (Bu Santi, in-memory, tidak pernah ditulis)
//   Authorization: Bearer <token> -> warung pribadi milik token itu
//   selain itu                    -> 401 NO_PROFILE
//
// Hasilnya: req.workspace = { id, mode, profile, db } dan req.db = req.workspace.db.
// Controller hanya memakai req.db, tidak pernah objek global.
const store = require('../data/warungStore')
const { HttpError } = require('../utils/httpError')
const { fail } = require('../utils/response')

const noProfile = () =>
  new HttpError(
    401,
    'Warung belum dipilih atau kode akses tidak berlaku. Buka halaman awal untuk memilih mode demo atau membuat warung',
    null,
    'NO_PROFILE'
  )

function bearerToken(req) {
  const match = /^Bearer\s+(\S+)$/i.exec(req.get('authorization') || '')
  return match ? match[1] : null
}

// Simpan workspace tepat sebelum response sukses dikirim (masih di dalam handler yang sinkron,
// jadi tidak ada request lain yang bisa menyela). Caranya: bungkus res.json untuk request ini.
//   - status < 400  -> tulis file; jika gagal, balas error dan buang cache
//   - status >= 500 -> buang cache (data di memori mungkin setengah berubah)
//   - 400-499       -> tidak ada yang disimpan (validasi selalu sebelum data diubah)
// Cache dibuang = request berikutnya membaca ulang file terakhir yang berhasil ditulis.
function persistAfterWrite(res, ws) {
  const send = res.json.bind(res)
  res.json = (body) => {
    res.json = send // hanya sekali per request
    if (res.statusCode < 400) {
      try {
        store.saveWarung(ws)
      } catch (err) {
        store.evict(ws.id)
        if (err instanceof HttpError) return fail(res, err.status, err.message, err.field, err.code)
        console.error(err)
        return fail(res, 500, 'Data belum bisa disimpan di server. Coba lagi', null, 'STORAGE_ERROR')
      }
    } else if (res.statusCode >= 500) {
      store.evict(ws.id)
    }
    return send(body)
  }
}

function resolveWorkspace(req, res, next) {
  const mode = String(req.get('x-warung-mode') || '').trim().toLowerCase()
  let ws = null
  if (mode === 'demo') {
    ws = store.getDemo()
  } else {
    const token = bearerToken(req)
    ws = token ? store.findByToken(token) : null
  }
  if (!ws) throw noProfile()

  req.workspace = ws
  req.db = ws.db
  if (ws.mode === 'personal' && req.method !== 'GET' && req.method !== 'HEAD') {
    persistAfterWrite(res, ws)
  }
  next()
}

module.exports = { resolveWorkspace, bearerToken }
