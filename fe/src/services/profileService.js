import api, { unwrap } from './api.js'

// Buat warung pribadi (kosong). body: { owner_name, warung_name, phone?, address? }
// -> data: { profile, token }. Token hanya dikirim sekali ini, simpan di browser.
export const createProfile = (body) => api.post('/api/profile', body).then(unwrap)

// Buka warung dengan kode pemulihan (token) -> data: { profile }
export const recoverProfile = (token) => api.post('/api/profile/recover', { token }).then(unwrap)

// Profil warung aktif (demo atau pribadi) -> data: { mode, owner_name, warung_name, phone, address, ... }
export const getProfile = () => api.get('/api/profile').then(unwrap)

// Hanya warung pribadi (demo -> 403 DEMO_READONLY)
export const updateProfile = (body) => api.put('/api/profile', body).then(unwrap)
export const deleteProfile = () => api.delete('/api/profile').then(unwrap)

export { getApiError, getErrorMessage } from './api.js'
