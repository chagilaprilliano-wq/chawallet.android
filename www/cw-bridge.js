/* Sisa Artos: daftarkan plugin native Capacitor tanpa bundler.
   Masalah: native-bridge.js bawaan Capacitor hanya memasang window.Capacitor.PluginHeaders (daftar plugin native),
   TIDAK mengisi window.Capacitor.Plugins. Isinya baru ada jika runtime @capacitor/core dimuat lewat bundler.
   Aplikasi ini HTML polos, jadi Capacitor.Plugins.LocalNotifications dst. selalu undefined dan semua fitur native
   (notifikasi, suara, tombol back, haptics, share) mengira sedang jalan di browser.
   File ini membuat proxy untuk setiap plugin di PluginHeaders. Di browser biasa (tanpa window.Capacitor) tidak berbuat apa-apa.
   Harus dimuat SEBELUM script lain di <head>. */
(function () {
  'use strict';
  var W = window;
  var done = false;

  function fnOk(f) { return typeof f === 'function'; }

  function register() {
    var cap = W.Capacitor;
    if (!cap || !fnOk(cap.isNativePlatform)) return false;
    var native = false;
    try { native = !!cap.isNativePlatform(); } catch (e) {}
    if (!native) return true;                     // web: biarkan apa adanya
    var headers = cap.PluginHeaders;
    if (!headers || !headers.length) return false; // header belum terpasang, coba lagi nanti
    if (!fnOk(cap.nativePromise) || !fnOk(cap.nativeCallback)) return false;

    var Plugins = cap.Plugins = cap.Plugins || {};

    headers.forEach(function (h) {
      var name = h && h.name;
      if (!name || Plugins[name]) return;
      // Bila runtime core ikut termuat, pakai pendaftaran resminya.
      if (fnOk(cap.registerPlugin)) {
        try { cap.registerPlugin(name); if (Plugins[name]) return; } catch (e) {}
      }
      var rtype = {};
      (h.methods || []).forEach(function (m) { rtype[m.name] = m.rtype; });
      var proxy = {};

      (h.methods || []).forEach(function (m) {
        var mn = m.name;
        if (mn === 'addListener' || mn === 'removeListener') return;
        if (m.rtype === 'promise') {
          proxy[mn] = function (opts) { return cap.nativePromise(name, mn, opts); };
        } else {
          proxy[mn] = function (opts, cb) { return cap.nativeCallback(name, mn, opts, cb); };
        }
      });

      function removeNative(eventName, callbackId) {
        try {
          var r = rtype.removeListener === 'promise'
            ? cap.nativePromise(name, 'removeListener', { eventName: eventName, callbackId: callbackId })
            : cap.nativeCallback(name, 'removeListener', { eventName: eventName, callbackId: callbackId }, function () {});
          if (r && fnOk(r.catch)) r.catch(function () {});
        } catch (e) {}
      }
      /* Sama seperti Capacitor: addListener(eventName, cb) mengembalikan Promise<{remove}> */
      proxy.addListener = function (eventName, cb) {
        var id;
        try { id = cap.nativeCallback(name, 'addListener', { eventName: eventName }, cb); }
        catch (e) { return Promise.reject(e); }
        var p = Promise.resolve(id).then(function (callbackId) {
          return { remove: function () { removeNative(eventName, callbackId); return Promise.resolve(); } };
        });
        p.remove = function () { return Promise.resolve(id).then(function (cid) { removeNative(eventName, cid); }); };
        return p;
      };
      proxy.removeListener = function (opts) { removeNative(opts && opts.eventName, opts && opts.callbackId); return Promise.resolve(); };
      if (!proxy.removeAllListeners) {
        proxy.removeAllListeners = function () { return Promise.resolve(); };
      }
      Plugins[name] = proxy;
    });

    // isPluginAvailable bawaan bridge memakai hasOwnProperty(cap.Plugins) dan akan error bila Plugins kosong.
    var origAvail = cap.isPluginAvailable;
    cap.isPluginAvailable = function (n) {
      try { if (Object.prototype.hasOwnProperty.call(Plugins, n)) return true; } catch (e) {}
      try { return fnOk(origAvail) ? !!origAvail(n) : false; } catch (e) { return false; }
    };
    W.CW_PLUGINS = Object.keys(Plugins);          // untuk diagnosa: lihat di Pengaturan / remote debug
    return true;
  }

  /* Izin runtime lewat plugin lokal CwPermissions (native-src/CwPermissionsPlugin.java).
     name: 'mic' | 'camera' | 'photos' | 'notif'.  Status: {state:'granted'|'prompt'|'denied', canAsk:boolean}.
     Di browser/tanpa plugin: ready=false dan semua pemanggilan aman (check() resolve null). */
  function P() { try { return W.Capacitor && W.Capacitor.Plugins && W.Capacitor.Plugins.CwPermissions || null; } catch (e) { return null; } }
  W.CW_PERM = {
    get ready() { return !!P(); },
    check: function () { var p = P(); return p ? p.check().catch(function () { return null; }) : Promise.resolve(null); },
    request: function (name) { var p = P(); return p ? p.request({ name: name }).catch(function () { return null; }) : Promise.resolve(null); },
    openSettings: function () { var p = P(); return p ? p.openSettings().then(function () { return true; }, function () { return false; }) : Promise.resolve(false); }
  };

  function attempt() {
    if (done) return;
    try { done = register(); } catch (e) { done = false; }
  }

  attempt();
  if (!done) {
    document.addEventListener('DOMContentLoaded', attempt);
    setTimeout(attempt, 50);
    setTimeout(attempt, 300);
  }
})();
