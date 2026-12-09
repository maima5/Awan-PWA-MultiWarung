# Panduan Sistem Warung Kita

Panduan ini menjelaskan kondisi sistem **saat ini** (Desember 2026): arsitektur, teknologi, alur komunikasi, cara pakai, dan cara deploy.
Detail algoritma dan constraint ada di [`alur-sistem.md`](alur-sistem.md).

**Link aplikasi**

| | URL |
|---|---|
| Aplikasi (frontend) | https://warung-kita-profil-fe.azurewebsites.net |
| API (backend) | https://warung-kita-profil-be.azurewebsites.net |
| Cek status API | https://warung-kita-profil-be.azurewebsites.net/api/health |
| Repository | https://github.com/maima5/Awan-PWA-MultiWarung |
| Versi demo lama (tanpa profil, data Bu Santi bersama) | https://warung-kita-fe.azurewebsites.net (repo `maima5/Awan-PWA-AWS`) |

---

## 1. Tentang Aplikasi

**Warung Kita** adalah aplikasi web untuk pemilik warung mencatat stok barang, barang masuk dari pemasok, barang keluar, dan kasbon (utang) pelanggan. Sebelumnya semua dicatat manual di buku, sehingga stok sering tidak cocok dan kasbon mudah terlupa.

Setiap browser bekerja di satu **warung** (workspace). Sistem mengenal dua mode:

| Mode | Isi data | Penyimpanan | Siapa yang bisa melihat |
|---|---|---|---|
| **Demo** (Warung Bu Santi) | Data contoh dari `seed.js` | Memori server, kembali ke data awal saat server restart | Semua pengunjung (dipakai bersama) |
| **Warung pribadi** | Mulai **kosong** (tanpa data contoh, tanpa kategori bawaan) | File JSON di server, **permanen** | Hanya browser yang membuatnya (atau yang memasukkan kode pemulihannya) |

Di deployment ini (`warung-kita-profil-fe`), halaman awal **langsung** menawarkan pembuatan warung pribadi. Data contoh Bu Santi bisa dilihat di deployment demo lama (`warung-kita-fe`). Mode demo tetap didukung backend dan dipakai test otomatis.

**Yang berubah dibanding versi demo lama:**

| Bagian | Versi demo lama (`Awan-PWA-AWS`) | Versi profil (repo ini) |
|---|---|---|
| Pengguna | Satu: Bu Santi (ditulis langsung di UI) | Banyak warung; nama pemilik dari **profil** |
| Identitas | Tidak ada | **Token per browser** (= kode pemulihan), dikirim di header `Authorization` |
| Entitas | 7 entitas | 7 entitas + **Warung (profil)** + **Index token** |
| Data | Satu objek di memori, hilang saat restart | Per warung: **file JSON permanen** di `/home/data` |
| Halaman | 9 menu | + `/mulai` (buat warung / pulihkan) dan **Profil Warung** |

Aplikasi berbentuk **PWA (Progressive Web App)**: dibuka lewat browser, tapi bisa di-*install* ke HP atau laptop dan dipakai seperti aplikasi biasa.

---

## 2. Arsitektur Sistem & Teknologi

### 01 Frontend (Web / PWA)
- **React 18 + Vite 5** (JavaScript, JSX, CSS)
- **React Router 6** untuk navigasi antarhalaman, **axios** untuk memanggil API, **lucide-react** untuk ikon
- Berbentuk **PWA** lewat `vite-plugin-pwa`: punya manifest, ikon, dan *service worker* sehingga bisa di-install ke HP/laptop
- Mode gelap (night mode) dan tampilan responsif
- Di-deploy di **Azure App Service** (`warung-kita-profil-fe`)

### 02 Web Service (Backend)
- **Node.js + Express 5**, menyediakan **REST API** berformat JSON
- Mengelola 7 entitas: Kategori, Barang, Pemasok, Pelanggan, Barang Masuk, Barang Keluar, Kasbon, ditambah **Profil warung**
- Semua entitas punya operasi **CRUD**, dijalankan **per warung** (workspace)
- Di-deploy di **Azure App Service** (`warung-kita-profil-be`), runtime Node 24 LTS
- Dilengkapi 88 test otomatis (`npm test`): 73 test fitur (mode demo) + 15 test workspace/profil

### 03 Data
- Format **JSON**, **tanpa framework database** sesuai ketentuan mata kuliah (hanya objek JavaScript dan file `.json` lewat modul `fs` Node)
- **Mode demo:** data di-*hardcode* di `be/src/data/seed.js`, disalin ke **memori server** saat server menyala, dan **kembali ke data awal saat server restart**. Tidak pernah ditulis ke disk
- **Warung pribadi:** satu file per warung, `${DATA_DIR}/warungs/<warungId>.json`. Dibaca saat pertama diakses, lalu disimpan di memori (cache). Ditulis ulang setelah setiap perubahan yang berhasil
- **Index token:** `${DATA_DIR}/tokens.json` berisi `sha256(token) → warungId`. Token asli **tidak** disimpan di server
- `DATA_DIR` default `be/data` (lokal); di Azure `/home/data`
- Rencana pengembangan: database sungguhan (misalnya Azure Cosmos DB atau Azure Database for MySQL)

### 04 Infrastruktur Cloud (Microsoft Azure)
- Langganan: **Azure for Students** (Telkom University)
- Region: **Indonesia Central**
- **App Service Plan** `warung-kita-plan`: Linux, tier **F1 (Free)**
- Web App versi ini: `warung-kita-profil-fe` (frontend) dan `warung-kita-profil-be` (backend). Satu plan yang sama juga berisi versi demo lama `warung-kita-fe` / `warung-kita-be`
- Komunikasi lewat **HTTPS** (HTTPS-only aktif), dengan **CORS** yang hanya mengizinkan domain frontend

```mermaid
flowchart TB
    subgraph Client ["Perangkat pengguna"]
      BR["Browser / PWA terinstall<br/>React app + Service Worker"]
      LS[("localStorage<br/>warung.mode, warung.token")]
      BR --- LS
    end

    subgraph Azure ["Microsoft Azure — Resource Group WARUNG-KITA_group (Indonesia Central)"]
      subgraph Plan ["App Service Plan: warung-kita-plan (Linux, F1 Free)"]
        FE["Web App: warung-kita-profil-fe<br/>File hasil build React (PWA)<br/>pm2 serve --spa"]
        BE["Web App: warung-kita-profil-be<br/>Node.js + Express 5<br/>REST API + resolveWorkspace"]
        OLDFE["Web App: warung-kita-fe<br/>(versi demo lama)"]
        OLDBE["Web App: warung-kita-be<br/>(versi demo lama)"]
      end
      HOME[("/home/data (penyimpanan persisten App Service)<br/>tokens.json<br/>warungs/&lt;id&gt;.json")]
    end

    BR -- "HTTPS: ambil HTML/CSS/JS" --> FE
    BR -- "HTTPS REST JSON<br/>Authorization: Bearer token" --> BE
    BE --- MEM[("Memori server<br/>workspace demo (seed.js)<br/>+ cache warung pribadi")]
    BE -- "baca / tulis (fs, atomic)" --> HOME
    OLDFE -.-> OLDBE
```

- **Frontend** hanya menyajikan file statis. Semua data diambil **langsung dari browser** ke backend.
- **Backend** memilih warung dari header, lalu membaca/menulis file JSON warung itu di `/home/data`. Folder `/home` tetap ada saat restart, saat server "tidur", dan saat deploy ulang.
- Versi demo lama berjalan terpisah di plan yang sama dan tidak berbagi data dengan versi ini.

---

## 3. Alur Komunikasi

```mermaid
flowchart LR
    U["Pemilik Warung<br/>Browser / PWA<br/>(localStorage: token)"]
    FE["Frontend<br/>React + Vite (PWA)<br/>warung-kita-profil-fe"]
    BE["Web Service<br/>Node.js + Express<br/>warung-kita-profil-be"]
    WS{{"resolveWorkspace<br/>token → warung"}}
    D[("File JSON warung<br/>/home/data/warungs/&lt;id&gt;.json")]

    U -- "1. HTTPS: buka aplikasi" --> FE
    FE -- "2. Kirim HTML, CSS, JS" --> U
    U -- "3. REST API (HTTPS, JSON)<br/>+ Authorization: Bearer token" --> BE
    BE -- "4. Cari warung dari token" --> WS
    WS -- "5. Baca / Tulis data warung itu saja" --> D
    BE -- "6. Response JSON" --> U
```

Langkahnya:
1. Pemilik warung membuka `warung-kita-profil-fe.azurewebsites.net` (atau ikon aplikasi yang sudah di-install).
2. Server frontend mengirim file HTML, CSS, dan JavaScript hasil build React. Service worker menyimpan file ini supaya aplikasi tetap bisa dibuka saat sinyal jelek.
3. Kode JavaScript **di browser** membaca token dari `localStorage`. Jika belum ada, pengguna diarahkan ke `/mulai` untuk membuat warung atau memasukkan kode pemulihan. Setelah itu, setiap panggilan REST API (misalnya `GET /api/dashboard`) membawa header `Authorization: Bearer <token>`. Server frontend tidak ikut meneruskan request ini.
4. Backend mencocokkan `sha256(token)` dengan `tokens.json` untuk menemukan warung. Token salah atau tidak ada dibalas `401 NO_PROFILE`.
5. Backend memvalidasi request, lalu membaca atau mengubah data **warung itu saja**. Perubahan yang berhasil langsung ditulis ke file JSON warung tersebut.
6. Backend membalas JSON `{ success, data, meta }`, dan halaman menampilkannya di dashboard/tabel.

Contoh: **membuat warung pertama kali**
```
Browser  → (belum ada token) buka /mulai, isi form
Browser  → POST /api/profile { owner_name: "Pak Budi", warung_name: "Warung Budi" }
Backend  → buat warungId + token acak, tulis warungs/<id>.json (kosong) dan tokens.json (hash token)
Backend  → 201 { success: true, data: { profile, token } }      ← token hanya dikirim sekali ini
Browser  → simpan token di localStorage, buka halaman Profil (tampilkan kode pemulihan)
```

Contoh: **membuka warung yang sama di HP lain**
```
HP       → /mulai → "Punya kode pemulihan?" → tempel kode
HP       → POST /api/profile/recover { token }
Backend  → token cocok → 200 { profile }      (token salah → 401 INVALID_TOKEN)
HP       → simpan token, request berikutnya memakai warung yang sama
```

Contoh: **mencatat kasbon**
```
Browser  → POST /api/debts { customer_id: 1, items: [{ product_id: 4, quantity: 2 }] }
Backend  → cek pelanggan ada, cek stok cukup, hitung harga dari harga jual
         → simpan kasbon, kurangi stok, buat catatan Barang Keluar
Backend  → 201 { success: true, data: { id, amount, items, ... } }
Browser  → tampilkan pesan sukses, lonceng notifikasi ikut diperbarui
```

---

## 4. Cara Memakai Aplikasi

### Install sebagai aplikasi (PWA)
- **Laptop (Chrome/Edge):** buka link aplikasi, lalu klik ikon *Install* di address bar.
- **Android (Chrome):** menu ⋮, lalu **Tambahkan ke layar utama / Install app**.
- **iPhone (Safari):** tombol Share, lalu **Add to Home Screen**.

### Memulai (halaman `/mulai`)
Muncul otomatis jika browser belum punya warung, dan langsung menampilkan form **Buat Warung Saya**.
- **Buat Warung Saya:** isi nama pemilik dan nama warung (telepon & alamat opsional). Warung dibuat kosong. Setelah itu halaman Profil menampilkan **kode pemulihan**.
- **Punya kode pemulihan?** (link di bawah form): tempel kode untuk membuka warung yang dibuat di browser/HP lain.
- Pilihan "Coba Demo" **tidak ditampilkan** di halaman ini, karena versi demo (Warung Bu Santi) sudah tersedia di deployment Azure terpisah. Mode demo tetap ada di backend (header `X-Warung-Mode: demo`) dan dipakai oleh test otomatis.

Tidak ada login atau password. Browser "mengingat" warungnya lewat kode (token) yang disimpan di `localStorage`.

### Menu
| Menu | Fungsi | Aksi |
|---|---|---|
| **Dashboard** | Ringkasan: total barang, pemasok, kasbon belum lunas, kasbon terbaru, stok menipis | Lihat; klik untuk ke halaman terkait |
| **Barang** | Daftar barang, stok, harga jual, stok minimum | Tambah, Edit, Hapus; cari nama; filter kategori & stok menipis |
| **Kategori** | Kelompok barang (Makanan, Minuman, dll.) | Tambah, Edit, Hapus |
| **Pemasok** | Data pemasok barang | Tambah, Edit, Hapus, lihat Riwayat |
| **Pelanggan** | Data pelanggan & total kasbon belum lunas | Tambah, Edit, Hapus, lihat rincian kasbon |
| **Barang Masuk** | Catat stok datang dari pemasok (stok **bertambah**) | Catat (bisa sekaligus membuat barang baru), Edit, Hapus |
| **Barang Keluar** | Catat barang terjual / rusak / kedaluwarsa (stok **berkurang**) | Catat, Edit, Hapus |
| **Kasbon** | Nota utang pelanggan, bisa berisi beberapa barang | Catat, Tandai Lunas, Hapus; filter pelanggan & status |
| **Riwayat Pemasok** | Riwayat barang masuk & total belanja per pemasok | Lihat, pilih pemasok |
| **Profil Warung** | Data pemilik & warung, kode pemulihan, keluar, hapus warung. Juga bisa dibuka dengan klik nama di kanan atas | Edit profil, Tampilkan/Salin kode, Keluar, Hapus permanen |
| 🔔 **Notifikasi** | Kasbon lewat tempo, jatuh tempo hari ini/besok, stok menipis | Klik untuk membuka halaman terkait |

### Aturan penting
- **Stok tidak bisa diketik langsung.** Stok bertambah lewat Barang Masuk dan berkurang lewat Barang Keluar atau Kasbon.
- Barang keluar dan kasbon **ditolak jika stok tidak cukup**.
- Kasbon otomatis membuat catatan **Barang Keluar** dengan alasan "Kasbon". Baris ini hanya bisa diubah lewat menu Kasbon.
- Jatuh tempo kasbon default **7 hari** setelah tanggal kasbon.
- Tanggal transaksi tidak boleh melebihi hari ini (zona waktu WIB).
- Data yang masih dipakai tidak bisa dihapus. Contohnya kategori yang masih punya barang, atau pelanggan yang masih punya kasbon belum lunas.
- **Simpan kode pemulihan.** Jika data browser dihapus atau pindah perangkat, warung pribadi hanya bisa dibuka lagi dengan kode itu.
- **Keluar dari warung** hanya menghapus kode dari browser; data di server tetap ada. **Hapus warung permanen** menghapus file datanya (harus mengetik nama warung untuk konfirmasi).
- Mode demo dipakai bersama semua pengunjung: perubahan orang lain ikut terlihat, dan semuanya kembali ke awal saat server restart.

---

## 5. Struktur Repository

Penjelasan **setiap folder dan file** satu per satu ada di [`struktur-file.md`](struktur-file.md).

```
Awan-PWA-AWS/
├── be/                      Backend (Express)
│   ├── src/
│   │   ├── server.js        entry point (npm start)
│   │   ├── app.js           konfigurasi Express, CORS, error handler
│   │   ├── routes/          daftar endpoint /api/...
│   │   ├── middleware/      workspace.js (pilih warung dari header + simpan ke file), errorHandler.js
│   │   ├── controllers/     logika tiap fitur (+ profile.controller.js)
│   │   ├── services/        aturan bersama & field turunan
│   │   ├── utils/           validasi, tanggal, format response
│   │   └── data/            seed.js (data demo), warungStore.js (workspace demo & file JSON), store.js
│   ├── data/                file warung pribadi saat lokal (di-.gitignore, JANGAN di-commit)
│   └── test/                api.test.js (fitur, mode demo), profile.test.js (workspace)
├── fe/                      Frontend (React + Vite + PWA)
│   ├── src/
│   │   ├── pages/           halaman per menu (+ Mulai.jsx, Profil.jsx)
│   │   ├── components/      layout, navbar, notifikasi, Workspace.jsx (mode & profil aktif), komponen UI
│   │   └── services/        pemanggilan API per entitas, workspace.js (localStorage & cache)
│   ├── public/              favicon & ikon PWA
│   ├── vite.config.js       konfigurasi build & PWA
│   └── .env.production      URL backend untuk build production
└── docs/                    dokumentasi (panduan, alur sistem, struktur file)
```

---

## 6. Menjalankan di Komputer Sendiri

Butuh **Node.js 20 atau lebih baru**.

```powershell
# Terminal 1 — backend (http://localhost:3000)
cd be
npm install
npm run dev

# Terminal 2 — frontend (http://localhost:5173)
cd fe
npm install
npm run dev
```

Frontend lokal otomatis memakai backend `http://localhost:3000`. Untuk mengubahnya, buat `fe/.env` berisi `VITE_API_URL=...`.
Untuk menjalankan test backend: `cd be` lalu `npm test` (test memakai folder data sementara, tidak menyentuh `be/data`).

Warung pribadi saat lokal tersimpan di `be/data/` (bisa diubah lewat `DATA_DIR` di `be/.env`, lihat `be/.env.example`). Hapus folder itu untuk mulai dari nol.
Untuk mencoba pemisahan data: buka aplikasi di browser biasa dan di jendela incognito, lalu buat warung di masing-masing.

---

## 7. Deploy ke Azure

Deploy saat ini **manual** lewat Azure CLI, jadi push ke GitHub tidak otomatis memperbarui Azure. Login dulu dengan `az login` (akun student).

**Backend**
```powershell
tar.exe -a -cf be.zip -C be src package.json package-lock.json
az webapp deploy -g WARUNG-KITA_group -n warung-kita-profil-be --src-path be.zip --type zip
```
Azure menjalankan `npm install` sendiri (`SCM_DO_BUILD_DURING_DEPLOYMENT=true`), lalu `npm start`.

**Sekali saja: folder data warung pribadi**
```powershell
az webapp config appsettings set -g WARUNG-KITA_group -n warung-kita-profil-be --settings DATA_DIR=/home/data
```
Di App Service Linux, folder `/home` **persisten** (tetap ada saat restart, "tidur", dan deploy ulang). Sedangkan `/home/site/wwwroot` **ditimpa** setiap zip deploy, jadi data tidak boleh disimpan di sana. Backend membuat `/home/data/warungs/` dan `/home/data/tokens.json` sendiri saat warung pertama dibuat.
Opsional: `MAX_WARUNGS` (default 200), `MAX_WARUNG_BYTES` (default 2 MB), `PROFILE_CREATE_LIMIT` (default 5 warung baru per IP per jam).

**Frontend**
```powershell
cd fe; npm run build; cd ..
tar.exe -a -cf fe.zip -C fe/dist .
az webapp deploy -g WARUNG-KITA_group -n warung-kita-profil-fe --src-path fe.zip --type zip
```
Gunakan `tar.exe` bawaan Windows, bukan `Compress-Archive` (hasilnya bermasalah di server Linux). Jangan commit file `.zip`.

**Konfigurasi yang sudah diset**
| Web App | Setting | Nilai |
|---|---|---|
| `warung-kita-profil-be` | `CORS_ORIGIN` | `https://warung-kita-profil-fe.azurewebsites.net,http://localhost:5173,http://localhost:4173` |
| `warung-kita-profil-be` | `SCM_DO_BUILD_DURING_DEPLOYMENT` | `true` |
| `warung-kita-profil-be` | `DATA_DIR` | `/home/data` |
| `warung-kita-profil-fe` | Startup command | `pm2 serve /home/site/wwwroot --no-daemon --spa` |
| keduanya | HTTPS Only | aktif |

CORS backend mengizinkan header `Authorization` dan `X-Warung-Mode` (diatur di kode, tidak perlu setting Azure).
Jika domain frontend berubah, perbarui `CORS_ORIGIN`. Jika domain backend berubah, perbarui `fe/.env.production` lalu build dan deploy ulang frontend.

---

## 8. Scalability di Azure

Scaling diatur di App Service Plan `warung-kita-plan`, dan berlaku untuk frontend sekaligus backend.

| Jenis | Istilah Azure | Cara (portal) | Cara (CLI) |
|---|---|---|---|
| Vertical naik/turun | Scale up / down | Plan → **Scale up** → pilih tier | `az appservice plan update -g WARUNG-KITA_group -n warung-kita-plan --sku B1` |
| Horizontal tambah/kurang | Scale out / in | Plan → **Scale out** → jumlah instance atau aturan autoscale | `az appservice plan update -g WARUNG-KITA_group -n warung-kita-plan --number-of-workers 2` |

- **F1 (sekarang):** 1 instance, tidak bisa scale out.
- **B1:** maksimal 3 instance, manual.
- **S1 ke atas:** autoscale berdasarkan CPU/memori.
- Tier berbayar memakai kredit Azure for Students. Kembalikan ke F1 setelah selesai.
- **Perhatian (scale out > 1 instance):**
  - **Mode demo** ada di memori, jadi tiap instance punya salinan data demo sendiri. Data demo bisa terlihat berbeda antar-request.
  - **Warung pribadi:** folder `/home` dipakai bersama semua instance, tetapi tiap instance menyimpan **cache memori** sendiri. Instance A bisa menampilkan data lama setelah instance B menulis file, dan tulisan berikutnya dari A bisa menimpa perubahan B.
  - **Rekomendasi:** tetap **1 instance** untuk backend. Jika harus scale out, ubah `warungStore.js` agar membaca ulang file di setiap request (hapus cache), dan pahami bahwa dua request bersamaan di instance berbeda tetap bisa saling menimpa.

---

## 9. Batasan Saat Ini

| Batasan | Penjelasan |
|---|---|
| Data demo tidak permanen | Mode demo ada di memori, dipakai bersama, dan kembali ke data awal saat server restart. Warung pribadi permanen (file JSON) |
| Tier Free "tidur" | Setelah ±20 menit tanpa pengunjung server berhenti. Akses berikutnya lebih lambat dan data **demo** kembali ke awal. Warung pribadi aman di `/home/data` |
| Token ≠ login | Tidak ada username/password. Siapa pun yang memegang kode pemulihan bisa membuka dan mengubah warung itu. Kode tidak bisa diganti atau di-reset |
| Hapus data browser | Jika `localStorage` dihapus atau pindah perangkat, warung pribadi hanya bisa dibuka lagi dengan kode pemulihan. Tanpa kode, data tidak bisa diakses (tetap ada di server) |
| Penyimpanan file | Satu server/instance (lihat bagian 8). Batas: 200 warung, 2 MB per warung, 5 warung baru per IP per jam |
| Offline hanya baca | Saat offline, data terakhir masih bisa dilihat dari cache, tapi tambah/ubah data gagal |
| Deploy manual | Belum ada CI/CD (GitHub Actions) |

---

## 10. Perbedaan dengan Rancangan Awal (untuk update slide)

| Bagian | Rancangan awal di slide | Kondisi sekarang |
|---|---|---|
| Frontend | HTML, CSS, JavaScript; di-deploy di Vercel | **React + Vite** (tetap HTML/CSS/JS), PWA; di-deploy di **Azure App Service** |
| Backend | AWS (API Gateway + Lambda, atau EC2) | **Node.js + Express** di **Azure App Service** |
| Data | JSON, data dummy; rencana DynamoDB / RDS | Demo: JSON in-memory dari `seed.js`. Warung pribadi: **file JSON per warung** di `/home/data`. Rencana **Azure Cosmos DB / Azure Database for MySQL** |
| Infrastruktur | Vercel + AWS | **Microsoft Azure** (Azure for Students, Indonesia Central, App Service Plan F1) |
| Alur komunikasi | Frontend Vercel → Web Services AWS → Data JSON | Browser → Frontend Azure (ambil file) → **browser memanggil** Backend Azure lewat REST/HTTPS (+ header mode/token) → Data JSON (memori atau file) |

Alasan pindah ke Azure: tidak bisa membuat akun AWS, sedangkan Azure for Students tersedia lewat email kampus tanpa kartu kredit.
