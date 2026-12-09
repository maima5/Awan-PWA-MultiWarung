// Test workspace: mode demo vs warung pribadi (file JSON per warung, token per browser).
// Jalankan: npm test. Memakai DATA_DIR sementara yang dihapus setelah selesai.
const { test, describe, before, after, beforeEach } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'warung-profile-test-'))
process.env.DATA_DIR = DATA_DIR
process.env.PROFILE_CREATE_LIMIT = '1000' // rate limit diuji terpisah

const app = require('../src/app')
const store = require('../src/data/warungStore')
const { resetRateLimit } = require('../src/controllers/profile.controller')

let server
let baseUrl

before(async () => {
  server = app.listen(0)
  await new Promise((resolve) => server.once('listening', resolve))
  baseUrl = `http://127.0.0.1:${server.address().port}/api`
})

after(() => {
  server.close()
  fs.rmSync(DATA_DIR, { recursive: true, force: true })
})

beforeEach(() => {
  // Mulai dari folder data kosong untuk setiap test
  store.clearCache()
  store.resetDemo()
  resetRateLimit()
  fs.rmSync(DATA_DIR, { recursive: true, force: true })
  fs.mkdirSync(DATA_DIR, { recursive: true })
})

// auth: undefined (tanpa header) | 'demo' | token warung pribadi
async function call(method, urlPath, { auth, body } = {}) {
  const headers = {}
  if (auth === 'demo') headers['X-Warung-Mode'] = 'demo'
  else if (auth) headers.Authorization = `Bearer ${auth}`
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  const res = await fetch(baseUrl + urlPath, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body)
  })
  return { status: res.status, body: await res.json() }
}

async function createWarung(name = 'Warung Pak Budi') {
  const res = await call('POST', '/profile', { body: { owner_name: 'Pak Budi', warung_name: name } })
  assert.equal(res.status, 201)
  return res.body.data
}

// Isi minimal satu warung: kategori + barang + pemasok + barang masuk
async function fillWarung(token, prefix) {
  const cat = await call('POST', '/categories', { auth: token, body: { name: `${prefix} Makanan` } })
  assert.equal(cat.status, 201)
  const prod = await call('POST', '/products', {
    auth: token,
    body: { name: `${prefix} Roti`, category_id: cat.body.data.id, unit: 'Bungkus', price: 5000, min_stock: 2 }
  })
  assert.equal(prod.status, 201)
  const sup = await call('POST', '/suppliers', {
    auth: token,
    body: { name: `${prefix} Agen`, phone: '0812 1111 2222', address: 'Pasar' }
  })
  assert.equal(sup.status, 201)
  const entry = await call('POST', '/stock-entries', {
    auth: token,
    body: { product_id: prod.body.data.id, supplier_id: sup.body.data.id, quantity: 10, buy_price: 4000 }
  })
  assert.equal(entry.status, 201)
  return { category: cat.body.data, product: prod.body.data }
}

const listFiles = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir, { recursive: true }) : [])

describe('Buat profil', () => {
  test('dapat token; warung baru KOSONG (tanpa data dummy & kategori bawaan)', async () => {
    const { profile, token } = await createWarung()
    assert.equal(typeof token, 'string')
    assert.ok(token.length >= 40)
    assert.equal(profile.mode, 'personal')
    assert.equal(profile.owner_name, 'Pak Budi')
    assert.equal(profile.warung_name, 'Warung Pak Budi')
    assert.equal(profile.phone, null)
    assert.equal(profile.address, null)

    for (const p of ['/categories', '/products', '/suppliers', '/customers', '/stock-entries', '/stock-outs', '/debts']) {
      const r = await call('GET', p, { auth: token })
      assert.equal(r.status, 200, p)
      assert.equal(r.body.data.length, 0, p)
      assert.equal(r.body.meta.total, 0, p)
    }

    const dash = await call('GET', '/dashboard', { auth: token })
    assert.equal(dash.body.data.total_products, 0)
    assert.equal(dash.body.data.total_unpaid, 0)
    assert.deepEqual(dash.body.data.recent_debts, [])
    const notif = await call('GET', '/notifications', { auth: token })
    assert.deepEqual(notif.body.data, { count: 0, items: [] })

    const me = await call('GET', '/profile', { auth: token })
    assert.equal(me.body.data.warung_name, 'Warung Pak Budi')
    assert.equal('token' in me.body.data, false) // token hanya dikirim saat dibuat
  })

  test('file warung & index tersimpan; token mentah TIDAK ada di disk', async () => {
    const { token } = await createWarung()
    const index = JSON.parse(fs.readFileSync(store.tokensFile(), 'utf8'))
    const [[hash, id]] = Object.entries(index)
    assert.equal(hash, store.hashToken(token))
    assert.ok(fs.existsSync(store.warungFile(id)))

    for (const f of listFiles(DATA_DIR)) {
      const full = path.join(DATA_DIR, f)
      if (fs.statSync(full).isFile()) assert.equal(fs.readFileSync(full, 'utf8').includes(token), false, f)
    }
  })

  test('validasi per field: nama wajib, telepon opsional tapi harus valid', async () => {
    const r1 = await call('POST', '/profile', { body: { owner_name: '', warung_name: 'X' } })
    assert.equal(r1.status, 400)
    assert.equal(r1.body.error.field, 'owner_name')

    const r2 = await call('POST', '/profile', { body: { owner_name: 'A', warung_name: '  ' } })
    assert.equal(r2.body.error.field, 'warung_name')

    const r3 = await call('POST', '/profile', { body: { owner_name: 'A', warung_name: 'B', phone: '12ab' } })
    assert.equal(r3.status, 400)
    assert.equal(r3.body.error.field, 'phone')

    const r4 = await call('POST', '/profile', {
      body: { owner_name: 'A', warung_name: 'B', phone: '0812 3456 7890', address: ' Jl. Mawar ' }
    })
    assert.equal(r4.status, 201)
    assert.equal(r4.body.data.profile.phone, '0812 3456 7890')
    assert.equal(r4.body.data.profile.address, 'Jl. Mawar')

    assert.equal(store.countWarungs(), 1) // yang gagal validasi tidak membuat file
  })
})

describe('Isolasi antar warung', () => {
  test('token A tidak bisa melihat data token B; id yang sama tidak bentrok', async () => {
    const a = await createWarung('Warung A')
    const b = await createWarung('Warung B')
    const dataA = await fillWarung(a.token, 'A')
    const dataB = await fillWarung(b.token, 'B')

    // Kedua warung punya kategori & barang dengan id 1
    assert.equal(dataA.category.id, 1)
    assert.equal(dataB.category.id, 1)
    assert.equal(dataA.product.id, 1)
    assert.equal(dataB.product.id, 1)

    const prodA = await call('GET', '/products/1', { auth: a.token })
    const prodB = await call('GET', '/products/1', { auth: b.token })
    assert.equal(prodA.body.data.name, 'A Roti')
    assert.equal(prodB.body.data.name, 'B Roti')

    const listA = await call('GET', '/categories', { auth: a.token })
    assert.deepEqual(listA.body.data.map((c) => c.name), ['A Makanan'])

    // Ubah di A tidak mempengaruhi B
    await call('POST', '/stock-outs', { auth: a.token, body: { product_id: 1, quantity: 3, reason: 'sold' } })
    assert.equal((await call('GET', '/products/1', { auth: a.token })).body.data.stock, 7)
    assert.equal((await call('GET', '/products/1', { auth: b.token })).body.data.stock, 10)

    // Demo tetap data seed
    const demo = await call('GET', '/products/1', { auth: 'demo' })
    assert.equal(demo.body.data.name, 'Beras Ramos 5 kg')
  })

  test('tanpa token / token salah -> 401 NO_PROFILE', async () => {
    for (const auth of [undefined, 'token-ngawur']) {
      for (const p of ['/dashboard', '/products', '/profile', '/notifications']) {
        const r = await call('GET', p, { auth })
        assert.equal(r.status, 401, `${p} ${auth}`)
        assert.equal(r.body.success, false)
        assert.equal(r.body.error.code, 'NO_PROFILE')
      }
    }
    const w = await call('POST', '/categories', { body: { name: 'X' } })
    assert.equal(w.status, 401)
    assert.equal(w.body.error.code, 'NO_PROFILE')

    // health tetap terbuka
    assert.equal((await call('GET', '/health')).status, 200)
  })
})

describe('Penyimpanan file JSON', () => {
  test('data tetap ada setelah store dimuat ulang dari disk (simulasi restart)', async () => {
    const { token } = await createWarung()
    await fillWarung(token, 'P')
    await call('PUT', '/profile', { auth: token, body: { owner_name: 'Pak Budi', warung_name: 'Warung Baru' } })

    store.clearCache() // lupakan semua isi memori, seperti server baru menyala

    const prod = await call('GET', '/products/1', { auth: token })
    assert.equal(prod.status, 200)
    assert.equal(prod.body.data.name, 'P Roti')
    assert.equal(prod.body.data.stock, 10)
    const entries = await call('GET', '/stock-entries', { auth: token })
    assert.equal(entries.body.meta.total, 1)
    const me = await call('GET', '/profile', { auth: token })
    assert.equal(me.body.data.warung_name, 'Warung Baru')
  })

  test('request gagal (4xx) tidak menulis file', async () => {
    const { token } = await createWarung()
    const id = Object.values(JSON.parse(fs.readFileSync(store.tokensFile(), 'utf8')))[0]
    const before = fs.readFileSync(store.warungFile(id), 'utf8')
    const r = await call('POST', '/categories', { auth: token, body: { name: '' } })
    assert.equal(r.status, 400)
    assert.equal(fs.readFileSync(store.warungFile(id), 'utf8'), before)
  })

  test('file rusak -> 500, file TIDAK ditimpa', async () => {
    const { token } = await createWarung()
    const id = Object.values(JSON.parse(fs.readFileSync(store.tokensFile(), 'utf8')))[0]
    fs.writeFileSync(store.warungFile(id), '{ ini bukan json')
    store.clearCache()

    const originalError = console.error
    console.error = () => {} // log error memang diharapkan di test ini
    try {
      const r = await call('GET', '/products', { auth: token })
      assert.equal(r.status, 500)
      assert.equal(r.body.error.code, 'STORAGE_CORRUPT')
      const w = await call('POST', '/categories', { auth: token, body: { name: 'X' } })
      assert.equal(w.status, 500)
    } finally {
      console.error = originalError
    }
    assert.equal(fs.readFileSync(store.warungFile(id), 'utf8'), '{ ini bukan json')
  })

  test('melebihi batas ukuran file -> 413, data di memori kembali seperti di disk', async () => {
    const { token } = await createWarung()
    const before = await call('GET', '/categories', { auth: token })
    assert.equal(before.body.meta.total, 0)

    process.env.MAX_WARUNG_BYTES = '200'
    try {
      const r = await call('POST', '/categories', { auth: token, body: { name: 'Kategori panjang sekali' } })
      assert.equal(r.status, 413)
      assert.equal(r.body.error.code, 'WARUNG_TOO_LARGE')
    } finally {
      delete process.env.MAX_WARUNG_BYTES
    }
    const after = await call('GET', '/categories', { auth: token })
    assert.equal(after.body.meta.total, 0)
  })

  test('mode demo tidak membuat/menulis file apa pun', async () => {
    const r = await call('POST', '/categories', { auth: 'demo', body: { name: 'Kategori Demo' } })
    assert.equal(r.status, 201)
    await call('PATCH', '/debts/1/pay', { auth: 'demo' })
    await call('GET', '/dashboard', { auth: 'demo' })
    assert.deepEqual(listFiles(DATA_DIR), [])

    // Profil demo hanya bisa dibaca
    const me = await call('GET', '/profile', { auth: 'demo' })
    assert.equal(me.body.data.mode, 'demo')
    assert.equal(me.body.data.owner_name, 'Bu Santi')
    const put = await call('PUT', '/profile', { auth: 'demo', body: { owner_name: 'X', warung_name: 'Y' } })
    assert.equal(put.status, 403)
    assert.equal(put.body.error.code, 'DEMO_READONLY')
    assert.equal((await call('DELETE', '/profile', { auth: 'demo' })).status, 403)
    assert.deepEqual(listFiles(DATA_DIR), [])
  })
})

describe('Kode pemulihan & hapus warung', () => {
  test('recover dengan token benar -> profil; salah -> 401 INVALID_TOKEN', async () => {
    const { token } = await createWarung('Warung Pulih')
    store.clearCache()

    const good = await call('POST', '/profile/recover', { body: { token } })
    assert.equal(good.status, 200)
    assert.equal(good.body.data.profile.warung_name, 'Warung Pulih')

    const bad = await call('POST', '/profile/recover', { body: { token: 'salah' } })
    assert.equal(bad.status, 401)
    assert.equal(bad.body.error.code, 'INVALID_TOKEN')
    assert.equal(bad.body.error.field, 'token')

    const empty = await call('POST', '/profile/recover', { body: {} })
    assert.equal(empty.status, 400)
    assert.equal(empty.body.error.field, 'token')
  })

  test('hapus profil menghapus file dan membuat token tidak valid', async () => {
    const a = await createWarung('Warung Hapus')
    const b = await createWarung('Warung Tetap')
    await fillWarung(a.token, 'A')
    const index = JSON.parse(fs.readFileSync(store.tokensFile(), 'utf8'))
    const idA = index[store.hashToken(a.token)]
    assert.ok(fs.existsSync(store.warungFile(idA)))

    const del = await call('DELETE', '/profile', { auth: a.token })
    assert.equal(del.status, 200)
    assert.equal(del.body.data.warung_name, 'Warung Hapus')
    assert.equal(fs.existsSync(store.warungFile(idA)), false)

    const after = await call('GET', '/profile', { auth: a.token })
    assert.equal(after.status, 401)
    assert.equal(after.body.error.code, 'NO_PROFILE')
    assert.equal((await call('POST', '/profile/recover', { body: { token: a.token } })).status, 401)

    // Tetap tidak valid setelah restart, dan warung lain tidak terpengaruh
    store.clearCache()
    assert.equal((await call('GET', '/profile', { auth: a.token })).status, 401)
    assert.equal((await call('GET', '/profile', { auth: b.token })).body.data.warung_name, 'Warung Tetap')
  })
})

describe('Perlindungan', () => {
  test('rate limit membuat warung per IP', async () => {
    process.env.PROFILE_CREATE_LIMIT = '2'
    try {
      await createWarung('W1')
      await createWarung('W2')
      const r = await call('POST', '/profile', { body: { owner_name: 'A', warung_name: 'W3' } })
      assert.equal(r.status, 429)
      assert.equal(r.body.error.code, 'RATE_LIMITED')
    } finally {
      process.env.PROFILE_CREATE_LIMIT = '1000'
    }
  })

  test('batas jumlah warung (MAX_WARUNGS)', async () => {
    process.env.MAX_WARUNGS = '1'
    try {
      await createWarung('Satu-satunya')
      const r = await call('POST', '/profile', { body: { owner_name: 'A', warung_name: 'Kedua' } })
      assert.equal(r.status, 503)
      assert.equal(r.body.error.code, 'WARUNG_LIMIT')
    } finally {
      delete process.env.MAX_WARUNGS
    }
  })

  test('CORS mengizinkan header Authorization dan X-Warung-Mode', async () => {
    const res = await fetch(`${baseUrl}/dashboard`, {
      method: 'OPTIONS',
      headers: {
        Origin: 'http://localhost:5173',
        'Access-Control-Request-Method': 'GET',
        'Access-Control-Request-Headers': 'authorization,x-warung-mode'
      }
    })
    assert.equal(res.status, 204)
    const allowed = res.headers.get('access-control-allow-headers').toLowerCase()
    assert.match(allowed, /authorization/)
    assert.match(allowed, /x-warung-mode/)
  })
})
