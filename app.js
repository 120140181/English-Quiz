require('dotenv').config();
const crypto = require('crypto');
const path = require('path');
const express = require('express');
const session = require('express-session');
const pgSession = require('connect-pg-simple')(session);
const seedQuestions = require('./data/seed-questions');
const { query, initDb, pool } = require('./db');
const {
  CLASS_OPTIONS,
  normalizeLevel,
  getEffectiveLevel,
  getClassForLevel,
  getLevelForClass,
  selectQuestionsForClass
} = require('./lib/quiz-selection');
const {
  validateStudentName,
  resolveSessionSecret,
  evaluateLoginRateLimit,
  LOGIN_WINDOW_MS,
  createCsrfToken,
  isValidCsrfToken
} = require('./lib/security');

const app = express();
const PORT = process.env.PORT || 3000;

const MAX_QUESTIONS_PER_SESSION = 10;
// Kelas siswa SMP VII/VIII/IX; pemetaan ke level soal ada di
// lib/quiz-selection.js (VII -> A1, VIII -> A2, IX -> A3).

const DEFAULT_TEACHER_USERNAME = process.env.TEACHER_USERNAME || 'guru';
const DEFAULT_TEACHER_PASSWORD = process.env.TEACHER_PASSWORD;

// Produksi = deploy Vercel atau NODE_ENV=production. Di produksi,
// SESSION_SECRET wajib kuat (lihat resolveSessionSecret) dan cookie
// session hanya dikirim lewat HTTPS.
const IS_PRODUCTION = Boolean(process.env.VERCEL) || process.env.NODE_ENV === 'production';

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const derivedKey = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, passwordHash: derivedKey };
}

function verifyPassword(password, salt, passwordHash) {
  const actual = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(passwordHash, 'hex');
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

// Hash dummy untuk menyamakan waktu respons login saat username salah /
// akun belum ada, supaya tidak ketahuan dari timing apakah username benar.
const DUMMY_PASSWORD = hashPassword(crypto.randomBytes(32).toString('hex'));

async function ensureTeacherAccount() {
  const result = await query('SELECT username FROM teachers WHERE username = $1', [DEFAULT_TEACHER_USERNAME]);
  if (result.rowCount > 0) {
    return;
  }

  if (!DEFAULT_TEACHER_PASSWORD) {
    console.error('TEACHER_PASSWORD belum di-set. Akun guru tidak dapat dibuat.');
    return;
  }

  const hashed = hashPassword(DEFAULT_TEACHER_PASSWORD);
  await query(
    'INSERT INTO teachers (username, salt, password_hash) VALUES ($1, $2, $3)',
    [DEFAULT_TEACHER_USERNAME, hashed.salt, hashed.passwordHash]
  );
}

// Sinkronkan bank soal seed ke database:
// - soal seed yang belum ada dimasukkan (termasuk soal A3 baru),
// - soal seed lama yang prompt-nya masih sama dengan seed diperbarui
//   (kunci/opsi/level hasil audit ikut ter-update di DB produksi),
// - soal buatan guru (id bukan id seed) tidak disentuh,
// - soal seed yang prompt-nya sudah diubah guru tidak ditimpa.
// Prompt lama soal seed yang teksnya diperbaiki saat audit. Baris DB dengan
// prompt lama ini tetap diperbarui; prompt hasil editan guru tidak ditimpa.
const SEED_LEGACY_PROMPTS = {
  q05: 'The cat is ___ the table.',
  q15: 'The book is ___ the bag.',
  q18: 'You ___ wear a helmet when riding a motorcycle.',
  q46: 'He ___ very hard for the exam.',
  q49: 'The pencil is on the ___ .'
};

async function ensureSeedQuestions() {
  for (const question of seedQuestions) {
    await query(
      `INSERT INTO questions (id, prompt, category, level, class_level, explanation, options, correct_answer)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (id) DO UPDATE SET
         prompt = EXCLUDED.prompt,
         category = EXCLUDED.category,
         level = EXCLUDED.level,
         class_level = EXCLUDED.class_level,
         explanation = EXCLUDED.explanation,
         options = EXCLUDED.options,
         correct_answer = EXCLUDED.correct_answer,
         updated_at = NOW()
       WHERE questions.prompt IN (EXCLUDED.prompt, $9)
         AND (questions.prompt IS DISTINCT FROM EXCLUDED.prompt
           OR questions.category IS DISTINCT FROM EXCLUDED.category
           OR questions.level IS DISTINCT FROM EXCLUDED.level
           OR questions.class_level IS DISTINCT FROM EXCLUDED.class_level
           OR questions.explanation IS DISTINCT FROM EXCLUDED.explanation
           OR questions.options IS DISTINCT FROM EXCLUDED.options
           OR questions.correct_answer IS DISTINCT FROM EXCLUDED.correct_answer)`,
      [
        question.id,
        question.prompt,
        question.category,
        question.level,
        getClassForLevel(question.level),
        question.explanation,
        JSON.stringify(question.options),
        question.correctAnswer,
        SEED_LEGACY_PROMPTS[question.id] || question.prompt
      ]
    );
  }
}

// Migrasi aman data lama: soal dengan level tidak valid diturunkan dari
// class_level lama (VII->A1, VIII->A2, IX->A3, dan nilai X/XI/XII yang
// sempat masuk produksi -> A1/A2/A3),
// lalu class_level diselaraskan mengikuti level (satu sumber kebenaran).
// Soal "ALL" tanpa level valid dibiarkan dan tidak akan keluar sampai guru
// mengatur levelnya di dashboard.
async function migrateLegacyQuestionLevels() {
  await query(`
    UPDATE questions
    SET level = CASE UPPER(class_level)
      WHEN 'VII' THEN 'A1'
      WHEN 'VIII' THEN 'A2'
      WHEN 'IX' THEN 'A3'
      WHEN 'X' THEN 'A1'
      WHEN 'XI' THEN 'A2'
      WHEN 'XII' THEN 'A3'
      ELSE level
    END
    WHERE UPPER(COALESCE(level, '')) NOT IN ('A1', 'A2', 'A3')
      AND UPPER(COALESCE(class_level, '')) IN ('VII', 'VIII', 'IX', 'X', 'XI', 'XII')
  `);
  await query(`
    UPDATE questions
    SET class_level = CASE UPPER(level)
      WHEN 'A1' THEN 'VII'
      WHEN 'A2' THEN 'VIII'
      WHEN 'A3' THEN 'IX'
      ELSE class_level
    END
    WHERE UPPER(COALESCE(level, '')) IN ('A1', 'A2', 'A3')
      AND class_level IS DISTINCT FROM CASE UPPER(level)
        WHEN 'A1' THEN 'VII'
        WHEN 'A2' THEN 'VIII'
        WHEN 'A3' THEN 'IX'
      END
  `);
}

async function ensureDataStores() {
  await initDb();
  await ensureTeacherAccount();
  await ensureSeedQuestions();
  await migrateLegacyQuestionLevels();
}

async function loadQuestions() {
  const result = await query('SELECT * FROM questions ORDER BY updated_at DESC');
  return result.rows.map((row) => ({
    id: row.id,
    prompt: row.prompt,
    category: row.category,
    level: getEffectiveLevel({ level: row.level, classLevel: row.class_level }) || row.level,
    classLevel: getClassForLevel(getEffectiveLevel({ level: row.level, classLevel: row.class_level })) || row.class_level || 'ALL',
    explanation: row.explanation,
    options: row.options,
    correctAnswer: row.correct_answer,
    updatedAt: row.updated_at
  }));
}

async function insertQuestion(question) {
  await query(
    `INSERT INTO questions (id, prompt, category, level, class_level, explanation, options, correct_answer)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [
      question.id,
      question.prompt,
      question.category,
      question.level,
      question.classLevel,
      question.explanation,
      JSON.stringify(question.options),
      question.correctAnswer
    ]
  );
}

async function updateQuestion(question) {
  await query(
    `UPDATE questions
     SET prompt = $2, category = $3, level = $4, class_level = $5, explanation = $6, options = $7, correct_answer = $8, updated_at = NOW()
     WHERE id = $1`,
    [
      question.id,
      question.prompt,
      question.category,
      question.level,
      question.classLevel,
      question.explanation,
      JSON.stringify(question.options),
      question.correctAnswer
    ]
  );
}

async function deleteQuestionById(id) {
  await query('DELETE FROM questions WHERE id = $1', [id]);
}

async function loadResults() {
  const result = await query('SELECT * FROM results ORDER BY finished_at DESC');
  return result.rows.map((row) => ({
    id: row.id,
    studentName: row.student_name,
    className: row.class_name,
    participantLabel: row.participant_label,
    correctCount: row.correct_count,
    totalQuestions: row.total_questions,
    percentage: row.percentage,
    startedAt: row.started_at,
    finishedAt: row.finished_at,
    answers: row.answers
  }));
}

async function insertResult(summary) {
  await query(
    `INSERT INTO results
      (id, student_name, class_name, participant_label, correct_count, total_questions, percentage, started_at, finished_at, answers)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
    [
      summary.id,
      summary.studentName,
      summary.className,
      summary.participantLabel,
      summary.correctCount,
      summary.totalQuestions,
      summary.percentage,
      summary.startedAt,
      summary.finishedAt,
      JSON.stringify(summary.answers)
    ]
  );
}

async function resetResults() {
  await query('DELETE FROM results');
}

async function getTeacherAccount() {
  const result = await query('SELECT username, salt, password_hash FROM teachers WHERE username = $1', [DEFAULT_TEACHER_USERNAME]);
  if (result.rowCount === 0) {
    return null;
  }
  const row = result.rows[0];
  return {
    username: row.username,
    salt: row.salt,
    passwordHash: row.password_hash
  };
}

// Rate limit login guru disimpan di PostgreSQL (bukan memori proses),
// karena deployment Vercel/serverless bisa menjalankan banyak instance.
async function getRecentLoginFailures(ip, username) {
  const since = new Date(Date.now() - LOGIN_WINDOW_MS);
  const result = await query(
    `SELECT attempted_at FROM teacher_login_attempts
     WHERE ip = $1 AND username = $2 AND attempted_at > $3
     ORDER BY attempted_at ASC`,
    [ip, username, since]
  );
  return result.rows.map((row) => row.attempted_at);
}

async function recordLoginFailure(ip, username) {
  await query(
    'INSERT INTO teacher_login_attempts (ip, username) VALUES ($1, $2)',
    [ip, username]
  );
  // Bersihkan catatan lama sekalian supaya tabel tidak tumbuh terus.
  await query(
    'DELETE FROM teacher_login_attempts WHERE attempted_at <= $1',
    [new Date(Date.now() - LOGIN_WINDOW_MS)]
  );
}

async function clearLoginFailures(ip, username) {
  await query(
    'DELETE FROM teacher_login_attempts WHERE ip = $1 AND username = $2',
    [ip, username]
  );
}

function setFlash(req, type, message) {
  req.session.flash = { type, message };
}

function requireTeacher(req, res, next) {
  if (!req.session.teacher) {
    setFlash(req, 'warning', 'Silakan login sebagai guru terlebih dahulu.');
    return res.redirect('/teacher/login');
  }

  return next();
}

// Block logged-in teachers from entering the student area (quiz pages).
function blockTeacherFromStudent(req, res, next) {
  if (req.session.teacher) {
    setFlash(req, 'warning', 'Guru tidak dapat mengakses halaman siswa. Gunakan Dashboard untuk mengelola kuis.');
    return res.redirect('/teacher');
  }

  return next();
}

function sanitizeInput(value) {
  return String(value || '').trim();
}

function getParticipantLabel(studentName, className) {
  const name = sanitizeInput(studentName);
  const classLabel = sanitizeInput(className);

  if (name && classLabel) {
    return `${name} · ${classLabel}`;
  }

  return name || classLabel || 'Tanpa Nama';
}

function buildLeaderboard(results) {
  const leaderboardMap = new Map();

  for (const attempt of results) {
    const label = attempt.participantLabel || getParticipantLabel(attempt.studentName, attempt.className || attempt.groupName);
    const current = leaderboardMap.get(label) || {
      label,
      attempts: 0,
      totalScore: 0,
      totalQuestions: 0,
      bestScore: 0
    };

    const score = Number(attempt.correctCount || 0);
    const totalQuestions = Number(attempt.totalQuestions || 0);

    current.attempts += 1;
    current.totalScore += score;
    current.totalQuestions += totalQuestions;
    current.bestScore = Math.max(current.bestScore, score);
    leaderboardMap.set(label, current);
  }

  return [...leaderboardMap.values()]
    .map((item) => ({
      ...item,
      averageScore: item.attempts ? Math.round((item.totalScore / (item.attempts * MAX_QUESTIONS_PER_SESSION)) * 100) : 0
    }))
    .sort((left, right) => right.averageScore - left.averageScore || right.totalScore - left.totalScore)
    .slice(0, 10);
}

function formatDateTime(value) {
  return new Intl.DateTimeFormat('id-ID', {
    dateStyle: 'medium',
    timeStyle: 'short'
  }).format(new Date(value));
}

async function createQuizSession(req, participantName, groupName) {
  const questions = await loadQuestions();
  // Soal harus sesuai level kelas siswa (VII=A1, VIII=A2, IX=A3), tanpa
  // duplikat dalam satu sesi, dan tidak mencampur level lain.
  const selectedQuestions = selectQuestionsForClass(
    questions,
    groupName,
    MAX_QUESTIONS_PER_SESSION
  );

  req.session.quiz = {
    id: crypto.randomUUID(),
    studentName: participantName,
    className: groupName,
    participantLabel: getParticipantLabel(participantName, groupName),
    startedAt: new Date().toISOString(),
    currentIndex: 0,
    score: 0,
    answers: [],
    questionIds: selectedQuestions.map((question) => question.id)
  };

  req.session.quizResult = null;

  return selectedQuestions.length;
}

async function getActiveQuiz(req) {
  if (!req.session.quiz) {
    return null;
  }

  const questions = await loadQuestions();
  const question = questions.find((item) => item.id === req.session.quiz.questionIds[req.session.quiz.currentIndex]);

  if (!question) {
    return null;
  }

  return { quiz: req.session.quiz, question };
}

function buildQuestionFromForm(body, existingId) {
  const prompt = sanitizeInput(body.prompt);
  const category = sanitizeInput(body.category) || 'General';
  // Level adalah satu-satunya sumber kebenaran: A1 untuk kelas VII,
  // A2 untuk VIII, A3 untuk IX. classLevel diturunkan dari level.
  const level = normalizeLevel(body.level) || 'A1';
  const classLevel = getClassForLevel(level);
  const explanation = sanitizeInput(body.explanation);
  const options = ['A', 'B', 'C', 'D'].map((key) => ({
    key,
    text: sanitizeInput(body[`option${key}`])
  }));
  const correctAnswer = sanitizeInput(body.correctAnswer).toUpperCase();

  return {
    id: existingId || crypto.randomUUID(),
    prompt,
    category,
    level,
    classLevel,
    explanation,
    options,
    correctAnswer,
    updatedAt: new Date().toISOString()
  };
}

let dbReady = false;
let dbReadyPromise = null;

function ensureDbReady() {
  if (!dbReady) {
    if (!dbReadyPromise) {
      dbReadyPromise = ensureDataStores().then(() => {
        dbReady = true;
      });
    }
    return dbReadyPromise;
  }
  return Promise.resolve();
}

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
// Di belakang proxy Vercel, req.ip harus membaca IP asli siswa/guru
// (dipakai rate limit login) dan cookie secure mengenali HTTPS.
if (IS_PRODUCTION) {
  app.set('trust proxy', 1);
}

app.use(express.urlencoded({ extended: true }));

// Header keamanan dasar. CSP mengizinkan CDN yang memang dipakai halaman
// (Bootstrap, SweetAlert2, confetti, Google Fonts) dan script/style inline
// yang sudah ada, tetapi melarang object/embed, framing dari situs lain,
// dan form dikirim ke origin lain.
app.use((req, res, next) => {
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('X-Frame-Options', 'DENY');
  res.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.set(
    'Content-Security-Policy',
    [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net",
      "style-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net https://fonts.googleapis.com",
      "font-src 'self' data: https://fonts.gstatic.com https://cdn.jsdelivr.net",
      "img-src 'self' data:",
      "connect-src 'self'",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'"
    ].join('; ')
  );
  next();
});

app.use(express.static(path.join(__dirname, 'public')));

app.use((req, res, next) => {
  ensureDbReady().then(() => next()).catch((error) => {
    console.error('Gagal menginisialisasi database:', error);
    res.status(500).send('Database tidak tersedia. Periksa konfigurasi DATABASE_URL.');
  });
});

app.use(
  session({
    store: new pgSession({
      pool,
      tableName: 'session',
      createTableIfMissing: true
    }),
    // Tanpa fallback tertulis di kode: produksi wajib SESSION_SECRET kuat,
    // lokal memakai secret acak per proses bila belum di-set.
    secret: resolveSessionSecret({
      envSecret: process.env.SESSION_SECRET,
      isProduction: IS_PRODUCTION
    }),
    resave: false,
    saveUninitialized: false,
    cookie: {
      maxAge: 1000 * 60 * 60 * 24 * 7,
      httpOnly: true,
      sameSite: 'lax',
      // Hanya lewat HTTPS di produksi (Vercel); lokal HTTP tetap bisa login.
      secure: IS_PRODUCTION
    }
  })
);

// Token CSRF untuk form guru yang mengubah data (login, logout, tambah/
// edit/hapus soal, reset ranking). Token dibuat malas (lazy) saat view
// membutuhkannya, supaya pengunjung biasa tidak dibuatkan session.
app.use((req, res, next) => {
  Object.defineProperty(res.locals, 'csrfToken', {
    enumerable: true,
    get() {
      if (!req.session.csrfToken) {
        req.session.csrfToken = createCsrfToken();
      }
      return req.session.csrfToken;
    }
  });

  if (req.method === 'POST' && req.path.startsWith('/teacher/')) {
    if (!isValidCsrfToken(req.session.csrfToken, req.body && req.body._csrf)) {
      return res.status(403).send(
        'Permintaan ditolak demi keamanan (token CSRF tidak valid). '
        + 'Muat ulang halaman sebelumnya lalu coba lagi.'
      );
    }
  }

  return next();
});

app.use((req, res, next) => {
  res.locals.flash = req.session.flash || null;
  res.locals.teacher = req.session.teacher || null;
  res.locals.maxQuestions = MAX_QUESTIONS_PER_SESSION;
  req.session.flash = null;
  next();
});

// Never cache pages so the Back button cannot reveal protected pages
// (e.g. dashboard) after the teacher logs out.
app.use((req, res, next) => {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.set('Pragma', 'no-cache');
  res.set('Expires', '0');
  next();
});

app.get('/', async (req, res) => {
  const questions = await loadQuestions();
const results = await loadResults();

  res.render('index', {
    title: 'English Quiz',
    classOptions: CLASS_OPTIONS,
    questionCount: questions.length,
    resultCount: results.length,
    pageScript: null
  });
});

app.get('/student', (req, res) => {
  if (req.session.teacher) {
    setFlash(req, 'warning', 'Guru tidak dapat mengakses halaman siswa. Gunakan Dashboard untuk mengelola kuis.');
    return res.redirect('/teacher');
  }
  res.render('student/start', {
    title: 'Mulai Quiz Siswa',
    classOptions: CLASS_OPTIONS,
    pageScript: null
  });
});

app.post('/student/start', async (req, res) => {
  if (req.session.teacher) {
    setFlash(req, 'warning', 'Guru tidak dapat mengakses halaman siswa. Gunakan Dashboard untuk mengelola kuis.');
    return res.redirect('/teacher');
  }

  const nameCheck = validateStudentName(req.body.studentName);
  const studentName = nameCheck.name;
  const className = sanitizeInput(req.body.className);

  if (!nameCheck.ok) {
    setFlash(req, 'danger', nameCheck.message);
    return res.redirect('/student');
  }

  if (!CLASS_OPTIONS.includes(className)) {
    setFlash(req, 'danger', 'Pilih kelas VII, VIII, atau IX terlebih dahulu.');
    return res.redirect('/student');
  }

  const sessionQuestionCount = await createQuizSession(req, studentName, className);

  if (sessionQuestionCount === 0) {
    setFlash(req, 'warning', `Belum ada soal level ${getLevelForClass(className)} untuk kelas ${className}. Guru perlu menambahkan soal level itu dulu.`);
    return res.redirect('/student');
  }

  return res.redirect('/student/quiz');
});

app.get('/student/quiz', blockTeacherFromStudent, async (req, res) => {
  const activeQuiz = await getActiveQuiz(req);

  if (!activeQuiz) {
    setFlash(req, 'warning', 'Mulai quiz dari halaman siswa terlebih dahulu.');
    return res.redirect('/student');
  }

  const totalQuestions = activeQuiz.quiz.questionIds.length;

  res.render('student/quiz', {
    title: 'Quiz Berlangsung',
    quiz: activeQuiz.quiz,
    question: activeQuiz.question,
    currentIndex: activeQuiz.quiz.currentIndex,
    totalQuestions,
    currentScore: activeQuiz.quiz.score,
    pageScript: '/js/student.js'
  });
});

app.post('/student/quiz/answer', blockTeacherFromStudent, async (req, res) => {
  const activeQuiz = await getActiveQuiz(req);

  if (!activeQuiz) {
    setFlash(req, 'warning', 'Sesi quiz sudah berakhir.');
    return res.redirect('/student');
  }

  const selectedAnswer = sanitizeInput(req.body.selectedAnswer).toUpperCase();
  const { quiz, question } = activeQuiz;

  quiz.answers.push({
    questionId: question.id,
    selectedAnswer,
    correctAnswer: question.correctAnswer,
    isCorrect: selectedAnswer === question.correctAnswer
  });

  if (selectedAnswer === question.correctAnswer) {
    quiz.score += 1;
  }

  quiz.currentIndex += 1;

  if (quiz.currentIndex >= quiz.questionIds.length) {
    const summary = {
      id: quiz.id,
      studentName: quiz.studentName,
      className: quiz.className,
      participantLabel: quiz.participantLabel,
      correctCount: quiz.score,
      totalQuestions: quiz.questionIds.length,
      percentage: quiz.questionIds.length ? Math.round((quiz.score / quiz.questionIds.length) * 100) : 0,
      startedAt: quiz.startedAt,
      finishedAt: new Date().toISOString(),
      answers: quiz.answers
    };

    await insertResult(summary);

    req.session.quizResult = summary;
    req.session.quiz = null;

    return res.redirect('/student/result');
  }

  return res.redirect('/student/quiz');
});

app.get('/student/result', async (req, res) => {
  const result = req.session.quizResult;

  if (!result) {
    setFlash(req, 'info', 'Belum ada hasil quiz yang bisa ditampilkan.');
    return res.redirect('/student');
  }

  const questions = await loadQuestions();
  const answerDetails = result.answers.map((answer) => {
    const question = questions.find((item) => item.id === answer.questionId);
    // Tampilkan jawaban sebagai "A. was" (abjad + teks opsi), bukan abjad saja.
    const formatAnswer = (answerKey) => {
      if (!answerKey) return '-';
      const option = question && Array.isArray(question.options)
        ? question.options.find((item) => item.key === answerKey)
        : null;
      return option && option.text ? `${answerKey}. ${option.text}` : answerKey;
    };
    return {
      prompt: question ? question.prompt : 'Soal tidak ditemukan',
      selectedAnswer: formatAnswer(answer.selectedAnswer),
      correctAnswer: formatAnswer(answer.correctAnswer),
      isCorrect: answer.isCorrect
    };
  });

  res.render('student/result', {
    title: 'Hasil Quiz',
    result,
    answerDetails,
    ranking: buildLeaderboard(await loadResults()),
    pageScript: null
  });
});

app.get('/api/leaderboard/live', async (req, res) => {
  const results = await loadResults();
  res.json({
    updatedAt: new Date().toISOString(),
    ranking: buildLeaderboard(results)
  });
});

app.get('/teacher/login', (req, res) => {
  res.render('teacher/login', {
    title: 'Login Guru',
    pageScript: null
  });
});

app.post('/teacher/login', async (req, res) => {
  const username = sanitizeInput(req.body.username);
  // Password tidak di-trim: yang diverifikasi harus persis yang diketik.
  const password = String(req.body.password || '');
  const ip = req.ip || 'unknown';

  // Batasi percobaan login gagal per IP+username (5x / 15 menit).
  const failures = await getRecentLoginFailures(ip, username);
  const rateLimit = evaluateLoginRateLimit(failures);
  if (rateLimit.blocked) {
    const minutes = Math.max(1, Math.ceil(rateLimit.retryAfterMs / 60000));
    setFlash(
      req,
      'danger',
      `Terlalu banyak percobaan login gagal. Coba lagi sekitar ${minutes} menit lagi.`
    );
    return res.redirect('/teacher/login');
  }

  const teacher = await getTeacherAccount();
  const credentialsValid = Boolean(teacher)
    && username === teacher.username
    && verifyPassword(password, teacher.salt, teacher.passwordHash);

  if (!credentialsValid) {
    if (!teacher || username !== teacher.username) {
      // Samakan waktu respons dengan jalur password salah.
      verifyPassword(password, DUMMY_PASSWORD.salt, DUMMY_PASSWORD.passwordHash);
    }
    await recordLoginFailure(ip, username);
    setFlash(req, 'danger', 'Username atau password guru tidak cocok.');
    return res.redirect('/teacher/login');
  }

  await clearLoginFailures(ip, username);

  // Regenerasi session setelah login untuk mencegah session fixation:
  // session id lama (sebelum login) tidak dipakai lagi.
  return req.session.regenerate((regenerateError) => {
    if (regenerateError) {
      console.error('Gagal meregenerasi session saat login guru:', regenerateError);
      return res.status(500).send('Login gagal karena masalah session. Coba lagi.');
    }
    req.session.teacher = { username: teacher.username };
    setFlash(req, 'success', 'Berhasil login sebagai guru.');
    return req.session.save((saveError) => {
      if (saveError) {
        console.error('Gagal menyimpan session saat login guru:', saveError);
        return res.status(500).send('Login gagal karena masalah session. Coba lagi.');
      }
      return res.redirect('/teacher');
    });
  });
});

app.post('/teacher/logout', requireTeacher, (req, res) => {
  // Regenerasi session setelah logout: session guru lama dibuang seluruhnya,
  // bukan hanya flag teacher-nya.
  return req.session.regenerate((regenerateError) => {
    if (regenerateError) {
      console.error('Gagal meregenerasi session saat logout guru:', regenerateError);
      req.session.teacher = null;
    }
    setFlash(req, 'info', 'Anda sudah keluar dari akun guru.');
    return req.session.save(() => res.redirect('/'));
  });
});

app.post('/teacher/ranking/reset', requireTeacher, async (req, res) => {
  await resetResults();
  req.session.quizResult = null;
  setFlash(req, 'success', 'Ranking berhasil direset.');
  return res.redirect('/teacher');
});

app.get('/teacher', requireTeacher, async (req, res) => {
  const questions = await loadQuestions();
  const results = await loadResults();
  const leaderboard = buildLeaderboard(results);
  const recentResults = results.slice(0, 12).map((attempt) => ({
    ...attempt,
    displayName: attempt.participantLabel || getParticipantLabel(attempt.studentName, attempt.className || attempt.groupName),
    finishedLabel: formatDateTime(attempt.finishedAt)
  }));

  res.render('teacher/dashboard', {
    title: 'Dashboard Guru',
    questions,
    results: recentResults,
    leaderboard,
    pageScript: null
  });
});

app.get('/teacher/questions/new', requireTeacher, (req, res) => {
  res.render('teacher/question-form', {
    title: 'Tambah Soal',
    question: buildQuestionFromForm({}, null),
    mode: 'create',
    pageScript: null
  });
});

app.post('/teacher/questions/new', requireTeacher, async (req, res) => {
  const question = buildQuestionFromForm(req.body, null);

  if (!question.prompt || question.options.some((option) => !option.text) || !['A', 'B', 'C', 'D'].includes(question.correctAnswer)) {
    setFlash(req, 'danger', 'Semua field soal harus diisi dan jawaban benar harus valid.');
    return res.redirect('/teacher/questions/new');
  }

  await insertQuestion(question);

  setFlash(req, 'success', 'Soal berhasil ditambahkan.');
  return res.redirect('/teacher');
});

app.get('/teacher/questions/:id/edit', requireTeacher, async (req, res) => {
  const questions = await loadQuestions();
  const question = questions.find((item) => item.id === req.params.id);

  if (!question) {
    setFlash(req, 'warning', 'Soal tidak ditemukan.');
    return res.redirect('/teacher');
  }

  res.render('teacher/question-form', {
    title: 'Edit Soal',
    question,
    mode: 'edit',
    pageScript: null
  });
});

app.post('/teacher/questions/:id/edit', requireTeacher, async (req, res) => {
  const updatedQuestion = buildQuestionFromForm(req.body, req.params.id);

  if (!updatedQuestion.prompt || updatedQuestion.options.some((option) => !option.text) || !['A', 'B', 'C', 'D'].includes(updatedQuestion.correctAnswer)) {
    setFlash(req, 'danger', 'Semua field soal harus diisi dan jawaban benar harus valid.');
    return res.redirect(`/teacher/questions/${req.params.id}/edit`);
  }

  const questions = await loadQuestions();
  const questionExists = questions.some((item) => item.id === req.params.id);

  if (!questionExists) {
    setFlash(req, 'warning', 'Soal yang ingin diperbarui tidak ditemukan.');
    return res.redirect('/teacher');
  }

  await updateQuestion(updatedQuestion);

  setFlash(req, 'success', 'Soal berhasil diperbarui.');
  return res.redirect('/teacher');
});

app.post('/teacher/questions/:id/delete', requireTeacher, async (req, res) => {
  const questions = await loadQuestions();
  const questionExists = questions.some((item) => item.id === req.params.id);

  if (!questionExists) {
    setFlash(req, 'warning', 'Soal yang ingin dihapus tidak ditemukan.');
    return res.redirect('/teacher');
  }

  await deleteQuestionById(req.params.id);
  setFlash(req, 'success', 'Soal berhasil dihapus.');
  return res.redirect('/teacher');
});

if (process.env.VERCEL) {
  module.exports = app;
} else {
  ensureDataStores()
    .then(() => {
      app.listen(PORT, () => {
        console.log(`Web quiz SMP berjalan di http://localhost:${PORT}`);
      });
    })
    .catch((error) => {
      console.error('Gagal menginisialisasi database:', error);
      process.exit(1);
    });
}
