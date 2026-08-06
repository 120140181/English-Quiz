# Web Quiz Bahasa Inggris SMP

Aplikasi web quiz Bahasa Inggris untuk siswa SMP. Dibangun dengan Express.js, EJS, dan PostgreSQL.

## Fitur

- Quiz siswa dengan 10 soal acak per sesi dari bank soal
- Dashboard guru untuk menambah, mengedit, dan menghapus soal
- Login guru aman (password di-hash dengan scrypt)
- Leaderboard & riwayat hasil quiz
- Data tersimpan di PostgreSQL (persisten)

## Persyaratan

- Node.js 18+
- Akun PostgreSQL (disarankan [Neon](https://neon.tech) — gratis, tanpa kartu kredit)
- Akun [Render](https://render.com) untuk hosting

---

## Panduan Deployment (Render + Neon)

### 1. Setup Database di Neon (gratis)

1. Daftar/buat akun di [neon.tech](https://neon.tech) (tanpa kartu kredit).
2. Klik **Create a project** → beri nama → pilih region terdekat → **Create**.
3. Salin **Connection string** yang berformat:
   ```
   postgresql://<user>:<password>@<host>/<dbname>?sslmode=require
   ```
   Simpan string ini — Anda akan memakainya di langkah 4.

### 2. Upload Kode ke GitHub

1. Buat repository baru di GitHub (bisa private).
2. Upload semua file project (tidak termasuk `node_modules/` dan folder `data/` karena sudah di-gitignore).
   ```bash
   git init
   git add .
   git commit -m "Initial commit"
   git branch -M main
   git remote add origin https://github.com/<username>/<repo>.git
   git push -u origin main
   ```

### 3. Deploy di Render

1. Login ke [render.com](https://render.com).
2. Klik **New +** → **Web Service**.
3. Hubungkan akun GitHub Anda dan pilih repository web quiz.
4. Render membaca `render.yaml` secara otomatis, atau isi manual:
   - **Build Command**: `npm install`
   - **Start Command**: `npm start`
5. Pada bagian **Environment Variables**, tambahkan:
   | Key | Value |
   |-----|-------|
   | `DATABASE_URL` | Connection string dari Neon |
   | `SESSION_SECRET` | String acak panjang (min. 32 karakter) |
   | `TEACHER_USERNAME` | Username guru (contoh: `yuliatin`) |
   | `TEACHER_PASSWORD` | Password guru Anda |
6. Klik **Deploy**.

### 4. Verifikasi

- Buka URL aplikasi Anda (`https://<app>.onrender.com`).
- Tes login guru di `/teacher/login`.
- Coba quiz siswa di `/student`.

---

## Menjalankan Secara Lokal

```bash
# 1. Install dependencies
npm install

# 2. Buat file .env (salin dari .env.example) dan isi DATABASE_URL
#    dari Neon atau PostgreSQL lokal Anda

# 3. Jalankan aplikasi
npm start
```

Buka `http://localhost:3000`.

> Catatan: Kredensial guru default dibuat otomatis saat database pertama kali diinisialisasi, dari variabel `TEACHER_USERNAME` dan `TEACHER_PASSWORD`.

---

## Struktur Proyek

```
├── app.js                 # Server Express + routing
├── db.js                  # Koneksi & inisialisasi PostgreSQL
├── package.json
├── render.yaml            # Konfigurasi deploy Render
├── data/
│   └── seed-questions.js  # Bank soal awal (seed)
├── public/                # File statis (CSS, JS)
└── views/                 # Template EJS
