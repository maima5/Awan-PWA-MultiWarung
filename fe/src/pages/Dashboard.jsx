import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Package, Truck, Wallet, History, RefreshCw, Rocket, LayoutGrid, Download, ChevronRight } from 'lucide-react'
import AppLayout from '../components/AppLayout.jsx'
import { useNotifications } from '../components/Notifications.jsx'
import { Button, Card, PageHeader, ICON_SM } from '../components/ui/index.js'
import StatCard from './dashboard/StatCard.jsx'
import RecentDebts from './dashboard/RecentDebts.jsx'
import LowStockCard from './dashboard/LowStockCard.jsx'
import RefreshModal from './dashboard/RefreshModal.jsx'
import { rupiahRingkas, formatTanggal, formatJam } from './dashboard/format.js'
import { refreshDashboard } from './dashboard/refresh.js'
import { getDashboard, getErrorMessage } from '../services/dashboardService.js'

export default function Dashboard() {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null) // hanya untuk muat awal

  // Modal tombol "Perbarui data": null | { status, changes?, time?, error? }
  const [refresh, setRefresh] = useState(null)
  const refreshing = useRef(false) // cegah klik ganda (state React belum tentu sudah ter-update)
  const dataRef = useRef(null) // data yang sedang tampil, untuk dibandingkan
  dataRef.current = data

  // Muat awal saat halaman dibuka
  const loadDashboard = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const r = await getDashboard()
      setData(r.data)
    } catch (err) {
      setError(getErrorMessage(err, 'Data dashboard belum bisa dimuat.'))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { loadDashboard() }, [loadDashboard])

  const { refresh: refreshNotifications } = useNotifications()

  // Tombol "Perbarui data": tetap di /dashboard, hasilnya ditampilkan di modal. Lonceng ikut diperbarui.
  const onRefresh = useCallback(async () => {
    if (refreshing.current) return
    refreshing.current = true
    setLoading(true)
    setRefresh({ status: 'loading' })

    const since = dataRef.current?.last_updated // kapan terakhir dicek, untuk teks "sejak dicek pukul ..."
    refreshNotifications() // lonceng ikut diperbarui
    const result = await refreshDashboard(dataRef.current) // request + jeda min. 2 detik

    if (result.status === 'failed') {
      // Data & jam lama tidak diubah
      setRefresh({ status: 'failed', error: result.error })
    } else {
      setData(result.data)
      setRefresh({ status: result.status, changes: result.changes, time: result.data.last_updated, since })
    }
    setLoading(false)
    refreshing.current = false
  }, [refreshNotifications])

  const closeModal = useCallback(() => setRefresh(null), [])

  return (
    <AppLayout title="Dashboard">
      <PageHeader
        title="Ringkasan Operasional"
        actions={data?.today && (
          <span className="date-chip">
            {formatTanggal(data.today, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
          </span>
        )}
      />

      {error && !data && (
        <Card className="empty-state" role="alert">
          {error} <Button variant="link" onClick={loadDashboard}>Coba lagi</Button>
        </Card>
      )}

      {loading && !data && <Card className="empty-state">Memuat data…</Card>}

      {data && data.total_products === 0 && <GettingStarted data={data} />}

      {data && (
        <>
          <section className="stats" aria-label="Ringkasan">
            <StatCard
              label="Total Barang"
              icon={Package}
              value={data.total_products}
              hint={`Tersedia dalam ${data.total_categories} kategori`}
            />
            <StatCard
              label="Total Pemasok"
              icon={Truck}
              tone="success"
              value={data.total_suppliers}
              hint={`${data.active_suppliers} pemasok aktif`}
            />
            <StatCard
              label="Total Kasbon Belum Lunas"
              icon={Wallet}
              value={rupiahRingkas(data.total_unpaid)}
              hint={`Dari ${data.debtor_count} pelanggan`}
            />
          </section>

          <RecentDebts debts={data.recent_debts} today={data.today} />
          <LowStockCard count={data.low_stock_count} products={data.low_stock_products} />

          <Card className="sync">
            <span>
              <History size={ICON_SM} />
              {`Data dashboard terakhir diperbarui hari ini, pukul ${formatJam(data.last_updated)}.`}
            </span>
            <Button variant="secondary" icon={RefreshCw} onClick={onRefresh} disabled={loading}>
              {loading ? 'Memperbarui…' : 'Perbarui data'}
            </Button>
          </Card>
        </>
      )}

      {refresh && <RefreshModal state={refresh} onClose={closeModal} onRetry={onRefresh} />}
    </AppLayout>
  )
}

// Warung masih kosong (belum ada barang): tunjukkan langkah awal, bukan dashboard berisi nol.
// Barang Masuk butuh pemasok, dan barang butuh kategori -> urutan: Kategori, Pemasok, Barang Masuk.
const STEPS = [
  { to: '/kategori', icon: LayoutGrid, title: 'Buat kategori', desc: 'mis. Makanan, Minuman, Sembako', done: (d) => d.total_categories > 0 },
  { to: '/pemasok', icon: Truck, title: 'Tambah pemasok', desc: 'tempat kamu belanja stok', done: (d) => d.total_suppliers > 0 },
  { to: '/barang-masuk', icon: Download, title: 'Catat barang masuk', desc: 'sekaligus membuat barang baru beserta stoknya', done: () => false }
]

function GettingStarted({ data }) {
  return (
    <Card title="Belum ada barang" icon={Rocket} clip>
      <p className="getting-started-intro">
        Warung ini masih kosong. Mulai dari Kategori, lalu Pemasok, lalu Barang Masuk.
      </p>
      <ol className="getting-started">
        {STEPS.map((step, i) => {
          const Icon = step.icon
          const done = step.done(data)
          return (
            <li key={step.to} className={done ? 'done' : undefined}>
              <Link to={step.to}>
                <span className="step-no">{i + 1}</span>
                <Icon size={ICON_SM} aria-hidden="true" />
                <span className="step-text">
                  <strong>{step.title}{done ? ' ✓' : ''}</strong>
                  <small>{step.desc}</small>
                </span>
                <ChevronRight size={ICON_SM} aria-hidden="true" />
              </Link>
            </li>
          )
        })}
      </ol>
    </Card>
  )
}
