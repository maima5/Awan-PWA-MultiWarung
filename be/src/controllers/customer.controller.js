// Fitur 4: Pelanggan + Fitur 10: Daftar kasbon per pelanggan
const { ok, created } = require('../utils/response')
const { conflict } = require('../utils/httpError')
const {
  nextId,
  findById,
  requireText,
  requirePhone,
  getBody,
  parsePagination,
  paginate
} = require('../utils/validate')
const { newestFirst, sum, unpaidTotal, customerView, debtView } = require('../services/views')

function validate(body) {
  return {
    name: requireText(body.name, 'name', 'Nama pelanggan'),
    phone: requirePhone(body.phone),
    address: requireText(body.address, 'address', 'Alamat')
  }
}

exports.list = (req, res) => {
  const { db } = req
  const { page, perPage } = parsePagination(req.query)
  const rows = db.customers.map((row) => customerView(db, row))
  const { items, meta } = paginate(rows, page, perPage)
  ok(res, items, { ...meta, total_unpaid_all: unpaidTotal(db) })
}

exports.detail = (req, res) => {
  const { db } = req
  ok(res, customerView(db, findById(db.customers, req.params.id, 'Pelanggan')))
}

exports.create = (req, res) => {
  const { db } = req
  const data = validate(getBody(req))
  const customer = { id: nextId(db.customers), ...data }
  db.customers.push(customer)
  created(res, customerView(db, customer))
}

exports.update = (req, res) => {
  const { db } = req
  const customer = findById(db.customers, req.params.id, 'Pelanggan')
  const data = validate(getBody(req))
  Object.assign(customer, data)
  ok(res, customerView(db, customer))
}

exports.remove = (req, res) => {
  const { db } = req
  const customer = findById(db.customers, req.params.id, 'Pelanggan')

  // Hanya kasbon BELUM LUNAS yang menghalangi hapus (sama dengan kolom di tabel pelanggan)
  const unpaid = db.debts.filter((d) => d.customer_id === customer.id && d.status === 'unpaid').length
  if (unpaid > 0) {
    throw conflict(`Pelanggan masih punya ${unpaid} kasbon belum lunas`)
  }

  // Kasbon lunas tetap disimpan sebagai riwayat: simpan nama, lepaskan relasinya
  for (const d of db.debts) {
    if (d.customer_id === customer.id) {
      d.customer_name = customer.name
      d.customer_id = null
    }
  }
  db.customers.splice(db.customers.indexOf(customer), 1)
  ok(res, customer)
}

// F10. GET /api/customers/:id/debts -> kasbon belum lunas milik pelanggan
exports.debts = (req, res) => {
  const { db } = req
  const customer = findById(db.customers, req.params.id, 'Pelanggan')
  const rows = newestFirst(
    db.debts.filter((d) => d.customer_id === customer.id && d.status === 'unpaid')
  ).map((row) => debtView(db, row))

  ok(res, {
    customer,
    total_unpaid: sum(rows, (r) => r.amount),
    rows
  })
}
