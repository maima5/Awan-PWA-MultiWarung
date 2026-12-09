// Fitur 2: Barang
const { ok, created } = require('../utils/response')
const { badRequest, conflict } = require('../utils/httpError')
const {
  isBlank,
  toInt,
  findById,
  requireInt,
  getBody,
  parsePagination,
  paginate
} = require('../utils/validate')
const { productView, isLowStock } = require('../services/views')
const { validateProduct, buildProduct } = require('../services/productRules')

exports.list = (req, res) => {
  const { db } = req
  const { page, perPage } = parsePagination(req.query)
  const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : ''
  const categoryId = isBlank(req.query.category_id)
    ? null
    : requireInt(req.query.category_id, 1, 'category_id', 'Kategori')
  // ?low_stock=true -> hanya barang dengan stok <= stok minimum
  const lowOnly = req.query.low_stock === 'true' || req.query.low_stock === '1'

  const rows = db.products
    .filter((p) => !search || p.name.toLowerCase().includes(search))
    .filter((p) => categoryId === null || p.category_id === categoryId)
    .filter((p) => !lowOnly || isLowStock(p))
    .map((row) => productView(db, row))

  const { items, meta } = paginate(rows, page, perPage)
  ok(res, items, meta)
}

exports.detail = (req, res) => {
  const { db } = req
  ok(res, productView(db, findById(db.products, req.params.id, 'Barang')))
}

// Barang baru selalu stok 0. Field stock dari client DIABAIKAN:
// stok hanya bertambah lewat Barang Masuk, dan berkurang lewat Barang Keluar / Kasbon.
exports.create = (req, res) => {
  const { db } = req
  const data = validateProduct(db, getBody(req))
  const product = buildProduct(db, data)
  db.products.push(product)
  created(res, productView(db, product))
}

exports.update = (req, res) => {
  const { db } = req
  const product = findById(db.products, req.params.id, 'Barang')
  const body = getBody(req)
  const data = validateProduct(db, body, product.id)

  // Stok hanya boleh berubah lewat transaksi. Nilai yang sama (form kirim ulang) tetap diterima.
  if (!isBlank(body.stock) && toInt(body.stock) !== product.stock) {
    throw badRequest(
      'Stok tidak bisa diubah di sini. Untuk menambah stok, catat di menu Barang Masuk. Untuk mengurangi, catat di Barang Keluar',
      'stock'
    )
  }

  Object.assign(product, data)
  ok(res, productView(db, product))
}

exports.remove = (req, res) => {
  const { db } = req
  const product = findById(db.products, req.params.id, 'Barang')
  const entries = db.stock_entries.filter((e) => e.product_id === product.id).length
  if (entries > 0) {
    throw conflict(`Hapus atau ubah ${entries} catatan barang masuk barang ini dulu`)
  }
  // Kasbon berisi beberapa barang: cek setiap item di nota yang belum lunas
  const unpaid = db.debts.filter(
    (d) => d.status === 'unpaid' && d.items.some((i) => i.product_id === product.id)
  ).length
  if (unpaid > 0) {
    throw conflict(`Lunasi dulu ${unpaid} kasbon belum lunas untuk barang ini`)
  }

  // Barang keluar & kasbon lunas tetap disimpan sebagai riwayat: simpan nama, lepaskan relasinya.
  // Item kasbon sudah menyimpan salinan nama/satuan/harga, jadi cukup lepaskan product_id.
  for (const out of db.stock_outs) {
    if (out.product_id === product.id) {
      out.product_name = product.name
      out.product_id = null
    }
  }
  for (const item of db.debts.flatMap((d) => d.items)) {
    if (item.product_id === product.id) item.product_id = null
  }
  db.products.splice(db.products.indexOf(product), 1)
  ok(res, productView(db, product))
}
