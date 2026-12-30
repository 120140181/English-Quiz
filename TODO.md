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

## Pemetaan kelas -> level (VII=A1, VIII=A2, IX=A3)
- [x] `lib/quiz-selection.js`: pemetaan kelas->level, dedupe soal per sesi (id + teks soal), pemilihan soal hanya level kelas siswa
- [x] Form siswa: kelas VII/VIII/IX (SMP); form guru: level A1/A2/A3 menentukan kelas (satu sumber kebenaran)
- [x] Bank soal seed diaudit; ditambah 15 soal A3 (total 65: 38 A1, 12 A2, 15 A3)
- [x] Soal seed lama di DB ikut ter-update saat startup; data lama X/XI/XII yang sempat masuk produksi dimigrasi aman ke VII/VIII/IX
