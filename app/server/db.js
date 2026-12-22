import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.join(__dirname, '..', 'data');
fs.mkdirSync(dataDir, { recursive: true });

const db = new DatabaseSync(path.join(dataDir, 'nova.db'));

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    password_salt TEXT NOT NULL,
    created_at TEXT NOT NULL,
    balance_cents INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS cards (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    number TEXT NOT NULL,
    cvv TEXT NOT NULL,
    exp_month INTEGER NOT NULL,
    exp_year INTEGER NOT NULL,
    frozen INTEGER NOT NULL DEFAULT 0,
    limit_cents INTEGER NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS transactions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    card_id INTEGER NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
    type TEXT NOT NULL,
    merchant TEXT NOT NULL,
    category TEXT,
    amount_cents INTEGER NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_transactions_card ON transactions(card_id, id DESC);
`);

// Migration: add balance_cents to existing users tables
try {
  db.prepare('ALTER TABLE users ADD COLUMN balance_cents INTEGER NOT NULL DEFAULT 0').run();
} catch {
  // column already exists
}

// ---------------------------------------------------------------
// Stripe Issuing columns + settings store (safe on every boot).
// ---------------------------------------------------------------
db.exec(`CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);`);

const ensureColumn = (table, column, definition) => {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all();
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
};

ensureColumn('cards', 'last4', 'TEXT');
ensureColumn('cards', 'mode', "TEXT NOT NULL DEFAULT 'demo'");
ensureColumn('cards', 'stripe_card_id', 'TEXT');
ensureColumn('cards', 'stripe_cardholder_id', 'TEXT');
ensureColumn('transactions', 'stripe_id', 'TEXT');
db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_transactions_stripe ON transactions(stripe_id)`);

// Flutterwave deposits: one row per payment attempt, credited once on verify.
db.exec(`CREATE TABLE IF NOT EXISTS deposits (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  tx_ref TEXT NOT NULL UNIQUE,
  amount_cents INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT NOT NULL
);`);

// Drop expired sessions on boot.
db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(new Date().toISOString());

export const now = () => new Date().toISOString();
export default db;
