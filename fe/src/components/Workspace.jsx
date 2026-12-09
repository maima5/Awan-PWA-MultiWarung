import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import {
  readWorkspace, saveDemo, savePersonal, clearWorkspace, clearApiCache,
  WORKSPACE_CHANGED, MODE_KEY, TOKEN_KEY
} from '../services/workspace.js'
import { getProfile } from '../services/profileService.js'

// Workspace aktif untuk seluruh aplikasi: mode ('demo' | 'personal' | null), token, dan profil warung.
// Dipasang sekali di main.jsx. Halaman membaca lewat useWorkspace().
export const DEMO_PROFILE = Object.freeze({
  mode: 'demo',
  owner_name: 'Bu Santi',
  warung_name: 'Warung Bu Santi',
  phone: null,
  address: null
})

// Salinan profil terakhir, supaya nama tetap tampil saat offline / sebelum request selesai
const PROFILE_KEY = 'warung.profile'
function readCachedProfile() {
  try {
    const p = JSON.parse(localStorage.getItem(PROFILE_KEY))
    return p && typeof p === 'object' ? p : null
  } catch {
    return null
  }
}
function cacheProfile(profile) {
  try {
    if (profile && profile.mode === 'personal') localStorage.setItem(PROFILE_KEY, JSON.stringify(profile))
    else localStorage.removeItem(PROFILE_KEY)
  } catch {
    // abaikan
  }
}

const initialProfile = (ws) => {
  if (ws.mode === 'demo') return DEMO_PROFILE
  if (ws.mode === 'personal') return readCachedProfile()
  return null
}

const WorkspaceContext = createContext(null)

export function WorkspaceProvider({ children }) {
  const [ws, setWs] = useState(readWorkspace)
  const [profile, setProfileState] = useState(() => initialProfile(readWorkspace()))
  const [notice, setNotice] = useState(null) // pesan untuk halaman /mulai
  const modeRef = useRef(ws.mode)
  modeRef.current = ws.mode

  const setProfile = useCallback((p) => {
    setProfileState(p)
    cacheProfile(p)
  }, [])

  // Muat profil setiap kali workspace berganti
  useEffect(() => {
    if (!ws.mode) return
    let cancelled = false
    getProfile()
      .then((r) => { if (!cancelled) setProfile(r.data) })
      .catch(() => { /* offline / server mati: tetap pakai profil tersimpan */ })
    return () => { cancelled = true }
  }, [ws.mode, ws.token, setProfile])

  // Workspace diubah dari luar React: api.js (401 NO_PROFILE) atau tab lain (event storage)
  useEffect(() => {
    const sync = () => {
      const next = readWorkspace()
      if (modeRef.current === 'personal' && !next.mode) {
        setNotice('Warung di browser ini tidak bisa dibuka lagi (mungkin sudah dihapus). Masukkan kode pemulihan atau buat warung baru.')
      }
      setWs(next)
      setProfileState(initialProfile(next))
    }
    const onStorage = (e) => (e.key === MODE_KEY || e.key === TOKEN_KEY || e.key === null) && sync()
    window.addEventListener(WORKSPACE_CHANGED, sync)
    window.addEventListener('storage', onStorage)
    return () => {
      window.removeEventListener(WORKSPACE_CHANGED, sync)
      window.removeEventListener('storage', onStorage)
    }
  }, [])

  // Setiap ganti warung: hapus cache API service worker dulu (cache hanya dibedakan per URL)
  const enterDemo = useCallback(async () => {
    await clearApiCache()
    saveDemo()
    setNotice(null)
    setProfile(DEMO_PROFILE)
    setWs(readWorkspace())
  }, [setProfile])

  const enterPersonal = useCallback(async (token, p) => {
    await clearApiCache()
    savePersonal(token)
    setNotice(null)
    setProfile(p ? { mode: 'personal', ...p } : null)
    setWs(readWorkspace())
  }, [setProfile])

  // Keluar dari workspace di browser ini saja (data di server tidak dihapus)
  const leave = useCallback(async () => {
    await clearApiCache()
    clearWorkspace()
    setNotice(null)
    setProfile(null)
    setWs(readWorkspace())
  }, [setProfile])

  const value = useMemo(() => ({
    mode: ws.mode,
    token: ws.token,
    // Berubah setiap ganti warung -> dipakai sebagai key supaya semua halaman dimuat ulang
    key: `${ws.mode}:${ws.token ?? ''}`,
    isDemo: ws.mode === 'demo',
    profile: profile ?? (ws.mode === 'demo' ? DEMO_PROFILE : null),
    notice,
    setProfile,
    enterDemo,
    enterPersonal,
    leave
  }), [ws, profile, notice, setProfile, enterDemo, enterPersonal, leave])

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>
}

export const useWorkspace = () => useContext(WorkspaceContext)
