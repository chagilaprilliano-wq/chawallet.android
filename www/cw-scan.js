/* ChaWallet - Scan Struk: OCR lokal (Tesseract.js dibundel di www/vendor/ocr, jalan offline) + parser struk.
   Tidak ada upload ke server mana pun. */
(function (W) {
  'use strict';
  var BASE = 'vendor/ocr/';
  function abs(p) { return new URL(p, document.baseURI).href; }

  /* ---------- Parser ---------- */
  var MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, mei: 5, may: 5, jun: 6, jul: 7, agu: 8, ags: 8, aug: 8, sep: 9, okt: 10, oct: 10, nov: 11, des: 12, dec: 12 };
  function pad(n) { return (n < 10 ? '0' : '') + n; }

  function toInt(tok) {
    var s = String(tok).replace(/[^\d.,]/g, '');
    s = s.replace(/[.,]\d{2}$/, '');           /* buang desimal (",00") */
    s = s.replace(/[.,]/g, '');
    return s ? parseInt(s, 10) : 0;
  }
  var NUM_RE = /(?:rp\.?\s*)?(\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{2})?|\d{3,9}(?:[.,]\d{2})?)(?!\d)/gi;
  function numsIn(line) {
    var out = [], m;
    NUM_RE.lastIndex = 0;
    while ((m = NUM_RE.exec(line))) { var v = toInt(m[1]); if (v > 0) out.push(v); }
    return out;
  }

  var RE_T1 = /grand\s*total|total\s*(bayar|tagihan|belanja|akhir|pembayaran|harga)|jumlah\s*(bayar|tagihan|total)|amount\s*due|total\s*due|net\s*total/;
  var RE_T2 = /\btotal\b|tagihan|\bjumlah\b/;
  var RE_NOT_TOTAL = /sub\s*-?\s*total|total\s*(item|qty|diskon|disc|hemat|ppn|pajak|barang)|\bitem\b|\bqty\b/;
  var RE_EXCL = /kembali|change|tunai|\bcash\b|dibayar|diskon|discount|hemat|poin|point|npwp|telp|\btel\b|\bhp\b|no\.?\s*(struk|trans|ref|resi)|kartu\s*no|\bcard\b|\bppn\b|pajak|\btax\b/;

  function pickAmount(lines) {
    var tiers = { 1: [], 2: [] }, all = [];
    for (var i = 0; i < lines.length; i++) {
      var l = lines[i].toLowerCase();
      var n = numsIn(lines[i]);
      var excl = RE_EXCL.test(l);
      var isDateLine = /\b\d{1,4}[\/\-.]\d{1,2}[\/\-.]\d{2,4}\b|\btgl\b|\bdate\b|\d{1,2}:\d{2}/.test(l);
      if (!excl && !isDateLine) n.forEach(function (v) { if (v >= 500 && v <= 99999999) all.push(v); });
      if (excl && !RE_T1.test(l)) continue;
      var tier = RE_T1.test(l) ? 1 : (RE_T2.test(l) && !RE_NOT_TOTAL.test(l) ? 2 : 0);
      if (!tier) continue;
      var v = n.length ? n[n.length - 1] : 0;
      if (!v && i + 1 < lines.length && !RE_EXCL.test(lines[i + 1].toLowerCase())) { var nx = numsIn(lines[i + 1]); v = nx.length ? nx[0] : 0; }
      if (v >= 500 && v <= 99999999) tiers[tier].push(v);
    }
    var cands = [], seen = {};
    function add(v) { if (v && !seen[v]) { seen[v] = 1; cands.push(v); } }
    var best = 0;
    if (tiers[1].length) best = tiers[1][tiers[1].length - 1];
    else if (tiers[2].length) best = Math.max.apply(null, tiers[2]);
    else if (all.length) best = Math.max.apply(null, all);
    add(best);
    tiers[1].slice().reverse().forEach(add);
    tiers[2].slice().sort(function (a, b) { return b - a; }).forEach(add);
    all.slice().sort(function (a, b) { return b - a; }).forEach(add);
    return { amount: best, candidates: cands.slice(0, 4), strong: tiers[1].length + tiers[2].length > 0 };
  }

  function pickDate(text, now) {
    var y0 = now.getFullYear();
    function ok(d, m, y) {
      if (y < 100) y += 2000;
      if (y < 2015 || y > y0 + 1 || m < 1 || m > 12 || d < 1 || d > 31) return null;
      var dt = new Date(y, m - 1, d);
      if (dt.getMonth() !== m - 1) return null;
      if (dt.getTime() > now.getTime() + 86400000) return null;
      return [y, m, d];
    }
    var lines = text.split(/\r?\n/), found = null, li = -1;
    for (var i = 0; i < lines.length && !found; i++) {
      var s = lines[i], m;
      if ((m = /\b(20\d{2})[\/\-.](\d{1,2})[\/\-.](\d{1,2})\b/.exec(s))) found = ok(+m[3], +m[2], +m[1]);
      if (!found && (m = /\b(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4}|\d{2})\b/.exec(s))) found = ok(+m[1], +m[2], +m[3]);
      if (!found && (m = /\b(\d{1,2})\s*[-\s]?\s*(jan|feb|mar|apr|mei|may|jun|jul|agu|ags|aug|sep|okt|oct|nov|des|dec)[a-z]*\.?\s*[-\s]?\s*(\d{4}|\d{2})\b/i.exec(s))) found = ok(+m[1], MONTHS[m[2].toLowerCase()], +m[3]);
      if (found) li = i;
    }
    if (!found) return null;
    var tm = null;
    for (var j = Math.max(0, li); j <= Math.min(lines.length - 1, li + 1) && !tm; j++) {
      var t = /\b([01]?\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?\b/.exec(lines[j]);
      if (t) tm = pad(+t[1]) + ':' + t[2];
    }
    var hhmm = tm || (pad(now.getHours()) + ':' + pad(now.getMinutes()));
    return found[0] + '-' + pad(found[1]) + '-' + pad(found[2]) + 'T' + hhmm;
  }

  var RE_NOT_STORE = /\bjl\b|jalan|telp|\btel\b|npwp|kasir|struk|invoice|\bno\b|tanggal|\bdate\b|www\.|http|@|\bkec\b|\bkota\b/i;
  function pickStore(lines) {
    for (var i = 0; i < Math.min(lines.length, 8); i++) {
      var s = lines[i].replace(/[^A-Za-z0-9&'.\- ]/g, ' ').replace(/\s+/g, ' ').trim();
      if ((s.match(/[A-Za-z]/g) || []).length >= 3 && !RE_NOT_STORE.test(s) && !/^\d/.test(s)) return s.slice(0, 40);
    }
    return '';
  }

  var CAT_RULES = [
    [/parkir|\btol\b|e-?toll/, 'kendaraan', 'parkir_tol'],
    [/pertamina|spbu|\bshell\b|\bbp\b|pertalite|pertamax|\bbbm\b|bensin/, 'kendaraan', 'bensin'],
    [/apotek|apotik|farmasi|klinik|kimia\s*farma|guardian|halodoc|rumah\s*sakit/, 'kesehatan', 'obat_klinik'],
    [/\bpln\b|listrik|pdam|token\s*pln/, 'tagihan', 'listrik_air'],
    [/telkomsel|indosat|\bxl\b|pulsa|indihome|internet|\bby\.?u\b|axis|smartfren/, 'tagihan', 'internet_pulsa'],
    [/xxi|cinema|bioskop|\bcgv\b/, 'hiburan', 'nongkrong'],
    [/kopi|coffee|starbucks|janji\s*jiwa|kenangan|bakery|roti|donat|dunkin/, 'makan', 'kopi_jajan'],
    [/restoran|resto\b|cafe|kafe|warung|rumah\s*makan|bakso|ayam|\bmie\b|nasi|kfc|mcd|mcdonald|burger|pizza|sate|geprek|seafood|soto/, 'makan', 'makan_harian'],
    [/indomaret|alfamart|alfamidi|supermarket|hypermart|transmart|superindo|giant|lotte\s*mart|carrefour|minimarket|ranch\s*market|farmers/, 'belanja', 'kebutuhan_rumah']
  ];
  function pickCategory(text) {
    var all = text.toLowerCase(), head = all.split(/\r?\n/).filter(function (l) { return l.trim(); }).slice(0, 4).join(' ');
    var srcs = [head, all];                      /* nama toko di kepala struk didahulukan */
    for (var k = 0; k < srcs.length; k++)
      for (var i = 0; i < CAT_RULES.length; i++) if (CAT_RULES[i][0].test(srcs[k])) return { c: CAT_RULES[i][1], sub: CAT_RULES[i][2] };
    return null;
  }

  function parse(text, now) {
    now = now || new Date();
    text = String(text || '');
    var lines = text.split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean);
    var a = pickAmount(lines);
    return { amount: a.amount, candidates: a.candidates, strong: a.strong, date: pickDate(text, now), store: pickStore(lines), cat: pickCategory(text) };
  }

  /* ---------- OCR ---------- */
  var loading = null;
  function loadEngine() {
    if (W.Tesseract) return Promise.resolve();
    if (loading) return loading;
    loading = new Promise(function (res, rej) {
      var s = document.createElement('script');
      s.src = BASE + 'tesseract.min.js';
      s.onload = function () { res(); };
      s.onerror = function () { loading = null; rej(new Error('Mesin OCR gagal dimuat')); };
      document.head.appendChild(s);
    });
    return loading;
  }
  function prep(file) {
    return new Promise(function (res, rej) {
      var url = URL.createObjectURL(file), im = new Image();
      im.onload = function () {
        var max = 1800, sc = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight));
        if (Math.max(im.naturalWidth, im.naturalHeight) < 1000) sc = 1000 / Math.max(im.naturalWidth, im.naturalHeight);
        var c = document.createElement('canvas');
        c.width = Math.round(im.naturalWidth * sc); c.height = Math.round(im.naturalHeight * sc);
        var x = c.getContext('2d');
        try { x.filter = 'grayscale(1) contrast(1.35)'; } catch (e) {}
        x.drawImage(im, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        res(c);
      };
      im.onerror = function () { URL.revokeObjectURL(url); rej(new Error('Foto tidak bisa dibaca')); };
      im.src = url;
    });
  }
  /* ---------- jalur utama: ML Kit native (plugin CwScan), batas 4 detik ---------- */
  var NATIVE_MS = 4000;
  function nativePlugin() {
    try {
      var C = W.Capacitor;
      if (C && C.isNativePlatform && C.isNativePlatform() && C.Plugins && C.Plugins.CwScan) return C.Plugins.CwScan;
    } catch (e) {}
    return null;
  }
  function decodeBitmap(file) {
    if (W.createImageBitmap) return W.createImageBitmap(file);
    return new Promise(function (res, rej) {
      var u = URL.createObjectURL(file), im = new Image();
      im.onload = function () { URL.revokeObjectURL(u); res(im); };
      im.onerror = function () { URL.revokeObjectURL(u); rej(new Error('gambar tidak bisa dibuka')); };
      im.src = u;
    });
  }
  /* kecilkan ke sisi terpanjang 1280 px + JPEG q0.8 (±150-300 KB) lalu ambil base64-nya */
  function toJpegB64(file) {
    return decodeBitmap(file).then(function (bm) {
      var w = bm.width, h = bm.height, k = Math.min(1, 1280 / Math.max(w, h));
      var c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
      var g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(bm, 0, 0, c.width, c.height);
      try { bm.close && bm.close(); } catch (e) {}
      var url = c.toDataURL('image/jpeg', 0.8);
      return url.slice(url.indexOf(',') + 1);
    });
  }
  function recognizeNative(pl, file) {
    var t0 = Date.now();
    var p = toJpegB64(file).then(function (b64) { return pl.recognize({ b64: b64 }); }).then(function (r) {
      var t = r && r.text || '';
      if (!t.trim()) throw new Error('teks tidak terbaca');
      return t;
    });
    var to = new Promise(function (_, rej) { setTimeout(function () { rej(new Error('OCR lebih dari ' + (NATIVE_MS / 1000) + ' detik')); }, NATIVE_MS); });
    return Promise.race([p, to]);
  }
  function warmup() { var pl = nativePlugin(); if (pl && pl.warmup) { try { pl.warmup(); } catch (e) {} } }

  function recognize(file, onProgress) {
    var nat = nativePlugin();
    if (nat) return recognizeNative(nat, file);
    return recognizeWasm(file, onProgress);   /* hanya untuk browser/pengujian; di APK jalurnya native */
  }
  function recognizeWasm(file, onProgress) {
    var worker = null, dead = false;
    var p = loadEngine().then(function () { return prep(file); }).then(function (canvas) {
      return W.Tesseract.createWorker('ind+eng', 1, {
        workerPath: abs(BASE + 'worker.min.js'),
        corePath: abs(BASE + 'core'),
        langPath: abs(BASE + 'lang'),
        workerBlobURL: false,
        cacheMethod: 'none',
        logger: function (m) { if (onProgress && m && m.status === 'recognizing text') onProgress(m.progress || 0); }
      }).then(function (w) {
        worker = w;
        if (dead) { w.terminate(); throw new Error('dibatalkan'); }
        return w.recognize(canvas);
      });
    }).then(function (r) {
      var t = r.data.text; try { worker.terminate(); } catch (e) {}
      return t;
    }, function (e) { try { worker && worker.terminate(); } catch (x) {} throw e; });
    var to = new Promise(function (_, rej) { setTimeout(function () { dead = true; try { worker && worker.terminate(); } catch (e) {} rej(new Error('OCR terlalu lama')); }, 120000); });
    return Promise.race([p, to]);
  }

  W.CwScan = { parse: parse, recognize: recognize, warmup: warmup, hasNative: function () { return !!nativePlugin(); }, _toInt: toInt };
})(window);
