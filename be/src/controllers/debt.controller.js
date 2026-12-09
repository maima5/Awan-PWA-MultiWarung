// Fitur 7: Catat kasbon (satu nota, banyak barang), Fitur 8: Lunasi kasbon
const { DEBT_DUE_DAYS, MAX_DEBT_ITEMS } = require('../config')
const { ok, created } = require('../utils/response')
const { HttpError, badRequest, conflict } = require('../utils/httpError')
const { addDays } = require('../utils/date')
const {
  toInt,
  nextId,
  findById,
  requireRef,
  requireDate,
  optionalDate,
  getBody,
  parsePagination,
  paginate
} = require('../utils/validate')
const { newestFirst, isLowStock, unpaidTotal, debtView } = require('../services/views')

exports.list = (req, res) => {
  const { db } = req
  const { page, perPage } = parsePagination(req.query)
  const rows = newestFirst(db.debts).map((row) => debtView(db, row))
  const { items, meta } = paginate(rows, page, perPage)
  ok(res, items, meta)
}

// Validasi daftar barang kasbon. TIDAK mengubah data.
//   - minimal 1, maksimal MAX_DEBT_ITEMS baris
//   - baris dengan product_id sama digabung (quantity dijumlahkan)
//   - SEMUA kesalahan dikumpulkan lalu dikembalikan sekaligus:
//       error.items = [{ index, product_id, message }]
//     409 jika semuanya soal stok kurang, selain itu 400.
// Hasil: [{ product, quantity }] urut sesuai baris pertama tiap barang.
function collectItems(db, raw) {
  if (!Array.isArray(raw) || raw.length === 0) {
    throw badRequest('Pilih minimal 1 barang yang diambil pelanggan', 'items')
  }
  if (raw.length > MAX_DEBT_ITEMS) {
    throw badRequest(`Satu kasbon paling banyak ${MAX_DEBT_ITEMS} barang. Pisahkan menjadi dua catatan`, 'items')
  }

  const errors = [] // { index, product_id, message, stock? }
  const merged = new Map() // product_id -> { product, quantity, index }

  raw.forEach((item, index) => {
    const row = `baris ke-${index + 1}`
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      errors.push({ index, product_id: null, message: `Data barang ${row} tidak valid` })
      return
    }
    const productId = toInt(item.product_id)
    if (!Number.isInteger(productId)) {
      errors.push({ index, product_id: item.product_id ?? null, message: `Pilih barang untuk ${row}` })
      return
    }
    const product = db.products.find((p) => p.id === productId)
    if (!product) {
      errors.push({ index, product_id: productId, message: `Barang di ${row} tidak ditemukan. Mungkin sudah dihapus, pilih barang lain` })
      return
    }
    const quantity = toInt(item.quantity)
    if (!Number.isInteger(quantity) || quantity < 1) {
      errors.push({ index, product_id: productId, message: `Jumlah ${product.name} minimal 1` })
      return
    }
    const same = merged.get(productId)
    if (same) same.quantity += quantity
    else merged.set(productId, { product, quantity, index })
  })

  // Cek stok SETELAH digabung (2 baris Kopi @3 = butuh 6)
  for (const { product, quantity, index } of merged.values()) {
    if (quantity <= product.stock) continue
    errors.push({
      index,
      product_id: product.id,
      stock: true,
      message:
        product.stock === 0
          ? `Stok ${product.name} habis. Hapus barang ini dari daftar, atau catat stok datang dulu`
          : `Stok ${product.name} tinggal ${product.stock} ${product.unit}. Kurangi jumlahnya atau catat stok datang dulu`
    })
  }

  if (errors.length) {
    const onlyStock = errors.every((e) => e.stock)
    const message =
      errors.length === 1
        ? errors[0].message
        : `Ada ${errors.length} barang yang perlu diperbaiki: ${errors.map((e) => e.message).join('; ')}`
    const items = errors
      .sort((x, y) => x.index - y.index)
      .map(({ index, product_id, message: m }) => ({ index, product_id, message: m }))
    throw new HttpError(onlyStock ? 409 : 400, message, 'items', 'ITEM_ERRORS', items)
  }

  return [...merged.values()].map(({ product, quantity }) => ({ product, quantity }))
}

// POST /api/debts
// body: { customer_id, items: [{ product_id, quantity }], date?, due_date? }
// Harga & total dari client DIABAIKAN: dihitung dari harga jual saat ini.
exports.create = (req, res) => {
  const { db } = req
  const body = getBody(req)

  // 1-5. Validasi SEMUA input dulu (belum ada data yang diubah)
  const customer = requireRef(db.customers, body.customer_id, 'customer_id', 'Pelanggan')
  const date = requireDate(body.date)
  const due_date = optionalDate(body.due_date, 'due_date', 'Jatuh tempo') || addDays(date, DEBT_DUE_DAYS)
  if (due_date < date) {
    throw badRequest('Jatuh tempo tidak boleh sebelum tanggal kasbon. Pilih tanggal yang sama atau sesudahnya', 'due_date')
  }
  const lines = collectItems(db, body.items)

  // 6. Hitung di server. Nama, satuan, & harga DISALIN supaya riwayat tidak berubah
  //    jika barang diubah / dihapus nanti.
  const items = lines.map(({ product, quantity }) => ({
    product_id: product.id,
    product_name: product.name,
    unit: product.unit,
    price: product.price,
    quantity,
    subtotal: product.price * quantity
  }))
  const amount = items.reduce((total, i) => total + i.subtotal, 0)

  // 7. Semua lolos: simpan nota, buat 1 barang keluar per item, kurangi stok per item
  const debt = {
    id: nextId(db.debts),
    customer_id: customer.id,
    date,
    due_date,
    status: 'unpaid',
    amount,
    items
  }
  db.debts.push(debt)

  const stockOutIds = []
  for (const { product, quantity } of lines) {
    const out = {
      id: nextId(db.stock_outs),
      product_id: product.id,
      quantity,
      reason: 'debt',
      date,
      debt_id: debt.id
    }
    db.stock_outs.push(out)
    stockOutIds.push(out.id)
    product.stock -= quantity
  }

  // 8. Response: nota lengkap + stok terbaru tiap barang
  created(res, {
    ...debtView(db, debt),
    stock_out_ids: stockOutIds,
    products: lines.map(({ product }) => ({
      id: product.id,
      name: product.name,
      unit: product.unit,
      current_stock: product.stock,
      is_low_stock: isLowStock(product)
    }))
  })
}

// PATCH /api/debts/:id/pay
exports.pay = (req, res) => {
  const { db } = req
  const debt = findById(db.debts, req.params.id, 'Kasbon')
  if (debt.status === 'paid') throw conflict('Kasbon sudah lunas')

  debt.status = 'paid' // stok TIDAK berubah

  ok(res, {
    ...debtView(db, debt),
    customer_unpaid_total: unpaidTotal(db, debt.customer_id)
  })
}

// DELETE /api/debts/:id
// Membatalkan nota kasbon: catatan Barang Keluar miliknya ikut dihapus dan
// stok tiap barang dikembalikan (barang yang sudah dihapus dilewati).
exports.remove = (req, res) => {
  const { db } = req
  const debt = findById(db.debts, req.params.id, 'Kasbon')
  const view = debtView(db, debt)

  const outs = db.stock_outs.filter((o) => o.debt_id === debt.id)
  const products = []
  for (const out of outs) {
    const product = db.products.find((p) => p.id === out.product_id)
    if (product) {
      product.stock += out.quantity
      if (!products.includes(product)) products.push(product)
    }
    db.stock_outs.splice(db.stock_outs.indexOf(out), 1)
  }
  db.debts.splice(db.debts.indexOf(debt), 1)

  ok(res, {
    ...view,
    customer_unpaid_total: unpaidTotal(db, debt.customer_id),
    products: products.map((p) => ({
      id: p.id,
      name: p.name,
      unit: p.unit,
      current_stock: p.stock,
      is_low_stock: isLowStock(p)
    }))
  })
}
