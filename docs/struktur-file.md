# Struktur Folder & File Warung Kita

Dokumen ini menjelaskan **setiap folder dan file** di `be/` (backend) dan `fe/` (frontend): gunanya apa, dan dipakai oleh siapa.
Gambaran besar sistem ada di [`panduan-sistem.md`](panduan-sistem.md), detail algoritma di [`alur-sistem.md`](alur-sistem.md).

```
Awan-PWA-MultiWarung/
├── be/      Backend: REST API Node.js + Express 5 (data per warung, file JSON)
├── fe/      Frontend: React + Vite, berbentuk PWA (dibuka di browser / di-install)
├── docs/    Dokumentasi (panduan, alur sistem, dokumen ini)
└── .gitignore
```

---

## Jejak satu request (untuk memahami urutan file)

Contoh: pengguna menambah kategori di halaman Kategori.

```
fe/src/pages/Kategori.jsx                  halaman, buka modal form
 └ fe/src/pages/kategori/CategoryFormModal.jsx   form, panggil createCategory()
    └ fe/src/services/categoryService.js     POST /api/categories
       └ fe/src/services/api.js              tambah header Authorization: Bearer <token>
          │   (HTTPS ke backend)
be/src/server.js → be/src/app.js           CORS, parse JSON
 └ be/src/routes/index.js                  cocokkan URL → controller
    └ be/src/middleware/workspace.js       token → warung (req.db), siapkan simpan ke file
       └ be/src/controllers/category.controller.js   validasi + ubah data
          ├ be/src/utils/validate.js         cek input
          ├ be/src/services/views.js         bentuk response (product_count)
          └ be/src/utils/response.js         { success, data, meta }
       └ be/src/data/warungStore.js          tulis DATA_DIR/warungs/<id>.json
```

---

# BACKEND (`be/`)

## Root `be/`

| File / Folder | Guna |
|---|---|
| `package.json` | Identitas proyek backend, daftar library (`express`, `cors`, `dotenv`; dev: `nodemon`) dan perintah: `npm start` (jalankan server), `npm run dev` (jalankan + auto-restart saat file berubah), `npm test` (jalankan semua test). Juga syarat Node ≥ 20 |
| `package-lock.json` | Versi pasti setiap library yang terpasang, supaya `npm install` di laptop lain / Azure menghasilkan versi yang sama. Dibuat otomatis oleh npm, jangan diedit manual |
| `.env.example` | Contoh variabel lingkungan: `PORT`, `CORS_ORIGIN`, `DATA_DIR`, `MAX_WARUNGS`, `MAX_WARUNG_BYTES`, `PROFILE_CREATE_LIMIT`. Salin menjadi `.env` untuk dipakai lokal (`.env` tidak di-commit) |
| `vercel.json` | Konfigurasi opsional jika backend di-deploy ke Vercel: semua URL diarahkan ke `api/index.js`. **Tidak dipakai** di Azure |
| `api/` | Folder khusus Vercel (lihat di bawah) |
| `src/` | Seluruh kode backend |
| `test/` | Test otomatis |

### `be/api/`

| File | Guna |
|---|---|
| `index.js` | Entry point untuk Vercel (serverless). Hanya mengekspor `src/app.js`. Deploy utama tetap Azure (`src/server.js`) |

## `be/src/` (kode backend)

| File | Guna |
|---|---|
| `server.js` | **Titik mulai** server (`npm start`). Menyalakan `app` di `PORT` (Azure mengisi sendiri, lokal 3000) dan mencetak lokasi `DATA_DIR` |
| `app.js` | Merakit aplikasi Express: CORS (origin dari `CORS_ORIGIN`, header `Authorization` & `X-Warung-Mode` diizinkan), `express.json()`, header `Cache-Control: no-store` untuk `/api`, `trust proxy` di Azure, route `/api`, halaman `/`, 404, dan error handler. Dipisah dari `server.js` supaya test bisa memakai app tanpa membuka port tetap |

### `be/src/config/`

| File | Guna |
|---|---|
| `index.js` | Konstanta aplikasi: zona waktu `Asia/Jakarta`, jumlah data per halaman (8, maks. 100), jatuh tempo kasbon default 7 hari, maks. 20 barang per kasbon, batas "pemasok aktif" 30 hari, daftar alasan barang keluar & labelnya |

### `be/src/routes/`

| File | Guna |
|---|---|
| `index.js` | **Peta semua endpoint** `/api/...` → fungsi controller. Urutannya penting: `/health`, `POST /profile`, `POST /profile/recover` tanpa token; lalu `router.use(resolveWorkspace)`; lalu semua endpoint data (kategori, barang, pemasok, pelanggan, barang masuk/keluar, kasbon, dashboard, notifikasi, profil). Fungsi `crud()` mendaftarkan 5 endpoint standar sekaligus |

### `be/src/middleware/` (dijalankan sebelum/sesudah controller)

| File | Guna |
|---|---|
| `workspace.js` | **Penentu warung** untuk setiap request. Membaca header `X-Warung-Mode: demo` atau `Authorization: Bearer <token>`, mencari warungnya, lalu mengisi `req.workspace` dan `req.db`. Token salah → 401 `NO_PROFILE`. Untuk request tulis (POST/PUT/PATCH/DELETE) di warung pribadi, data **ditulis ke file** tepat sebelum response sukses dikirim |
| `errorHandler.js` | Mengubah semua error menjadi format seragam `{ success: false, error: { message, field, code?, items? } }`. Error tak terduga dicatat ke console dan dibalas 500 |

### `be/src/controllers/` (logika tiap fitur)

Setiap fungsi controller mengambil data warung dari `req.db`, memvalidasi input dulu, baru mengubah data.

| File | Fitur | Endpoint |
|---|---|---|
| `profile.controller.js` | Profil warung & identitas per browser: buat warung (dapat token), pulihkan dengan kode, lihat/edit/hapus profil. Ada rate limit pembuatan warung per IP | `/profile`, `/profile/recover` |
| `dashboard.controller.js` | Ringkasan dashboard: total barang/kategori/pemasok, pemasok aktif, total kasbon belum lunas, 5 kasbon terbaru, barang stok menipis | `GET /dashboard` |
| `notification.controller.js` | Isi lonceng: kasbon lewat tempo, jatuh tempo hari ini/besok, stok menipis | `GET /notifications` |
| `category.controller.js` | Kategori: CRUD, nama unik, tidak bisa dihapus jika masih dipakai barang | `/categories` |
| `product.controller.js` | Barang: CRUD, cari & filter, stok tidak bisa diubah langsung, aturan hapus barang | `/products` |
| `supplier.controller.js` | Pemasok: CRUD + riwayat barang masuk per pemasok & total belanja | `/suppliers`, `/supplier-history` |
| `customer.controller.js` | Pelanggan: CRUD + daftar kasbon belum lunas per pelanggan | `/customers` |
| `stockEntry.controller.js` | Barang Masuk: catat (stok bertambah, bisa sekaligus membuat barang baru), edit, hapus, peringatan stok minus (`force`) | `/stock-entries` |
| `stockOut.controller.js` | Barang Keluar: catat (stok berkurang, ditolak jika stok kurang), edit, hapus. Baris milik kasbon dikunci | `/stock-outs` |
| `debt.controller.js` | Kasbon: satu nota banyak barang (stok berkurang + Barang Keluar otomatis), lunasi, hapus (stok kembali) | `/debts` |

### `be/src/services/` (aturan bersama antar-controller)

| File | Guna |
|---|---|
| `views.js` | Membentuk data untuk response: field turunan (`is_low_stock`, `subtotal`, `display_status`, `unpaid_total`, `product_count`) dan nama hasil gabungan (nama kategori, pemasok, pelanggan). Menerima `db` warung sebagai parameter |
| `productRules.js` | Validasi & pembuatan objek barang. Dipakai bersama oleh tambah/edit Barang dan Barang Masuk dengan barang baru, supaya aturannya sama persis |

### `be/src/utils/` (alat bantu kecil)

| File | Guna |
|---|---|
| `validate.js` | Helper validasi yang **melempar error** jika input salah (`requireText`, `requireInt`, `requireRef`, `requireDate`, `requirePhone`, `getBody`, ...), plus `nextId`, `findById`, pagination |
| `httpError.js` | Kelas `HttpError` (status, pesan, field, code) dan pintasan `badRequest` (400), `notFound` (404), `conflict` (409) |
| `response.js` | Pembentuk response seragam: `ok()` (200), `created()` (201), `fail()` (gagal) |
| `date.js` | Tanggal "hari ini" dalam zona WIB, cek format `YYYY-MM-DD`, tambah/kurang hari |

### `be/src/data/` (data & penyimpanan, tanpa database)

| File | Guna |
|---|---|
| `warungStore.js` | **Inti penyimpanan.** Mengelola workspace demo (di memori dari `seed.js`) dan warung pribadi (file `DATA_DIR/warungs/<id>.json` + cache di memori). Membuat warung & token, mencari warung dari token (`tokens.json` berisi hash token), menulis file secara aman (file sementara lalu rename), menghapus warung, dan menerapkan batas jumlah/ukuran warung |
| `seed.js` | Data contoh **Warung Bu Santi** yang di-hardcode (4 kategori, 8 barang, 4 pemasok, 5 pelanggan, barang masuk, 5 kasbon). Hanya untuk mode demo; tanggal dihitung relatif terhadap hari ini |
| `store.js` | Pintasan ke data demo (`db` dan `reset()`). Hanya dipakai test, controller tidak memakainya |

## `be/test/`

| File | Guna |
|---|---|
| `api.test.js` | 73 test semua fitur (kategori, barang, stok, kasbon, notifikasi, tanggal, dll.) memakai mode demo. Data di-reset ke seed sebelum tiap test |
| `profile.test.js` | 15 test fitur multi-warung: buat warung, isolasi data antar token, 401 tanpa token, data tetap ada setelah "restart", kode pemulihan, hapus warung, mode demo tidak menulis file, file rusak, batas ukuran, rate limit, CORS |

Keduanya dijalankan dengan `npm test` dan memakai folder data sementara (tidak menyentuh `be/data`).

---

# FRONTEND (`fe/`)

## Root `fe/`

| File / Folder | Guna |
|---|---|
| `package.json` | Identitas proyek frontend, library (`react`, `react-dom`, `react-router-dom`, `axios`, `lucide-react`; dev: `vite`, `@vitejs/plugin-react`, `vite-plugin-pwa`) dan perintah `npm run dev` / `npm run build` / `npm run preview` |
| `package-lock.json` | Versi pasti library frontend (otomatis dari npm) |
| `index.html` | Halaman HTML tunggal tempat React dipasang (`<div id="root">`). Memuat font Poppins, `tokens.css` lebih dulu, dan skrip kecil yang memasang tema terang/gelap sebelum aplikasi tampil (tanpa kedipan) |
| `vite.config.js` | Konfigurasi build Vite + **PWA**: manifest (nama, warna, ikon), service worker, dan cache data API (`api-cache`, NetworkFirst, 24 jam) |
| `.env.example` | Contoh `VITE_API_URL` (alamat backend) untuk lokal |
| `.env.production` | `VITE_API_URL` yang dipakai saat `npm run build`: alamat backend Azure (`warung-kita-profil-be`). Bukan rahasia |
| `vercel.json` | Opsional untuk Vercel: semua URL diarahkan ke `index.html` (supaya refresh di `/barang` tidak 404). Di Azure fungsi ini dilakukan `pm2 serve --spa` |
| `public/` | File statis yang disalin apa adanya ke hasil build |
| `src/` | Seluruh kode frontend |

### `fe/public/`

| File | Guna |
|---|---|
| `favicon.svg` | Ikon kecil di tab browser |
| `icons/icon-192.png`, `icons/icon-512.png` | Ikon aplikasi PWA (layar utama HP, daftar aplikasi) |
| `icons/maskable-512.png`, `icons/icon-512-maskable.png` | Ikon PWA versi *maskable* (bisa dipotong bulat/kotak oleh Android) |
| `icons/apple-touch-icon.png` | Ikon saat "Add to Home Screen" di iPhone |

## `fe/src/` (kode frontend)

| File | Guna |
|---|---|
| `main.jsx` | **Titik mulai** React: memasang `BrowserRouter`, `ErrorBoundary`, `WorkspaceProvider`, `App`, dan file CSS |
| `App.jsx` | Daftar halaman (route) dan **penjaga akses**: jika browser belum punya warung → `/mulai`; selain itu tampilkan layout (sidebar + halaman). Layout diberi `key` per warung supaya semua dimuat ulang saat ganti warung |

### `fe/src/services/` (komunikasi dengan backend & penyimpanan browser)

| File | Guna |
|---|---|
| `api.js` | **Satu-satunya pintu ke backend** (axios). Menambahkan header token/mode ke setiap request, memeriksa bentuk response, memberi sinyal `DATA_CHANGED` setelah data berubah, menangani `401 NO_PROFILE` (hapus token → `/mulai`), dan mengubah error menjadi pesan yang mudah dibaca |
| `workspace.js` | Membaca/menyimpan `warung.mode` & `warung.token` di `localStorage`, dan menghapus cache API service worker saat ganti warung |
| `profileService.js` | Panggilan API profil: buat warung, pulihkan dengan kode, lihat/edit/hapus profil |
| `dashboardService.js` | Ambil ringkasan dashboard (selalu dari server) |
| `notificationService.js` | Ambil isi lonceng notifikasi |
| `categoryService.js` | CRUD kategori |
| `productService.js` | CRUD barang + cari/filter/stok menipis |
| `supplierService.js` | CRUD pemasok + riwayat pemasok |
| `customerService.js` | CRUD pelanggan + kasbon per pelanggan |
| `stockEntryService.js` | Barang masuk: daftar, catat, edit, hapus (`force`) |
| `stockOutService.js` | Barang keluar: daftar, catat, edit, hapus |
| `debtService.js` | Kasbon: daftar, catat nota, lunasi, hapus |

### `fe/src/components/` (bagian tampilan yang dipakai banyak halaman)

| File | Guna |
|---|---|
| `Workspace.jsx` | **Context warung aktif**: mode, token, profil (nama pemilik & warung). Menyediakan fungsi masuk warung, keluar, dan memuat profil dari server. Dipakai Navbar, Mulai, Profil, App |
| `Navbar.jsx` | Sidebar (menu kiri + nama pemilik) dan Topbar (judul, badge DEMO, tombol tema, lonceng notifikasi, nama pemilik yang bisa diklik ke Profil) |
| `AppLayout.jsx` | Pembungkus setiap halaman: Topbar + area konten |
| `Notifications.jsx` | Sumber data lonceng untuk semua halaman; dimuat ulang saat pindah halaman dan setiap ada data berubah |
| `OfflineBanner.jsx` | Pita peringatan saat perangkat offline |
| `ErrorBoundary.jsx` | Mencegah layar putih kosong jika terjadi error tampilan; menampilkan pesan yang bisa dibaca |

### `fe/src/components/ui/` (komponen dasar, satu gaya untuk semua halaman)

| File | Guna |
|---|---|
| `index.js` | Mengekspor semua komponen UI dari satu tempat |
| `Button.jsx` | Tombol (primary oranye, secondary, danger, edit/hapus di tabel, link) |
| `Card.jsx` | Kartu putih dengan judul/aksi/kaki |
| `Table.jsx` | Tabel standar, baris status (memuat/kosong), pager halaman, nomor baris `01, 02` |
| `Field.jsx` | Label + input/textarea/select + pesan error per field |
| `MoneyInput.jsx` | Input uang berformat ribuan otomatis (`20.000`) |
| `Stepper.jsx` | Input jumlah `[-] angka [+]` |
| `SearchSelect.jsx` | Kotak pilih dengan pencarian (pilih barang/pelanggan/pemasok) |
| `Modal.jsx` | Kerangka jendela modal (tutup dengan Esc/klik latar/X) + area tombol |
| `PageHeader.jsx` | Judul + subjudul halaman + tombol di kanan |
| `Tabs.jsx` | Tab pilihan (mis. filter status kasbon) |
| `Badge.jsx` | Label status kecil (Lunas, Lewat Tempo, Stok menipis, nominal) |
| `Note.jsx` | Kotak keterangan (netral, sukses, peringatan, bahaya) |
| `Toast.jsx` | Pesan singkat berhasil/gagal yang hilang sendiri |
| `Avatar.jsx` | Inisial nama dalam kotak (mis. "BS") |
| `Spinner.jsx` | Animasi memuat |
| `SidebarItem.jsx` | Satu item menu sidebar (aktif = oranye) |
| `ThemeToggle.jsx` | Tombol Mode Malam / Mode Terang |
| `theme.js` | Logika menyimpan & mengganti tema (`localStorage: warung-theme`) |
| `icons.js` | Ukuran ikon standar (16px & 20px) |

### `fe/src/pages/` (satu file = satu halaman/menu)

| File | Halaman | Guna |
|---|---|---|
| `Mulai.jsx` | `/mulai` | Halaman awal tanpa sidebar: form **Buat Warung** dan form **kode pemulihan** |
| `Profil.jsx` | `/profil` | Edit profil warung, **kode pemulihan** (Tampilkan/Salin), Keluar, Hapus warung. Di mode demo: info demo |
| `Dashboard.jsx` | `/dashboard` | Ringkasan angka, kasbon terbaru, stok menipis, tombol perbarui data; langkah awal jika warung masih kosong |
| `Barang.jsx` | `/barang` | Daftar barang, cari, filter kategori & stok menipis, tambah/edit/hapus |
| `Kategori.jsx` | `/kategori` | Daftar kategori + jumlah barang, tambah/edit/hapus |
| `Pemasok.jsx` | `/pemasok` | Daftar pemasok, tambah/edit/hapus, lihat riwayat |
| `Pelanggan.jsx` | `/pelanggan` | Daftar pelanggan + kasbon belum lunas, tambah/edit/hapus |
| `BarangMasuk.jsx` | `/barang-masuk` | Form catat stok datang (bisa barang baru) + riwayat, edit/hapus |
| `BarangKeluar.jsx` | `/barang-keluar` | Form catat barang terjual/rusak/kedaluwarsa + riwayat, edit/hapus |
| `Kasbon.jsx` | `/kasbon` | Form nota kasbon + daftar kasbon dengan filter pelanggan/status, lunasi, hapus |
| `RiwayatPemasok.jsx` | `/riwayat-pemasok` | Riwayat barang masuk & total belanja per pemasok |
| `NotFound.jsx` | lainnya | Halaman "tidak ditemukan" |

Subfolder `pages/<nama>/` berisi bagian-bagian yang hanya dipakai satu halaman:

| Folder | File | Guna |
|---|---|---|
| `profil/` | `ProfileForm.jsx` | Form profil (nama pemilik, nama warung, telepon, alamat) dengan error per field; dipakai di Mulai & Profil |
| | `LeaveModal.jsx` | Konfirmasi **Keluar dari warung** (hapus token dari browser saja) |
| | `DeleteWarungModal.jsx` | Konfirmasi **Hapus warung permanen** (harus mengetik nama warung) |
| `dashboard/` | `StatCard.jsx` | Kartu angka ringkasan |
| | `RecentDebts.jsx` | Daftar 5 kasbon terbaru |
| | `LowStockCard.jsx` | Daftar barang stok menipis |
| | `RefreshModal.jsx` | Modal hasil tombol "Perbarui data" (memuat / ada perubahan / tidak berubah / gagal) |
| | `refresh.js` | Alur tombol perbarui: ambil data baru + jeda minimal, tentukan status |
| | `diff.js` | Membandingkan data lama vs baru menjadi daftar perubahan |
| | `format.js` | Format khusus dashboard (`Rp427,5 rb`, tanggal, jam WIB, warna status) |
| `barang/` | `ProductFormModal.jsx` | Form tambah/edit barang |
| | `DeleteProductModal.jsx` | Konfirmasi hapus barang |
| `kategori/` | `CategoryFormModal.jsx` | Form tambah/edit kategori |
| | `DeleteCategoryModal.jsx` | Konfirmasi hapus kategori (ditolak jika masih punya barang) |
| `pemasok/` | `SupplierFormModal.jsx` | Form tambah/edit pemasok |
| | `DeleteSupplierModal.jsx` | Konfirmasi hapus pemasok |
| | `SupplierHistoryModal.jsx` | Riwayat barang masuk satu/semua pemasok |
| `pelanggan/` | `CustomerFormModal.jsx` | Form tambah/edit pelanggan |
| | `DeleteCustomerModal.jsx` | Konfirmasi hapus pelanggan |
| | `CustomerDebtModal.jsx` | Daftar kasbon belum lunas milik satu pelanggan |
| `barang-masuk/` | `StockEntryFormModal.jsx` | Edit catatan barang masuk (dengan pratinjau stok) |
| | `DeleteStockEntryModal.jsx` | Konfirmasi hapus catatan barang masuk |
| | `NegativeStockWarning.jsx` | Peringatan stok akan minus; pilih batal atau lanjut (stok jadi 0) |
| | `StockPreview.jsx` | Kotak pratinjau stok sebelum → sesudah |
| | `stockMath.js` | Hitungan perubahan stok untuk pratinjau (fungsi murni) |
| `barang-keluar/` | `StockOutFormModal.jsx` | Edit catatan barang keluar |
| | `DeleteStockOutModal.jsx` | Konfirmasi hapus catatan barang keluar (stok dikembalikan) |
| `kasbon/` | `DebtForm.jsx` | Form catat kasbon berbentuk nota (pelanggan + banyak barang) |
| | `DebtSummaryModal.jsx` | Ringkasan nota sebelum disimpan ("Periksa lagi" / "Ya, simpan") |
| | `DebtDetailModal.jsx` | Rincian satu nota kasbon |
| | `Nota.jsx` | Tampilan nota (dipakai ringkasan & rincian) |
| | `PayDebtModal.jsx` | Konfirmasi tandai lunas |
| | `DeleteDebtModal.jsx` | Konfirmasi hapus kasbon (stok kembali) |
| | `debtMath.js` | Hitungan total nota di browser (hanya tampilan; total resmi dari backend) |

### `fe/src/styles/` (tampilan)

| File | Guna |
|---|---|
| `tokens.css` | **Satu-satunya tempat nilai desain**: warna (stone, oranye, merah, hijau), ukuran huruf, jarak, radius, tinggi komponen, dan versi mode malam |
| `base.css` | Reset CSS, tata letak utama (sidebar, topbar, konten), tampilan layar kecil |
| `components.css` | Gaya komponen UI bersama (tombol, kartu, tabel, form, modal, badge, toast, dll.) |
| `pages.css` | Gaya khusus halaman (dashboard, kasbon, barang masuk, halaman `/mulai`, profil, kode pemulihan, badge DEMO) |

### `fe/src/utils/`

| File | Guna |
|---|---|
| `format.js` | Format Rupiah dan tanggal Indonesia (`20 Mei 2024`) |
| `date.js` | Tanggal hari ini (WIB) untuk nilai awal & batas input tanggal, sama seperti backend |

---

## File yang sengaja TIDAK ada di repository

Dibuat otomatis atau berisi data/rahasia, sudah diatur di `.gitignore`:

| Lokasi | Isi | Kenapa tidak di-commit |
|---|---|---|
| `be/node_modules/`, `fe/node_modules/` | Library hasil `npm install` | Besar; bisa dibuat ulang dari `package-lock.json` |
| `fe/dist/` | Hasil `npm run build` (yang di-zip & di-deploy) | Hasil build, dibuat ulang setiap build |
| `be/data/` | Data warung pribadi saat lokal (`tokens.json`, `warungs/*.json`) | Data pengguna; di Azure berada di `/home/data` |
| `.env` | Variabel lingkungan lokal | Bisa berisi pengaturan pribadi |
| `*.zip` | `be.zip` / `fe.zip` untuk deploy | Hasil sementara deploy |
