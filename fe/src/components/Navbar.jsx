import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import {
  Store, LayoutDashboard, Package, LayoutGrid, Truck, Users,
  Download, Upload, Wallet, History, Bell, Menu, CheckCircle2, AlertCircle, Clock, PackageX, UserRound
} from 'lucide-react'
import SidebarItem from './ui/SidebarItem.jsx'
import ThemeToggle from './ui/ThemeToggle.jsx'
import { ICON_MD, ICON_SM } from './ui/icons.js'
import { useNotifications } from './Notifications.jsx'
import { useWorkspace } from './Workspace.jsx'

// Ikon & warna per jenis notifikasi (warna lewat kelas CSS -> token)
const NOTIF_KIND = {
  overdue: { icon: AlertCircle, tone: 'danger', label: 'Lewat tempo' },
  due_soon: { icon: Clock, tone: 'warn', label: 'Segera jatuh tempo' },
  low_stock: { icon: PackageX, tone: 'warn', label: 'Stok menipis' }
}

// Label menu harus muat satu baris. Penjelasan tambahan cukup di subjudul halaman.
const MENU = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/barang', label: 'Barang', icon: Package },
  { to: '/kategori', label: 'Kategori', icon: LayoutGrid },
  { to: '/pemasok', label: 'Pemasok', icon: Truck },
  { to: '/pelanggan', label: 'Pelanggan', icon: Users },
  { to: '/barang-masuk', label: 'Barang Masuk', icon: Download },
  { to: '/barang-keluar', label: 'Barang Keluar', icon: Upload },
  { to: '/kasbon', label: 'Kasbon', icon: Wallet },
  { to: '/riwayat-pemasok', label: 'Riwayat Pemasok', icon: History },
  { to: '/profil', label: 'Profil Warung', icon: UserRound }
]

/* Status buka/tutup menu di layar kecil */
const NavContext = createContext({ open: false, setOpen: () => {} })

export function NavProvider({ children }) {
  const [open, setOpen] = useState(false)
  const { pathname } = useLocation()
  useEffect(() => setOpen(false), [pathname])
  return <NavContext.Provider value={{ open, setOpen }}>{children}</NavContext.Provider>
}

// Teks stok untuk satu barang (field mengikuti productView di backend)
export const stockLabel = (p) => {
  const q = p.stock ?? p.qty ?? p.quantity
  return q == null ? '' : `${q}${p.unit ? ' ' + p.unit : ''}`
}

// Nama pemilik & warung dari profil workspace aktif (demo = Bu Santi)
function useOwner() {
  const { profile } = useWorkspace()
  return {
    owner: profile?.owner_name ?? '…',
    warung: profile?.warung_name ?? ''
  }
}

export function Sidebar() {
  const { open, setOpen } = useContext(NavContext)
  const { owner, warung } = useOwner()
  useEffect(() => {
    if (!open) return
    const onKey = (e) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, setOpen])

  return (
    <>
      <aside className={`sidebar${open ? ' open' : ''}`} id="sidebar">
        <div className="brand">
          <Store size={ICON_MD} />
          Warung Kita
        </div>
        <nav className="menu" aria-label="Menu utama">
          <p className="menu-label">MENU</p>
          {MENU.map((m) => <SidebarItem key={m.to} {...m} />)}
        </nav>
        <Link to="/profil" className="sidebar-user" title="Buka profil warung">
          <strong>{owner}</strong>
          <span>{warung ? `Pemilik ${warung}` : 'Pemilik Warung'}</span>
        </Link>
      </aside>
      {open && <div className="backdrop" onClick={() => setOpen(false)} aria-hidden="true" />}
    </>
  )
}

// Header halaman. Isi lonceng diambil dari NotificationsProvider (sama di semua halaman),
// bukan dari halaman yang sedang dibuka.
export function Topbar({ title }) {
  const { open, setOpen } = useContext(NavContext)
  const { count, items } = useNotifications()
  const { isDemo } = useWorkspace()
  const { owner, warung } = useOwner()
  const navigate = useNavigate()
  const [show, setShow] = useState(false)
  const ref = useRef(null)

  useEffect(() => {
    if (!show) return
    const onDown = (e) => ref.current && !ref.current.contains(e.target) && setShow(false)
    const onKey = (e) => e.key === 'Escape' && setShow(false)
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [show])

  const go = (link) => {
    setShow(false)
    navigate(link)
  }

  return (
    <header className="topbar">
      <div className="topbar-left">
        <button
          className="icon-btn menu-btn"
          aria-label="Buka menu"
          aria-expanded={open}
          aria-controls="sidebar"
          onClick={() => setOpen(true)}
        >
          <Menu size={ICON_MD} />
        </button>
        <h1>{title}</h1>
      </div>

      <div className="topbar-right">
        {isDemo && (
          <Link to="/profil" className="demo-badge" title="Mode demo: data contoh, kembali ke awal saat server restart">
            DEMO
          </Link>
        )}
        <ThemeToggle />
        <div className="bell" ref={ref}>
          <button
            className="icon-btn"
            aria-haspopup="true"
            aria-expanded={show}
            aria-label={count > 0 ? `Notifikasi, ${count} perlu diurus` : 'Notifikasi, semua aman'}
            onClick={() => setShow((v) => !v)}
          >
            <Bell size={ICON_MD} />
            {count > 0 && <span className="dot" />}
          </button>

          {show && (
            <div className="popover notif" role="dialog" aria-label="Notifikasi">
              {count === 0 ? (
                <p className="notif-empty">
                  <CheckCircle2 size={ICON_MD} aria-hidden="true" />
                  Semua aman. Tidak ada yang perlu diurus sekarang.
                </p>
              ) : (
                <>
                  <p className="pop-title">Perlu diurus ({count})</p>
                  <ul>
                    {items.map((n) => {
                      const kind = NOTIF_KIND[n.type] ?? NOTIF_KIND.low_stock
                      const Icon = kind.icon
                      return (
                        <li key={n.id ?? `${n.type}-${n.title}`}>
                          <button type="button" className="notif-item" onClick={() => go(n.link)}>
                            <Icon size={ICON_SM} className={`notif-icon notif-icon--${kind.tone}`} aria-label={kind.label} />
                            <span>
                              <strong>{n.title}</strong>
                              <small>{n.message}</small>
                            </span>
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                </>
              )}
            </div>
          )}
        </div>

        <Link to="/profil" className="profile" title="Buka profil warung">
          <strong>{owner}</strong>
          <span>{warung || 'Pemilik'}</span>
        </Link>
      </div>
    </header>
  )
}

export default Sidebar
