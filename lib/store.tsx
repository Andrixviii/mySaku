"use client";

import { useRouter } from "next/navigation";
import { createContext, useContext, useOptimistic, useTransition, type ReactNode } from "react";
import * as api from "./actions";
import type { ActionResult, TransactionInput, WalletInput } from "./actions-types";
import type { AppData, Category, Transaction, TxType } from "./types";

export { CATEGORY_COLORS } from "./actions-types";

/*
 * Data dashboard datang dari SQLite lewat Server Component (app/page.tsx).
 * Mutasi memakai Server Action di lib/actions.ts; setelah selesai router.refresh()
 * memuat ulang data, dan useOptimistic menjaga UI tetap responsif saat menunggu.
 */

export type Store = AppData & {
  /** Data basi selama Server Action berjalan */
  pending: boolean;
  /** Menampilkan hasil aksi segera, lalu diganti data server */
  apply: (fn: (d: AppData) => AppData) => void;
  actions: {
    setMonth: (month: string) => void;
    addTransaction: (t: TransactionInput) => void;
    updateTransaction: (id: string, t: TransactionInput) => void;
    deleteTransaction: (id: string) => void;
    setBudget: (categoryId: string, month: string, amount: number) => void;
    addWallet: (w: WalletInput) => Promise<ActionResult>;
    updateWallet: (id: string, w: WalletInput) => Promise<ActionResult>;
    deleteWallet: (id: string) => Promise<boolean>;
    addCategory: (name: string, type: TxType) => Promise<boolean>;
    updateCategory: (id: string, patch: Partial<Pick<Category, "name" | "isArchived">>) => void;
  };
};

const StoreContext = createContext<Store | null>(null);

const uid = () => crypto.randomUUID();

/** Dampak transaksi ke saldo dompet */
function signedDelta(t: { type: TxType; amount: number }): number {
  return t.type === "INCOME" ? t.amount : -t.amount;
}

function bumpDelta(
  deltas: AppData["balanceDeltas"],
  walletId: string,
  diff: number,
): AppData["balanceDeltas"] {
  const found = deltas.some((b) => b.wallet_id === walletId);
  if (!found) return [...deltas, { wallet_id: walletId, delta: diff }];
  return deltas.map((b) => (b.wallet_id === walletId ? { ...b, delta: b.delta + diff } : b));
}

export function StoreProvider({ data, children }: { data: AppData; children: ReactNode }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [optimistic, apply] = useOptimistic(data, (d: AppData, fn: (d: AppData) => AppData) =>
    fn(d),
  );

  /** Tampilkan perubahan langsung, lalu jalankan aksi */
  function mutate(patch: (d: AppData) => AppData, fn: () => Promise<unknown>) {
    startTransition(async () => {
      apply(patch);
      await fn();
      router.refresh();
    });
  }

  const value: Store = {
    ...optimistic,
    pending,
    apply: (fn) => startTransition(() => apply(fn)),
    actions: {
      setMonth: (month) => mutate((d) => ({ ...d, month }), () => api.setMonth(month)),

      addTransaction: (t) =>
        mutate(
          (d) => ({
            ...d,
            transactions: [...d.transactions, { ...t, id: uid(), createdAt: Date.now() }],
            balanceDeltas: bumpDelta(d.balanceDeltas, t.walletId, signedDelta(t)),
          }),
          () => api.addTransaction(t),
        ),
      updateTransaction: (id, t) => {
        const prev = optimistic.transactions.find((x) => x.id === id);
        mutate(
          (d) => ({
            ...d,
            transactions: d.transactions.map((x) => (x.id === id ? { ...x, ...t } : x)),
            balanceDeltas: prev
              ? bumpDelta(
                  bumpDelta(d.balanceDeltas, prev.walletId, -signedDelta(prev)),
                  t.walletId,
                  signedDelta(t),
                )
              : d.balanceDeltas,
          }),
          () => api.updateTransaction(id, t),
        );
      },
      deleteTransaction: (id) => {
        const prev = optimistic.transactions.find((x) => x.id === id);
        mutate(
          (d) => ({
            ...d,
            transactions: d.transactions.filter((x) => x.id !== id),
            balanceDeltas: prev
              ? bumpDelta(d.balanceDeltas, prev.walletId, -signedDelta(prev))
              : d.balanceDeltas,
          }),
          () => api.deleteTransaction(id),
        );
      },

      setBudget: (categoryId, month, amount) =>
        mutate(
          (d) => ({
            ...d,
            budgets: [
              ...d.budgets.filter((b) => !(b.categoryId === categoryId && b.month === month)),
              ...(amount > 0 ? [{ categoryId, month, amount }] : []),
            ],
          }),
          () => api.setBudget(categoryId, month, amount),
        ),

      addWallet: async (w) => {
        const res = await api.addWallet(w);
        if (!res.ok) return res;
        startTransition(() => {
          const id = uid();
          apply((d) => ({
            ...d,
            wallets: [...d.wallets, { ...w, id }],
            balanceDeltas: [...d.balanceDeltas, { wallet_id: id, delta: 0 }],
          }));
          router.refresh();
        });
        return res;
      },
      updateWallet: async (id, w) => {
        const res = await api.updateWallet(id, w);
        if (!res.ok) return res;
        startTransition(() => {
          apply((d) => ({
            ...d,
            wallets: d.wallets.map((x) => (x.id === id ? { ...x, ...w } : x)),
          }));
          router.refresh();
        });
        return res;
      },
      deleteWallet: async (id) => {
        const res = await api.deleteWallet(id);
        if (!res.ok) return false;
        startTransition(() => {
          apply((d) => ({
            ...d,
            wallets: d.wallets.filter((w) => w.id !== id),
            balanceDeltas: d.balanceDeltas.filter((b) => b.wallet_id !== id),
          }));
          router.refresh();
        });
        return true;
      },

      addCategory: async (name, type) => {
        const res = await api.addCategory(name, type);
        if (!res.ok) return false;
        router.refresh();
        return true;
      },
      updateCategory: (id, patch) =>
        mutate(
          (d) => ({
            ...d,
            categories: d.categories.map((c) => (c.id === id ? { ...c, ...patch } : c)),
          }),
          () => api.updateCategory(id, patch),
        ),
    },
  };

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): Store {
  const store = useContext(StoreContext);
  if (!store) throw new Error("useStore harus dipakai di dalam StoreProvider");
  return store;
}

/** Saldo dompet = saldo awal + seluruh transaksi (dihitung SQLite) */
export function useBalanceDelta(): (walletId: string) => number {
  const { balanceDeltas } = useStore();
  return (walletId) => balanceDeltas.find((b) => b.wallet_id === walletId)?.delta ?? 0;
}

export type { Transaction };
