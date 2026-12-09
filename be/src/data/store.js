// Akses cepat ke workspace DEMO (data contoh Bu Santi, in-memory dari seed.js).
// Controller TIDAK memakai file ini: mereka memakai req.db dari middleware resolveWorkspace.
// File ini dipertahankan untuk test dan skrip yang ingin membaca/me-reset data demo.
const { getDemo, resetDemo } = require('./warungStore')

module.exports = { db: getDemo().db, reset: resetDemo }
