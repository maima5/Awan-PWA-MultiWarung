// Peta seluruh endpoint API (di-mount di /api oleh app.js).
const { Router } = require('express')

const dashboard = require('../controllers/dashboard.controller')
const category = require('../controllers/category.controller')
const product = require('../controllers/product.controller')
const supplier = require('../controllers/supplier.controller')
const customer = require('../controllers/customer.controller')
const stockEntry = require('../controllers/stockEntry.controller')
const stockOut = require('../controllers/stockOut.controller')
const debt = require('../controllers/debt.controller')
const notification = require('../controllers/notification.controller')
const profile = require('../controllers/profile.controller')
const { resolveWorkspace } = require('../middleware/workspace')

const router = Router()

// Daftarkan LIST, CREATE, DETAIL, UPDATE, DELETE untuk satu resource
function crud(path, controller) {
  router.get(path, controller.list)
  router.post(path, controller.create)
  router.get(`${path}/:id`, controller.detail)
  router.put(`${path}/:id`, controller.update)
  router.delete(`${path}/:id`, controller.remove)
}

// ---- Tanpa workspace ----
router.get('/health', (req, res) => {
  res.json({ success: true, data: { status: 'ok', time: new Date().toISOString() }, meta: null })
})
router.post('/profile', profile.create) // buat warung pribadi -> { profile, token }
router.post('/profile/recover', profile.recover) // { token } -> profil (pindah browser/HP)

// ---- Semua route di bawah ini butuh workspace ----
// X-Warung-Mode: demo  atau  Authorization: Bearer <token>. Hasilnya req.db.
router.use(resolveWorkspace)

router.get('/profile', profile.detail)
router.put('/profile', profile.update)
router.delete('/profile', profile.remove)

router.get('/dashboard', dashboard.summary)
router.get('/notifications', notification.list) // isi lonceng di semua halaman

crud('/categories', category)
crud('/products', product)

crud('/suppliers', supplier)
router.get('/suppliers/:id/history', supplier.historyById)
router.get('/supplier-history', supplier.historyAll)

crud('/customers', customer)
router.get('/customers/:id/debts', customer.debts)

router.get('/stock-entries', stockEntry.list)
router.post('/stock-entries', stockEntry.create)
router.put('/stock-entries/:id', stockEntry.update) // ?force=true jika stok akan minus
router.delete('/stock-entries/:id', stockEntry.remove) // ?force=true jika stok akan minus

router.get('/stock-outs', stockOut.list)
router.post('/stock-outs', stockOut.create)
router.put('/stock-outs/:id', stockOut.update) // baris kasbon ditolak (ubah lewat menu Kasbon)
router.delete('/stock-outs/:id', stockOut.remove) // stok dikembalikan; baris kasbon ditolak

router.get('/debts', debt.list)
router.post('/debts', debt.create)
router.patch('/debts/:id/pay', debt.pay)
router.delete('/debts/:id', debt.remove) // stok dikembalikan, Barang Keluar terkait ikut dihapus

module.exports = router
