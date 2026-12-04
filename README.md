# KasBulan

Aplikasi pencatatan keuangan bulanan: catat pemasukan dan pengeluaran, atur anggaran per
kategori, lalu lihat ringkasan tiap bulan. Semua data tersimpan di database SQLite di
komputer/server tempat aplikasi dijalankan — tidak ada akun dan tidak ada data yang dikirim
ke layanan lain.

## Menjalankan

Butuh **Node.js 22.5 atau lebih baru** (memakai modul bawaan `node:sqlite`).

```bash
npm install
npm run dev
```

Buka [http://localhost:3000](http://localhost:3000). Database dibuat otomatis di
`data/kasbulan.db` saat halaman pertama kali dibuka, lengkap dengan kategori bawaan.

Untuk versi produksi:

```bash
npm run build
npm start
```

## Panduan pemakaian

### 1. Mulai: tambahkan dompet

Setiap transaksi harus masuk ke sebuah dompet (mis. Dompet harian, Rekening bank, GoPay).

1. Klik ikon **Pengaturan** (roda gigi) di kanan atas.
2. Pada tab **Dompet**, isi nama, jenis, dan **saldo awal** (uang yang ada saat mulai
   mencatat), lalu **Simpan**.

Saldo dompet dihitung otomatis: saldo awal + semua pemasukan − semua pengeluaran.

### 2. Mencatat transaksi

Klik **Catat transaksi** (tombol di header, tombol bulat di HP, atau tombol di panel
Transaksi). Isi:

- **Tipe** — Pengeluaran atau Pemasukan.
- **Jumlah** — angka rupiah, titik pemisah ribuan ditambahkan otomatis.
- **Kategori** — daftar kategori mengikuti tipe yang dipilih.
- **Dompet** — tempat uang keluar/masuk.
- **Tanggal** — boleh tanggal lampau.
- **Catatan** (opsional) — mis. "makan siang".

Transaksi baru muncul di tabel dan langsung mengubah ringkasan, saldo, anggaran, serta grafik.

Untuk mengubah atau menghapus, gunakan ikon pensil/tempat sampah di baris transaksi.
Penghapusan meminta konfirmasi dan tidak bisa dibatalkan.

### 3. Berpindah bulan

Gunakan panah kiri/kanan di header untuk melihat bulan lain; tombol **Bulan ini** kembali ke
bulan berjalan. Setiap bulan punya ringkasan, anggaran, dan daftar transaksinya sendiri.
Bulan yang terakhir dibuka diingat saat aplikasi dibuka lagi.

### 4. Memantau keuangan

- **Sisa bulan ini** — pemasukan dikurangi pengeluaran bulan tersebut. Merah bila defisit.
- **Saldo semua dompet** — total uang di semua dompet saat ini (bukan hanya bulan ini).
- **Pengeluaran per kategori** — klik salah satu kategori di donat untuk menyaring tabel
  transaksi dan menyorot anggarannya; klik lagi untuk melepas filter.
- **Anggaran bulan ini** — klik **Atur batas** pada kategori, isi nominal, lalu tekan Enter
  atau klik di luar kolom. Isi `0` untuk menghapus batas. Warna batang menandakan status:
  normal, hampir habis (≥80%), atau melebihi batas.
- **Tren 6 bulan** — perbandingan pemasukan dan pengeluaran enam bulan terakhir.

### 5. Mengelola kategori (Pengaturan → Kategori)

- **Tambah** — isi nama, pilih tipe, klik **Tambah kategori**. Nama tidak boleh sama dalam
  satu tipe.
- **Ganti nama** — ikon pensil.
- **Arsipkan** — kategori disembunyikan dari pilihan transaksi baru, tetapi riwayat dan
  anggarannya tetap utuh. Klik **Pulihkan** untuk memakainya lagi.

Kategori sudah dipakai transaksi tidak bisa dihapus — cukup diarsipkan.

### 6. Ekspor dan cadangan (Pengaturan → Data)

- **Unduh CSV** — semua transaksi bulan aktif (tanggal, tipe, kategori, dompet, jumlah,
  catatan), siap dibuka di spreadsheet.
- **Unduh cadangan** — seluruh data (dompet, kategori, transaksi, anggaran) dalam satu berkas
  JSON. Simpan berkala di tempat aman.
- **Pulihkan cadangan** — memilih berkas JSON hasil unduhan tadi. **Perhatian:** tindakan ini
  mengganti seluruh data yang ada sekarang. Berkas yang tidak dikenali akan ditolak dan data
  lama tidak diubah.

### 7. Tema gelap/terang

Klik ikon matahari/bulan di header. Pilihan tema dan bulan aktif tersimpan di browser.

## Catatan

- Jumlah uang disimpan sebagai bilangan bulat rupiah (tanpa sen).
- Dompet yang masih punya transaksi belum bisa dihapus; pindahkan atau hapus dulu
  transaksinya.
- Data hanya ada di berkas database. Jangan menghapus folder `data/` tanpa cadangan, dan
  jangan mengunggahnya ke repositori publik.

## Untuk pengembang

Aplikasi ini memakai Next.js (App Router). Data dibaca di server lewat SQLite dan diubah
melalui Server Action.

- `app/page.tsx` — halaman utama; mengambil data lalu menyajikan dashboard.
- `lib/db.ts` — skema tabel dan koneksi (`data/kasbulan.db`, bisa diubah lewat `KASBULAN_DB_PATH`).
- `lib/data.ts` — pembacaan data untuk dashboard.
- `lib/actions.ts` — semua mutasi beserta validasinya.
- `lib/store.tsx` — provider React yang meneruskan data server dan aksi ke komponen.
- `lib/calc.ts`, `lib/format.ts` — perhitungan ringkasan dan format rupiah/tanggal.

Bulan aktif disimpan di cookie `kasbulan:month`.
