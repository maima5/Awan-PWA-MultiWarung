// Dashboard: semua angka dihitung dari data saat request.
const { ACTIVE_SUPPLIER_DAYS } = require('../config')
const { ok } = require('../utils/response')
const { addDays, today } = require('../utils/date')
const { newestFirst, sum, isLowStock, productView, displayStatus, debtCustomerName, itemsSummary } = require('../services/views')

exports.summary = (req, res) => {
  const { db } = req
  const now = today() // satu tanggal untuk seluruh request

  // Pemasok aktif: punya barang masuk dalam 30 hari terakhir (termasuk hari ini)
  const since = addDays(now, -(ACTIVE_SUPPLIER_DAYS - 1))
  const activeIds = new Set(
    db.stock_entries.filter((e) => e.date >= since && e.date <= now).map((e) => e.supplier_id)
  )

  const unpaid = db.debts.filter((d) => d.status === 'unpaid')
  const lowStock = db.products.filter(isLowStock).map((row) => productView(db, row))

  ok(res, {
    today: now,
    total_products: db.products.length,
    total_categories: db.categories.length,
    total_suppliers: db.suppliers.length,
    active_suppliers: db.suppliers.filter((s) => activeIds.has(s.id)).length,
    total_unpaid: sum(unpaid, (d) => d.amount),
    debtor_count: new Set(unpaid.map((d) => d.customer_id)).size,
    recent_debts: newestFirst(db.debts)
      .slice(0, 5)
      .map((d) => ({
        id: d.id,
        customer_id: d.customer_id,
        customer_name: debtCustomerName(db, d),
        date: d.date,
        amount: d.amount,
        item_count: d.items.length,
        items_summary: itemsSummary(d.items),
        display_status: displayStatus(d, now)
      })),
    low_stock_count: lowStock.length,
    low_stock_products: lowStock,
    last_updated: new Date().toISOString()
  })
}
