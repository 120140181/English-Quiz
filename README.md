<div align="center">

# English Quiz SMP

**Kuis Bahasa Inggris untuk siswa SMP kelas VII, VIII, dan IX — soal otomatis sesuai level kelas, guru tinggal pakai.**

Siswa kelas VII mendapat soal level A1, kelas VIII level A2, dan kelas IX level A3. Level tidak dicampur, jadi setiap siswa diuji sesuai tahap belajarnya.

### 👉 [Coba Demo Langsung](https://quiz-pgri-6.vercel.app)

<!-- TODO pemilik: tambahkan screenshot di sini, misalnya:
![Halaman utama](docs/screenshot-beranda.png)
![Kuis siswa](docs/screenshot-kuis.png)
![Hasil dan leaderboard](docs/screenshot-hasil.png)
Ambil dari aplikasi demo tanpa menampilkan data pribadi siswa. -->

</div>

---

## Masalah yang Sering Dihadapi Guru

- Membuat soal berbeda untuk kelas VII, VIII, dan IX memakan waktu, apalagi levelnya harus pas: terlalu mudah membosankan, terlalu sulit membuat siswa menyerah.
- Mengoreksi jawaban satu per satu dan menyusun peringkat kelas dilakukan manual.
- Latihan soal yang sama untuk semua siswa membuat siswa cepat hafal jawaban, bukan paham materinya.
- Aplikasi kuis generik tidak mengenal pembagian level kelas di sekolah Anda, dan tidak ada yang mendampingi saat ada kendala.

**English Quiz SMP** menyelesaikan itu dalam satu aplikasi web yang siap dipakai di kelas: siswa membuka tautan, mengisi nama dan kelas, lalu langsung mengerjakan kuis. Guru mengelola soal dari dashboard dan melihat peringkat siswa secara langsung.

## Fitur untuk Siswa

| Fitur | Manfaat |
|---|---|
| 🎯 **Soal sesuai level kelas** | Kelas VII hanya mendapat soal A1, VIII hanya A2, IX hanya A3 — tidak dicampur dengan level lain |
| 🔀 **10 soal acak per sesi** | Urutan dan pilihan soal berbeda tiap siswa, tanpa soal berulang dalam satu sesi |
| ⏱️ **Timer 20 detik per soal** | Melatih kecepatan dan ketepatan, suasana kuis terasa seperti permainan |
| 📝 **Rekap jawaban jelas** | Setelah selesai, siswa melihat jawaban sendiri dan jawaban benar dalam format abjad + teks, misalnya "A. was" |
| 🏆 **Live Leaderboard** | Papan peringkat teratas yang terbarui otomatis tanpa perlu memuat ulang halaman |

## Fitur untuk Guru

| Fitur | Manfaat |
|---|---|
| 👩‍🏫 **Dashboard kelola soal** | Tambah, edit, dan hapus soal sendiri, lengkap dengan pilihan level A1/A2/A3 |
| 📚 **Bank soal awal 65 soal** | 38 soal A1, 12 soal A2, dan 15 soal A3 siap pakai sejak hari pertama, bisa ditambah kapan saja |
| 🔄 **Reset ranking** | Bersihkan papan peringkat untuk memulai periode atau lomba baru |
| 💾 **Data tersimpan aman** | Soal dan hasil kuis tersimpan di database PostgreSQL, tidak hilang saat aplikasi diperbarui |

## Keamanan

Aplikasi ini dirancang agar aman dipakai siswa dan guru:

- Password guru disimpan ter-hash dengan `scrypt` + salt, tidak pernah disimpan sebagai teks biasa.
- Login guru dilengkapi pembatasan percobaan (rate limit) untuk menahan tebakan password berulang.
- Formulir penting dilindungi token CSRF.
- Nama siswa divalidasi sehingga masukan berbahaya seperti kode HTML/script ditolak dan tidak bisa tampil di leaderboard.
- Session produksi wajib memakai `SESSION_SECRET` acak minimal 32 karakter; aplikasi menolak berjalan di produksi bila secret belum dipasang dengan benar.

## Paket Layanan

Produk ini ditawarkan sebagai paket siap pakai untuk sekolah dan bimbingan belajar, bukan sekadar file aplikasi:

- **Pemasangan dan penyesuaian** — aplikasi dipasang dengan nama dan identitas sekolah Anda.
- **Bank soal awal** — 65 soal Bahasa Inggris berlevel A1–A3 siap digunakan, dapat dikembangkan bersama guru.
- **Training guru** — pendampingan memakai dashboard, menambah soal, dan membaca hasil kuis.
- **Maintenance** — pemantauan, pembaruan, dan bantuan bila ada kendala selama masa layanan.
- **Fitur custom** — kebutuhan khusus sekolah dapat dibahas sebagai pengembangan tambahan.

Harga paket disesuaikan dengan kebutuhan dan jumlah pengguna sekolah Anda. Silakan hubungi kami untuk demo dan penawaran:

**📱 WhatsApp: [nomor WA]**

## Teknologi

Dibangun dengan Node.js + Express.js, template EJS, database PostgreSQL (Neon), dan hosting Vercel. Ringan dibuka dari browser HP maupun komputer, tanpa perlu memasang aplikasi tambahan.

---

<details>
<summary><strong>Untuk Pengembang: Menjalankan dan Deploy</strong></summary>

### Menjalankan secara lokal

```bash
npm install
cp .env.example .env
npm start
```

Buka **http://localhost:3000** di browser.

### Environment variables wajib

| Key | Keterangan |
|---|---|
| `DATABASE_URL` | Connection string PostgreSQL (Neon) |
| `SESSION_SECRET` | **Wajib di produksi.** String acak minimal 32 karakter; aplikasi gagal start di produksi bila kosong/terlalu pendek |
| `TEACHER_USERNAME` | Username akun guru pertama |
| `TEACHER_PASSWORD` | Password akun guru pertama |

Kredensial guru dibuat otomatis saat database pertama kali diinisialisasi, dari `TEACHER_USERNAME` dan `TEACHER_PASSWORD`. Jangan pernah commit file `.env` atau file berisi kredensial/hash password.

### Struktur proyek

```
├── app.js                 # Server Express + routing (kompatibel Vercel)
├── db.js                  # Koneksi & inisialisasi PostgreSQL
├── lib/                   # Logika pemilihan soal & keamanan
├── data/
│   └── seed-questions.js  # Bank soal awal (65 soal: 38 A1, 12 A2, 15 A3)
├── public/                # File statis (CSS, JS)
└── views/                 # Template EJS
    ├── partials/
    ├── student/
    └── teacher/
```

</details>

## Lisensi

© Pemilik produk. English Quiz SMP adalah produk komersial; kode dan materi di repositori ini tidak dilisensikan untuk penggunaan bebas. Sekolah atau lembaga lain yang ingin menggunakan produk ini dipersilakan menghubungi pemilik untuk kesepakatan penggunaan.

---

<div align="center">

**English Quiz SMP — latihan Bahasa Inggris yang sesuai level, seru untuk siswa, ringan untuk guru.**

[🌐 Coba Demo](https://quiz-pgri-6.vercel.app) · 📱 WhatsApp: [nomor WA]

</div>
