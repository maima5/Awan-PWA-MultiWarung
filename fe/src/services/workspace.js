// Workspace aktif di browser ini (disimpan di localStorage):
//   warung.mode  = 'demo' | 'personal'
//   warung.token = token warung pribadi (= kode pemulihan). Hanya ada di mode 'personal'.
// Dibaca oleh services/api.js untuk menambahkan header di setiap request.
export const MODE_KEY = 'warung.mode'
export const TOKEN_KEY = 'warung.token'

// Nama cache Workbox untuk data API (lihat runtimeCaching di vite.config.js).
// Cache dibedakan hanya berdasarkan URL, bukan header, jadi HARUS dihapus saat ganti warung.
export const API_CACHE = 'api-cache'

// Dikirim saat workspace berubah dari luar React (mis. backend membalas 401 NO_PROFILE)
export const WORKSPACE_CHANGED = 'warung:workspace-changed'

const read = (key) => {
  try {
    return localStorage.getItem(key)
  } catch {
    return null // localStorage diblokir (mode privat ketat, dll.)
  }
}

const write = (key, value) => {
  try {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, value)
  } catch {
    // abaikan: workspace hanya berlaku sampai tab ditutup
  }
}

// { mode: 'demo' | 'personal' | null, token }
export function readWorkspace() {
  const mode = read(MODE_KEY)
  const token = read(TOKEN_KEY)
  if (mode === 'demo') return { mode: 'demo', token: null }
  if (mode === 'personal' && token) return { mode: 'personal', token }
  return { mode: null, token: null }
}

export function saveDemo() {
  write(MODE_KEY, 'demo')
  write(TOKEN_KEY, null)
}

export function savePersonal(token) {
  write(MODE_KEY, 'personal')
  write(TOKEN_KEY, token)
}

export function clearWorkspace() {
  write(MODE_KEY, null)
  write(TOKEN_KEY, null)
}

// Hapus data API yang di-cache service worker supaya data warung lain tidak tampil saat offline
export async function clearApiCache() {
  try {
    if (typeof caches !== 'undefined') await caches.delete(API_CACHE)
  } catch {
    // Cache Storage tidak tersedia: tidak ada yang perlu dihapus
  }
}
