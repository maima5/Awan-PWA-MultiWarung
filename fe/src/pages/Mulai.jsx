import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Store, Sparkles, PlusCircle, KeyRound, ArrowLeft, ArrowRight, LogIn } from 'lucide-react'
import { Button, Card, Field, Input, Note, ThemeToggle, ICON_MD } from '../components/ui/index.js'
import { useWorkspace } from '../components/Workspace.jsx'
import ProfileForm from './profil/ProfileForm.jsx'
import { createProfile, recoverProfile, getApiError } from '../services/profileService.js'

// Halaman awal: pilih mode demo, buat warung pribadi, atau buka warung dengan kode pemulihan.
// view: 'choose' | 'create' | 'recover' (bisa dikirim dari halaman lain lewat state navigasi)
export default function Mulai() {
  const location = useLocation()
  const navigate = useNavigate()
  const { mode, profile, notice, enterDemo, enterPersonal } = useWorkspace()
  const [view, setView] = useState(location.state?.view ?? 'choose')

  const startDemo = async () => {
    await enterDemo()
    navigate('/dashboard', { replace: true })
  }

  const create = async (body) => {
    const { data } = await createProfile(body)
    await enterPersonal(data.token, data.profile)
    navigate('/profil', { replace: true, state: { justCreated: true } })
  }

  return (
    <div className="start">
      <header className="start-top">
        <div className="brand brand--plain">
          <Store size={ICON_MD} />
          Warung Kita
        </div>
        <ThemeToggle />
      </header>

      <main className="start-main">
        <div className="start-intro">
          <h1>Selamat datang di Warung Kita</h1>
          <p>Catat stok, barang masuk & keluar, dan kasbon pelanggan. Pilih cara memulai.</p>
        </div>

        {notice && <Note tone="warn">{notice}</Note>}
        {mode && profile && (
          <Note>
            Browser ini sedang membuka <strong>{profile.warung_name}</strong>
            {mode === 'demo' ? ' (mode demo)' : ''}.{' '}
            <Link className="btn btn--link" to="/dashboard">Kembali ke aplikasi</Link>
          </Note>
        )}

        {view === 'choose' && (
          <>
            <div className="start-cards">
              <Card as="article" className="start-card">
                <span className="start-card-icon"><Sparkles size={ICON_MD} aria-hidden="true" /></span>
                <h2>Coba Demo – Warung Bu Santi</h2>
                <p>Data contoh, bisa direset. Dipakai bersama semua pengunjung dan kembali ke data awal setiap server restart.</p>
                <Button icon={ArrowRight} onClick={startDemo} block>Coba Demo</Button>
              </Card>
              <Card as="article" className="start-card start-card--primary">
                <span className="start-card-icon"><PlusCircle size={ICON_MD} aria-hidden="true" /></span>
                <h2>Buat Warung Saya</h2>
                <p>Mulai kosong, data tersimpan permanen dan hanya bisa dibuka dari browser ini. Tanpa daftar, tanpa password.</p>
                <Button variant="primary" icon={ArrowRight} onClick={() => setView('create')} block>Buat Warung</Button>
              </Card>
            </div>
            <p className="start-alt">
              <KeyRound size={ICON_MD} aria-hidden="true" />
              <Button variant="link" onClick={() => setView('recover')}>Punya kode pemulihan?</Button>
            </p>
          </>
        )}

        {view === 'create' && (
          <Card title="Buat Warung Saya" icon={PlusCircle} className="start-form">
            <div className="card-body">
              <p className="muted small start-form-intro">
                Warung baru mulai kosong (tanpa data contoh). Setelah dibuat, kamu akan mendapat <strong>kode pemulihan</strong>.
                Simpan kode itu untuk membuka warung di HP/browser lain.
              </p>
              <ProfileForm
                idPrefix="new"
                submitLabel="Buat Warung"
                savingLabel="Membuat…"
                submitIcon={PlusCircle}
                onSubmit={create}
                actions={<Button icon={ArrowLeft} onClick={() => setView('choose')}>Kembali</Button>}
              />
            </div>
          </Card>
        )}

        {view === 'recover' && (
          <RecoverForm
            onBack={() => setView('choose')}
            onRecovered={async (token, p) => {
              await enterPersonal(token, p)
              navigate('/dashboard', { replace: true })
            }}
          />
        )}
      </main>
    </div>
  )
}

function RecoverForm({ onBack, onRecovered }) {
  const [code, setCode] = useState('')
  const [error, setError] = useState(null)
  const [saving, setSaving] = useState(false)

  const submit = async (e) => {
    e.preventDefault()
    const token = code.trim()
    if (!token) return setError({ field: 'token', message: 'Kode pemulihan wajib diisi' })
    setSaving(true)
    setError(null)
    try {
      const { data } = await recoverProfile(token)
      await onRecovered(token, data.profile)
    } catch (err) {
      setError(getApiError(err, 'Kode pemulihan belum bisa diperiksa.'))
      setSaving(false)
    }
  }

  const fieldError = error?.field === 'token' ? error.message : null

  return (
    <Card title="Buka Warung dengan Kode Pemulihan" icon={KeyRound} className="start-form">
      <div className="card-body">
        <form className="form" onSubmit={submit} noValidate>
          <p className="muted small">
            Kode pemulihan ada di menu <strong>Profil Warung</strong> pada browser/HP yang dipakai membuat warung.
          </p>
          <Field label="Kode Pemulihan" htmlFor="recover-code" error={fieldError}>
            <Input
              id="recover-code"
              value={code}
              onChange={(e) => { setCode(e.target.value); setError(null) }}
              placeholder="Tempel kode di sini"
              autoComplete="off"
              spellCheck={false}
              autoFocus
              invalid={!!fieldError}
            />
          </Field>
          {error && !error.field && <p className="alert" role="alert">{error.message}</p>}
          <div className="form-actions">
            <Button icon={ArrowLeft} onClick={onBack}>Kembali</Button>
            <Button type="submit" variant="primary" icon={LogIn} disabled={saving}>{saving ? 'Memeriksa…' : 'Buka Warung'}</Button>
          </div>
        </form>
      </div>
    </Card>
  )
}
