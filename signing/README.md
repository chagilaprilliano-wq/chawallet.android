# Keystore tetap (fallback)

`chawallet-ci.keystore` dipakai workflow HANYA bila secrets keystore asli (KEYSTORE_BASE64, KEYSTORE_PASSWORD,
KEY_ALIAS / KEYSTORE_ALIAS, KEY_PASSWORD) kosong atau tidak valid. Tujuannya agar tanda tangan APK sama di setiap build,
sehingga update bisa menimpa instalasi lama tanpa uninstall.

Repo ini publik, jadi keystore ini tidak rahasia. Cukup untuk pemakaian pribadi, JANGAN dipakai untuk Play Store/Uptodown.
Untuk rilis resmi, isi secrets keystore asli di Settings > Secrets and variables > Actions.
