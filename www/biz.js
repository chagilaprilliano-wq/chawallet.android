/* ChaWallet Mode Bisnis (Fase 1: fondasi). Dimuat hanya saat Mode Bisnis dibuka.
   Data disimpan di key terpisah 'chawallet.biz.v1' (tidak menyentuh state pribadi S).
   Semua data dari luar (impor) lewat sanitize() sebelum dipakai; semua teks dirender lewat esc(). */
(function (W) {
  'use strict';
  if (W.ChaBiz) return;

  var KEY = 'chawallet.biz.v1', VER = 1;
  var LIM = { businesses: 20, wallets: 200, parties: 20000, txs: 200000, debts: 50000, bridges: 20000 };
  var MAXN = 1e13;
  var ID_RE = /^[A-Za-z0-9_\-]{1,64}$/;
  var DT_RE = /^(\d{4}-\d{2}-\d{2})(T\d{2}:\d{2})?/;
  var TX_TYPES = ['sale', 'buy', 'opex', 'capital', 'prive', 'settle_in', 'settle_out', 'transfer'];
  var BIZ_TYPES = [['kuliner', 'Kuliner / F&B'], ['toko', 'Toko / Warung'], ['online', 'Reseller / Online Shop'], ['jasa', 'Jasa / Servis'], ['lain', 'Lainnya']];
  var OPEX_CATS = ['Kemasan / Packing', 'Ongkir / Transport', 'Bensin', 'Listrik / Air / Gas', 'Kuota / Internet', 'Iklan / Promosi', 'Gaji / Upah', 'Sewa', 'Lainnya'];

  /* ---------- util ---------- */
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function nowLocal() { var d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes()); }
  function todayKey() { return nowLocal().slice(0, 10); }
  function newId() { return 'b_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
  }
  function has(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function store() { return W.ChaStorage || null; }

  /* ---------- sanitize: semua data dari luar dianggap tidak tepercaya ---------- */
  function sInt(v, lo, hi) {
    if (typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v.trim())) v = Number(v);
    if (typeof v !== 'number' || !isFinite(v)) return null;
    v = Math.round(v);
    if (v < lo || v > hi) return null;
    return v;
  }
  function sStr(v, max) {
    if (v == null) return '';
    if (typeof v !== 'string' && typeof v !== 'number') return '';
    return String(v).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
  }
  function sEnum(v, list, def) { return list.indexOf(v) >= 0 ? v : def; }
  function sId(v) { return (typeof v === 'string' && ID_RE.test(v)) ? v : null; }
  function sDt(v) {
    if (typeof v !== 'string') return null;
    var m = DT_RE.exec(v.trim());
    if (!m) return null;
    var out = m[1] + (m[2] || '');
    var y = +out.slice(0, 4), mo = +out.slice(5, 7), d = +out.slice(8, 10);
    if (mo < 1 || mo > 12 || d < 1 || d > 31 || y < 2000 || y > 2100) return null;
    return out;
  }
  function sNow(v) { return sDt(v) || nowLocal(); }
  function sPhone(v) { return String(v == null ? '' : v).replace(/\D/g, '').slice(0, 16); }
  function extras(src, dst, known) {
    // bidang tak dikenal: hanya skalar aman yang dipertahankan (kompatibel ke depan)
    Object.keys(src).forEach(function (k) {
      if (known.indexOf(k) >= 0 || k === '__proto__' || k === 'constructor' || k === 'prototype') return;
      if (!/^[A-Za-z][A-Za-z0-9_]{0,31}$/.test(k)) return;
      var v = src[k];
      if (typeof v === 'number' && isFinite(v)) dst[k] = v;
      else if (typeof v === 'boolean') dst[k] = v;
      else if (typeof v === 'string') dst[k] = sStr(v, 200);
    });
  }

  function emptyState() {
    return { v: VER, settings: { hideAmounts: false, openOnStart: false, onboarded: false, lastBackupAt: null }, businesses: [], activeBizId: null, wallets: [], parties: [], txs: [], debts: [], bridges: [] };
  }

  /* hasil: { state, dropped, tooNew }. Rekaman rusak dibuang dan dihitung. */
  function sanitize(o) {
    var dropped = 0, st = emptyState();
    if (!o || typeof o !== 'object' || Array.isArray(o)) return { state: st, dropped: 0, bad: true };
    if (typeof o.v === 'number' && o.v > VER) return { state: st, dropped: 0, tooNew: true };
    var se = o.settings && typeof o.settings === 'object' ? o.settings : {};
    st.settings.hideAmounts = se.hideAmounts === true;
    st.settings.openOnStart = se.openOnStart === true;
    st.settings.onboarded = se.onboarded === true;
    st.settings.lastBackupAt = sDt(se.lastBackupAt) || null;

    function arr(name) {
      var a = Array.isArray(o[name]) ? o[name] : [];
      if (a.length > LIM[name]) { dropped += a.length - LIM[name]; a = a.slice(0, LIM[name]); }
      return a;
    }
    var bizIds = {}, walIds = {}, partyIds = {}, debtIds = {};

    arr('businesses').forEach(function (b) {
      var id = b && typeof b === 'object' ? sId(b.id) : null;
      if (!id || bizIds[id]) { dropped++; return; }
      var r = { id: id, name: sStr(b.name, 40) || 'Usaha Saya', type: sEnum(b.type, BIZ_TYPES.map(function (t) { return t[0]; }), 'lain'),
        calcMode: sEnum(b.calcMode, ['margin', 'cashflow'], 'margin'),
        defaultMarginPct: sInt(b.defaultMarginPct, 0, 100), createdAt: sNow(b.createdAt), updatedAt: sNow(b.updatedAt) };
      if (r.defaultMarginPct == null) r.defaultMarginPct = 30;
      extras(b, r, Object.keys(r));
      bizIds[id] = 1; st.businesses.push(r);
    });
    arr('wallets').forEach(function (w) {
      var id = w && typeof w === 'object' ? sId(w.id) : null, bz = id ? sId(w.bizId) : null;
      if (!id || walIds[id] || !bz || !bizIds[bz]) { dropped++; return; }
      var ob = sInt(w.openBal, 0, MAXN);
      var r = { id: id, bizId: bz, name: sStr(w.name, 40) || 'Kas', kind: sEnum(w.kind, ['cash', 'bank', 'ewallet'], 'cash'),
        openBal: ob == null ? 0 : ob, archived: w.archived === true, createdAt: sNow(w.createdAt), updatedAt: sNow(w.updatedAt) };
      extras(w, r, Object.keys(r));
      walIds[id] = 1; st.wallets.push(r);
    });
    arr('parties').forEach(function (p) {
      var id = p && typeof p === 'object' ? sId(p.id) : null, bz = id ? sId(p.bizId) : null;
      if (!id || partyIds[id] || !bz || !bizIds[bz]) { dropped++; return; }
      var r = { id: id, bizId: bz, name: sStr(p.name, 60) || 'Tanpa nama', phone: sPhone(p.phone), role: sEnum(p.role, ['cust', 'supp'], 'cust'),
        createdAt: sNow(p.createdAt), updatedAt: sNow(p.updatedAt) };
      extras(p, r, Object.keys(r));
      partyIds[id] = 1; st.parties.push(r);
    });
    arr('debts').forEach(function (d) {
      var id = d && typeof d === 'object' ? sId(d.id) : null, bz = id ? sId(d.bizId) : null;
      var total = id ? sInt(d.total, 1, MAXN) : null;
      if (!id || debtIds[id] || !bz || !bizIds[bz] || total == null) { dropped++; return; }
      var pid = sId(d.partyId);
      var r = { id: id, bizId: bz, kind: sEnum(d.kind, ['recv', 'pay'], 'recv'), partyId: pid && partyIds[pid] ? pid : null, total: total,
        due: sDt(d.due) ? sDt(d.due).slice(0, 10) : null, originTxId: sId(d.originTxId), note: sStr(d.note, 200),
        createdAt: sNow(d.createdAt), updatedAt: sNow(d.updatedAt) };
      extras(d, r, Object.keys(r));
      debtIds[id] = 1; st.debts.push(r);
    });
    var txIds = {};
    arr('txs').forEach(function (t) {
      var id = t && typeof t === 'object' ? sId(t.id) : null, bz = id ? sId(t.bizId) : null;
      var type = id ? sEnum(t.type, TX_TYPES, null) : null, a = id ? sInt(t.a, 0, MAXN) : null, d = id ? sDt(t.d) : null;
      if (!id || txIds[id] || !bz || !bizIds[bz] || !type || a == null || !d) { dropped++; return; }
      var wid = sId(t.walletId), to = sId(t.toWalletId), onCredit = t.onCredit === true;
      var hpp = (t.hpp === null || t.hpp === undefined) ? null : sInt(t.hpp, 0, MAXN);
      if (type !== 'sale') hpp = null;
      if (wid && !walIds[wid]) wid = null;
      if (to && !walIds[to]) to = null;
      if (type === 'transfer' && (!wid || !to || wid === to)) { dropped++; return; }
      if (type !== 'transfer' && !onCredit && !wid) { dropped++; return; }
      if (onCredit && type !== 'sale' && type !== 'buy') onCredit = false;
      var did = sId(t.debtId), pid = sId(t.partyId), br = sId(t.bridgeId);
      var r = { id: id, bizId: bz, d: d, type: type, a: a, walletId: wid, toWalletId: type === 'transfer' ? to : null, hpp: hpp,
        cat: sStr(t.cat, 40), note: sStr(t.note, 200), partyId: pid && partyIds[pid] ? pid : null, debtId: did && debtIds[did] ? did : null,
        onCredit: onCredit, bridgeId: br, src: sEnum(t.src, ['manual', 'voice', 'scan', 'sample'], 'manual'),
        createdAt: sNow(t.createdAt), updatedAt: sNow(t.updatedAt) };
      if (t.isSample === true) r.isSample = true;
      extras(t, r, Object.keys(r).concat(['isSample']));
      txIds[id] = 1; st.txs.push(r);
    });
    arr('bridges').forEach(function (b) {
      var id = b && typeof b === 'object' ? sId(b.id) : null, a = id ? sInt(b.a, 1, MAXN) : null;
      if (!id || a == null) { dropped++; return; }
      var r = { id: id, kind: sEnum(b.kind, ['capital', 'prive'], 'capital'), a: a, d: sNow(b.d), bizTxId: sId(b.bizTxId), personalTxId: sStr(b.personalTxId, 64) || null,
        state: sEnum(b.state, ['pending', 'done'], 'pending'), createdAt: sNow(b.createdAt), updatedAt: sNow(b.updatedAt) };
      extras(b, r, Object.keys(r));
      st.bridges.push(r);
    });
    var act = sId(o.activeBizId);
    st.activeBizId = act && bizIds[act] ? act : (st.businesses[0] ? st.businesses[0].id : null);
    return { state: st, dropped: dropped };
  }

  /* ---------- penyimpanan ---------- */
  var S = null;           // state bisnis aktif di memori
  function persist() {
    var cs = store(); if (!cs || !S) return;
    try { var js = JSON.stringify(S); cs.setRaw(KEY, js); cs.idbPut(KEY, js); } catch (e) {}
  }
  function loadSync() {
    var cs = store(), raw = cs ? cs.getRaw(KEY) : null, o = null;
    if (raw) { try { o = JSON.parse(raw); } catch (e) { o = null; } }
    return o;
  }
  function ensureDefaults() {
    var changed = false;
    if (!S.businesses.length) {
      var id = newId(), t = nowLocal();
      S.businesses.push({ id: id, name: 'Usaha Saya', type: 'lain', calcMode: 'margin', defaultMarginPct: 30, createdAt: t, updatedAt: t });
      S.activeBizId = id; changed = true;
    }
    if (!S.activeBizId || !S.businesses.some(function (b) { return b.id === S.activeBizId; })) { S.activeBizId = S.businesses[0].id; changed = true; }
    if (!S.wallets.some(function (w) { return w.bizId === S.activeBizId && !w.archived; })) {
      var t2 = nowLocal();
      S.wallets.push({ id: newId(), bizId: S.activeBizId, name: 'Kas Toko', kind: 'cash', openBal: 0, archived: false, createdAt: t2, updatedAt: t2 });
      changed = true;
    }
    return changed;
  }
  function load(cb) {
    var o = loadSync();
    function done(obj) {
      var r = sanitize(obj || {});
      S = r.tooNew ? emptyState() : r.state;
      if (ensureDefaults() || obj == null) persist();
      cb();
    }
    if (o) return done(o);
    var cs = store();
    if (cs && cs.idbGet) { cs.idbGet(KEY, function (raw) { var p = null; try { p = raw ? JSON.parse(raw) : null; } catch (e) {} done(p); }); } else done(null);
  }
  function biz() { for (var i = 0; i < S.businesses.length; i++) if (S.businesses[i].id === S.activeBizId) return S.businesses[i]; return S.businesses[0]; }

  /* ---------- hitung (murni, tanpa efek samping) ---------- */
  function inRange(d, from, to) { var k = d.slice(0, 10); return (!from || k >= from) && (!to || k <= to); }
  function sumDebt(st, debtId) { var n = 0; st.txs.forEach(function (t) { if (t.debtId === debtId && (t.type === 'settle_in' || t.type === 'settle_out')) n += t.a; }); return n; }
  function calc(st, bizId, from, to) {
    var b = null; st.businesses.forEach(function (x) { if (x.id === bizId) b = x; });
    var r = { omzet: 0, hpp: 0, labaKotor: 0, kulakan: 0, opex: 0, labaBersih: 0, estArusKas: 0, modal: 0, prive: 0, sisaKas: 0, piutang: 0, utang: 0, hppEstimasi: 0, wallets: {} };
    if (!b) return r;
    var pct = b.defaultMarginPct;
    st.wallets.forEach(function (w) { if (w.bizId === bizId) r.wallets[w.id] = w.openBal; });
    function cash(w, n) { if (w && has(r.wallets, w)) r.wallets[w] += n; }
    st.txs.forEach(function (t) {
      if (t.bizId !== bizId) return;
      var cashy = !t.onCredit && t.walletId;
      // kas dihitung sepanjang waktu; laporan hanya untuk rentang
      if (t.type === 'sale' && cashy) cash(t.walletId, t.a);
      else if (t.type === 'capital' || t.type === 'settle_in') cash(t.walletId, t.a);
      else if ((t.type === 'buy' && cashy) || t.type === 'opex' || t.type === 'prive' || t.type === 'settle_out') cash(t.walletId, -t.a);
      else if (t.type === 'transfer') { cash(t.walletId, -t.a); cash(t.toWalletId, t.a); }
      if (!inRange(t.d, from, to)) return;
      if (t.type === 'sale') {
        r.omzet += t.a;
        if (t.hpp != null) r.hpp += t.hpp; else { var est = Math.round(t.a * (1 - pct / 100)); r.hpp += est; r.hppEstimasi++; }
      } else if (t.type === 'buy') r.kulakan += t.a;
      else if (t.type === 'opex') r.opex += t.a;
      else if (t.type === 'capital') r.modal += t.a;
      else if (t.type === 'prive') r.prive += t.a;
    });
    r.labaKotor = r.omzet - r.hpp;
    r.labaBersih = r.labaKotor - r.opex;
    r.estArusKas = r.omzet - r.kulakan - r.opex;
    st.wallets.forEach(function (w) { if (w.bizId === bizId && !w.archived) r.sisaKas += r.wallets[w.id]; });
    st.debts.forEach(function (d) {
      if (d.bizId !== bizId) return;
      var rest = Math.max(0, d.total - sumDebt(st, d.id));
      if (d.kind === 'recv') r.piutang += rest; else r.utang += rest;
    });
    return r;
  }

  /* ---------- cadangan: ekspor & impor ---------- */
  function isEmpty(st) {
    return !st || (!st.txs.length && !st.debts.length && !st.parties.length && !st.bridges.length &&
      st.wallets.every(function (w) { return !w.openBal; }) && st.businesses.every(function (b) { return b.name === 'Usaha Saya' && b.type === 'lain'; }));
  }
  function snapshot() { // dipanggil index.html lewat penyimpanan langsung; ini versi saat modul sudah dimuat
    var st = S; if (!st) { var o = loadSync(); if (!o) return null; st = sanitize(o).state; }
    return isEmpty(st) ? null : JSON.parse(JSON.stringify(st));
  }
  function mergeList(cur, inc) {
    var idx = {}, added = 0, updated = 0;
    cur.forEach(function (x, i) { idx[x.id] = i; });
    inc.forEach(function (x) {
      if (has(idx, x.id)) {
        var c = cur[idx[x.id]];
        if ((x.updatedAt || '') > (c.updatedAt || '')) { cur[idx[x.id]] = x; updated++; }
      } else { idx[x.id] = cur.length; cur.push(x); added++; }
    });
    return added + updated;
  }
  /* mode: 'merge' | 'replace'. Mengembalikan { ok, msg, n } */
  function importData(raw, mode) {
    var r = sanitize(raw);
    if (r.tooNew) return { ok: false, msg: 'Data usaha di file dibuat versi aplikasi yang lebih baru; bagian usaha dilewati.' };
    if (r.bad) return { ok: false, msg: 'Data usaha di file tidak valid; bagian usaha dilewati.' };
    var cur = S || sanitize(loadSync() || {}).state, n = 0;
    if (mode === 'replace' || isEmpty(cur) || !cur.businesses.length) { cur = r.state; n = cur.txs.length; }
    else {
      ['businesses', 'wallets', 'parties', 'debts', 'txs', 'bridges'].forEach(function (k) { n += mergeList(cur[k], r.state[k]); });
      if (!cur.activeBizId && cur.businesses[0]) cur.activeBizId = cur.businesses[0].id;
    }
    S = cur; ensureDefaults(); persist();
    var skip = r.dropped ? ' (' + r.dropped + ' rekaman rusak dilewati)' : '';
    return { ok: true, n: n, msg: (mode === 'replace' ? 'Data usaha dipulihkan' : (n ? n + ' data usaha ditambahkan' : 'Tidak ada data usaha baru')) + skip };
  }
  function resetAll() {
    var cs = store(); if (cs) { cs.remove(KEY); try { cs.idbPut(KEY, ''); } catch (e) {} }
    S = emptyState(); ensureDefaults(); persist();
  }

  /* ---------- UI ---------- */
  var root = null, tab = 'home', open = false, modalEl = null, tmr = 0;
  var TABS = [['home', 'Beranda', 'M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z'],
    ['tx', 'Transaksi', 'M4 7h13M4 12h16M4 17h10'],
    ['debt', 'Bon & Utang', 'M5 4h14v16l-3-2-2 2-2-2-2 2-2-2-3 2zM8 9h8M8 13h5'],
    ['rep', 'Laporan', 'M5 20V10M12 20V4M19 20v-7'],
    ['biz', 'Usaha', 'M4 9l1-5h14l1 5M5 9v11h14V9M9 20v-6h6v6']];
  function css() {
    if (document.getElementById('cwbiz-css')) return;
    var s = document.createElement('style'); s.id = 'cwbiz-css';
    s.textContent =
      '#cwbiz{position:fixed;inset:0;z-index:1330;display:none;flex-direction:column;background:var(--bg,#0d0d0d);color:var(--text,#f3f3f3);font-family:inherit}' +
      '#cwbiz.on{display:flex}#cwbiz *{box-sizing:border-box}' +
      '#cwbiz .bz-hd{display:flex;align-items:center;gap:10px;padding:calc(12px + env(safe-area-inset-top,0px)) 14px 10px;border-bottom:1px solid var(--line,#2c2c2c)}' +
      '#cwbiz .bz-back{border:1px solid var(--line,#2c2c2c);background:var(--card,#161616);color:var(--text,#f3f3f3);border-radius:99px;padding:8px 12px;font:600 13px inherit;cursor:pointer;white-space:nowrap}' +
      '#cwbiz .bz-ttl{flex:1;min-width:0}#cwbiz .bz-ttl b{display:block;font-size:16px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
      '#cwbiz .bz-ttl small{color:var(--muted,#8e8e8e);font-size:11px}' +
      '#cwbiz .bz-ic{width:38px;height:38px;border-radius:50%;border:1px solid var(--line,#2c2c2c);background:var(--card,#161616);color:var(--text,#f3f3f3);display:grid;place-items:center;cursor:pointer}' +
      '#cwbiz .bz-main{flex:1;overflow-y:auto;padding:14px 14px 24px;-webkit-overflow-scrolling:touch}' +
      '#cwbiz .bz-nav{display:flex;border-top:1px solid var(--line,#2c2c2c);background:var(--card,#161616);padding:6px 4px calc(6px + env(safe-area-inset-bottom,0px))}' +
      '#cwbiz .bz-nav button{flex:1;border:0;background:none;color:var(--muted,#8e8e8e);display:flex;flex-direction:column;align-items:center;gap:3px;font:600 10.5px inherit;padding:6px 2px;cursor:pointer}' +
      '#cwbiz .bz-nav button.on{color:var(--lime,#c6f432)}' +
      '#cwbiz .bz-card{background:var(--card,#161616);border:1px solid var(--line,#2c2c2c);border-radius:16px;padding:14px;margin-bottom:12px}' +
      '#cwbiz .bz-hero{background:linear-gradient(160deg,#1c2410,#161616);border-color:#33401a}' +
      '#cwbiz .bz-k{color:var(--muted,#8e8e8e);font-size:12px}#cwbiz .bz-v{font-size:26px;font-weight:800;margin-top:4px;letter-spacing:-.5px}' +
      '#cwbiz .bz-g{display:grid;grid-template-columns:1fr 1fr;gap:10px}#cwbiz .bz-g .bz-card{margin:0}#cwbiz .bz-g .bz-v{font-size:17px}' +
      '#cwbiz .bz-note{color:var(--muted,#8e8e8e);font-size:12.5px;line-height:1.5}' +
      '#cwbiz .bz-empty{text-align:center;padding:36px 16px;color:var(--muted,#8e8e8e);font-size:13.5px;line-height:1.55}#cwbiz .bz-empty b{display:block;color:var(--text,#f3f3f3);font-size:15px;margin-bottom:6px}' +
      '#cwbiz label{display:block;font-size:12px;color:var(--muted,#8e8e8e);margin:12px 0 5px}' +
      '#cwbiz input[type=text],#cwbiz input[type=number],#cwbiz select{width:100%;padding:11px 12px;border-radius:12px;border:1px solid var(--line,#2c2c2c);background:var(--card2,#1e1e1e);color:var(--text,#f3f3f3);font:500 15px inherit}' +
      '#cwbiz .bz-row{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 0}' +
      '#cwbiz .bz-btn{border:0;border-radius:12px;padding:12px 14px;font:700 14px inherit;cursor:pointer;background:var(--lime,#c6f432);color:var(--ink,#10140a);width:100%;margin-top:10px}' +
      '#cwbiz .bz-btn.gh{background:var(--card2,#1e1e1e);color:var(--text,#f3f3f3);border:1px solid var(--line,#2c2c2c)}#cwbiz .bz-btn.dg{background:#3a1717;color:#ff9a9a}' +
      '#cwbiz .bz-pill{display:inline-block;border:1px solid #4a5a22;color:var(--lime,#c6f432);border-radius:99px;padding:2px 9px;font-size:11px;font-weight:700}' +
      '#cwbiz .bz-seg{display:flex;gap:8px}#cwbiz .bz-seg button{flex:1;padding:10px 8px;border-radius:12px;border:1px solid var(--line,#2c2c2c);background:var(--card2,#1e1e1e);color:var(--text,#f3f3f3);font:600 13px inherit;cursor:pointer}#cwbiz .bz-seg button.on{border-color:var(--lime,#c6f432);color:var(--lime,#c6f432)}' +
      '#cwbiz .bz-md{position:absolute;inset:0;background:rgba(0,0,0,.7);display:flex;align-items:flex-end;justify-content:center}' +
      '#cwbiz .bz-md>div{width:100%;max-width:520px;background:var(--card,#161616);border-radius:20px 20px 0 0;padding:18px 16px calc(18px + env(safe-area-inset-bottom,0px))}' +
      '#cwbiz .bz-toast{position:absolute;left:50%;bottom:90px;transform:translateX(-50%);background:#222;color:#fff;border-radius:99px;padding:9px 16px;font-size:13px;max-width:88%}';
    document.head.appendChild(s);
  }
  function rp(n) {
    if (S && S.settings.hideAmounts) return 'Rp •••••';
    var neg = n < 0; n = Math.abs(Math.round(n));
    return (neg ? '-' : '') + 'Rp' + String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  }
  function icon(d, sz) { return '<svg width="' + (sz || 21) + '" height="' + (sz || 21) + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="' + d + '"/></svg>'; }
  var EYE = 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', EYE_OFF = 'M3 3l18 18M10.6 6.1A9.9 9.9 0 0 1 12 6c6 0 10 6 10 6a17 17 0 0 1-3 3.6M6.5 7.4C3.7 9.2 2 12 2 12s4 6 10 6c1.6 0 3-.4 4.3-1M9.9 10a3 3 0 0 0 4.1 4.1';

  function toast(m) {
    if (!root) return;
    var t = document.createElement('div'); t.className = 'bz-toast'; t.textContent = m; root.appendChild(t);
    setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, 2400);
  }
  function modal(html) {
    closeModal();
    modalEl = document.createElement('div'); modalEl.className = 'bz-md';
    modalEl.innerHTML = '<div>' + html + '</div>';
    modalEl.addEventListener('click', function (e) { if (e.target === modalEl) closeModal(); });
    root.appendChild(modalEl);
  }
  function closeModal() { if (modalEl && modalEl.parentNode) modalEl.parentNode.removeChild(modalEl); modalEl = null; }

  function monthRange() { var d = new Date(); var a = d.getFullYear() + '-' + pad(d.getMonth() + 1); return [a + '-01', a + '-31']; }

  function vHome() {
    var b = biz(), mr = monthRange(), c = calc(S, b.id, mr[0], mr[1]), cash = b.calcMode === 'cashflow';
    var h = '<div class="bz-card bz-hero"><div class="bz-k">Sisa Kas Toko</div><div class="bz-v">' + rp(c.sisaKas) + '</div></div>' +
      '<div class="bz-g"><div class="bz-card"><div class="bz-k">Omzet bulan ini</div><div class="bz-v">' + rp(c.omzet) + '</div></div>' +
      '<div class="bz-card"><div class="bz-k">' + (cash ? 'Kulakan' : 'Modal (HPP)') + '</div><div class="bz-v">' + rp(cash ? c.kulakan : c.hpp) + '</div></div>' +
      '<div class="bz-card"><div class="bz-k">Biaya operasional</div><div class="bz-v">' + rp(c.opex) + '</div></div>' +
      '<div class="bz-card"><div class="bz-k">' + (cash ? 'Estimasi Arus Kas' : 'Laba bersih') + '</div><div class="bz-v">' + rp(cash ? c.estArusKas : c.labaBersih) + '</div></div></div>' +
      '<div class="bz-g" style="margin-top:12px"><div class="bz-card"><div class="bz-k">Piutang pelanggan</div><div class="bz-v">' + rp(c.piutang) + '</div></div>' +
      '<div class="bz-card"><div class="bz-k">Utang supplier</div><div class="bz-v">' + rp(c.utang) + '</div></div></div>' +
      '<div class="bz-card" style="margin-top:12px"><span class="bz-pill">Uji coba</span><p class="bz-note" style="margin:8px 0 0">Mode Bisnis sedang dibangun bertahap. Pencatatan penjualan, kulakan, dan biaya hadir di pembaruan berikutnya. Data usaha otomatis ikut file cadangan.</p></div>';
    return h;
  }
  function vEmpty(t, s) { return '<div class="bz-empty"><b>' + esc(t) + '</b>' + esc(s) + '</div>'; }
  function vBiz() {
    var b = biz();
    var wl = S.wallets.filter(function (w) { return w.bizId === b.id && !w.archived; }).map(function (w) { return '<div class="bz-row"><span>' + esc(w.name) + '</span><span class="bz-k">' + esc(w.kind === 'cash' ? 'Tunai' : w.kind === 'bank' ? 'Bank' : 'E-wallet') + '</span></div>'; }).join('');
    return '<div class="bz-card"><b>Profil usaha</b>' +
      '<label>Nama usaha</label><input type="text" id="bz-name" maxlength="40" value="' + esc(b.name) + '">' +
      '<label>Jenis usaha</label><select id="bz-type">' + BIZ_TYPES.map(function (t) { return '<option value="' + t[0] + '"' + (b.type === t[0] ? ' selected' : '') + '>' + esc(t[1]) + '</option>'; }).join('') + '</select>' +
      '<label>Cara hitung laba</label><div class="bz-seg"><button type="button" data-act="mode-margin" class="' + (b.calcMode === 'margin' ? 'on' : '') + '">Margin / HPP</button><button type="button" data-act="mode-cashflow" class="' + (b.calcMode === 'cashflow' ? 'on' : '') + '">Arus kas / Kulakan</button></div>' +
      '<p class="bz-note" style="margin:8px 0 0">Mengganti cara hitung tidak mengubah data, hanya cara laporan menghitung ulang.</p>' +
      '<label>Margin bawaan (%) bila HPP tidak diisi</label><input type="number" id="bz-margin" min="0" max="100" inputmode="numeric" value="' + b.defaultMarginPct + '"></div>' +
      '<div class="bz-card"><b>Dompet usaha</b>' + wl + '</div>' +
      '<div class="bz-card"><div class="bz-row"><span>Sembunyikan angka</span><button type="button" class="bz-ic" data-act="hide" aria-label="Sembunyikan angka">' + icon(S.settings.hideAmounts ? EYE_OFF : EYE) + '</button></div>' +
      '<p class="bz-note" style="margin:0">Data usaha tersimpan terpisah dari data pribadi, dan ikut cadangan JSON dan cadangan terenkripsi.</p>' +
      '<button type="button" class="bz-btn dg" data-act="reset">Hapus semua data usaha</button></div>';
  }
  function paint() {
    if (!root) return;
    root.querySelector('.bz-ttl b').textContent = biz().name;
    root.querySelector('[data-act=hide]').innerHTML = icon(S.settings.hideAmounts ? EYE_OFF : EYE, 19);
    var body = tab === 'home' ? vHome() : tab === 'tx' ? vEmpty('Belum ada transaksi', 'Pencatatan transaksi usaha hadir di pembaruan berikutnya.') :
      tab === 'debt' ? vEmpty('Belum ada bon', 'Piutang pelanggan dan utang supplier hadir di pembaruan berikutnya.') :
      tab === 'rep' ? vEmpty('Laporan belum tersedia', 'Laporan laba-rugi dan ekspor hadir setelah pencatatan transaksi aktif.') : vBiz();
    root.querySelector('.bz-main').innerHTML = body;
    Array.prototype.forEach.call(root.querySelectorAll('.bz-nav button'), function (x) { x.classList.toggle('on', x.getAttribute('data-tab') === tab); });
  }
  function touch(b) { b.updatedAt = nowLocal(); persist(); }
  function onAct(act) {
    var b = biz();
    if (act === 'back') return close();
    if (act === 'hide') { S.settings.hideAmounts = !S.settings.hideAmounts; persist(); return paint(); }
    if (act === 'mode-margin' || act === 'mode-cashflow') { b.calcMode = act === 'mode-margin' ? 'margin' : 'cashflow'; touch(b); return paint(); }
    if (act === 'reset') {
      return modal('<b style="font-size:16px">Hapus semua data usaha?</b><p class="bz-note">Seluruh data Mode Bisnis di HP ini dihapus. Data pribadi tidak disentuh. Tindakan ini tidak bisa dibatalkan, jadi buat cadangan dulu bila perlu.</p>' +
        '<button type="button" class="bz-btn dg" data-act="reset-yes">Ya, hapus data usaha</button><button type="button" class="bz-btn gh" data-act="modal-no">Batal</button>');
    }
    if (act === 'reset-yes') { closeModal(); resetAll(); tab = 'home'; paint(); return toast('Data usaha dihapus'); }
    if (act === 'modal-no') return closeModal();
  }
  function build() {
    css();
    root = document.createElement('div'); root.id = 'cwbiz'; root.setAttribute('role', 'dialog'); root.setAttribute('aria-label', 'Mode Bisnis');
    root.innerHTML = '<div class="bz-hd"><button type="button" class="bz-back" data-act="back">← Pribadi</button><div class="bz-ttl"><b></b><small>Mode Bisnis · uji coba</small></div>' +
      '<button type="button" class="bz-ic" data-act="hide" aria-label="Sembunyikan angka"></button></div><div class="bz-main"></div>' +
      '<div class="bz-nav">' + TABS.map(function (t) { return '<button type="button" data-tab="' + t[0] + '">' + icon(t[2]) + t[1] + '</button>'; }).join('') + '</div>';
    root.addEventListener('click', function (e) {
      var el = e.target; while (el && el !== root && !(el.getAttribute && (el.getAttribute('data-act') || el.getAttribute('data-tab')))) el = el.parentNode;
      if (!el || el === root) return;
      var t = el.getAttribute('data-tab'); if (t) { tab = t; closeModal(); paint(); root.querySelector('.bz-main').scrollTop = 0; return; }
      onAct(el.getAttribute('data-act'));
    });
    root.addEventListener('change', function (e) {
      var b = biz(), id = e.target && e.target.id;
      if (id === 'bz-name') { var v = sStr(e.target.value, 40); if (v) { b.name = v; touch(b); } paint(); }
      else if (id === 'bz-type') { b.type = sEnum(e.target.value, BIZ_TYPES.map(function (x) { return x[0]; }), 'lain'); touch(b); }
      else if (id === 'bz-margin') { var m = sInt(e.target.value, 0, 100); if (m != null) { b.defaultMarginPct = m; touch(b); } else { e.target.value = b.defaultMarginPct; toast('Isi angka 0 sampai 100'); } }
    });
    document.body.appendChild(root);
  }
  function openUi() {
    if (!root) build();
    root.classList.add('on'); open = true; tab = 'home'; paint();
  }
  function close() { closeModal(); if (root) root.classList.remove('on'); open = false; }
  function handleBack() {
    if (!open) return false;
    if (modalEl) { closeModal(); return true; }
    if (tab !== 'home') { tab = 'home'; paint(); return true; }
    close(); return true;
  }

  W.ChaBiz = {
    version: VER,
    open: function (cb) { load(function () { openUi(); if (cb) cb(); }); },
    close: close,
    isOpen: function () { return open; },
    handleBack: handleBack,
    snapshot: snapshot,
    importData: function (raw, mode) { if (!S) S = sanitize(loadSync() || {}).state; return importData(raw, mode); },
    sanitize: sanitize,
    calc: calc,
    _state: function () { return S; },
    _set: function (st) { S = st; persist(); }
  };
})(window);
