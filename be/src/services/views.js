// Field turunan dan penggabungan nama (join) untuk response.
// Semua angka dihitung dari data saat request, tidak ada yang di-hardcode.
// Fungsi yang butuh data menerima db (workspace dari req.db) sebagai parameter pertama.
const { REASON_LABELS } = require('../config')
const { today } = require('../utils/date')

const byId = (list, id) => list.find((x) => x.id === id) || null
const nameOf = (list, id) => byId(list, id)?.name ?? null

// Urutkan tanggal terbaru, lalu id terbesar.
function newestFirst(list) {
  return [...list].sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1
    return b.id - a.id
  })
}

const sum = (list, pick) => list.reduce((total, item) => total + pick(item), 0)

const isLowStock = (product) => product.stock <= product.min_stock

// now boleh dikirim agar satu request memakai tanggal yang sama
function displayStatus(debt, now = today()) {
  if (debt.status === 'paid') return 'Lunas'
  if (debt.due_date < now) return 'Lewat Tempo'
  return 'Belum Lunas'
}

// Total kasbon belum lunas. Tanpa customerId -> semua pelanggan.
function unpaidTotal(db, customerId) {
  const rows = db.debts.filter(
    (d) => d.status === 'unpaid' && (customerId === undefined || d.customer_id === customerId)
  )
  return sum(rows, (d) => d.amount)
}

function categoryView(db, category) {
  return {
    ...category,
    product_count: db.products.filter((p) => p.category_id === category.id).length
  }
}

function productView(db, product) {
  return {
    id: product.id,
    name: product.name,
    category_id: product.category_id,
    category_name: nameOf(db.categories, product.category_id),
    unit: product.unit,
    price: product.price,
    stock: product.stock,
    min_stock: product.min_stock,
    is_low_stock: isLowStock(product)
  }
}

function customerView(db, customer) {
  return { ...customer, unpaid_total: unpaidTotal(db, customer.id) }
}

function stockEntryView(db, entry) {
  const product = byId(db.products, entry.product_id)
  return {
    ...entry,
    product_name: product?.name ?? null,
    unit: product?.unit ?? null,
    supplier_name: nameOf(db.suppliers, entry.supplier_id),
    subtotal: entry.quantity * entry.buy_price
  }
}

// Barang sudah dihapus -> pakai nama yang disimpan di catatan (product_name)
function stockOutView(db, out) {
  const product = byId(db.products, out.product_id)
  return {
    ...out,
    product_name: product?.name ?? out.product_name ?? null,
    unit: product?.unit ?? null,
    reason_label: REASON_LABELS[out.reason] ?? out.reason
  }
}

// Nama pelanggan kasbon. Pelanggan sudah dihapus -> pakai nama yang disimpan di kasbon.
function debtCustomerName(db, debt) {
  return nameOf(db.customers, debt.customer_id) ?? debt.customer_name ?? null
}

// Ringkasan nama barang nota: "Minyak Goreng, Kopi +1 lainnya"
function itemsSummary(items = [], shown = 2) {
  const names = items.map((i) => i.product_name)
  if (names.length <= shown) return names.join(', ')
  return `${names.slice(0, shown).join(', ')} +${names.length - shown} lainnya`
}

// Satu kasbon = satu nota berisi beberapa barang (items).
// Nama, satuan, dan harga item adalah salinan saat kasbon dicatat (tidak ikut berubah).
function debtView(db, debt) {
  const items = (debt.items ?? []).map((i) => ({ ...i }))
  return {
    ...debt,
    items,
    item_count: items.length,
    total_quantity: sum(items, (i) => i.quantity),
    items_summary: itemsSummary(items),
    customer_name: debtCustomerName(db, debt),
    display_status: displayStatus(debt)
  }
}

module.exports = {
  newestFirst,
  sum,
  isLowStock,
  displayStatus,
  unpaidTotal,
  categoryView,
  productView,
  customerView,
  stockEntryView,
  stockOutView,
  debtCustomerName,
  itemsSummary,
  debtView
}
