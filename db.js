const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL ? { rejectUnauthorized: false } : false
});

async function query(text, params) {
  const result = await pool.query(text, params);
  return result;
}

async function initDb() {
await query(`
    CREATE TABLE IF NOT EXISTS questions (
      id TEXT PRIMARY KEY,
      prompt TEXT NOT NULL,
      category TEXT DEFAULT 'General',
      level TEXT DEFAULT 'A1',
      class_level TEXT DEFAULT 'ALL',
      explanation TEXT DEFAULT '',
      options JSONB NOT NULL,
      correct_answer TEXT NOT NULL,
      updated_at TIMESTAMPTZ DEFAULT NOW()
    );
  `);

  // Add class_level column to existing tables (safe if it already exists)
  await query(`
    ALTER TABLE questions
    ADD COLUMN IF NOT EXISTS class_level TEXT DEFAULT 'ALL';
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS results (
      id TEXT PRIMARY KEY,
      student_name TEXT,
      class_name TEXT,
      participant_label TEXT,
      correct_count INTEGER DEFAULT 0,
      total_questions INTEGER DEFAULT 0,
      percentage INTEGER DEFAULT 0,
      started_at TIMESTAMPTZ,
      finished_at TIMESTAMPTZ,
      answers JSONB DEFAULT '[]'
    );
  `);

  // Catatan percobaan login guru yang gagal, untuk rate limit login.
  // Disimpan di database karena deployment serverless bisa punya banyak
  // instance; baris lama dibersihkan saat ada kegagalan baru.
  await query(`
    CREATE TABLE IF NOT EXISTS teacher_login_attempts (
      id BIGSERIAL PRIMARY KEY,
      ip TEXT NOT NULL,
      username TEXT NOT NULL,
      attempted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  await query(`
    CREATE INDEX IF NOT EXISTS teacher_login_attempts_lookup
    ON teacher_login_attempts (ip, username, attempted_at);
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS teachers (
      username TEXT PRIMARY KEY,
      salt TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      updated_at TIMESTAMPTZ DEFAULT NOW()
    );
  `);
}

module.exports = {
  query,
  pool,
  initDb
};
