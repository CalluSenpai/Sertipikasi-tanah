# SI-KIB

Papan kerja sertipikasi tanah milik Pemerintah Kota Bogor.

- **Rekap:** capaian tiap tahun, pembagian KIB A, dan tabel per kecamatan atau jenis.
- **KIB A:** seluruh bidang. Bidang yang akan diajukan dipilih dari sini.
- **Berkas 2026:** Loket, Pengukuran, PHP, Sertipikat.
- **Berkas 2027:** Rencana, Loket, Pengukuran, PHP, Sertipikat. Isinya hanya bidang yang dipilih dari KIB A.
- **Akun:** persetujuan pendaftar dan peran, khusus admin.

Alamat: https://sertipikasi-tanah.vercel.app/

Repo ini publik dan hanya berisi kode. Data bidang tanah ada di database Supabase dan baru terbuka setelah masuk dengan akun yang disetujui admin.

## Isi repo

| Berkas | Isi |
|---|---|
| `index.html`, `aplikasi.js`, `gaya.css`, `konfigurasi.js` | Halaman web, tanpa proses build |
| `vercel.json` | Pengaturan Vercel: pengaman halaman dan tembolok berkas |
| `supabase/migrations` | Tabel, hak akses, dan fungsi database, dijalankan berurutan |
| `supabase/functions/sinkron` | Menarik dua spreadsheet tiap 10 menit dan menulis yang berubah saja |
| `supabase/functions/akun` | Pendaftaran akun, tautan atur ulang kata sandi, hapus akun |
| `huruf`, `vendor` | Huruf Overpass (SIL OFL) dan supabase-js (MIT) |

## Aturan posisi kartu

1. Posisi awal kartu mengikuti spreadsheet.
2. Kartu yang digeser di papan tetap di tempat barunya walaupun spreadsheet ditarik lagi.
3. Kalau posisi bidang itu kemudian berubah di spreadsheet, kartunya ikut posisi yang baru.
4. Bidang yang masuk rencana tetap di papan tahunnya. Begitu terdaftar di spreadsheet, kartunya pindah ke Loket tahun itu.

Spreadsheet hanya dibaca, tidak pernah diubah dari sini.

## Mengubah sesuatu

- **Halaman web:** ubah berkasnya, naikkan angka `?v=` di `index.html`, lalu kirim ke `main`. Vercel menayangkannya sendiri dalam beberapa detik.
- **Pembacaan spreadsheet:** nama kolom dicocokkan di `supabase/functions/sinkron/olah.js`. Kolom boleh dipindah urutannya, tetapi kalau namanya diganti, sesuaikan juga di sana.
- **Tahun rencana:** nilai `rencana` di tabel `pengaturan`. Papan tahun berikutnya muncul sendiri di menu.

ID kedua spreadsheet sengaja tidak ditulis di sini. Isi `__BUKU_KIB__` dan `__BUKU_STATUS__` saat memasang fungsi `sinkron` di Supabase.
