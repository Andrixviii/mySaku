import { Suspense } from "react";
import { Dashboard } from "@/components/dashboard/dashboard";
import { getAppData } from "@/lib/data";
import { StoreProvider } from "@/lib/store";

/**
 * Data dibaca per request dari SQLite (butuh cookie bulan aktif), jadi
 * dashboard di-stream di balik <Suspense> dan shell-nya tetap statis.
 */
async function DashboardData() {
  const data = await getAppData();
  return (
    <StoreProvider data={data}>
      <Dashboard />
    </StoreProvider>
  );
}

export default function Home() {
  return (
    <Suspense
      fallback={
        <p className="py-24 text-center text-sm text-muted" role="status">
          Memuat data bulan ini
        </p>
      }
    >
      <DashboardData />
    </Suspense>
  );
}
