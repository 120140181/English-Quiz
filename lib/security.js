const crypto = require('crypto');

// Logika keamanan murni (tanpa database/Express) supaya bisa diuji
// terpisah. Dipakai app.js untuk validasi nama siswa, session secret,
// rate limit login guru, dan token CSRF form guru.

const MAX_STUDENT_NAME_LENGTH = 60;
const MIN_SESSION_SECRET_LENGTH = 32;

// Rate limit login guru: maksimal 5 percobaan gagal per IP+username
// dalam jendela 15 menit. Setelah jendela lewat, guru bisa mencoba lagi
// (tidak terkunci selamanya).
const LOGIN_MAX_FAILURES = 5;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;

// Nama siswa tampil di leaderboard dan dashboard, jadi batasi panjangnya
// dan tolak karakter markup. Apostrof, tanda hubung, dan titik tetap boleh
// (mis. "Siti Nur'aini", "Abdul-Rahman", "M. Rizki").
function validateStudentName(value) {
  const name = String(value || '').trim().replace(/\s+/g, ' ');

  if (!name) {
    return { ok: false, name, message: 'Isi nama siswa terlebih dahulu.' };
  }
  if (name.length > MAX_STUDENT_NAME_LENGTH) {
    return {
      ok: false,
      name,
      message: `Nama siswa terlalu panjang, maksimal ${MAX_STUDENT_NAME_LENGTH} karakter.`
    };
  }
  if (/[<>]/.test(name)) {
    return {
      ok: false,
      name,
      message: 'Nama siswa tidak boleh mengandung karakter < atau >. Tulis nama aslimu saja ya.'
    };
  }

  return { ok: true, name, message: null };
}

// Session secret tidak boleh punya fallback tertulis di kode: secret yang
// diketahui publik membuat cookie session bisa dipalsukan.
// - Produksi (Vercel / NODE_ENV=production): SESSION_SECRET wajib ada dan
//   minimal 32 karakter, kalau tidak aplikasi gagal start dengan pesan jelas.
// - Lokal: pakai SESSION_SECRET bila cukup panjang; bila kosong/pendek,
//   pakai secret acak per proses (session lama tidak berlaku setelah
//   restart, itu wajar untuk development) dan beri peringatan.
function resolveSessionSecret({ envSecret, isProduction, randomBytes = crypto.randomBytes, warn = console.warn } = {}) {
  const secret = String(envSecret || '').trim();

  if (secret.length >= MIN_SESSION_SECRET_LENGTH) {
    return secret;
  }

  if (isProduction) {
    throw new Error(
      'SESSION_SECRET wajib di-set di produksi dan minimal '
      + `${MIN_SESSION_SECRET_LENGTH} karakter. Set environment variable `
      + 'SESSION_SECRET (string acak panjang) di Vercel/hosting, lalu deploy ulang.'
    );
  }

  warn(
    'Peringatan: SESSION_SECRET belum di-set atau kurang dari '
    + `${MIN_SESSION_SECRET_LENGTH} karakter. Memakai secret acak sementara `
    + 'untuk sesi lokal ini; set SESSION_SECRET di file .env untuk pemakaian tetap.'
  );
  return randomBytes(32).toString('hex');
}

// Nilai percobaan login gagal (array timestamp ms) terhadap batas rate limit.
// Mengembalikan { blocked, retryAfterMs }.
function evaluateLoginRateLimit(failureTimestamps, now = Date.now()) {
  const windowStart = now - LOGIN_WINDOW_MS;
  const recent = (failureTimestamps || [])
    .map((value) => new Date(value).getTime())
    .filter((time) => Number.isFinite(time) && time > windowStart)
    .sort((a, b) => a - b);

  if (recent.length < LOGIN_MAX_FAILURES) {
    return { blocked: false, retryAfterMs: 0, failures: recent.length };
  }

  // Boleh mencoba lagi setelah percobaan gagal tertua yang masih di dalam
  // jendela keluar dari jendela 15 menit.
  const retryAfterMs = Math.max(0, recent[recent.length - LOGIN_MAX_FAILURES] + LOGIN_WINDOW_MS - now);
  return { blocked: true, retryAfterMs, failures: recent.length };
}

function createCsrfToken(randomBytes = crypto.randomBytes) {
  return randomBytes(32).toString('hex');
}

// Perbandingan token CSRF yang timing-safe; token kosong/beda panjang
// langsung ditolak.
function isValidCsrfToken(expected, provided) {
  if (!expected || !provided || typeof provided !== 'string') {
    return false;
  }
  const expectedBuffer = Buffer.from(String(expected));
  const providedBuffer = Buffer.from(provided);
  return expectedBuffer.length === providedBuffer.length
    && crypto.timingSafeEqual(expectedBuffer, providedBuffer);
}

module.exports = {
  MAX_STUDENT_NAME_LENGTH,
  MIN_SESSION_SECRET_LENGTH,
  LOGIN_MAX_FAILURES,
  LOGIN_WINDOW_MS,
  validateStudentName,
  resolveSessionSecret,
  evaluateLoginRateLimit,
  createCsrfToken,
  isValidCsrfToken
};
