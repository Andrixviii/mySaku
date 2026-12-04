import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { TxType } from "./types";

/*
 * SQLite lewat modul bawaan Node (node:sqlite), jadi tidak perlu dependensi
 * tambahan. Berkasnya dibuat otomatis di ./data/kasbulan.db.
 */

const DB_PATH = process.env.KASBULAN_DB_PATH ?? join(process.cwd(), "data", "kasbulan.db");

// cacheComponents memuat modul ini beberapa kali saat build, jadi simpan di globalThis.
const globalDb = globalThis as unknown as { kasbulanDb?: DatabaseSync };

function seedCategories(db: DatabaseSync) {
  const { n } = db.prepare("SELECT COUNT(*) AS n FROM categories").get() as { n: number };
  if (n > 0) return;
  // Warna sengaja ditulis langsung (bukan dari impor lintas modul) agar data awal
  // tidak bergantung pada bundling; daftarnya sama dengan CATEGORY_COLORS.
  const palette = [
    "#c2563f",
    "#d28f2c",
    "#5d8a4a",
    "#3f8a8c",
    "#6b7fb0",
    "#a65f8e",
    "#8a7358",
    "#b8a23a",
    "#4a7a64",
    "#c97b84",
  ];
  const defaults: [string, TxType, number][] = [
    ["Makan & minum", "EXPENSE", 0],
    ["Transport", "EXPENSE", 1],
    ["Tagihan", "EXPENSE", 3],
    ["Belanja", "EXPENSE", 5],
    ["Kesehatan", "EXPENSE", 2],
    ["Hiburan", "EXPENSE", 4],
    ["Pendidikan", "EXPENSE", 7],
    ["Lainnya", "EXPENSE", 6],
    ["Gaji", "INCOME", 8],
    ["Bonus", "INCOME", 7],
    ["Lainnya", "INCOME", 6],
  ];
  const insert = db.prepare("INSERT INTO categories (id, name, type, color) VALUES (?, ?, ?, ?)");
  db.exec("BEGIN");
  try {
    for (const [name, type, color] of defaults) {
      insert.run(crypto.randomUUID(), name, type, palette[color]);
    }
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

function open(): DatabaseSync {
  mkdirSync(join(DB_PATH, ".."), { recursive: true });
  const db = new DatabaseSync(DB_PATH);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS settings (
      key   TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS wallets (
      id              TEXT PRIMARY KEY,
      name            TEXT NOT NULL,
      type            TEXT NOT NULL CHECK (type IN ('TUNAI', 'BANK', 'EWALLET')),
      initial_balance INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS categories (
      id          TEXT PRIMARY KEY,
      name        TEXT NOT NULL,
      type        TEXT NOT NULL CHECK (type IN ('INCOME', 'EXPENSE')),
      color       TEXT NOT NULL,
      is_archived INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS transactions (
      id          TEXT PRIMARY KEY,
      wallet_id   TEXT NOT NULL REFERENCES wallets (id),
      category_id TEXT NOT NULL REFERENCES categories (id),
      type        TEXT NOT NULL CHECK (type IN ('INCOME', 'EXPENSE')),
      amount      INTEGER NOT NULL CHECK (amount > 0),
      date        TEXT NOT NULL,
      note        TEXT NOT NULL DEFAULT '',
      created_at  INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS transactions_date ON transactions (date);

    CREATE TABLE IF NOT EXISTS budgets (
      category_id TEXT NOT NULL REFERENCES categories (id) ON DELETE CASCADE,
      month       TEXT NOT NULL,
      amount      INTEGER NOT NULL CHECK (amount > 0),
      PRIMARY KEY (category_id, month)
    );
  `);
  seedCategories(db);
  return db;
}

export function getDb(): DatabaseSync {
  globalDb.kasbulanDb ??= open();
  return globalDb.kasbulanDb;
}
