import { useNavigate } from 'react-router-dom'
import { LogOut, X } from 'lucide-react'
import { Button, Modal, ModalActions, Note } from '../../components/ui/index.js'
import { useWorkspace } from '../../components/Workspace.jsx'

// Keluar = hapus token dari browser ini saja. Data di server tetap ada.
export default function LeaveModal({ onClose }) {
  const { leave } = useWorkspace()
  const navigate = useNavigate()

  const confirm = async () => {
    await leave()
    navigate('/mulai', { replace: true })
  }

  return (
    <Modal title="Keluar dari warung ini?" onClose={onClose} size="sm">
      <div className="form">
        <p>Data warung tetap tersimpan di server. Browser ini tidak akan membukanya lagi sampai kamu memasukkan kode pemulihan.</p>
        <Note tone="warn">Pastikan kode pemulihan sudah kamu simpan. Tanpa kode itu, warung ini tidak bisa dibuka lagi.</Note>
        <ModalActions>
          <Button icon={X} onClick={onClose}>Batal</Button>
          <Button variant="primary" icon={LogOut} onClick={confirm}>Keluar</Button>
        </ModalActions>
      </div>
    </Modal>
  )
}
