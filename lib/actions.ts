"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { getDb } from "./db";
import { getAppData } from "./data";
import type {
  ActionResult,
  CategoryPatch,
  TransactionInput,
  WalletInput,
} from "./actions-types";
import { CATEGORY_COLORS } from "./actions-types";
import type { TxType, WalletType } from "./types";

const MONTH_COOKIE = "kasbulan:month";

function fail(error: string): ActionResult {
  return { ok: false, error };
}

function refresh() {
  revalidatePath("/");
}

/* ---------------------------------------------------------------- bulan aktif */

export async function setMonth(month: string): Promise<void> {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return;
  const jar = await cookies();
  jar.set(MONTH_COOKIE, month, {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
  });
  refresh();
}

export async function resetMonth(): Promise<void> {
  const jar = await cookies();
  jar.delete(MONTH_COOKIE);
  refresh();
}

/* ------------------------------------------------------------- transaksi */

function validateTransaction(t: TransactionInput): string | null {
  if (t.type !== "INCOME" && t.type !== "EXPENSE") return "Tipe transaksi tidak dikenal.";
  if (!Number.isInteger(t.amount) || t.amount <= 0) return "Isi jumlah lebih dari Rp 0.";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(t.date)) return "Isi tanggal yang valid.";
  if (!t.walletId) return "Pilih dompet.";

  const db = getDb();
  const wallet = db.prepare("SELECT id FROM wallets WHERE id = ?").get(t.walletId);
  if (!wallet) return "Dompet tidak ditemukan.";

  const category = db
    .prepare("SELECT type FROM categories WHERE id = ?")
    .get(t.categoryId) as { type: TxType } | undefined;
  if (!category) return "Pilih kategori.";
  if (category.type !== t.type) return "Kategori tidak cocok dengan tipe transaksi.";
  return null;
}

export async function addTransaction(input: TransactionInput): Promise<ActionResult> {
  const error = validateTransaction(input);
  if (error) return fail(error);

  getDb()
    .prepare(
      `INSERT INTO transactions (id, wallet_id, category_id, type, amount, date, note, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      crypto.randomUUID(),
      input.walletId,
      input.categoryId,
      input.type,
      input.amount,
      input.date,
      input.note.trim().slice(0, 120),
      Date.now(),
    );
  refresh();
  return { ok: true };
}

export async function updateTransaction(
  id: string,
  input: TransactionInput,
): Promise<ActionResult> {
  const error = validateTransaction(input);
  if (error) return fail(error);

  const { changes } = getDb()
    .prepare(
      `UPDATE transactions
          SET wallet_id = ?, category_id = ?, type = ?, amount = ?, date = ?, note = ?
        WHERE id = ?`,
    )
    .run(
      input.walletId,
      input.categoryId,
      input.type,
      input.amount,
      input.date,
      input.note.trim().slice(0, 120),
      id,
    );
  if (changes === 0) return fail("Transaksi tidak ditemukan.");
  refresh();
  return { ok: true };
}

export async function deleteTransaction(id: string): Promise<ActionResult> {
  const { changes } = getDb().prepare("DELETE FROM transactions WHERE id = ?").run(id);
  if (changes === 0) return fail("Transaksi tidak ditemukan.");
  refresh();
  return { ok: true };
}

/* ---------------------------------------------------------------- anggaran */

export async function setBudget(
  categoryId: string,
  month: string,
  amount: number,
): Promise<ActionResult> {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return fail("Bulan tidak valid.");
  if (!Number.isInteger(amount) || amount < 0) return fail("Anggaran tidak valid.");

  const db = getDb();
  if (amount > 0) {
    if (!db.prepare("SELECT 1 FROM categories WHERE id = ?").get(categoryId)) {
      return fail("Kategori tidak ditemukan.");
    }
    db.prepare(
      `INSERT INTO budgets (category_id, month, amount) VALUES (?, ?, ?)
       ON CONFLICT (category_id, month) DO UPDATE SET amount = excluded.amount`,
    ).run(categoryId, month, amount);
  } else {
    db.prepare("DELETE FROM budgets WHERE category_id = ? AND month = ?").run(categoryId, month);
  }
  refresh();
  return { ok: true };
}

/* ------------------------------------------------------------------ dompet */

const WALLET_TYPES: WalletType[] = ["TUNAI", "BANK", "EWALLET"];

function validateWallet(w: WalletInput): string | null {
  if (!w.name.trim()) return "Isi nama dompet.";
  if (!WALLET_TYPES.includes(w.type)) return "Jenis dompet tidak dikenal.";
  if (!Number.isInteger(w.initialBalance)) return "Saldo awal tidak valid.";
  return null;
}

export async function addWallet(input: WalletInput): Promise<ActionResult> {
  const error = validateWallet(input);
  if (error) return fail(error);

  getDb()
    .prepare("INSERT INTO wallets (id, name, type, initial_balance) VALUES (?, ?, ?, ?)")
    .run(crypto.randomUUID(), input.name.trim(), input.type, input.initialBalance);
  refresh();
  return { ok: true };
}

export async function updateWallet(id: string, input: WalletInput): Promise<ActionResult> {
  const error = validateWallet(input);
  if (error) return fail(error);

  const { changes } = getDb()
    .prepare("UPDATE wallets SET name = ?, type = ?, initial_balance = ? WHERE id = ?")
    .run(input.name.trim(), input.type, input.initialBalance, id);
  if (changes === 0) return fail("Dompet tidak ditemukan.");
  refresh();
  return { ok: true };
}

export async function deleteWallet(id: string): Promise<ActionResult> {
  const db = getDb();
  const name = (db.prepare("SELECT name FROM wallets WHERE id = ?").get(id) as
    | { name: string }
    | undefined)?.name;
  if (!name) return fail("Dompet tidak ditemukan.");

  if (db.prepare("SELECT 1 FROM transactions WHERE wallet_id = ? LIMIT 1").get(id)) {
    return fail(
      `Dompet ${name} masih punya transaksi, jadi belum bisa dihapus. Pindahkan atau hapus transaksinya dulu.`,
    );
  }
  db.prepare("DELETE FROM wallets WHERE id = ?").run(id);
  refresh();
  return { ok: true };
}

/* --------------------------------------------------------------- kategori */

export async function addCategory(name: string, type: TxType): Promise<ActionResult> {
  const clean = name.trim();
  if (!clean) return fail("Isi nama kategori.");
  if (type !== "INCOME" && type !== "EXPENSE") return fail("Tipe kategori tidak dikenal.");

  const db = getDb();
  const dup = db
    .prepare("SELECT 1 FROM categories WHERE type = ? AND lower(name) = lower(?)")
    .get(type, clean);
  if (dup) return fail("Kategori dengan nama itu sudah ada.");

  const { n } = db.prepare("SELECT COUNT(*) AS n FROM categories").get() as { n: number };
  db.prepare("INSERT INTO categories (id, name, type, color) VALUES (?, ?, ?, ?)").run(
    crypto.randomUUID(),
    clean,
    type,
    CATEGORY_COLORS[n % CATEGORY_COLORS.length],
  );
  refresh();
  return { ok: true };
}

export async function updateCategory(id: string, patch: CategoryPatch): Promise<ActionResult> {
  const db = getDb();
  const current = db
    .prepare("SELECT name, type, is_archived FROM categories WHERE id = ?")
    .get(id) as { name: string; type: TxType; is_archived: number } | undefined;
  if (!current) return fail("Kategori tidak ditemukan.");

  const name = patch.name !== undefined ? patch.name.trim() : current.name;
  if (!name) return fail("Isi nama kategori.");
  const archived = patch.isArchived !== undefined ? patch.isArchived : !!current.is_archived;

  if (name.toLowerCase() !== current.name.toLowerCase()) {
    const dup = db
      .prepare("SELECT 1 FROM categories WHERE type = ? AND lower(name) = lower(?) AND id <> ?")
      .get(current.type, name, id);
    if (dup) return fail("Kategori dengan nama itu sudah ada.");
  }

  db.prepare("UPDATE categories SET name = ?, is_archived = ? WHERE id = ?").run(
    name,
    archived ? 1 : 0,
    id,
  );
  refresh();
  return { ok: true };
}

/* ------------------------------------------------------------- cadangan */

function csvCell(v: string | number): string {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Isi CSV transaksi satu bulan, tanpa baris judul */
export async function toCsv(month: string): Promise<string> {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return "";
  const rows = getDb()
    .prepare(
      `SELECT t.date, t.type, t.amount, t.note, c.name AS category, w.name AS wallet
         FROM transactions t
         JOIN categories c ON c.id = t.category_id
         JOIN wallets w ON w.id = t.wallet_id
        WHERE t.date >= ? AND t.date <= ?
        ORDER BY t.date, t.created_at`,
    )
    .all(`${month}-01`, `${month}-31`) as {
    date: string;
    type: TxType;
    amount: number;
    note: string;
    category: string;
    wallet: string;
  }[];

  return rows
    .map((r) =>
      [
        r.date,
        r.type === "INCOME" ? "Pemasukan" : "Pengeluaran",
        r.category,
        r.wallet,
        r.amount,
        r.note,
      ]
        .map(csvCell)
        .join(","),
    )
    .join("\n");
}

/** Seluruh data sebagai JSON dengan bentuk yang sama seperti AppData */
export async function backupJson(): Promise<string> {
  const data = await getAppData();
  return JSON.stringify(data, null, 2);
}

export async function importBackup(data: unknown): Promise<ActionResult> {
  const backup = data as {
    wallets?: unknown[];
    categories?: unknown[];
    transactions?: unknown[];
    budgets?: unknown[];
  };
  if (
    !Array.isArray(backup?.wallets) ||
    !Array.isArray(backup?.categories) ||
    !Array.isArray(backup?.transactions) ||
    !Array.isArray(backup?.budgets)
  ) {
    return fail("Berkas cadangan tidak dikenali.");
  }

  const db = getDb();
  db.exec("BEGIN");
  try {
    db.exec("DELETE FROM transactions; DELETE FROM budgets; DELETE FROM wallets; DELETE FROM categories;");

    const wallet = db.prepare(
      "INSERT INTO wallets (id, name, type, initial_balance) VALUES (?, ?, ?, ?)",
    );
    for (const w of backup.wallets as (WalletInput & { id: string })[]) {
      if (!w?.id || validateWallet(w)) continue;
      wallet.run(w.id, w.name.trim(), w.type, w.initialBalance);
    }

    const category = db.prepare(
      "INSERT INTO categories (id, name, type, color, is_archived) VALUES (?, ?, ?, ?, ?)",
    );
    for (const c of backup.categories as {
      id: string;
      name: string;
      type: TxType;
      color: string;
      isArchived?: boolean;
    }[]) {
      if (!c?.id || !c.name?.trim()) continue;
      category.run(c.id, c.name.trim(), c.type, c.color, c.isArchived ? 1 : 0);
    }

    const tx = db.prepare(
      `INSERT INTO transactions (id, wallet_id, category_id, type, amount, date, note, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const t of backup.transactions as (TransactionInput & {
      id: string;
      createdAt?: number;
    })[]) {
      if (!t?.id || validateTransaction(t)) continue;
      tx.run(
        t.id,
        t.walletId,
        t.categoryId,
        t.type,
        t.amount,
        t.date,
        (t.note ?? "").slice(0, 120),
        t.createdAt ?? Date.now(),
      );
    }

    const budget = db.prepare("INSERT INTO budgets (category_id, month, amount) VALUES (?, ?, ?)");
    for (const b of backup.budgets as { categoryId: string; month: string; amount: number }[]) {
      if (!b?.categoryId || !Number.isInteger(b.amount) || b.amount <= 0) continue;
      budget.run(b.categoryId, b.month, b.amount);
    }

    db.exec("COMMIT");
  } catch {
    db.exec("ROLLBACK");
    return fail("Cadangan gagal dipulihkan. Data lama tidak diubah.");
  }
  refresh();
  return { ok: true };
}
