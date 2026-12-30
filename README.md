<div align="center">

# 📝 Web Quiz Bahasa Inggris

**Aplikasi kuis interaktif Bahasa Inggris untuk siswa SMP kelas VII, VIII, dan IX** — dibangun dengan Express.js, EJS, dan PostgreSQL.

![Node.js](https://img.shields.io/badge/Node.js-18%2B-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)
![Express](https://img.shields.io/badge/Express.js-4.x-000000?style=for-the-badge&logo=express&logoColor=white)
![EJS](https://img.shields.io/badge/EJS-3.x-B4CA65?style=for-the-badge&logo=ejs&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?style=for-the-badge&logo=postgresql&logoColor=white)
![Vercel](https://img.shields.io/badge/Deploy%20on-Vercel-000000?style=for-the-badge&logo=vercel&logoColor=white)
![Neon](https://img.shields.io/badge/Database-Neon-00E599?style=for-the-badge&logo=neon&logoColor=white)

</div>

---

## ✨ Fitur Utama

| Fitur | Deskripsi |
|-------|-----------|
| 🎯 **Quiz Interaktif** | 10 soal acak per sesi, tanpa soal berulang, sesuai level kelas: VII = A1, VIII = A2, IX = A3 |
| 👩‍🏫 **Dashboard Guru** | Tambah, edit, dan hapus soal dengan mudah |
| 🔐 **Login Aman** | Password di-hash dengan `scrypt` + salt |
| 🏆 **Leaderboard** | Papan peringkat & riwayat hasil quiz |
| 💾 **Data Persisten** | Tersimpan di PostgreSQL (Neon) — tidak hilang saat redeploy |
| 🔄 **Session Database** | Session tersimpan di DB — cocok untuk serverless Vercel |

---

## 🛠️ Teknologi

- **Backend:** Node.js + Express.js
- **Template:** EJS
- **Database:** PostgreSQL (via [Neon](https://neon.tech) — gratis, tanpa kartu kredit)
- **Session Store:** `connect-pg-simple` (session di database)
- **Hosting:** [Vercel](https://vercel.com) — gratis, tanpa kartu kredit

---

## 🚀 Panduan Deployment (Vercel + Neon)

> **100% Gratis — tanpa kartu kredit!** 🎉

### Langkah 1: Setup Database di Neon

1. Daftar di [neon.tech](https://neon.tech) (gratis, tanpa kartu kredit)
2. Klik **Create a project** → beri nama → pilih region → **Create**
3. Salin **Connection string**:
   
```
   postgresql://<user>:<password>@<host>/<dbname>?sslmode=require
   
```

### Langkah 2: Upload ke GitHub

```bash
git init
git add .
git commit -m "Initial commit"
git branch -M main
git remote add origin https://github.com/<username>/<repo>.git
git push -u origin main
```

### Langkah 3: Deploy di Vercel

1. Login ke [vercel.com](https://vercel.com) (bisa pakai akun GitHub)
2. Klik **Add New...** → **Project** → pilih repository Anda
3. Tambahkan **Environment Variables**:

| Key | Value |
|-----|-------|
| `DATABASE_URL` | Connection string dari Neon |
| `SESSION_SECRET` | **Wajib.** String acak panjang (min. 32 karakter). Aplikasi gagal start di produksi bila kosong/terlalu pendek |
| `TEACHER_USERNAME` | Username guru (contoh: `yuliatin`) |
| `TEACHER_PASSWORD` | Password guru Anda |

4. Klik **Deploy** 🎉

### Langkah 4: Verifikasi

- 🌐 Buka URL aplikasi: `https://<app>.vercel.app`
- 👩‍🏫 Login guru di `/teacher/login`
- 🎯 Coba quiz siswa di `/student`

---

## 💻 Menjalankan Secara Lokal

```bash
# 1. Install dependencies
npm install

# 2. Buat file .env (salin dari .env.example), isi DATABASE_URL dan
#    SESSION_SECRET (string acak min. 32 karakter; wajib di produksi,
#    untuk lokal boleh kosong tetapi akan ada peringatan)
cp .env.example .env

# 3. Jalankan aplikasi
npm start
```

Buka **http://localhost:3000** di browser Anda.

> 💡 Kredensial guru dibuat otomatis saat database pertama kali diinisialisasi, dari `TEACHER_USERNAME` dan `TEACHER_PASSWORD`.
>
> 🔐 Jangan pernah commit file `.env` atau file berisi kredensial/hash password. `SESSION_SECRET` di Vercel wajib terisi string acak minimal 32 karakter; tanpa itu aplikasi menolak start di produksi.

---

## 📁 Struktur Proyek

```
├── 📄 app.js                 # Server Express + routing (kompatibel Vercel)
├── 📄 db.js                  # Koneksi & inisialisasi PostgreSQL
├── 📄 package.json
├── 📄 vercel.json            # Konfigurasi deploy Vercel
├── 📄 .env.example           # Template environment variables
├── 📂 data/
│   └── 📄 seed-questions.js  # Bank soal awal (65 soal: 38 A1, 12 A2, 15 A3)
├── 📂 public/                # File statis (CSS, JS)
│   ├── 📂 css/
│   └── 📂 js/
└── 📂 views/                 # Template EJS
    ├── 📂 partials/
    ├── 📂 student/
    └── 📂 teacher/
```

---

## 📜 Lisensi

Proyek ini dibuat untuk keperluan pembelajaran Bahasa Inggris. Silakan digunakan dan dikembangkan lebih lanjut. 😊

---

<div align="center">

**Dibuat dengan ❤️ untuk siswa**

</div>
