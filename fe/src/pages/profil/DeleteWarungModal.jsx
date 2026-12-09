import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Trash2, X } from 'lucide-react'
import { Button, Field, Input, Modal, ModalActions, Note } from '../../components/ui/index.js'
import { useWorkspace } from '../../components/Workspace.jsx'
import { deleteProfile, getErrorMessage } from '../../services/profileService.js'

// Hapus warung permanen. Harus mengetik nama warung persis untuk mengaktifkan tombol hapus.
export default function DeleteWarungModal({ warungName, onClose }) {
  const { leave } = useWorkspace()
  const navigate = useNavigate()
  const [typed, setTyped] = useState('')
  const [error, setError] = useState('')
  const [deleting, setDeleting] = useState(false)

  const match = typed.trim() === warungName.trim() && warungName.trim() !== ''

  const confirm = async (e) => {
    e.preventDefault()
    if (!match) return
    setDeleting(true)
    setError('')
    try {
      await deleteProfile()
      await leave()
      navigate('/mulai', { replace: true })
    } catch (err) {
      setError(getErrorMessage(err, 'Warung belum bisa dihapus.'))
      setDeleting(false)
    }
  }

  return (
    <Modal title="Hapus warung permanen?" onClose={onClose} size="sm" closable={!deleting}>
      <form className="form" onSubmit={confirm} noValidate>
        <Note tone="danger">
          Semua data <strong>{warungName}</strong> (barang, pemasok, pelanggan, barang masuk/keluar, kasbon) akan dihapus dari server
          dan kode pemulihannya tidak berlaku lagi. Tindakan ini tidak bisa dibatalkan.
        </Note>
        <Field label={`Ketik "${warungName}" untuk konfirmasi`} htmlFor="del-warung">
          <Input id="del-warung" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" autoFocus />
        </Field>
        {error && <p className="alert" role="alert">{error}</p>}
        <ModalActions>
          <Button icon={X} onClick={onClose} disabled={deleting}>Batal</Button>
          <Button type="submit" variant="danger" icon={Trash2} disabled={!match || deleting}>
            {deleting ? 'Menghapus…' : 'Hapus Permanen'}
          </Button>
        </ModalActions>
      </form>
    </Modal>
  )
}
