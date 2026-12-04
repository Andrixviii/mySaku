import type { Category } from "./types";

export const CATEGORY_COLORS = [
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

/** Data transaksi yang dikirim klien ke Server Action (tanpa id & createdAt) */
export type TransactionInput = {
  type: "INCOME" | "EXPENSE";
  amount: number;
  categoryId: string;
  walletId: string;
  date: string;
  note: string;
};

/** Data dompet yang dikirim klien ke Server Action (tanpa id) */
export type WalletInput = {
  name: string;
  type: "TUNAI" | "BANK" | "EWALLET";
  initialBalance: number;
};

export type CategoryPatch = Partial<Pick<Category, "name" | "isArchived">>;

/** Pembungkus hasil Server Action; kegagalan ditampilkan sebagai pesan, bukan error */
export type ActionResult = { ok: true } | { ok: false; error: string };
