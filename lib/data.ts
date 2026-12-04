import "server-only";
import { connection } from "next/server";
import { cookies } from "next/headers";
import { getDb } from "./db";
import { currentMonth } from "./format";
import type { AppData, Budget, Category, Transaction, Wallet } from "./types";

const MONTH_COOKIE = "kasbulan:month";

/** Bulan terakhir yang dibuka, disimpan di cookie; jatuh ke bulan berjalan */
export async function getSelectedMonth(): Promise<string> {
  const jar = await cookies();
  const value = jar.get(MONTH_COOKIE)?.value ?? "";
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(value) ? value : currentMonth();
}

export async function getAppData(): Promise<AppData> {
  // Driver SQLite sinkron: pastikan kueri (dan pengisian data awal) hanya jalan saat request.
  await connection();

  const db = getDb();
  const month = await getSelectedMonth();

  const wallets = (
    db
      .prepare("SELECT id, name, type, initial_balance FROM wallets ORDER BY rowid")
      .all() as { id: string; name: string; type: Wallet["type"]; initial_balance: number }[]
  ).map<Wallet>((r) => ({
    id: r.id,
    name: r.name,
    type: r.type,
    initialBalance: r.initial_balance,
  }));

  const categories = (
    db
      .prepare("SELECT id, name, type, color, is_archived FROM categories ORDER BY rowid")
      .all() as {
      id: string;
      name: string;
      type: Category["type"];
      color: string;
      is_archived: number;
    }[]
  ).map<Category>((r) => ({
    id: r.id,
    name: r.name,
    type: r.type,
    color: r.color,
    isArchived: r.is_archived === 1,
  }));

  // Grafik tren membaca 6 bulan terakhir, jadi transaksi di luar itu tidak perlu dikirim.
  const transactions = (
    db
      .prepare(
        `SELECT id, wallet_id, category_id, type, amount, date, note, created_at
           FROM transactions
          WHERE date >= date(?)
          ORDER BY date, created_at`,
      )
      .all(`${month}-01`) as {
      id: string;
      wallet_id: string;
      category_id: string;
      type: Transaction["type"];
      amount: number;
      date: string;
      note: string;
      created_at: number;
    }[]
  ).map<Transaction>((r) => ({
    id: r.id,
    walletId: r.wallet_id,
    categoryId: r.category_id,
    type: r.type,
    amount: r.amount,
    date: r.date,
    note: r.note,
    createdAt: r.created_at,
  }));

  // Saldo dompet memakai seluruh riwayat, jadi ambil pemasukan/pengeluaran per dompet.
  // Baris node:sqlite berupa objek null-prototype, jadi dipetakan dulu agar bisa
  // dikirim ke Client Component.
  const balanceDeltas = (
    db
      .prepare(
        `SELECT wallet_id,
                SUM(CASE WHEN type = 'INCOME' THEN amount ELSE -amount END) AS delta
           FROM transactions
          GROUP BY wallet_id`,
      )
      .all() as { wallet_id: string; delta: number }[]
  ).map((r) => ({ wallet_id: r.wallet_id, delta: r.delta }));

  const budgets = (
    db.prepare("SELECT category_id, month, amount FROM budgets").all() as {
      category_id: string;
      month: string;
      amount: number;
    }[]
  ).map<Budget>((r) => ({
    categoryId: r.category_id,
    month: r.month,
    amount: r.amount,
  }));

  return { version: 1, month, wallets, categories, transactions, budgets, balanceDeltas };
}
