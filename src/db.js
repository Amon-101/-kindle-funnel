const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const config = require('./config');

function open(dbPath = config.dbPath) {
  if (dbPath !== ':memory:') fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS leads (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      token TEXT UNIQUE NOT NULL,        -- URL用の秘密トークン
      ref_code TEXT UNIQUE NOT NULL,     -- LINEで送る合言葉（6文字）
      flow TEXT, sub TEXT, sig TEXT, lref TEXT,  -- 巻末リンクの計測パラメータ
      line_user_id TEXT UNIQUE,
      line_name TEXT,
      email TEXT,
      name TEXT,
      unsubscribed INTEGER DEFAULT 0,
      merged_into INTEGER,               -- 統合済みリードの転送先
      created_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      lead_id INTEGER NOT NULL,
      type TEXT NOT NULL,
      meta TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_events_type ON events(type, lead_id);
    CREATE TABLE IF NOT EXISTS email_queue (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      lead_id INTEGER NOT NULL,
      step INTEGER NOT NULL,
      send_at TEXT NOT NULL,
      sent_at TEXT,
      error TEXT,
      UNIQUE(lead_id, step)
    );
    CREATE TABLE IF NOT EXISTS outbox (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      lead_id INTEGER, to_addr TEXT, subject TEXT, body TEXT, status TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS members (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      lead_id INTEGER,
      email TEXT UNIQUE NOT NULL,
      name TEXT,
      active INTEGER DEFAULT 1,
      created_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS login_tokens (
      token TEXT PRIMARY KEY,
      member_id INTEGER NOT NULL,
      expires_at TEXT NOT NULL,
      used INTEGER DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS invites (
      token TEXT PRIMARY KEY,            -- 受講登録リンク（1回限り）
      note TEXT,                         -- メモ（ココナラの購入者名・取引番号など）
      member_id INTEGER,
      created_at TEXT DEFAULT (datetime('now')),
      used_at TEXT
    );
    CREATE TABLE IF NOT EXISTS progress (
      member_id INTEGER NOT NULL,
      lesson_id TEXT NOT NULL,
      done_at TEXT DEFAULT (datetime('now')),
      PRIMARY KEY(member_id, lesson_id)
    );
  `);
  // 既存DBへの列追加（初回のみ成功し、以降は無視）
  try {
    db.exec('ALTER TABLE outbox ADD COLUMN status TEXT');
  } catch {}
  return db;
}

module.exports = { open };
