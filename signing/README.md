# Keystore tetap (TIDAK DIPAKAI LAGI)

> Workflow sekarang WAJIB memakai keystore dari secrets (KEYSTORE_BASE64, KEYSTORE_PASSWORD atau STORE_PASSWORD, KEY_ALIAS, KEY_PASSWORD).
> Bila ada yang kosong atau salah, build gagal. `chawallet-ci.keystore` tidak dipakai lagi dan boleh dihapus dari repo.

`chawallet-ci.keystore` dipakai workflow HANYA bila secrets keystore asli (KEYSTORE_BASE64, KEYSTORE_PASSWORD,
KEY_ALIAS / KEYSTORE_ALIAS, KEY_PASSWORD) kosong atau tidak valid. Tujuannya agar tanda tangan APK sama di setiap build,
sehingga update bisa menimpa instalasi lama tanpa uninstall.

Repo ini publik, jadi keystore ini tidak rahasia. Cukup untuk pemakaian pribadi, JANGAN dipakai untuk Play Store/Uptodown.
Untuk rilis resmi, isi secrets keystore asli di Settings > Secrets and variables > Actions.


## Membuat keystore rilis sendiri (lewat GitHub Actions, cukup dari HP)

1. Settings > Secrets and variables > Actions > New repository secret:
   - `KEYSTORE_BACKUP_PASSPHRASE`: kata sandi karangan sendiri, minimal 12 karakter (untuk membuka zip cadangan).
   - Opsional `GH_PAT`: fine-grained personal access token untuk repo ini dengan izin "Secrets: Read and write". Bila ada, 4 secret terpasang otomatis.
2. Actions > "Build ChaWallet (APK + AAB)" > Run workflow > pilih branch > centang `generate_keystore` > Run.
3. Setelah selesai, unduh artifact `keystore-backup-ENKRIPSI` (hanya ada 1 hari). Buka zip dengan aplikasi yang mendukung AES-256 (mis. ZArchiver) memakai `KEYSTORE_BACKUP_PASSPHRASE`, simpan `chawallet-release.keystore` dan `SECRETS.txt` di tempat aman DI LUAR repo (mis. password manager). Jangan di-commit.
4. Tanpa `GH_PAT`: salin 4 nilai dari `SECRETS.txt` ke secret `KEYSTORE_BASE64`, `KEYSTORE_PASSWORD`, `KEY_ALIAS`, `KEY_PASSWORD`.
5. Jalankan build biasa dengan `require_release_signing` dicentang. Hasil harus `Signing: secrets`, ada APK dan `.aab`.

Format secret: `KEYSTORE_BASE64` = isi file keystore dalam base64 satu baris (tanpa spasi/enter); `KEYSTORE_PASSWORD` = password keystore; `KEY_ALIAS` = `chawallet-release`; `KEY_PASSWORD` = password kunci (sama dengan password keystore pada keystore buatan workflow ini).
Job pembuat menolak berjalan bila `KEYSTORE_BASE64` sudah terisi, supaya kunci yang sudah dipakai tidak tertimpa. Jika kunci hilang, update tidak bisa menimpa versi yang sudah terpasang.
