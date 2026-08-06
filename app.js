const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const express = require('express');
const session = require('express-session');
const seedQuestions = require('./data/seed-questions');

const app = express();
const PORT = process.env.PORT || 3000;

const DATA_DIR = path.join(__dirname, 'data');
const QUESTIONS_FILE = path.join(DATA_DIR, 'questions.json');
const RESULTS_FILE = path.join(DATA_DIR, 'results.json');
const TEACHER_FILE = path.join(DATA_DIR, 'teacher.json');
const MAX_QUESTIONS_PER_SESSION = 10;
const CLASS_OPTIONS = [
  'VII A',
  'VII B',
  'VII C',
  'VIII A',
  'VIII B',
  'VIII C',
  'IX A',
  'IX B',
  'IX C'
];
const DEFAULT_TEACHER = {
  username: 'yuliatin',
  password: 'aanayaz444'
};

function ensureFile(filePath, defaultValue) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  if (!fs.existsSync(filePath)) {
    fs.writeFileSync(filePath, JSON.stringify(defaultValue, null, 2));
  }
}

function loadJson(filePath, fallbackValue) {
  try {
    if (!fs.existsSync(filePath)) {
      return fallbackValue;
    }

    const raw = fs.readFileSync(filePath, 'utf8');
    if (!raw.trim()) {
      return fallbackValue;
    }

    return JSON.parse(raw);
  } catch (error) {
    return fallbackValue;
  }
}

function saveJson(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2));
}

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const derivedKey = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, passwordHash: derivedKey };
}

function verifyPassword(password, salt, passwordHash) {
  const actual = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(passwordHash, 'hex');
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

function ensureTeacherAccount() {
  const storedTeacher = loadJson(TEACHER_FILE, null);
  if (storedTeacher && storedTeacher.username && storedTeacher.passwordHash && storedTeacher.salt) {
    return;
  }

  const hashed = hashPassword(DEFAULT_TEACHER.password);
  saveJson(TEACHER_FILE, {
    username: DEFAULT_TEACHER.username,
    ...hashed,
    updatedAt: new Date().toISOString()
  });
}

function ensureSeedQuestions() {
  const questions = loadJson(QUESTIONS_FILE, []);
  if (questions.length > 0) {
    return;
  }

  saveJson(QUESTIONS_FILE, seedQuestions);
}

function ensureDataStores() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  ensureTeacherAccount();
  ensureSeedQuestions();
  ensureFile(RESULTS_FILE, []);
}

function loadQuestions() {
  return loadJson(QUESTIONS_FILE, []);
}

function saveQuestions(questions) {
  saveJson(QUESTIONS_FILE, questions);
}

function loadResults() {
  return loadJson(RESULTS_FILE, []);
}

function saveResults(results) {
  saveJson(RESULTS_FILE, results);
}

function getTeacherAccount() {
  return loadJson(TEACHER_FILE, null);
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

function pickRandomQuestions(questions, count) {
  const shuffled = [...questions];

  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
  }

  return shuffled.slice(0, Math.min(count, shuffled.length));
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

function createQuizSession(req, participantName, groupName) {
  const questions = loadQuestions();
  const selectedQuestions = pickRandomQuestions(questions, MAX_QUESTIONS_PER_SESSION);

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

function getActiveQuiz(req) {
  if (!req.session.quiz) {
    return null;
  }

  const questions = loadQuestions();
  const question = questions.find((item) => item.id === req.session.quiz.questionIds[req.session.quiz.currentIndex]);

  if (!question) {
    return null;
  }

  return { quiz: req.session.quiz, question };
}

function buildQuestionFromForm(body, existingId) {
  const prompt = sanitizeInput(body.prompt);
  const category = sanitizeInput(body.category) || 'General';
  const level = sanitizeInput(body.level) || 'A1';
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
    explanation,
    options,
    correctAnswer,
    updatedAt: new Date().toISOString()
  };
}

ensureDataStores();

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));
app.use(
  session({
    secret: process.env.SESSION_SECRET || 'web-quiz-secret',
    resave: false,
    saveUninitialized: false
  })
);

app.use((req, res, next) => {
  res.locals.flash = req.session.flash || null;
  res.locals.teacher = req.session.teacher || null;
  res.locals.maxQuestions = MAX_QUESTIONS_PER_SESSION;
  req.session.flash = null;
  next();
});

app.get('/', (req, res) => {
  const questions = loadQuestions();
  const results = loadResults();

  res.render('index', {
    title: 'Web Quiz Bahasa Inggris SMP',
    classOptions: CLASS_OPTIONS,
    questionCount: questions.length,
    resultCount: results.length,
    pageScript: null
  });
});

app.get('/student', (req, res) => {
  res.render('student/start', {
    title: 'Mulai Quiz Siswa',
    classOptions: CLASS_OPTIONS,
    pageScript: null
  });
});

app.post('/student/start', (req, res) => {
  const studentName = sanitizeInput(req.body.studentName);
  const className = sanitizeInput(req.body.className);

  if (!studentName || !className) {
    setFlash(req, 'danger', 'Isi nama siswa dan kelas terlebih dahulu.');
    return res.redirect('/student');
  }

  const sessionQuestionCount = createQuizSession(req, studentName, className);

  if (sessionQuestionCount === 0) {
    setFlash(req, 'warning', 'Belum ada soal tersedia. Guru perlu menambahkan soal dulu.');
    return res.redirect('/student');
  }

  return res.redirect('/student/quiz');
});

app.get('/student/quiz', (req, res) => {
  const activeQuiz = getActiveQuiz(req);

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

app.post('/student/quiz/answer', (req, res) => {
  const activeQuiz = getActiveQuiz(req);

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
    const results = loadResults();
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

    results.unshift(summary);
    saveResults(results.slice(0, 250));

    req.session.quizResult = summary;
    req.session.quiz = null;

    return res.redirect('/student/result');
  }

  return res.redirect('/student/quiz');
});

app.get('/student/result', (req, res) => {
  const result = req.session.quizResult;

  if (!result) {
    setFlash(req, 'info', 'Belum ada hasil quiz yang bisa ditampilkan.');
    return res.redirect('/student');
  }

  const questions = loadQuestions();
  const answerDetails = result.answers.map((answer) => {
    const question = questions.find((item) => item.id === answer.questionId);
    return {
      prompt: question ? question.prompt : 'Soal tidak ditemukan',
      selectedAnswer: answer.selectedAnswer || '-',
      correctAnswer: answer.correctAnswer,
      isCorrect: answer.isCorrect
    };
  });

  res.render('student/result', {
    title: 'Hasil Quiz',
    result,
    answerDetails,
    ranking: buildLeaderboard(loadResults()),
    pageScript: null
  });
});

app.get('/api/leaderboard/live', (req, res) => {
  const results = loadResults();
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

app.post('/teacher/login', (req, res) => {
  const username = sanitizeInput(req.body.username);
  const password = sanitizeInput(req.body.password);
  const teacher = getTeacherAccount();

  if (!teacher || username !== teacher.username || !verifyPassword(password, teacher.salt, teacher.passwordHash)) {
    setFlash(req, 'danger', 'Username atau password guru tidak cocok.');
    return res.redirect('/teacher/login');
  }

  req.session.teacher = { username: teacher.username };
  setFlash(req, 'success', 'Berhasil login sebagai guru.');
  return res.redirect('/teacher');
});

app.post('/teacher/logout', requireTeacher, (req, res) => {
  req.session.teacher = null;
  setFlash(req, 'info', 'Anda sudah keluar dari akun guru.');
  return res.redirect('/');
});

app.post('/teacher/ranking/reset', requireTeacher, (req, res) => {
  saveResults([]);
  req.session.quizResult = null;
  setFlash(req, 'success', 'Ranking berhasil direset.');
  return res.redirect('/teacher');
});

app.get('/teacher', requireTeacher, (req, res) => {
  const questions = loadQuestions();
  const results = loadResults();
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

app.post('/teacher/questions/new', requireTeacher, (req, res) => {
  const question = buildQuestionFromForm(req.body, null);

  if (!question.prompt || question.options.some((option) => !option.text) || !['A', 'B', 'C', 'D'].includes(question.correctAnswer)) {
    setFlash(req, 'danger', 'Semua field soal harus diisi dan jawaban benar harus valid.');
    return res.redirect('/teacher/questions/new');
  }

  const questions = loadQuestions();
  questions.unshift(question);
  saveQuestions(questions);

  setFlash(req, 'success', 'Soal berhasil ditambahkan.');
  return res.redirect('/teacher');
});

app.get('/teacher/questions/:id/edit', requireTeacher, (req, res) => {
  const question = loadQuestions().find((item) => item.id === req.params.id);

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

app.post('/teacher/questions/:id/edit', requireTeacher, (req, res) => {
  const questions = loadQuestions();
  const questionIndex = questions.findIndex((item) => item.id === req.params.id);

  if (questionIndex === -1) {
    setFlash(req, 'warning', 'Soal yang ingin diperbarui tidak ditemukan.');
    return res.redirect('/teacher');
  }

  const updatedQuestion = buildQuestionFromForm(req.body, req.params.id);
  if (!updatedQuestion.prompt || updatedQuestion.options.some((option) => !option.text) || !['A', 'B', 'C', 'D'].includes(updatedQuestion.correctAnswer)) {
    setFlash(req, 'danger', 'Semua field soal harus diisi dan jawaban benar harus valid.');
    return res.redirect(`/teacher/questions/${req.params.id}/edit`);
  }

  questions[questionIndex] = updatedQuestion;
  saveQuestions(questions);

  setFlash(req, 'success', 'Soal berhasil diperbarui.');
  return res.redirect('/teacher');
});

app.post('/teacher/questions/:id/delete', requireTeacher, (req, res) => {
  const questions = loadQuestions();
  const filteredQuestions = questions.filter((item) => item.id !== req.params.id);

  if (filteredQuestions.length === questions.length) {
    setFlash(req, 'warning', 'Soal yang ingin dihapus tidak ditemukan.');
    return res.redirect('/teacher');
  }

  saveQuestions(filteredQuestions);
  setFlash(req, 'success', 'Soal berhasil dihapus.');
  return res.redirect('/teacher');
});

app.listen(PORT, () => {
  console.log(`Web quiz SMP berjalan di http://localhost:${PORT}`);
});
