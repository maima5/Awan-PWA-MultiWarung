// Fitur 1: Kategori
const { ok, created } = require('../utils/response')
const { conflict } = require('../utils/httpError')
const { nextId, findById, requireText, getBody, parsePagination, paginate } = require('../utils/validate')
const { categoryView } = require('../services/views')

// Validasi body. selfId diisi saat update agar kategori itu sendiri diabaikan saat cek duplikat.
function validate(db, body, selfId = null) {
  const name = requireText(body.name, 'name', 'Nama kategori')
  const duplicate = db.categories.some(
    (c) => c.id !== selfId && c.name.toLowerCase() === name.toLowerCase()
  )
  if (duplicate) throw conflict(`Kategori "${name}" sudah ada`, 'name')
  return { name }
}

exports.list = (req, res) => {
  const { db } = req
  const { page, perPage } = parsePagination(req.query)
  const rows = db.categories.map((row) => categoryView(db, row))
  const { items, meta } = paginate(rows, page, perPage)
  ok(res, items, meta)
}

exports.detail = (req, res) => {
  const { db } = req
  ok(res, categoryView(db, findById(db.categories, req.params.id, 'Kategori')))
}

exports.create = (req, res) => {
  const { db } = req
  const data = validate(db, getBody(req))
  const category = { id: nextId(db.categories), ...data }
  db.categories.push(category)
  created(res, categoryView(db, category))
}

exports.update = (req, res) => {
  const { db } = req
  const category = findById(db.categories, req.params.id, 'Kategori')
  const data = validate(db, getBody(req), category.id)
  Object.assign(category, data)
  ok(res, categoryView(db, category))
}

exports.remove = (req, res) => {
  const { db } = req
  const category = findById(db.categories, req.params.id, 'Kategori')
  const used = db.products.filter((p) => p.category_id === category.id).length
  if (used > 0) {
    throw conflict(`Kategori tidak bisa dihapus karena masih dipakai oleh ${used} barang`)
  }
  db.categories.splice(db.categories.indexOf(category), 1)
  ok(res, category)
}
