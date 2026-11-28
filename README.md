# QRis Dinamis

Aplikasi web lokal untuk menyimpan QRIS statis merchant dan membuat QR dengan nominal rupiah. Jalankan langsung di XAMPP; tidak membutuhkan database, Composer, npm, atau API pembayaran.

## Membuka aplikasi

1. Aktifkan Apache pada XAMPP.
2. Buka http://localhost/qris/.
3. Klik **Tambah**. Unggah gambar QRIS, gunakan kamera, atau tempel payload.
4. Periksa nama merchant dan NMID, lalu klik **Simpan merchant**.
5. Masukkan nominal, misalnya 75000, lalu **Generate QRIS**.
6. Unduh PNG atau cetak. Periksa penerima dan nominal dengan aplikasi pembayaran sebelum mengonfirmasi pembayaran.

Tombol **Gunakan contoh A M David** memakai payload nyata yang diberikan pemilik proyek, bukan rekening dummy. Contoh baru disimpan setelah pengguna memilih Simpan merchant.

Kamera memerlukan HTTPS atau localhost, izin browser, dan kamera yang tersedia. Jika mengakses melalui HTTP alamat IP LAN, gunakan unggah gambar atau pasang HTTPS. Seluruh pustaka tersedia lokal di assets/vendor; tidak ada CDN atau pengiriman gambar ke layanan lain.

## Penyimpanan dan akses admin

- Daftar merchant berada di `storage/merchants.json`, dibaca dari server oleh semua browser. Tambah, ganti, dan hapus hanya tersedia setelah login admin.
- Siapkan kata sandi admin sekali di server. Di Windows XAMPP jalankan `C:\xampp\php\php.exe -r "echo password_hash(readline('Kata sandi admin: '), PASSWORD_DEFAULT), PHP_EOL;"` lalu simpan hash yang tercetak ke `storage/admin.hash` (tanpa newline bermasalah). Di Linux gunakan `php -r 'echo password_hash(readline("Kata sandi admin: "), PASSWORD_DEFAULT), PHP_EOL;'`. Alternatifnya, tetapkan environment variable `QRIS_ADMIN_HASH` pada Apache/PHP.
- Pastikan PHP dapat menulis `storage/merchants.json` dan direktori `storage`. Jangan memberi izin tulis kepada semua pengguna. `storage/.htaccess` membatasi akses HTTP langsung pada Apache; pertahankan aturan itu.
- Sesi admin menggunakan cookie sesi HTTP-only dan SameSite Strict. Keluar dari admin atau tutup browser untuk mengakhiri sesi.
- Riwayat 20 QR terakhir serta merchant yang sedang dipilih tetap tersimpan lokal di masing-masing browser. Riwayat lama di `qris-local-v1` dimigrasikan otomatis; daftar merchant lama tidak lagi dibaca dari browser.
- Riwayat adalah QR yang dibuat, **bukan pembayaran**. Tidak ada notifikasi pembayaran. Periksa dana di aplikasi merchant/bank.
## Perilaku teknis

- Parsing TLV; menolak tag duplikat, panjang salah, checksum rusak, currency selain 360, negara selain ID, NMID tidak sesuai, dan sumber yang sudah dinamis/bernominal.
- Dukungan sumber saat ini: payload ASCII QRIS MPM, tag 01 bernilai 11, identitas ID.CO.QRIS.WWW dan NMID ID diikuti 13 digit. QR dengan tip/biaya tag 55–57 ditolak agar total tidak disalahartikan. Ini bukan validator kepatuhan QRIS lengkap.
- Mengubah tag 01 menjadi 12, menyisipkan tepat satu tag 54 setelah currency tag 53, lalu menghitung CRC-16/CCITT-FALSE (poly 0x1021, init 0xFFFF).
- Semua tag selain 01, 54, dan 63 dipertahankan; invariannya diperiksa setiap generate.
- Nominal minimal Rp1.000, berupa rupiah bulat Rp1.000–Rp10.000.000. Nilai negatif, pecahan, notasi eksponen, dan nominal lebih besar ditolak.
- Input UI menerima 75000 atau format ribuan 75.000. Parser inti menerima digit tanpa pemisah.
- QR dibuat dengan ECC M dan quiet zone empat modul, lalu dibaca ulang menggunakan decoder independen sebelum ditampilkan.
- Mengubah nominal atau merchant menyembunyikan QR lama agar tidak tertukar.
- QR tidak memiliki masa kedaluwarsa atau jaminan sekali pakai.

### Contoh Rp75.000

Payload sumber dari pengguna berakhir 6304B4E4. Hasil aplikasi ini berakhir 63047646 karena tag 54 ditempatkan setelah tag 53. Contoh aplikasi pihak ketiga berakhir 6304D985 karena tag 54 ditempatkan setelah tag 62. Kedua payload lolos CRC dan memuat identitas serta nominal yang sama; berbeda urutan byte berarti berbeda CRC.

## Batas penggunaan

Validasi format dan checksum tidak mengautentikasi merchant, memeriksa status pendaftaran, ataupun membuktikan persetujuan bank/PJSP terhadap konversi QRIS. Penggunaan produksi perlu dikonfirmasikan dengan penyedia QRIS. Aplikasi tidak menjamin semua aplikasi pembayaran menerima QR hasil konversi.

Bank Indonesia menjelaskan perbedaan MPM statis/dinamis dan batas transaksi Rp10 juta:
https://www.bi.go.id/id/fungsi-utama/sistem-pembayaran/ritel/kanal-layanan/qris/default.aspx

## Pengujian

Pengujian inti tanpa dependensi tambahan:
```sh
node --test tests/qris.test.cjs
```

Pengujian browser memakai Playwright dan Chrome terpasang (development only):
```sh
npm install
npm run test:browser
```

Apache harus melayani http://localhost/qris/, atau set QRIS_TEST_URL ke URL aplikasi. Artefak pengujian berada di tests/artifacts dan diabaikan Git.

Pengujian mencakup CRC referensi, contoh asli, perubahan nominal/identitas, kode rusak, batas nominal, encode/decode gambar QR, simpan/reload, unggah gambar, PNG, backup/restore, tampilan ponsel, dan cetak. Pengujian tidak melakukan pembayaran nyata. Kamera fisik dan penerimaan bank/PJSP perlu diuji pada perangkat pemilik.

## Berkas

- index.html — antarmuka.
- assets/style.css — desktop, ponsel, dan cetak.
- assets/qris.js — parsing, validasi, CRC, serta generator payload.
- assets/app.js — penyimpanan, pemindaian, ekspor, dan interaksi.
- assets/vendor — pustaka QR lokal beserta lisensi.
- tests — pengujian inti dan browser.
