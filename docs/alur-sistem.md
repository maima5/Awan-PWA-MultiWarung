# Warung Kita: Alur Sistem, Logika Algoritma & Constraint

Dokumen review untuk tim. Semua isi diambil dari kode di `be/src` dan `fe/src` (bukan dari rencana).
Bagian terakhir, **Temuan untuk direview**, berisi hal-hal yang perlu diputuskan tim.

---

## 1. Gambaran Arsitektur

```mermaid
flowchart LR
    U[Pemilik Warung] --> FE
    subgraph Browser
      FE[Frontend React + Vite<br/>PWA]
      LS[(localStorage<br/>warung.mode, warung.token)]
      SW[Service Worker<br/>Workbox]
    end
    FE --- LS
    FE -- HTTP JSON via axios<br/>+ X-Warung-Mode / Authorization --> SW
    SW -- NetworkFirst untuk /api/* --> BE
    subgraph Backend [Backend Node.js + Express 5]
      R[routes/index.js] --> MW[middleware/workspace.js<br/>resolveWorkspace → req.db]
      MW --> C[controllers/*]
      C --> V[utils/validate.js<br/>services/productRules.js]
      C --> VW[services/views.js<br/>field turunan + join nama]
      MW --> WS[(data/warungStore.js<br/>workspace demo + cache warung pribadi)]
    end
    SEED[data/seed.js<br/>data hardcoded] -- reset saat start --> WS
    WS <-- "baca saat pertama diakses /<br/>tulis setelah request sukses" --> FILES[("DATA_DIR<br/>Azure: /home/data<br/>warungs/&lt;id&gt;.json<br/>tokens.json")]
```

| Lapisan | File | Tugas |
|---|---|---|
| Entry point | `be/src/server.js` | `app.listen(PORT)` untuk lokal / Azure App Service |
| App | `be/src/app.js` | CORS (izinkan header `Authorization`, `X-Warung-Mode`), `express.json()`, header `Cache-Control: no-store` untuk `/api`, 404, error handler |
| Routing | `be/src/routes/index.js` | Peta endpoint. Fungsi `crud()` mendaftarkan 5 endpoint standar. `router.use(resolveWorkspace)` sebelum semua route data |
| Workspace | `be/src/middleware/workspace.js` | Pilih warung dari header → `req.workspace`, `req.db`; simpan ke file setelah request tulis yang sukses |
| Controller | `be/src/controllers/*.js` | Algoritma tiap fitur. Semua memakai `const { db } = req`, tidak ada objek global |
| Validasi | `be/src/utils/validate.js` | Helper yang **melempar error** jika input salah |
| View | `be/src/services/views.js` | Field turunan (`is_low_stock`, `subtotal`, `display_status`, nama hasil join). Menerima `db` sebagai parameter pertama |
| Penyimpanan | `be/src/data/warungStore.js` | Workspace demo (in-memory dari `seed.js`) dan warung pribadi (file JSON + cache `Map`) |
| Akses demo | `be/src/data/store.js` | `db` demo + `reset()`, hanya untuk test |

**Tidak ada framework database.** Mode demo: data di-hardcode di `seed.js`, disalin ke memori saat server start, dan kembali ke awal saat restart. Warung pribadi: objek yang sama strukturnya, disimpan sebagai file `.json` biasa lewat modul `fs`.

---

## 1A. Workspace: Mode Demo vs Warung Pribadi

Setiap request data dijalankan di satu **workspace** = `{ id, mode, profile, db }`, dengan
`db = { categories, products, suppliers, customers, stock_entries, stock_outs, debts }` (struktur tabel sama persis untuk kedua mode).

| | Demo | Warung pribadi |
|---|---|---|
| Header request | `X-Warung-Mode: demo` | `Authorization: Bearer <token>` |
| Isi awal | `seed.js` (Bu Santi) | **Kosong** (tanpa kategori bawaan) |
| Disimpan di | Memori saja, tidak pernah ditulis ke disk | `${DATA_DIR}/warungs/<warungId>.json` |
| Saat server restart | Kembali ke seed | Tetap ada (dibaca ulang dari file) |
| Dilihat oleh | Semua pengunjung | Hanya pemegang token |
| Profil | Tetap "Bu Santi", tidak bisa diubah (403 `DEMO_READONLY`) | Bisa diedit/dihapus |

### Siklus hidup warung pribadi

```mermaid
sequenceDiagram
    participant B1 as Browser A (localStorage)
    participant API as Backend /api
    participant ST as warungStore (cache Map)
    participant D as DATA_DIR (file JSON)
    participant B2 as Browser/HP lain

    Note over B1: Belum ada warung.mode → route guard ke /mulai
    B1->>API: POST /profile { owner_name, warung_name, ... }
    API->>ST: createWarung() → warungId + token acak
    ST->>D: tulis warungs/{id}.json (db kosong) + tokens.json { sha256(token): id }
    API-->>B1: 201 { profile, token }  (token HANYA dikirim sekali ini)
    Note over B1: simpan warung.mode='personal', warung.token

    B1->>API: POST /categories + Authorization: Bearer {token}
    API->>ST: resolveWorkspace: sha256(token) → id → workspace
    ST-->>API: req.db (warung A saja)
    API->>D: sukses (status di bawah 400) → tulis ulang warungs/{id}.json
    API-->>B1: 201 { data }

    B2->>API: POST /profile/recover { token }
    API-->>B2: 200 { profile } → B2 menyimpan token yang sama

    B1->>API: DELETE /profile (setelah ketik nama warung)
    API->>D: hapus entri tokens.json, lalu hapus warungs/{id}.json
    API-->>B1: 200 → token tidak berlaku di semua browser (401 NO_PROFILE)
```

### Endpoint profil

| Method & path | Butuh workspace? | Fungsi |
|---|---|---|
| `POST /profile` | tidak | Body `{ owner_name, warung_name, phone?, address? }` → `201 { profile, token }`. **Token hanya dikirim di sini** |
| `POST /profile/recover` | tidak | Body `{ token }` → `{ profile }`; token salah → 401 `INVALID_TOKEN` (`field: token`) |
| `GET /profile` | ya | Profil warung aktif (`mode`, `owner_name`, `warung_name`, `phone`, `address`, `created_at`, `updated_at`) |
| `PUT /profile` | ya (pribadi) | Edit profil |
| `DELETE /profile` | ya (pribadi) | Hapus warung + filenya; token langsung tidak berlaku |

Validasi profil memakai helper yang sudah ada: `requireText` (nama pemilik & warung, maks. 60 karakter), `requirePhone` (opsional), alamat opsional maks. 200 karakter.

### `resolveWorkspace` (semua `/api/*` kecuali `/health`, `POST /profile`, `/profile/recover`)

```mermaid
flowchart TD
    A[Request /api/...] --> B{X-Warung-Mode: demo?}
    B -- ya --> D[workspace demo]
    B -- tidak --> C{Authorization: Bearer token?}
    C -- tidak --> E401[401 NO_PROFILE]
    C -- ya --> H["sha256(token) ada di tokens.json?"]
    H -- tidak --> E401
    H -- ya --> L["warungId di cache Map?"]
    L -- ya --> P[workspace pribadi]
    L -- tidak --> F["baca warungs/&lt;id&gt;.json"]
    F -- JSON rusak --> E500[500 STORAGE_CORRUPT<br/>file TIDAK ditimpa]
    F -- ok --> P
    D & P --> R["req.workspace, req.db → controller"]
```

### Penyimpanan ke file

- **Load lazy:** file warung dibaca saat pertama diakses, lalu disimpan di `Map` di memori. `tokens.json` juga dibaca sekali.
- **Kapan ditulis:** untuk warung pribadi dan method selain GET, `resolveWorkspace` membungkus `res.json` request itu. Tepat sebelum response dikirim:
  - status `< 400` → seluruh workspace ditulis ke file;
  - status `4xx` → tidak ditulis (validasi selalu terjadi sebelum data diubah);
  - status `5xx` → cache warung dibuang.
- **Atomic write:** `fs.writeFileSync` ke `<file>.<pid>.tmp`, lalu `fs.renameSync` ke nama asli. Jika proses mati di tengah, file lama tetap utuh.
- **Tetap sinkron:** semua operasi file memakai versi `Sync` dan handler tidak memakai `await`, jadi jaminan "satu request selesai penuh sebelum request lain" (bagian 3) tetap berlaku, termasuk penulisan filenya.
- **Gagal menulis / file terlalu besar:** cache warung dibuang lalu dibalas `500 STORAGE_ERROR` / `413 WARUNG_TOO_LARGE`. Request berikutnya membaca ulang file terakhir yang berhasil ditulis, jadi memori kembali sama dengan disk.
- **Token:** `crypto.randomBytes(32).toString('base64url')`. Yang disimpan hanya `sha256(token)` di `tokens.json`. `warungId` = `w_` + 9 byte acak.
- **`nextId` per workspace:** id dihitung dari tabel warung itu sendiri, jadi dua warung sama-sama boleh punya barang id 1 tanpa bentrok.

### Perlindungan sederhana (tanpa library tambahan)

| Env | Default | Jika terlampaui |
|---|---|---|
| `MAX_WARUNGS` | 200 | `503 WARUNG_LIMIT` saat membuat warung |
| `MAX_WARUNG_BYTES` | 2 MB per file | `413 WARUNG_TOO_LARGE`, perubahan dibatalkan |
| `PROFILE_CREATE_LIMIT` | 5 warung baru / IP / jam (in-memory) | `429 RATE_LIMITED` |

Di Azure (`WEBSITE_SITE_NAME` terisi) Express memakai `trust proxy = 1` supaya IP klien diambil dari `X-Forwarded-For`.

---

## 2. Entitas & Relasi

Sejak ada fitur multi-warung, semua data dikelompokkan per **warung** (workspace). Ada dua entitas baru:
**`WARUNG`** (profil + wadah semua tabel) dan **`TOKEN_INDEX`** (kunci akses warung pribadi).
Tujuh entitas lama tidak berubah strukturnya, hanya sekarang selalu berada **di dalam satu warung**.

```mermaid
erDiagram
    WARUNG ||--o| TOKEN_INDEX : "1 token (demo: tidak ada)"
    WARUNG ||--o{ CATEGORY : "memiliki"
    WARUNG ||--o{ PRODUCT : "memiliki"
    WARUNG ||--o{ SUPPLIER : "memiliki"
    WARUNG ||--o{ CUSTOMER : "memiliki"
    WARUNG ||--o{ STOCK_ENTRY : "memiliki"
    WARUNG ||--o{ STOCK_OUT : "memiliki"
    WARUNG ||--o{ DEBT : "memiliki"
    CATEGORY ||--o{ PRODUCT : "category_id"
    PRODUCT ||--o{ STOCK_ENTRY : "product_id"
    SUPPLIER ||--o{ STOCK_ENTRY : "supplier_id"
    PRODUCT ||--o{ STOCK_OUT : "product_id (null jika barang dihapus)"
    CUSTOMER ||--o{ DEBT : "customer_id (null jika pelanggan dihapus)"
    DEBT ||--|{ DEBT_ITEM : "items[] (embedded)"
    PRODUCT ||--o{ DEBT_ITEM : "product_id (null jika barang dihapus)"
    DEBT ||--o{ STOCK_OUT : "debt_id (reason = debt)"

    WARUNG {
        string id PK "w_... (= nama file), demo = 'demo'"
        string mode "demo | personal"
        string owner_name
        string warung_name
        string phone "opsional"
        string address "opsional"
        string created_at
        string updated_at
    }
    TOKEN_INDEX {
        string token_hash PK "sha256(token)"
        string warung_id FK
    }
```

| Entitas | Field | Catatan |
|---|---|---|
| **`warung`** (profil) | id, mode, owner_name, warung_name, phone, address, created_at, updated_at | **Baru.** Satu file per warung pribadi. Demo = satu objek tetap di memori (Bu Santi) |
| **`tokens`** (index) | token_hash → warung_id | **Baru.** Isi `tokens.json`. Token asli hanya ada di browser pemilik (= kode pemulihan) |
| `categories` | id, name | |
| `products` | id, name, category_id, unit, price, stock, min_stock | `stock` hanya berubah lewat transaksi |
| `suppliers` | id, name, phone, address | |
| `customers` | id, name, phone, address | |
| `stock_entries` (Barang Masuk) | id, product_id, supplier_id, quantity, buy_price, date | `subtotal = quantity × buy_price` (dihitung) |
| `stock_outs` (Barang Keluar) | id, product_id, quantity, reason, date, debt_id, product_name? | `reason ∈ {sold, damaged, expired, debt}` |
| `debts` (Kasbon) | id, customer_id, date, due_date, status, amount, items[], customer_name? | `status ∈ {unpaid, paid}` |
| `debts.items[]` | product_id, product_name, unit, price, quantity, subtotal | **Salinan** saat kasbon dicatat |

**Aturan relasi antar-warung:**
- Relasi `WARUNG → tabel` adalah **kepemilikan fisik**: tabel-tabel itu berada di dalam file warungnya, bukan memakai kolom `warung_id`.
- Semua `id` (kategori, barang, dst.) hanya unik **di dalam satu warung**. Warung A dan B sama-sama boleh punya barang `id: 1`.
- Relasi (`category_id`, `product_id`, `supplier_id`, `customer_id`, `debt_id`) **tidak pernah lintas warung**, karena controller hanya melihat `req.db` milik warung yang sedang dipakai.
- Hapus warung = hapus entri di `tokens.json` dan file warungnya, jadi semua data di dalamnya ikut hilang.

### Struktur penyimpanan fisik

```
DATA_DIR/                         lokal: be/data   |   Azure: /home/data
├── tokens.json                   { "<sha256(token)>": "w_Ab12Cd34Ef56" , ... }
└── warungs/
    ├── w_Ab12Cd34Ef56.json       satu file = satu warung
    └── w_Gh78Ij90Kl12.json
```

```jsonc
// warungs/w_Ab12Cd34Ef56.json
{
  "version": 1,
  "profile": { "owner_name": "Pak Budi", "warung_name": "Warung Budi", "phone": null, "address": null,
               "created_at": "2026-12-10T02:14:54.217Z", "updated_at": "2026-12-10T02:14:54.217Z" },
  "db": { "categories": [], "products": [], "suppliers": [], "customers": [],
          "stock_entries": [], "stock_outs": [], "debts": [] }
}
```

Mode demo **tidak** punya file: workspace `demo` dibuat dari `seed.js` di memori saat server menyala.

### Matriks CRUD (endpoint di bawah `/api`)

| Entitas | Create | Read | Update | Delete |
|---|---|---|---|---|
| Kategori | `POST /categories` | `GET /categories`, `/categories/:id` | `PUT /categories/:id` | `DELETE /categories/:id` |
| Barang | `POST /products` | `GET /products`, `/products/:id` | `PUT /products/:id` | `DELETE /products/:id` |
| Pemasok | `POST /suppliers` | `GET /suppliers`, `/suppliers/:id`, `/suppliers/:id/history`, `/supplier-history` | `PUT /suppliers/:id` | `DELETE /suppliers/:id` |
| Pelanggan | `POST /customers` | `GET /customers`, `/customers/:id`, `/customers/:id/debts` | `PUT /customers/:id` | `DELETE /customers/:id` |
| Barang Masuk | `POST /stock-entries` | `GET /stock-entries` | `PUT /stock-entries/:id` | `DELETE /stock-entries/:id` |
| Barang Keluar | `POST /stock-outs` | `GET /stock-outs` | `PUT /stock-outs/:id` | `DELETE /stock-outs/:id` |
| Kasbon | `POST /debts` | `GET /debts` | `PATCH /debts/:id/pay` (hanya lunasi) | `DELETE /debts/:id` |
| Profil warung | `POST /profile` | `GET /profile`, `POST /profile/recover` | `PUT /profile` | `DELETE /profile` |

Endpoint baca gabungan: `GET /dashboard`, `GET /notifications`, `GET /health`.
Semua endpoint di tabel (kecuali `POST /profile`, `/profile/recover`, `/health`) butuh header workspace dan bekerja pada data warung itu saja.

---

## 3. Pola Algoritma Umum (berlaku di semua endpoint tulis)

Setiap controller mengikuti pola **validasi dulu, baru ubah data**:

```mermaid
flowchart TD
    A[Request masuk] --> B[express.json parse body]
    B -- JSON rusak --> E400[400 Format JSON tidak valid]
    B --> W[resolveWorkspace<br/>req.db]
    W -- tanpa/salah token --> E401[401 NO_PROFILE]
    W --> C[Cari record dari :id<br/>findById]
    C -- tidak ada / id bukan angka --> E404[404 ... tidak ditemukan]
    C --> D[Validasi SEMUA field<br/>requireText / requireInt / requireRef / requireDate]
    D -- gagal --> E4xx[throw HttpError 400/404]
    D --> F[Cek aturan bisnis<br/>stok cukup, tidak dipakai, tidak duplikat]
    F -- gagal --> E409[throw HttpError 409]
    F --> G[Ubah db sekaligus<br/>push / Object.assign / splice / stock ±]
    G --> H[Response sukses<br/>data + field turunan dari views.js]
    H --> S[warung pribadi: tulis file JSON<br/>sebelum response dikirim]
    E400 & E401 & E404 & E4xx & E409 --> X[errorHandler → JSON gagal]
```

**Kenapa ini aman:** semua handler bersifat sinkron (tidak ada `await`) dan Node.js berjalan di satu thread. Jadi satu request selalu selesai penuh sebelum request lain diproses, dan tidak ada kondisi di mana data sudah setengah berubah lalu gagal. Penulisan file warung pribadi juga sinkron (`writeFileSync` + `renameSync`) dan terjadi di dalam request yang sama, jadi jaminan ini tetap berlaku.

### Format response

```jsonc
// sukses
{ "success": true, "data": { ... }, "meta": { "page": 1, "per_page": 8, "total": 20, "total_pages": 3 } }
// gagal
{ "success": false, "error": { "message": "...", "field": "quantity", "code": "NEGATIVE_STOCK", "items": [ ... ] } }
```

| Status | Arti | Contoh |
|---|---|---|
| 400 | Input tidak valid | field kosong, bukan bilangan bulat, tanggal di masa depan |
| 401 | Warung tidak dikenali | tanpa header / token salah (`NO_PROFILE`), kode pemulihan salah (`INVALID_TOKEN`) |
| 403 | Tidak boleh di mode ini | ubah/hapus profil demo (`DEMO_READONLY`) |
| 404 | Data tidak ditemukan | id tidak ada, `product_id` merujuk barang yang tidak ada |
| 409 | Bentrok dengan aturan bisnis | stok tidak cukup, nama duplikat, data masih dipakai |
| 413 | Terlalu besar | body dari `express.json()`, atau file warung melebihi batas (`WARUNG_TOO_LARGE`) |
| 429 | Terlalu sering | membuat warung > 5 kali/jam dari IP yang sama (`RATE_LIMITED`) |
| 500 | Error tak terduga / penyimpanan | dicatat ke console; file rusak (`STORAGE_CORRUPT`), gagal tulis (`STORAGE_ERROR`) |
| 503 | Kuota warung penuh | `WARUNG_LIMIT` |

Kode mesin (`error.code`) yang ditangani khusus oleh frontend:

| Code | Dipakai di | Arti |
|---|---|---|
| `NEGATIVE_STOCK` | edit/hapus Barang Masuk | stok akan minus; frontend menawarkan ulang dengan `?force=true` |
| `ITEM_ERRORS` | buat Kasbon | kesalahan per baris barang di `error.items` |
| `DEBT_LINKED` | edit/hapus Barang Keluar | baris milik kasbon, harus diubah lewat menu Kasbon |
| `NO_PROFILE` | semua endpoint data | token tidak berlaku / belum pilih mode; frontend menghapus token dan membuka `/mulai` |
| `INVALID_TOKEN` | `POST /profile/recover` | kode pemulihan salah, ditampilkan di field `token` |
| `DEMO_READONLY` | `PUT/DELETE /profile` | profil demo tidak bisa diubah |

### Aturan validasi umum (`utils/validate.js`)

| Helper | Aturan |
|---|---|
| `isBlank` | `undefined`, `null`, atau string kosong/spasi saja |
| `toInt` | angka atau string angka bulat (boleh negatif) dalam batas *safe integer*; selain itu `NaN` (jadi `"1.5"` dan `"abc"` ditolak) |
| `requireText` | wajib string, di-*trim*, tidak boleh kosong |
| `requireInt(v, min)` | wajib bilangan bulat dan `≥ min` |
| `requireRef` | kosong → 400 "wajib dipilih"; bukan angka → 400; tidak ada → 404 |
| `requireDate` | kosong → **hari ini (WIB)**; wajib `YYYY-MM-DD` dan tanggalnya benar-benar ada (tolak `2024-02-30`); **tidak boleh melebihi hari ini** |
| `optionalDate` | kosong → `null`; format sama, boleh di masa depan (untuk jatuh tempo) |
| `requirePhone` | hanya angka dan spasi, 9–15 digit; spasi ganda dirapikan |
| `getBody` | body harus objek JSON (bukan array) |
| `parsePagination` | `page ≥ 1` (default 1), `1 ≤ per_page ≤ 100` (default 8) |
| `nextId` | `max(id) + 1`, atau 1 jika kosong |

"Hari ini" selalu dihitung per request di zona **Asia/Jakarta** (`utils/date.js`), bukan UTC. Tanggal disimpan sebagai string `YYYY-MM-DD` sehingga perbandingan string = perbandingan kronologis.

---

## 4. Algoritma per Fitur

### 4.1 Kategori (`category.controller.js`)

| Aksi | Algoritma | Constraint |
|---|---|---|
| List | `categories.map(categoryView)` lalu paginate | `product_count` dihitung saat request |
| Create | validasi → `{ id: nextId, name }` → push | nama wajib; **nama unik** (tanpa beda huruf besar/kecil) → 409 |
| Update | findById → validasi (abaikan dirinya sendiri saat cek duplikat) → assign | sama dengan create |
| Delete | findById → hitung barang yang memakai kategori → splice | **ditolak (409) jika masih dipakai ≥ 1 barang** |

### 4.2 Barang (`product.controller.js`, `services/productRules.js`)

| Aksi | Algoritma | Constraint |
|---|---|---|
| List | filter `search` (nama mengandung, case-insensitive) → filter `category_id` → filter `low_stock=true` → paginate | `category_id` harus bilangan bulat ≥ 1 |
| Create | `validateProduct` → `buildProduct` (**stock = 0**) → push | nama, satuan wajib; `price ≥ 1`; `min_stock ≥ 0`; kategori harus ada; **nama unik** → 409. Field `stock` dari client **diabaikan** |
| Update | findById → `validateProduct(body, selfId)` → cek `stock` → assign | jika body mengirim `stock` **berbeda** dari stok sekarang → 400 (stok hanya berubah lewat transaksi) |
| Delete | lihat diagram di bawah | |

```mermaid
flowchart TD
    A[DELETE /products/:id] --> B{Ada Barang Masuk<br/>untuk barang ini?}
    B -- ya --> X1[409 Hapus/ubah catatan barang masuk dulu]
    B -- tidak --> C{Ada kasbon UNPAID<br/>berisi barang ini?}
    C -- ya --> X2[409 Lunasi dulu kasbon]
    C -- tidak --> D[Barang Keluar terkait:<br/>simpan product_name, product_id = null]
    D --> E[Item kasbon terkait:<br/>product_id = null<br/>nama/harga sudah tersalin]
    E --> F[splice barang] --> G[200]
```

**Stok menipis:** `isLowStock(p) = p.stock <= p.min_stock`.

### 4.3 Pemasok (`supplier.controller.js`)

| Aksi | Algoritma | Constraint |
|---|---|---|
| Create / Update | validasi → push / assign | nama & alamat wajib; telepon 9–15 digit. **Tidak ada cek nama duplikat** |
| Delete | hitung Barang Masuk dari pemasok ini → splice | **ditolak (409) jika masih punya Barang Masuk** |
| Riwayat (`/suppliers/:id/history`, `/supplier-history?supplier_id=`) | filter Barang Masuk per pemasok (atau semua) → urut terbaru → `stockEntryView` → paginate | ringkasan `total_transactions`, `total_quantity`, `total_spent = Σ quantity × buy_price` dihitung dari **semua baris**, bukan hanya halaman yang tampil |

### 4.4 Pelanggan (`customer.controller.js`)

| Aksi | Algoritma | Constraint |
|---|---|---|
| List | `customerView` menambah `unpaid_total`; meta menambah `total_unpaid_all` | |
| Create / Update | validasi → push / assign | sama seperti pemasok; tidak ada cek duplikat |
| Delete | cek kasbon unpaid → salin `customer_name` ke kasbon lunas, `customer_id = null` → splice | **ditolak (409) jika masih punya kasbon belum lunas**. Kasbon lunas tetap jadi riwayat |
| Kasbon per pelanggan (`/customers/:id/debts`) | filter kasbon unpaid milik pelanggan, urut terbaru | `total_unpaid = Σ amount` |

### 4.5 Barang Masuk (`stockEntry.controller.js`)

**Create**: `POST /stock-entries` dengan body `{ product_id | new_product, supplier_id, quantity, buy_price, date? }`

```mermaid
flowchart TD
    A[POST /stock-entries] --> B{new_product diisi?}
    B -- ya --> C[validateProduct new_product<br/>error field diberi awalan new_product.]
    B -- tidak --> D[requireRef product_id]
    C & D --> E[requireRef supplier_id<br/>quantity ≥ 1, buy_price ≥ 1<br/>requireDate]
    E -- ada yang gagal --> X[4xx — barang baru TIDAK dibuat]
    E --> F{barang baru?}
    F -- ya --> G[buildProduct stock = 0 → push]
    F -- tidak --> H[pakai barang lama]
    G & H --> I[push entry]
    I --> J[product.stock += quantity<br/>harga jual TIDAK berubah]
    J --> K[201 + stock_before, current_stock, is_low_stock]
```

**Update**: `PUT /stock-entries/:id?force=`

```
validasi product_id, supplier_id, quantity ≥ 1, buy_price ≥ 1, date (kosong = tanggal lama)
jika barang sama:
    stokBaru = stok − qtyLama + qtyBaru
jika barang berbeda:
    stokBarangLama = stokLama − qtyLama
    stokBarangBaru = stokBaru + qtyBaru
jika ada stok < 0:
    force = false → 409 NEGATIVE_STOCK (tidak ada yang berubah)
    force = true  → stok minus dijadikan 0
terapkan stok, assign field entry
```

**Delete**: `DELETE /stock-entries/:id?force=`

```
stokBaru = stok − qty
jika stokBaru < 0: force=false → 409 NEGATIVE_STOCK; force=true → stok = 0
hapus entry
```

`force` hanya menerima `true/1/false/0/kosong`; nilai lain → 400.
Alur di frontend: kirim tanpa `force`. Jika balasan `NEGATIVE_STOCK`, tampilkan peringatan merah (`NegativeStockWarning.jsx`). Jika pengguna setuju, kirim ulang dengan `force=true`.

### 4.6 Barang Keluar (`stockOut.controller.js`)

| Aksi | Algoritma | Constraint |
|---|---|---|
| List | urut terbaru → `stockOutView` (nama barang, satuan, `reason_label`) → paginate | |
| Create | validasi → cek stok → push record (`debt_id = null`) → `stock −= quantity` | `quantity ≥ 1`; `reason ∈ {sold, damaged, expired}` (`debt` ditolak, karena hanya dibuat otomatis oleh Kasbon); **`quantity > stock` → 409** (tidak ada mode paksa) |
| Update | lihat pseudocode | baris kasbon → 409 `DEBT_LINKED` |
| Delete | `stock += quantity` → splice | baris kasbon → 409 `DEBT_LINKED`; barang sudah dihapus → catatan tetap dihapus tanpa mengubah stok |

```
Update PUT /stock-outs/:id
record = cari; jika record.debt_id ≠ null → 409 DEBT_LINKED
validasi product_id, quantity ≥ 1, reason, date (kosong = tanggal lama)
tersedia = stokBarangBaru + (barang sama ? qtyLama : 0)
jika quantity > tersedia → 409 "Stok tidak cukup"
barangLama.stock += qtyLama      (dilewati jika barang lama sudah dihapus)
barangBaru.stock −= quantity
assign field record
```

### 4.7 Kasbon (`debt.controller.js`)

**Create**: `POST /debts` dengan body `{ customer_id, items: [{ product_id, quantity }], date?, due_date? }`

```mermaid
flowchart TD
    A[POST /debts] --> B[requireRef customer_id]
    B --> C[date = requireDate]
    C --> D[due_date = optionalDate atau date + 7 hari]
    D --> E{due_date < date?}
    E -- ya --> X0[400]
    E -- tidak --> F[collectItems]
    F --> F1{items array, 1..20 baris?}
    F1 -- tidak --> X1[400]
    F1 -- ya --> F2[Per baris: cek objek, product_id, barang ada, quantity ≥ 1<br/>KUMPULKAN semua error, jangan berhenti di error pertama]
    F2 --> F3[Gabungkan baris dengan product_id sama<br/>quantity dijumlah]
    F3 --> F4[Cek stok SETELAH digabung]
    F4 --> F5{ada error?}
    F5 -- ya, semua soal stok --> X2[409 ITEM_ERRORS + error.items]
    F5 -- ya, ada yang lain --> X3[400 ITEM_ERRORS + error.items]
    F5 -- tidak --> G[Hitung di SERVER:<br/>price = harga jual saat ini<br/>subtotal = price × qty<br/>amount = Σ subtotal]
    G --> H[push debt status = unpaid<br/>items menyalin nama, satuan, harga]
    H --> I[Per barang: push stock_out reason = debt, debt_id<br/>product.stock −= qty]
    I --> J[201 + stock_out_ids + stok terbaru tiap barang]
```

Constraint penting:
- Harga dan total yang dikirim client **diabaikan**; server selalu menghitung ulang dari harga jual saat ini.
- Item menyimpan **salinan** nama, satuan, dan harga. Jika barang diubah atau dihapus nanti, nota lama tidak berubah.
- Maksimal 20 baris per nota (`MAX_DEBT_ITEMS`).
- Jatuh tempo default = tanggal kasbon + 7 hari (`DEBT_DUE_DAYS`).

**Lunasi**: `PATCH /debts/:id/pay`. Jika sudah `paid` → 409. Jika belum, `status = 'paid'`. **Stok tidak berubah.**

**Hapus (batalkan nota)**: `DELETE /debts/:id`
```
untuk setiap stock_out dengan debt_id = kasbon ini:
    jika barangnya masih ada: stock += quantity
    hapus stock_out
hapus kasbon
```

**Status tampilan** (`displayStatus`):
```
paid                    → "Lunas"
unpaid dan due < hari ini → "Lewat Tempo"
selain itu              → "Belum Lunas"
```

### 4.8 Dashboard (`GET /dashboard`)

Semua angka dihitung saat request, dengan satu nilai `now` untuk seluruh request.

| Field | Rumus |
|---|---|
| `total_products`, `total_categories`, `total_suppliers` | jumlah baris |
| `active_suppliers` | pemasok yang punya Barang Masuk dengan `now − 29 hari ≤ date ≤ now` |
| `total_unpaid` | Σ `amount` kasbon unpaid |
| `debtor_count` | jumlah `customer_id` unik di kasbon unpaid |
| `recent_debts` | 5 kasbon terbaru (urut tanggal, lalu id) |
| `low_stock_products` | barang dengan `stock ≤ min_stock` |

### 4.9 Notifikasi lonceng (`GET /notifications`)

```
unpaid   = kasbon unpaid, urut due_date naik, lalu id
overdue  = unpaid dengan due_date < hari ini       → "lewat tempo N hari"
due_soon = unpaid dengan due_date = hari ini / besok
low_stock = barang stock ≤ min_stock, urut stok naik  → "Stok habis" jika 0
hasil    = overdue + due_soon + low_stock (urutan tetap)
```

---

## 5. Invarian Stok

Stok **hanya** berubah lewat transaksi. Ringkasan efek tiap aksi:

| Aksi | Efek pada `product.stock` | Bisa ditolak karena stok? |
|---|---|---|
| Tambah barang | `= 0` | – |
| Edit barang | tidak berubah (kirim `stock` berbeda → 400) | – |
| Barang Masuk: tambah | `+ qty` | – |
| Barang Masuk: edit | `− qtyLama + qtyBaru` (bisa ke dua barang) | ya, 409 `NEGATIVE_STOCK`, atau `force` → 0 |
| Barang Masuk: hapus | `− qty` | ya, 409 `NEGATIVE_STOCK`, atau `force` → 0 |
| Barang Keluar: tambah | `− qty` | ya, 409 (tanpa mode paksa) |
| Barang Keluar: edit | `+ qtyLama` di barang lama, `− qtyBaru` di barang baru | ya, 409 |
| Barang Keluar: hapus | `+ qty` | – |
| Kasbon: tambah | `− qty` per barang (+ buat Barang Keluar `debt`) | ya, 409 `ITEM_ERRORS` |
| Kasbon: lunasi | tidak berubah | – |
| Kasbon: hapus | `+ qty` per Barang Keluar miliknya | – |

Tanpa `force`, stok **tidak pernah negatif**.
Stok di `seed.js` adalah angka final; Barang Masuk di seed **tidak** dijumlahkan ulang ke stok.

---

## 6. Alur Frontend

```mermaid
flowchart TD
    O[Buka aplikasi] --> G{localStorage<br/>warung.mode?}
    G -- kosong --> M["/mulai<br/>form Buat Warung / kode pemulihan"]
    M -- "POST /profile atau /profile/recover" --> T["simpan warung.mode = personal<br/>+ warung.token<br/>hapus api-cache"]
    T --> APP
    G -- "personal / demo" --> APP["Layout + halaman<br/>key = workspace aktif"]
    APP -- "401 NO_PROFILE" --> X["hapus token + api-cache"] --> M
```

```mermaid
sequenceDiagram
    participant U as Pengguna
    participant P as Halaman (React)
    participant A as services/api.js (axios)
    participant SW as Service Worker
    participant B as Backend
    participant F as File warung (JSON)

    U->>P: buka /barang-keluar
    P->>A: getStockOuts({page})
    A->>A: interceptor: + Authorization: Bearer {token}<br/>(demo: X-Warung-Mode: demo)
    A->>SW: GET {VITE_API_URL}/api/stock-outs
    SW->>B: NetworkFirst (timeout 5 dtk)
    B->>B: resolveWorkspace → req.db warung ini
    B-->>SW: { success, data, meta }
    SW-->>A: response (disimpan di api-cache 24 jam)
    A-->>P: unwrap → { data, meta }
    U->>P: simpan form
    P->>A: POST/PUT/DELETE (+ header yang sama)
    A->>B: request tulis
    B->>F: sukses → tulis file (tmp + rename)
    B-->>A: 2xx
    A-->>P: sukses → dispatch event DATA_CHANGED
    Note over P: Notifications.jsx mendengar DATA_CHANGED<br/>→ lonceng di-refresh tanpa reload
```

- Semua request lewat satu instance axios (`services/api.js`). Interceptor **request** menambahkan header workspace dari `localStorage` (`warung.mode = 'demo' | 'personal'`, `warung.token`). Interceptor **response** menolak response yang tidak berbentuk `{ success, ... }` (biasanya `VITE_API_URL` salah), dan untuk `401 NO_PROFILE` menghapus token, menghapus cache API, lalu mengarahkan ke `/mulai`. Ini hanya terjadi jika workspace masih sama dengan saat request dikirim, jadi balasan dari request lama tidak menghapus token baru.
- **Route guard** (`App.jsx`): jika belum ada mode, semua halaman diarahkan ke `/mulai`. `/mulai` tampil tanpa sidebar dan langsung berisi form Buat Warung, plus link "Punya kode pemulihan?". Pilihan demo tidak ditawarkan di UI karena versi demo sudah ada di deployment Azure terpisah; mode demo tetap didukung backend dan frontend (mis. browser yang masih menyimpan `warung.mode = 'demo'`).
- **`WorkspaceProvider`** (`components/Workspace.jsx`) menyimpan mode, token, dan profil aktif. Nama di sidebar & header diambil dari profil (demo = "Bu Santi"), dan badge **DEMO** tampil di header saat mode demo. Layout diberi `key` per workspace, jadi saat ganti warung semua halaman & lonceng dimuat ulang.
- **Halaman `/profil`:** edit profil, kode pemulihan (tersembunyi, tombol Tampilkan & Salin), Keluar (hapus token dari browser saja), Hapus permanen (ketik nama warung). Di mode demo: info demo + tombol "Buat warung saya sendiri".
- **Warung kosong:** Dashboard menampilkan langkah awal (Kategori → Pemasok → Barang Masuk) dan setiap tabel punya pesan "Belum ada …".
- Error ditampilkan per field memakai `error.field` dari backend.
- **PWA**: `vite-plugin-pwa` membuat manifest dan service worker (`registerType: autoUpdate`). GET `/api/*` memakai **NetworkFirst**: coba jaringan dulu, dan jika offline atau lewat 5 detik, pakai cache (maks. 50 entri, 24 jam). Cache `api-cache` hanya dibedakan per **URL**, bukan header. Karena itu frontend memanggil `caches.delete('api-cache')` setiap ganti mode, keluar, atau hapus warung, supaya data warung lain tidak tampil saat offline.
- `OfflineBanner.jsx` muncul saat `navigator.onLine = false`.
- Routing memakai `BrowserRouter`. Karena itu hosting butuh *fallback* ke `index.html`. Di Azure App Service ini diatur oleh startup command `pm2 serve /home/site/wwwroot --no-daemon --spa`; di Vercel oleh `fe/vercel.json`.

### Deployment Azure

| Komponen | Resource | URL |
|---|---|---|
| Resource group | `WARUNG-KITA_group` | |
| App Service Plan | `warung-kita-plan` (Linux, **F1 Free**, Indonesia Central) | |
| Backend | Web App `warung-kita-profil-be` (Node 24 LTS, `npm start`, `DATA_DIR=/home/data`) | https://warung-kita-profil-be.azurewebsites.net |
| Frontend | Web App `warung-kita-profil-fe` (Node 24 LTS, `pm2 serve … --spa`) | https://warung-kita-profil-fe.azurewebsites.net |
| Versi demo lama | `warung-kita-be` / `warung-kita-fe` (repo `Awan-PWA-AWS`, tanpa profil) | https://warung-kita-fe.azurewebsites.net |

Environment variable backend: `CORS_ORIGIN`, `SCM_DO_BUILD_DURING_DEPLOYMENT=true`, `DATA_DIR=/home/data` (opsional: `MAX_WARUNGS`, `MAX_WARUNG_BYTES`, `PROFILE_CREATE_LIMIT`).
`/home` di App Service Linux persisten dan tidak ditimpa zip deploy, sedangkan `/home/site/wwwroot` ditimpa. Jika backend di-scale out ke lebih dari 1 instance, `/home` dipakai bersama tetapi cache memori tiap instance bisa basi. Tetap pakai 1 instance (lihat panduan bagian 8).
Frontend membaca URL backend dari `fe/.env.production` saat build.
Static Web Apps tidak dipakai karena tidak tersedia di region yang diizinkan langganan Azure for Students kampus.

---

## 7. Fitur yang Melibatkan ≥ 2 Entitas

| Fitur | Deskripsi | Entitas terlibat |
|---|---|---|
| Catat Kasbon | Satu nota berisi banyak barang. Stok berkurang dan Barang Keluar dibuat otomatis | Customer, Product, Debt, Stock Out |
| Hapus Kasbon | Membatalkan nota, mengembalikan stok, menghapus Barang Keluar terkait | Debt, Stock Out, Product, Customer |
| Barang Masuk (+ barang baru) | Mencatat stok datang dari pemasok, bisa sekaligus membuat barang baru | Stock Entry, Product, Supplier, Category |
| Barang Keluar | Mengurangi stok dengan alasan terjual/rusak/kedaluwarsa | Stock Out, Product |
| Riwayat Pemasok | Riwayat & total belanja per pemasok | Supplier, Stock Entry, Product |
| Dashboard | Ringkasan stok, kasbon, pemasok aktif | Semua entitas |
| Notifikasi | Kasbon lewat/dekat tempo + stok menipis | Debt, Customer, Product |
| Hapus Barang / Pelanggan | Ditolak jika masih dipakai; riwayat tetap menyimpan nama | Product/Customer, Stock Entry, Stock Out, Debt |

---

## 8. Temuan untuk Direview

Hal-hal ini bukan error yang membuat aplikasi crash. Ini perilaku yang **perlu diputuskan tim**: dibiarkan (dan dijelaskan di laporan) atau diperbaiki.

| # | Temuan | Dampak | Opsi |
|---|---|---|---|
| 1 | **Sudah ditangani: data warung pribadi disimpan di file JSON** | Mode demo tetap in-memory (kembali ke seed saat restart/tidur, dipakai bersama). Warung pribadi permanen di `/home/data`. Sisa risiko: cache per instance jika scale out, dan Vercel/Lambda tidak punya disk persisten | Tetap 1 instance; set `DATA_DIR=/home/data`. Jelaskan di laporan bahwa ini file JSON biasa, bukan database |
| 2 | **Kasbon di seed tidak punya Barang Keluar** (`stock_outs: []`) | Halaman Barang Keluar kosong padahal ada 5 kasbon. Menghapus kasbon seed **tidak** mengembalikan stok, sedangkan kasbon baru mengembalikan stok | Tambahkan baris `stock_outs` dengan `reason: 'debt'` di seed untuk kasbon 1–5 |
| 3 | **Kasbon tidak bisa diedit** (barang, jumlah, pelanggan, jatuh tempo) | Update hanya "lunasi". Salah input harus dihapus lalu dibuat ulang | Tambah `PUT /debts/:id` atau jelaskan "lunasi" sebagai operasi Update |
| 4 | **Lunasi tidak bisa dibatalkan** | Salah klik "Lunas" tidak bisa dikoreksi | Tambah endpoint batal lunas, atau konfirmasi di UI |
| 5 | **Menghapus kasbon yang sudah LUNAS juga mengembalikan stok** | Barang yang sudah diambil dan dibayar seolah kembali ke rak | Tolak hapus kasbon `paid`, atau hapus tanpa mengembalikan stok |
| 6 | **`force=true` membuat stok = 0** saat edit/hapus Barang Masuk | Stok tidak lagi cocok dengan riwayat transaksi | Sudah ada peringatan di UI; pastikan ini memang disengaja |
| 7 | **Nama pemasok & pelanggan boleh duplikat** | Kategori dan barang dicek unik, pemasok dan pelanggan tidak | Tambah cek duplikat jika perlu konsisten |
| 8 | **Barang tidak bisa dihapus selama masih punya Barang Masuk** | Untuk menghapus barang, semua catatan Barang Masuk-nya harus dihapus dulu (dan itu mengurangi stok) | Sengaja, demi menjaga riwayat; jelaskan di laporan |
| 9 | **ID dipakai ulang** (`nextId = max + 1`) | Jika baris dengan id terbesar dihapus, data baru mendapat id yang sama | Kecil; bisa pakai counter per tabel |
| 10 | **Tanggal kasbon & jatuh tempo boleh di masa lalu** | Kasbon baru bisa langsung "Lewat Tempo" | Sengaja (untuk mencatat kasbon lama) atau batasi |
| 11 | **Identitas per browser lewat token, bukan login berpassword** | Nama pemilik diambil dari profil (demo = Bu Santi). Siapa pun yang memegang kode pemulihan bisa membuka warung; kode tidak bisa diganti. Jika data browser dihapus tanpa menyimpan kode, warung tidak bisa dibuka lagi | Sebutkan sebagai batasan. Pengembangan: login berpassword / ganti token |
| 12 | **Offline hanya bisa membaca** | Saat offline, data GET diambil dari cache (bisa basi s/d 24 jam); simpan/ubah gagal | Sebutkan sebagai batasan PWA, atau tambah antrian sinkronisasi |
| 13 | **Halaman di luar jangkauan** (`page > total_pages`) | Mengembalikan daftar kosong, bukan error | Biasanya tidak masalah |

---

*Sumber: `be/src/**`, `fe/src/**`, `fe/vite.config.js`. Test otomatis: `cd be && npm test` (88 test: 73 fitur di mode demo + 15 workspace/profil).*
