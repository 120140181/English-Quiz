# TODO: Upgrade Tampilan Modern & Interaktif + Perbaikan Teks

## Status
Semua fitur tampilan modern & interaktif sudah ada (pixel/arcade theme, dark mode, confetti, SweetAlert2, reveal animation, animated counter, ready-set-go countdown, progress ring).

## Class_level (Grade-based question grouping) — SELESAI
- [x] `db.js`: tambah kolom `class_level` di tabel questions
- [x] `app.js`: `loadQuestions`/`insertQuestion`/`updateQuestion`/`ensureSeedQuestions` mendukung `classLevel`
- [x] `app.js`: `createQuizSession` menyaring soal berdasarkan grade (VII/VIII/IX/ALL)
- [x] `app.js`: `buildQuestionFromForm` membaca `classLevel`
- [x] `views/teacher/question-form.ejs`: dropdown "Untuk Kelas"
- [x] `views/teacher/dashboard.ejs`: kolom "Kelas" di daftar soal

## Verifikasi
- [x] Syntax check app.js, db.js, seed-questions.js
- [ ] Uji lokal: `node app.js` (butuh DATABASE_URL PostgreSQL)
