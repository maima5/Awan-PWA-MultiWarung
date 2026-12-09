import { useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Store, KeyRound, Eye, EyeOff, Copy, LogOut, Trash2, PlusCircle, ShieldAlert, LayoutGrid, Sparkles } from 'lucide-react'
import AppLayout from '../components/AppLayout.jsx'
import { Button, Card, Note, PageHeader, Toast, useToast } from '../components/ui/index.js'
import { useWorkspace } from '../components/Workspace.jsx'
import ProfileForm from './profil/ProfileForm.jsx'
import LeaveModal from './profil/LeaveModal.jsx'
import DeleteWarungModal from './profil/DeleteWarungModal.jsx'
import { updateProfile } from '../services/profileService.js'

export default function Profil() {
  const { isDemo } = useWorkspace()
  return (
    <AppLayout title="Profil Warung">
      {isDemo ? <DemoProfile /> : <PersonalProfile />}
    </AppLayout>
  )
}

// ---------- Mode demo ----------
function DemoProfile() {
  const { profile, leave } = useWorkspace()
  const navigate = useNavigate()

  const exitDemo = async () => {
    await leave()
    navigate('/mulai', { replace: true })
  }

  return (
    <>
      <PageHeader title="Profil Warung" subtitle="Kamu sedang memakai mode demo." />
      <Card title="Mode Demo" icon={Sparkles}>
        <div className="card-body stack">
          <Note>
            <p>Kamu sedang membuka <strong>{profile.warung_name}</strong> milik <strong>{profile.owner_name}</strong>, berisi data contoh.</p>
            <p>Data demo dipakai bersama semua pengunjung dan kembali ke data awal setiap server restart. Profil demo tidak bisa diubah.</p>
          </Note>
          <div className="form-actions form-actions--start">
            <Button variant="primary" icon={PlusCircle} onClick={() => navigate('/mulai', { state: { view: 'create' } })}>
              Buat warung saya sendiri
            </Button>
            <Button icon={KeyRound} onClick={() => navigate('/mulai', { state: { view: 'recover' } })}>
              Punya kode pemulihan?
            </Button>
            <Button icon={LogOut} onClick={exitDemo}>Keluar dari mode demo</Button>
          </div>
        </div>
      </Card>
    </>
  )
}

// ---------- Warung pribadi ----------
function PersonalProfile() {
  const { profile, token, setProfile } = useWorkspace()
  const location = useLocation()
  const navigate = useNavigate()
  const [justCreated, setJustCreated] = useState(Boolean(location.state?.justCreated))
  const [modal, setModal] = useState(null) // 'leave' | 'delete' | null
  const [toast, showToast] = useToast()

  const save = async (body) => {
    const { data } = await updateProfile(body)
    setProfile(data)
    showToast('Profil warung diperbarui')
  }

  return (
    <>
      <PageHeader title="Profil Warung" subtitle="Data warung ini tersimpan di server dan terhubung ke browser ini." />

      {justCreated && (
        <Note tone="success">
          <p><strong>Warung {profile?.warung_name} berhasil dibuat.</strong> Simpan kode pemulihan di bawah ini dulu, lalu mulai isi data dari menu Kategori.</p>
          <div className="form-actions form-actions--start note-actions">
            <Button size="sm" variant="primary" icon={LayoutGrid} onClick={() => navigate('/kategori')}>Mulai dari Kategori</Button>
            <Button size="sm" onClick={() => setJustCreated(false)}>Tutup</Button>
          </div>
        </Note>
      )}

      <Card title="Data Warung" icon={Store}>
        <div className="card-body">
          {profile ? (
            // key: isi form ikut berganti jika profil dimuat ulang dari server
            <ProfileForm key={profile.updated_at ?? 'p'} idPrefix="edit" initial={profile} onSubmit={save} />
          ) : (
            <p className="muted">Memuat profil…</p>
          )}
        </div>
      </Card>

      <RecoveryCode token={token} onCopied={() => showToast('Kode pemulihan disalin')} onCopyFailed={() => showToast('Gagal menyalin. Pilih kodenya lalu salin manual.', 'danger')} />

      <Card title="Keluar atau Hapus Warung" icon={ShieldAlert}>
        <div className="danger-list">
          <div className="danger-row">
            <div>
              <strong>Keluar dari warung ini</strong>
              <p>Hanya menghapus kode dari browser ini. Data warung tetap tersimpan di server dan bisa dibuka lagi dengan kode pemulihan.</p>
            </div>
            <Button icon={LogOut} onClick={() => setModal('leave')}>Keluar</Button>
          </div>
          <div className="danger-row">
            <div>
              <strong>Hapus warung permanen</strong>
              <p>Semua data barang, pemasok, pelanggan, transaksi, dan kasbon dihapus dari server. Tidak bisa dibatalkan.</p>
            </div>
            <Button variant="danger" icon={Trash2} onClick={() => setModal('delete')}>Hapus Warung</Button>
          </div>
        </div>
      </Card>

      {modal === 'leave' && <LeaveModal onClose={() => setModal(null)} />}
      {modal === 'delete' && <DeleteWarungModal warungName={profile?.warung_name ?? ''} onClose={() => setModal(null)} />}
      <Toast toast={toast} />
    </>
  )
}

function RecoveryCode({ token, onCopied, onCopyFailed }) {
  const [shown, setShown] = useState(false)

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(token)
      onCopied()
    } catch {
      setShown(true) // tampilkan supaya bisa disalin manual
      onCopyFailed()
    }
  }

  return (
    <Card title="Kode Pemulihan" icon={KeyRound}>
      <div className="card-body stack">
        <Note tone="warn">
          Simpan kode ini. Tanpa kode ini, data tidak bisa dibuka lagi jika data browser dihapus atau saat pindah perangkat.
          Jangan bagikan ke orang lain: siapa pun yang punya kode ini bisa membuka dan mengubah data warungmu.
        </Note>
        <div className="recovery">
          <code className={`recovery-code${shown ? '' : ' recovery-code--hidden'}`} aria-label={shown ? 'Kode pemulihan' : 'Kode pemulihan disembunyikan'}>
            {shown ? token : '•'.repeat(24)}
          </code>
          <div className="recovery-actions">
            <Button icon={shown ? EyeOff : Eye} onClick={() => setShown((v) => !v)}>{shown ? 'Sembunyikan' : 'Tampilkan'}</Button>
            <Button variant="primary" icon={Copy} onClick={copy}>Salin</Button>
          </div>
        </div>
      </div>
    </Card>
  )
}
