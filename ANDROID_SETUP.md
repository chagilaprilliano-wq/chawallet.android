# ChaWallet Android: Panduan Setup (bisa dikerjakan dari HP)

Repo: `chagilaprilliano-wq/chawallet.app` · App ID: `com.chagil.chawallet` · Build: 100% GitHub Actions

## 0. Struktur repo

```
package.json
capacitor.config.json
privacy-policy.html
ANDROID_SETUP.md
.github/workflows/build-apk.yml
www/index.html            <- aplikasi ChaWallet
resources/                <- ikon & splash resmi (lihat bagian 3)
```

Folder `android/` **tidak perlu** di-upload. Workflow membuatnya otomatis setiap build.

## 1. Build pertama (tanpa secret apa pun)

1. Upload semua file di atas ke repo (branch `main`).
2. Buka tab **Actions** > **Build ChaWallet (APK + AAB)** > **Run workflow**.
3. Tunggu selesai (sekitar 6-12 menit). Buka run-nya, turun ke **Artifacts**, unduh `ChaWallet-build-N`.
4. Tanpa keystore, hasilnya `ChaWallet-DEBUG-BELUM-SIGNED.apk`. File ini **hanya untuk tes di HP sendiri**, jangan diupload ke toko aplikasi.

Naikkan versi di `build-apk.yml` (`VERSION_NAME`) setiap rilis. `versionCode` naik otomatis.

## 2. Keystore (tanda tangan rilis)

Keystore wajib dibuat sekali dan **disimpan baik-baik**. Kalau hilang, kamu tidak bisa merilis update dengan tanda tangan yang sama.

Dari HP, pakai **Termux** (install dari F-Droid):

```bash
pkg update && pkg install openjdk-21 -y
keytool -genkeypair -v -keystore chawallet.jks -alias chawallet \
  -keyalg RSA -keysize 2048 -validity 10000
```

Isi password dan data diri saat diminta. Lalu ubah ke Base64 (satu baris):

```bash
base64 -w0 chawallet.jks
```

Salin hasilnya. Di GitHub: **Settings > Secrets and variables > Actions > New repository secret**, buat 4 secret:

| Nama | Isi |
|---|---|
| `KEYSTORE_BASE64` | hasil `base64 -w0 chawallet.jks` |
| `KEYSTORE_PASSWORD` | password keystore |
| `KEY_ALIAS` | `chawallet` |
| `KEY_PASSWORD` | password key (boleh sama dengan password keystore) |

Backup `chawallet.jks` ke tempat aman (Drive pribadi, bukan repo). **Jangan pernah commit** file `.jks`.

Setelah 4 secret terisi, build berikutnya menghasilkan:
- `ChaWallet-v1.2.0.apk` (signed) untuk Uptodown dan APKPure
- `ChaWallet-v1.2.0.aab` (signed) untuk Google Play

Kalau halaman download kamu memakai nama file lain (misalnya `chawallet-v1.2.0-1.apk`), ganti nama file hasil unduhan sebelum diupload ke repo web.

## 3. Ikon dan splash resmi (wajib)

Tanpa ini, aplikasi memakai ikon default Capacitor. Buat folder `resources/` di repo, isi:

| File | Ukuran | Keterangan |
|---|---|---|
| `icon-only.png` | 1024x1024 | ikon penuh |
| `icon-foreground.png` | 1024x1024 | logo di tengah, latar transparan (sisakan margin sekitar 33%) |
| `splash.png` | 2732x2732 | logo di tengah, latar `#0d0d0d` |

Workflow otomatis menjalankan `@capacitor/assets` jika folder `resources/` berisi PNG. Warna latar ikon dan splash diatur ke `#0d0d0d` agar sama dengan tema aplikasi. Kalau `splash.png` tidak ada, splash dibuat polos gelap (tidak ada logo Capacitor).

## 4. Firebase (notifikasi online, gratis Spark Plan)

1. Buka <https://console.firebase.google.com> > **Add project** (Spark, tanpa billing).
2. **Add app > Android**. Package name harus persis `com.chagil.chawallet`.
3. Unduh `google-services.json`.
4. Ubah ke Base64 (Termux: `base64 -w0 google-services.json`) lalu buat secret `GOOGLE_SERVICES_JSON_BASE64`.
5. Jalankan workflow lagi. Di log harus ada baris `window.CW_BUILD={fcm:true,...}`.

Tes kirim notifikasi online:
1. Install APK baru, buka **Pengaturan > Notifikasi & Pengingat**, izinkan notifikasi, tekan **Aktifkan Notifikasi Online** bila tombolnya muncul.
2. Tekan **Salin Token FCM**.
3. Di Firebase Console: **Messaging > Create your first campaign > Firebase Notification messages > Send test message**, tempel token, kirim.
4. Opsional: di *Additional options* isi Android Notification Channel = `chawallet_updates`. Kalau dikosongkan, channel default `chawallet_updates` tetap dipakai lewat metadata manifest.
5. Agar notifikasi membuka halaman tertentu, tambahkan custom data `route` = `home`, `wallets`, atau `streak`.

Tanpa `google-services.json`, build tetap sukses dan aplikasi tidak memanggil FCM sama sekali. Statusnya tampil "Belum dikonfigurasi".

## 5. Cara tes notifikasi lokal

1. Aktifkan **Pengingat catat pengeluaran**, atur jam (default 20:00), **Simpan**, izinkan notifikasi.
2. Tekan **Tes Notifikasi (5 detik)** lalu minimize aplikasi.
3. Karena izin alarm presisi (`SCHEDULE_EXACT_ALARM`) sengaja tidak dipakai agar aman di review Play Store, Android boleh menunda alarm beberapa menit saat HP idle. Tes 5 detik bisa muncul sedikit terlambat. Pengingat harian tidak terpengaruh secara berarti.
4. Jika tidak muncul sama sekali: lihat kotak **Notif Tidak Bunyi?** di layar yang sama (Xiaomi/Poco, Oppo/Realme, Vivo).

Jadwal pengingat: hari ini (jika belum ada catatan) jam utama dan +2 jam, lalu besok dan lusa. Jadwal dihitung ulang setiap aplikasi dibuka, kembali aktif, atau data berubah.

## 6. Kebijakan privasi di GitHub Pages

1. Repo **Settings > Pages > Build and deployment**: Source = *Deploy from a branch*, Branch = `main`, folder `/ (root)`.
2. Setelah aktif, URL kebijakan privasi:
   `https://chagilaprilliano-wq.github.io/chawallet.app/privacy-policy.html`
3. Pakai URL itu di Play Console, Uptodown, dan APKPure.

## 7. Checklist sebelum submit

**Semua toko**
- [ ] Build memakai keystore sendiri (APK/AAB signed, bukan DEBUG)
- [ ] Ikon dan splash resmi sudah dipasang (bukan robot/logo Capacitor)
- [ ] Tes di HP asli: fresh install = saldo 0, catat transaksi, export lalu share, import backup, tombol Back, notifikasi tes
- [ ] Screenshot HP minimal 4 (home, dompet, streak Bunglon, laporan)
- [ ] Deskripsi menonjolkan fitur native: pengingat streak lokal, notifikasi online, backup lewat share sheet Android, mode offline, haptic

**Uptodown dan APKPure**
- [ ] Upload `ChaWallet-vX.apk` yang signed
- [ ] Tulis di catatan ke admin bahwa aplikasi kini dibangun dengan Capacitor dan memakai plugin native (notifikasi lokal dan FCM, filesystem, share, haptics, status bar, network)
- [ ] Cantumkan URL kebijakan privasi

**Google Play**
- [ ] Akun Play Console developer aktif (biaya pendaftaran sekali bayar, verifikasi identitas)
- [ ] Cek syarat uji tertutup terbaru untuk akun personal baru (jumlah penguji dan lama pengujian) langsung di Play Console, karena aturannya bisa berubah
- [ ] Upload `ChaWallet-vX.aab` signed (aktifkan Play App Signing)
- [ ] URL kebijakan privasi (bagian 6)
- [ ] Isi formulir **Data safety** (data keuangan disimpan lokal; token FCM opsional; tanpa iklan)
- [ ] Isi deklarasi **fitur keuangan** untuk aplikasi kategori Finance
- [ ] Rating konten, kategori Finance, ikon 512x512, feature graphic 1024x500, screenshot HP
- [ ] Target API: Capacitor 7 menargetkan Android 15 (API 35), sudah sesuai persyaratan

## 8. Keterbatasan yang perlu kamu tahu

- **Input suara:** API pengenalan suara browser umumnya tidak tersedia di WebView Android. Di kondisi itu aplikasi otomatis memakai kotak ketik cepat yang sudah ada. Suara native butuh plugin komunitas dan izin mikrofon, sengaja tidak ditambahkan agar build stabil.
- **Build belum diuji di server GitHub dari sisi pembuat file ini.** Kalau run pertama gagal, kirim log langkah yang merah untuk diperbaiki.
- Jika Back, status bar, atau jarak ke poni layar terlihat janggal di Android 15, kirim screenshot-nya.
