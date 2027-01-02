/* Sisa Artos - Scan Struk: OCR native ML Kit lewat plugin CwScan + parser struk.
   Tidak ada upload ke server mana pun. */
(function (W) {
  'use strict';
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
  /* ---------- pola umum: software POS, alamat, kota, telepon ---------- */
  var RE_POS = /beepos|bee\.id|powered\s*by|dibuat\s*(dengan|oleh)|\bpos\s*by\b|moka\s*pos|olsera|majoo|pawoon|qasir|loyverse|ismaya|accurate|\b[a-z0-9\-]+\.(id|com|net|co)\b/i;
  var RE_PHONE = /(?:\+?62|\(?0\d{1,3}\)?)[\s\-.]?\d{3,4}[\s\-.]?\d{3,5}\b|\b(?:telp|tel|hp|wa|phone|fax)\b/i;
  var CITIES = 'surabaya|jakarta|bandung|semarang|yogyakarta|jogja|medan|makassar|palembang|denpasar|bali|malang|depok|bekasi|tangerang|bogor|batam|balikpapan|pontianak|manado|solo|surakarta|sidoarjo|gresik|cirebon|padang|pekanbaru|jambi|lampung|banjarmasin|samarinda|kediri|jember|mojokerto|jawa\\s*(timur|barat|tengah)|banten|indonesia';
  var RE_CITY = new RegExp('\\b(' + CITIES + ')\\b', 'i');
  var RE_ADDRLINE = /\bjl\b|jalan|\bgg\b|gang|\bno\.?\s*\d|\brt\b|\brw\b|\bkec\b|\bkel\b|\bkab\b|\bkota\b|\bkav\b|\bblok\b|lantai|\blt\b|ruko|komplek|perum|\bkode\s*pos\b|^\d{5}$/i;
  function isHeaderJunk(l) { return RE_POS.test(l) || RE_PHONE.test(l) || RE_CITY.test(l) || RE_ADDRLINE.test(l); }
  /* OCR sering memisah kolom: label berurutan lalu angka berurutan. Gabungkan jadi "Label  angka". */
  var RE_LABEL = /^(sub\s*-?\s*total|total(\s*(bayar|tagihan|belanja|akhir))?|grand\s*total|tunai|cash|kembali(an)?|change|diskon|discount|ppn|pajak|tax|service|biaya\s*layanan|pembulatan|bayar|dibayar|debit|kredit|qris)\s*:?\s*$/i;
  function zipColumns(lines) {
    var out = [], i = 0, num = /^(rp\.?\s*)?[\d.,\s]+$/i;
    while (i < lines.length) {
      if (RE_LABEL.test(lines[i])) {
        var j = i; while (j < lines.length && RE_LABEL.test(lines[j])) j++;
        var k = j; while (k < lines.length && num.test(lines[k]) && /\d/.test(lines[k])) k++;
        var nl = j - i, nn = k - j;
        if (nn >= 1) {
          for (var q = 0; q < nl; q++) out.push(lines[i + q] + (q < nn ? '  ' + lines[j + q] : ''));
          i = j + Math.min(nl, nn);
          continue;
        }
      }
      out.push(lines[i]); i++;
    }
    return out;
  }

  /* ---------- nama toko / merchant ---------- */
  var RE_BRAND = /alfamart|alfamidi|indomaret|rocket\s*chicken|kfc|mcdonald|burger\s*king|starbucks|hypermart|transmart|superindo|lotte\s*mart|giant|carrefour|circle\s*k|family\s*mart|lawson|guardian|kimia\s*farma|century|watsons|janji\s*jiwa|kopi\s*kenangan|dunkin|pizza\s*hut|domino|hokben|yoshinoya|solaria|sate\s*khas|geprek\s*bensu|chatime|xxi|cgv|spbu|pertamina|shell/i;
  var RE_ADDR = /\bjl\b|jalan|\bno\b|\brt\b|\brw\b|telp|\btel\b|npwp|kasir|struk|invoice|tanggal|\bdate\b|www\.|http|@|\bkec\b|\bkota\b|\bkab\b|\bkel\b|lt\.|lantai|mall|\bpt\b|\btbk\b|\bcv\b/i;
  function cleanName(x) { return x.replace(/[^A-Za-z0-9&'.\- ]/g, ' ').replace(/\s+/g, ' ').trim(); }
  function titleCase(x) {
    if (x !== x.toUpperCase()) return x;
    return x.toLowerCase().replace(/(^|[\s\-])([a-z])/g, function (m, a, b) { return a + b.toUpperCase(); });
  }
  function branchLike(x) {
    return x && !isHeaderJunk(x) && x.length <= 26 && /^[A-Za-z][A-Za-z .\-]+$/.test(x) && !RE_ADDR.test(x) && !RE_BRAND.test(x) && !/total|tunai|kasir|terima|selamat|struk|bayar/i.test(x);
  }
  function pickStore(lines) {
    var i, m;
    /* 1) merchant QRIS: "Merchant : Nama" atau nama di baris berikutnya */
    for (i = 0; i < lines.length; i++) {
      m = /merchant(?:\s*name)?\s*[:\-]?\s*(.*)$/i.exec(lines[i]);
      if (m && !/merchant\s*(id|pan)/i.test(lines[i])) {
        var v = cleanName(m[1] || '');
        if (!v && lines[i + 1]) v = cleanName(lines[i + 1]);
        if ((v.match(/[A-Za-z]/g) || []).length >= 3 && !/^(nmid|mpan|terminal)/i.test(v)) return titleCase(v).slice(0, 40);
      }
    }
    /* 2) merek dikenal di kepala struk (+ cabang di baris yang sama atau berikutnya) */
    var head = Math.min(lines.length, 8);
    for (i = 0; i < head; i++) {
      var c = cleanName(lines[i]);
      if (RE_POS.test(lines[i])) continue;
      if (c && RE_BRAND.test(c) && !/\bpt\b|\btbk\b/i.test(c)) {
        var nm = c;
        if (c.split(' ').length === 1 || RE_BRAND.exec(c)[0].length >= c.length - 1) {
          var nx = cleanName(lines[i + 1] || '');
          if (branchLike(nx)) nm = c + ' ' + nx;
        }
        return titleCase(nm).slice(0, 40);
      }
    }
    /* 3) baris pertama yang masuk akal sebagai nama toko */
    for (i = 0; i < head; i++) {
      var s0 = cleanName(lines[i]);
      if (RE_POS.test(lines[i]) || isHeaderJunk(lines[i])) continue;
      if ((s0.match(/[A-Za-z]/g) || []).length >= 3 && !RE_ADDR.test(s0) && !/^\d/.test(s0)) {
        var n2 = cleanName(lines[i + 1] || '');
        if (s0.split(' ').length <= 2 && branchLike(n2)) s0 += ' ' + n2;
        return titleCase(s0).slice(0, 40);
      }
    }
    return '';
  }

  /* ---------- daftar item & voucher (untuk Catatan) ---------- */
  var RE_STOP = /^(sub\s*-?\s*total|total|grand|jumlah|tagihan|tunai|cash|kembali|bayar|dibayar|debit|kredit|ppn|dpp|pajak)\b/i;
  var RE_JUNK = /\bjl\b|jalan|telp|\btel\b|npwp|kasir|struk|invoice|tanggal|www\.|http|terima\s*kasih|selamat|\bno\b|\bnmid\b|\bmpan\b|terminal|\bid\b|\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4}|\d{1,2}:\d{2}/i;
  var RE_PROMO = /voucher|promo\b|diskon|potongan|member|\bpoin\b|point|cashback|total\s*hemat|anda\s*hemat/i;
  function pickItems(lines, store) {
    var items = [], promos = [], stopped = false, last = -1, pend = '', i, l, start = 0;
    /* item dimulai setelah baris tanggal/jam di kepala struk (di atasnya nama toko, alamat, telepon) */
    for (i = 0; i < Math.min(lines.length, 14); i++) {
      if (/\d{1,4}[\/\-.]\d{1,2}[\/\-.]\d{2,4}|\d{1,2}:\d{2}|\d{1,2}\s+(jan|feb|mar|apr|mei|jun|jul|agu|sep|okt|nov|des)/i.test(lines[i])) { start = i + 1; }
    }
    function flushPend() { if (pend) { items.push(pend); last = items.length - 1; pend = ''; } }
    for (i = 0; i < lines.length; i++) {
      l = lines[i];
      if (RE_PROMO.test(l)) { promos.push(l.replace(/\s+/g, ' ')); continue; }
      if (stopped || i < start) continue;
      if (RE_STOP.test(l)) { flushPend(); stopped = true; continue; }
      if (RE_JUNK.test(l) || isHeaderJunk(l)) continue;
      var clean = cleanName(l), letters = (l.match(/[A-Za-z]/g) || []).length;
      if (store && clean.toLowerCase() === store.toLowerCase()) continue;
      if (RE_BRAND.test(clean) && i < start + 1 && i < 4) continue;
      var numOnly = /^(rp\.?\s*)?[\d\s.,xX@=]+$/i.test(l) && /\d/.test(l);
      if (numOnly) {                                   /* qty/harga di baris sendiri: tempel ke NAMA menu di atasnya */
        var t = l.replace(/\s+/g, ' ');
        if (pend) { items.push(pend + ' ' + t); last = items.length - 1; pend = ''; }
        else if (last >= 0) { items[last] += ' ' + t; }
        continue;
      }
      if (letters >= 3 && /\d{3,}|\d+\s*[xX@]/.test(l)) { flushPend(); items.push(l.replace(/\s+/g, ' ')); last = items.length - 1; continue; }
      if (letters >= 3 && !/\d/.test(l)) {              /* nama menu tanpa angka (harga di baris berikut / terpotong bayangan) */
        pend = pend ? pend + ' ' + l.replace(/\s+/g, ' ') : l.replace(/\s+/g, ' ');
        continue;
      }
      if (letters >= 3) { pend = pend ? pend + ' ' + l.replace(/\s+/g, ' ') : l.replace(/\s+/g, ' '); }
    }
    flushPend();
    return { items: items.slice(0, 40), promos: promos.slice(0, 8) };
  }
  function buildNotes(it) {
    var out = [];
    if (it.items.length) out.push('Item struk:\n' + it.items.map(function (x) { return '- ' + x; }).join('\n'));
    if (it.promos.length) out.push('Voucher / promo:\n' + it.promos.map(function (x) { return '- ' + x; }).join('\n'));
    return out.join('\n\n').slice(0, 900);
  }

  /* ---------- metode bayar ---------- */
  var BANKS = ['bca', 'bni', 'bri', 'mandiri', 'cimb', 'permata', 'danamon', 'btn', 'bsi', 'jago', 'seabank', 'blu', 'ocbc', 'maybank', 'panin'];
  var EWAL = ['gopay', 'ovo', 'dana', 'shopeepay', 'linkaja'];
  function hintOf(t, list) { for (var i = 0; i < list.length; i++) if (new RegExp('\\b' + list[i] + '\\b').test(t)) return list[i]; return ''; }
  function pickPay(text, amount) {
    var t = text.toLowerCase(), h;
    if (/paylater|pay\s*later|spaylater|kredivo|akulaku|indodana|atome/.test(t)) return { method: 'paylater', hint: (/spaylater|shopee/.test(t) ? 'shopee' : hintOf(t, ['kredivo', 'akulaku', 'indodana', 'atome', 'gopay'])) };
    if (/kartu\s*kredit|credit\s*card|\bkredit\b/.test(t)) return { method: 'kredit', hint: hintOf(t, BANKS) };
    if (/debit|\bedc\b|\*{3,}\s*\d{4}|x{4,}\s*\d{4}|card\s*(no|number)/.test(t)) return { method: 'debit', hint: hintOf(t, BANKS) };
    if (/qris/.test(t) || (h = hintOf(t, EWAL))) return { method: 'qris', hint: hintOf(t, EWAL) || hintOf(t, BANKS) };
    var lines = t.split(/\r?\n/);
    if (/\b(tunai|cash)\b/.test(t) && /kembali(an)?|change/.test(t)) return { method: 'tunai', hint: '' };   /* TUNAI + KEMBALI = bayar tunai */
    for (var i = 0; i < lines.length; i++) {
      if (/\b(tunai|cash)\b/.test(lines[i])) {
        var n = numsIn(lines[i]).filter(function (v) { return v > 0; });
        if (!n.length || (amount && n[n.length - 1] >= amount)) return { method: 'tunai', hint: '' };
      }
    }
    return { method: null, hint: '' };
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
    lines = zipColumns(lines);
    var a = pickAmount(lines);
    var store = pickStore(lines), it = pickItems(lines, store);
    return { amount: a.amount, candidates: a.candidates, strong: a.strong, date: pickDate(text, now), store: store, cat: pickCategory(text), items: it.items, promos: it.promos, notes: buildNotes(it), pay: pickPay(text, a.amount) };
  }

  /* ---------- OCR ---------- */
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

  function recognize(file) {
    var nat = nativePlugin();
    if (!nat) return Promise.reject(new Error('OCR native tidak tersedia'));
    return recognizeNative(nat, file);
  }

  W.CwScan = { parse: parse, recognize: recognize, warmup: warmup, hasNative: function () { return !!nativePlugin(); }, _toInt: toInt };
})(window);
