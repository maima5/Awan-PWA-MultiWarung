// Aturan data barang yang dipakai bersama oleh:
//   - POST/PUT /api/products
//   - POST /api/stock-entries dengan new_product (barang baru sekaligus stok datang)
// Hanya memvalidasi & membentuk objek. TIDAK mengubah db (db = workspace dari req.db).
const { conflict } = require('../utils/httpError')
const { nextId, requireRef, requireText, requireInt } = require('../utils/validate')

// Field barang (tanpa stock). selfId = id barang yang sedang diedit (abaikan saat cek nama ganda).
function validateProduct(db, body, selfId = null) {
  const name = requireText(body.name, 'name', 'Nama barang')
  const unit = requireText(body.unit, 'unit', 'Satuan')
  const price = requireInt(body.price, 1, 'price', 'Harga jual')
  const min_stock = requireInt(body.min_stock, 0, 'min_stock', 'Stok minimum')
  const category = requireRef(db.categories, body.category_id, 'category_id', 'Kategori')

  const duplicate = db.products.some(
    (p) => p.id !== selfId && p.name.toLowerCase() === name.toLowerCase()
  )
  if (duplicate) throw conflict(`Barang "${name}" sudah ada. Pilih barang itu dari daftar, atau pakai nama lain`, 'name')

  return { name, category_id: category.id, unit, price, min_stock }
}

// Barang baru SELALU mulai dengan stok 0. Stok hanya bertambah lewat Barang Masuk.
function buildProduct(db, data) {
  return {
    id: nextId(db.products),
    name: data.name,
    category_id: data.category_id,
    unit: data.unit,
    price: data.price,
    stock: 0,
    min_stock: data.min_stock
  }
}

module.exports = { validateProduct, buildProduct }
