// Notifikasi lonceng di header (dipakai di SEMUA halaman, tidak bergantung pada /api/dashboard).
// GET /api/notifications -> { count, items: [{ id, type, title, message, link }] }
//   overdue   : kasbon belum lunas, jatuh tempo sudah lewat
//   due_soon  : kasbon belum lunas, jatuh tempo hari ini atau besok
//   low_stock : stok barang <= stok minimum
// Urutan: overdue, due_soon, low_stock.
const { ok } = require('../utils/response')
const { today, addDays } = require('../utils/date')
const { isLowStock, debtCustomerName } = require('../services/views')

const rupiah = (n) =>
  new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(n)
const tanggal = (iso) =>
  new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`))
const daysBetween = (from, to) => Math.round((new Date(`${to}T00:00:00Z`) - new Date(`${from}T00:00:00Z`)) / 86400000)

exports.list = (req, res) => {
  const { db } = req
  const now = today()
  const tomorrow = addDays(now, 1)
  const unpaid = db.debts
    .filter((d) => d.status === 'unpaid')
    .sort((a, b) => (a.due_date === b.due_date ? a.id - b.id : a.due_date < b.due_date ? -1 : 1))

  const overdue = unpaid
    .filter((d) => d.due_date < now)
    .map((d) => {
      const late = daysBetween(d.due_date, now)
      return {
        id: `overdue-${d.id}`,
        type: 'overdue',
        title: debtCustomerName(db, d) ?? 'Pelanggan dihapus',
        message: `Kasbon ${rupiah(d.amount)} lewat tempo ${late} hari (jatuh tempo ${tanggal(d.due_date)})`,
        link: '/kasbon?status=lewat-tempo'
      }
    })

  const dueSoon = unpaid
    .filter((d) => d.due_date === now || d.due_date === tomorrow)
    .map((d) => ({
      id: `due_soon-${d.id}`,
      type: 'due_soon',
      title: debtCustomerName(db, d) ?? 'Pelanggan dihapus',
      message: `Kasbon ${rupiah(d.amount)} jatuh tempo ${d.due_date === now ? 'hari ini' : 'besok'}`,
      link: '/kasbon?status=belum-lunas'
    }))

  const lowStock = db.products
    .filter(isLowStock)
    .sort((a, b) => a.stock - b.stock || a.id - b.id)
    .map((p) => ({
      id: `low_stock-${p.id}`,
      type: 'low_stock',
      title: p.name,
      message: p.stock === 0
        ? `Stok habis (batas ${p.min_stock})`
        : `Sisa ${p.stock} ${p.unit} (batas ${p.min_stock})`,
      link: '/barang?filter=stok-menipis'
    }))

  const items = [...overdue, ...dueSoon, ...lowStock]
  ok(res, { count: items.length, items })
}
