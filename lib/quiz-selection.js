'use strict';

// Satu sumber kebenaran pemetaan kelas -> level soal.
// Aplikasi ini kuis SMP: kelas VII hanya mendapat soal A1, VIII hanya A2,
// IX hanya A3.
const CLASS_LEVEL_MAP = Object.freeze({
  VII: 'A1',
  VIII: 'A2',
  IX: 'A3'
});

const LEVEL_CLASS_MAP = Object.freeze({
  A1: 'VII',
  A2: 'VIII',
  A3: 'IX'
});

const CLASS_OPTIONS = Object.freeze([
  'VII A', 'VII B', 'VII C',
  'VIII A', 'VIII B', 'VIII C',
  'IX A', 'IX B', 'IX C'
]);

const VALID_LEVELS = Object.freeze(['A1', 'A2', 'A3']);

// Nilai lama X/XI/XII (sempat terpakai di produksi karena kekeliruan
// pemetaan SMA) tetap dikenali agar soal/sesi lama tidak crash:
// X diperlakukan setara VII (A1), XI = VIII (A2), XII = IX (A3).
// Form siswa hanya menawarkan VII/VIII/IX.
const LEGACY_CLASS_LEVEL_MAP = Object.freeze({
  X: 'A1',
  XI: 'A2',
  XII: 'A3'
});

function normalizeLevel(level) {
  const normalized = String(level || '').trim().toUpperCase();
  return VALID_LEVELS.includes(normalized) ? normalized : null;
}

// Level efektif sebuah soal: utamakan kolom level (A1/A2/A3).
// Soal lama yang levelnya kosong/tidak valid diturunkan dari class_level lama
// (VII/VIII/IX atau X/XI/XII). Soal "ALL" tanpa level valid tidak punya level
// efektif dan tidak akan keluar sampai guru mengatur levelnya.
function getEffectiveLevel(question) {
  if (!question) return null;
  const level = normalizeLevel(question.level);
  if (level) return level;

  const classLevel = String(question.classLevel || '').trim().toUpperCase();
  if (CLASS_LEVEL_MAP[classLevel]) return CLASS_LEVEL_MAP[classLevel];
  if (LEGACY_CLASS_LEVEL_MAP[classLevel]) return LEGACY_CLASS_LEVEL_MAP[classLevel];
  return null;
}

function getClassForLevel(level) {
  return LEVEL_CLASS_MAP[normalizeLevel(level)] || null;
}

// Turunkan level dari label kelas siswa, mis. "VII A" -> A1, "IX C" -> A3.
// Label lama X/XI/XII tetap dikenali untuk sesi/data lama.
// Urutan pemeriksaan penting: VIII sebelum VII, XII/XI sebelum X.
function getLevelForClass(className) {
  const normalized = String(className || '').trim().toUpperCase();
  if (/^IX(\s|$)/.test(normalized)) return 'A3';
  if (/^VIII(\s|$)/.test(normalized)) return 'A2';
  if (/^VII(\s|$)/.test(normalized)) return 'A1';
  if (/^XII(\s|$)/.test(normalized)) return 'A3';
  if (/^XI(\s|$)/.test(normalized)) return 'A2';
  if (/^X(\s|$)/.test(normalized)) return 'A1';
  return null;
}

function normalizePrompt(prompt) {
  return String(prompt || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

// Buang duplikat berdasarkan id DAN teks soal ternormalisasi, supaya soal yang
// sama (termasuk salinan dengan id berbeda) tidak muncul dua kali dalam sesi.
function dedupeQuestions(questions) {
  const seenIds = new Set();
  const seenPrompts = new Set();
  const unique = [];

  for (const question of questions || []) {
    if (!question || !question.id) continue;
    const promptKey = normalizePrompt(question.prompt);
    if (seenIds.has(question.id)) continue;
    if (promptKey && seenPrompts.has(promptKey)) continue;
    seenIds.add(question.id);
    if (promptKey) seenPrompts.add(promptKey);
    unique.push(question);
  }

  return unique;
}

function shuffle(items, random = Math.random) {
  const shuffled = [...items];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(random() * (index + 1));
    [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
  }
  return shuffled;
}

// Pilih soal untuk satu sesi: hanya level yang sesuai kelas siswa, tanpa
// duplikat, dan tidak pernah mencampur level lain. Kalau soal level itu
// kurang dari count, sesi memakai sebanyak yang tersedia (tanpa pengulangan).
function selectQuestionsForClass(questions, className, count, random = Math.random) {
  const level = getLevelForClass(className);
  if (!level) return [];

  const pool = dedupeQuestions(
    (questions || []).filter((question) => getEffectiveLevel(question) === level)
  );

  return shuffle(pool, random).slice(0, Math.min(count, pool.length));
}

module.exports = {
  CLASS_LEVEL_MAP,
  LEVEL_CLASS_MAP,
  CLASS_OPTIONS,
  VALID_LEVELS,
  normalizeLevel,
  getEffectiveLevel,
  getClassForLevel,
  getLevelForClass,
  normalizePrompt,
  dedupeQuestions,
  selectQuestionsForClass
};
