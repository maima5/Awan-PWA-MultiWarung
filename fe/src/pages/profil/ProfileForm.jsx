import { useState } from 'react'
import { Save } from 'lucide-react'
import { Button, Field, Input, Textarea } from '../../components/ui/index.js'
import { getApiError } from '../../services/profileService.js'

const EMPTY = { owner_name: '', warung_name: '', phone: '', address: '' }

// Form profil warung, dipakai di /mulai (buat warung) dan /profil (edit).
// onSubmit(body) -> Promise. Error backend ditampilkan per field lewat error.field.
// actions = tombol tambahan di kiri tombol simpan (mis. "Kembali").
export default function ProfileForm({ initial, submitLabel = 'Simpan', savingLabel = 'Menyimpan…', submitIcon = Save, onSubmit, actions, idPrefix = 'pf' }) {
  const [form, setForm] = useState(() => ({
    ...EMPTY,
    ...Object.fromEntries(Object.keys(EMPTY).map((k) => [k, initial?.[k] ?? '']))
  }))
  const [error, setError] = useState(null) // { message, field }
  const [saving, setSaving] = useState(false)

  const set = (key) => (e) => {
    setForm({ ...form, [key]: e.target.value })
    if (error?.field === key) setError(null)
  }
  const errOf = (key) => (error?.field === key ? error.message : null)

  const submit = async (e) => {
    e.preventDefault()
    setSaving(true)
    setError(null)
    try {
      await onSubmit({
        owner_name: form.owner_name,
        warung_name: form.warung_name,
        phone: form.phone.trim() || null,
        address: form.address.trim() || null
      })
    } catch (err) {
      setError(getApiError(err, 'Profil belum bisa disimpan.'))
    } finally {
      setSaving(false)
    }
  }

  const id = (k) => `${idPrefix}-${k}`

  return (
    <form className="form" onSubmit={submit} noValidate>
      <div className="form-grid">
        <Field label="Nama Pemilik" htmlFor={id('owner')} error={errOf('owner_name')}>
          <Input id={id('owner')} value={form.owner_name} onChange={set('owner_name')} placeholder="mis. Pak Budi" autoComplete="name" invalid={!!errOf('owner_name')} />
        </Field>
        <Field label="Nama Warung" htmlFor={id('warung')} error={errOf('warung_name')}>
          <Input id={id('warung')} value={form.warung_name} onChange={set('warung_name')} placeholder="mis. Warung Berkah" invalid={!!errOf('warung_name')} />
        </Field>
        <Field label="No. Telepon (opsional)" htmlFor={id('phone')} error={errOf('phone')}>
          <Input id={id('phone')} value={form.phone} onChange={set('phone')} placeholder="mis. 0812 3456 7890" inputMode="tel" autoComplete="tel" invalid={!!errOf('phone')} />
        </Field>
        <Field label="Alamat (opsional)" htmlFor={id('address')} error={errOf('address')} className="span-all">
          <Textarea id={id('address')} rows={2} value={form.address} onChange={set('address')} placeholder="Alamat warung" invalid={!!errOf('address')} />
        </Field>
      </div>
      {error && !error.field && <p className="alert" role="alert">{error.message}</p>}
      <div className="form-actions">
        {actions}
        <Button type="submit" variant="primary" icon={submitIcon} disabled={saving}>{saving ? savingLabel : submitLabel}</Button>
      </div>
    </form>
  )
}
