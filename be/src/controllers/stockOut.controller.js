// Fitur 6: Catat barang keluar (+ edit & hapus catatan barang keluar)
const { OUT_REASONS } = require('../config')
const { ok, created } = require('../utils/response')
const { badRequest, conflict } = require('../utils/httpError')
const {
  isBlank,
  nextId,
  findById,
  requireRef,
  requireInt,
  requireDate,
  getBody,
  parsePagination,
  paginate
} = require('../utils/validate')
const { newestFirst, isLowStock, stockOutView } = require('../services/views')

function requireReason(value) {
  if (isBlank(value)) throw badRequest('Alasan barang keluar wajib dipilih', 'reason')
  if (value === 'debt') {
    throw badRequest('Barang keluar karena kasbon dicatat otomatis lewat menu Kasbon', 'reason')
  }
  if (!OUT_REASONS.includes(value)) {
    throw badRequest(`Alasan barang keluar harus salah satu dari: ${OUT_REASONS.join(', ')}`, 'reason')
  }
  return value
}

exports.list = (req, res) => {
  const { db } = req
  const { page, perPage } = parsePagination(req.query)
  const rows = newestFirst(db.stock_outs).map((row) => stockOutView(db, row))
  const { items, meta } = paginate(rows, page, perPage)
  ok(res, items, meta)
}

exports.create = (req, res) => {
  const { db } = req
  const body = getBody(req)

  // 1-3. Validasi input
  const product = requireRef(db.products, body.product_id, 'product_id', 'Barang')
  const quantity = requireInt(body.quantity, 1, 'quantity', 'Jumlah')
  const date = requireDate(body.date)
  const reason = requireReason(body.reason)

  // 4. Aturan bisnis: stok harus cukup
  if (quantity > product.stock) {
    throw conflict(`Stok tidak cukup. Sisa stok ${product.name}: ${product.stock} ${product.unit}`, 'quantity')
  }

  // 5-6. Ubah data sekaligus
  const record = {
    id: nextId(db.stock_outs),
    product_id: product.id,
    quantity,
    reason,
    date,
    debt_id: null
  }
  db.stock_outs.push(record)
  product.stock -= quantity

  // 7. Response: record + stok terbaru + is_low_stock
  created(res, {
    ...stockOutView(db, record),
    current_stock: product.stock,
    is_low_stock: isLowStock(product)
  })
}

// Baris barang keluar milik kasbon hanya boleh diubah/dihapus lewat menu Kasbon
function requireManualRecord(db, id) {
  const record = findById(db.stock_outs, id, 'Catatan barang keluar')
  if (record.debt_id !== null && record.debt_id !== undefined) {
    throw conflict('Barang keluar karena kasbon hanya bisa diubah lewat menu Kasbon', null, 'DEBT_LINKED')
  }
  return record
}

// PUT /api/stock-outs/:id
// body: { product_id, quantity, reason, date? } -> stok lama dikembalikan, stok baru dikurangi
exports.update = (req, res) => {
  const { db } = req
  const record = requireManualRecord(db, req.params.id)
  const body = getBody(req)

  // Validasi semua input (belum ada data yang diubah)
  const newProduct = requireRef(db.products, body.product_id, 'product_id', 'Barang')
  const quantity = requireInt(body.quantity, 1, 'quantity', 'Jumlah')
  const reason = requireReason(body.reason)
  const date = isBlank(body.date) ? record.date : requireDate(body.date) // kosong = tanggal lama
  // Barang lama bisa sudah dihapus (product_id null) -> tidak ada stok yang dikembalikan
  const oldProduct = db.products.find((p) => p.id === record.product_id) || null

  // Stok yang tersedia untuk catatan ini = stok sekarang + jumlah lama (jika barangnya sama)
  const available = newProduct.stock + (oldProduct === newProduct ? record.quantity : 0)
  if (quantity > available) {
    throw conflict(`Stok tidak cukup. Sisa stok ${newProduct.name}: ${available} ${newProduct.unit}`, 'quantity')
  }

  // Semua lolos: ubah data sekaligus
  if (oldProduct) oldProduct.stock += record.quantity
  newProduct.stock -= quantity
  Object.assign(record, { product_id: newProduct.id, quantity, reason, date })
  delete record.product_name // nama salinan hanya untuk barang yang sudah dihapus

  ok(res, {
    ...stockOutView(db, record),
    current_stock: newProduct.stock,
    is_low_stock: isLowStock(newProduct)
  })
}

// DELETE /api/stock-outs/:id -> stok barang dikembalikan sejumlah catatan
// (barang yang sudah dihapus dilewati: catatannya saja yang dihapus)
exports.remove = (req, res) => {
  const { db } = req
  const record = requireManualRecord(db, req.params.id)
  const product = db.products.find((p) => p.id === record.product_id) || null

  const view = stockOutView(db, record)
  if (product) product.stock += record.quantity
  db.stock_outs.splice(db.stock_outs.indexOf(record), 1)

  ok(res, {
    ...view,
    current_stock: product ? product.stock : null,
    is_low_stock: product ? isLowStock(product) : false
  })
}
