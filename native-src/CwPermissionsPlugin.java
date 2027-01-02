package com.tavuni.sisaartos;

import android.Manifest;
import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import androidx.core.app.ActivityCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

/**
 * Izin runtime Sisa Artos: mikrofon, kamera, foto, notifikasi + buka Setelan aplikasi.
 * Nama yang dipakai dari JS: "mic", "camera", "photos", "notif".
 * Status: "granted" | "prompt" (belum pernah diminta / masih boleh diminta) | "denied" (ditolak, perlu Setelan).
 */
@CapacitorPlugin(
    name = "CwPermissions",
    permissions = {
        @Permission(alias = "mic", strings = { Manifest.permission.RECORD_AUDIO }),
        @Permission(alias = "camera", strings = { Manifest.permission.CAMERA }),
        @Permission(alias = "notif", strings = { "android.permission.POST_NOTIFICATIONS" }),
        @Permission(alias = "photos34", strings = { "android.permission.READ_MEDIA_IMAGES", "android.permission.READ_MEDIA_VISUAL_USER_SELECTED" }),
        @Permission(alias = "photos33", strings = { "android.permission.READ_MEDIA_IMAGES" }),
        @Permission(alias = "photosOld", strings = { Manifest.permission.READ_EXTERNAL_STORAGE })
    }
)
public class CwPermissionsPlugin extends Plugin {
    private static final String PREFS = "cw_permissions";

    private boolean has(String perm) {
        return ContextCompat.checkSelfPermission(getContext(), perm) == PackageManager.PERMISSION_GRANTED;
    }

    private String[] permsFor(String name) {
        switch (name) {
            case "mic": return new String[] { Manifest.permission.RECORD_AUDIO };
            case "camera": return new String[] { Manifest.permission.CAMERA };
            case "notif": return Build.VERSION.SDK_INT >= 33 ? new String[] { "android.permission.POST_NOTIFICATIONS" } : new String[0];
            case "photos":
                if (Build.VERSION.SDK_INT >= 34) return new String[] { "android.permission.READ_MEDIA_IMAGES", "android.permission.READ_MEDIA_VISUAL_USER_SELECTED" };
                if (Build.VERSION.SDK_INT >= 33) return new String[] { "android.permission.READ_MEDIA_IMAGES" };
                return new String[] { Manifest.permission.READ_EXTERNAL_STORAGE };
            default: return null;
        }
    }

    private String aliasFor(String name) {
        switch (name) {
            case "mic": return "mic";
            case "camera": return "camera";
            case "notif": return "notif";
            case "photos":
                if (Build.VERSION.SDK_INT >= 34) return "photos34";
                if (Build.VERSION.SDK_INT >= 33) return "photos33";
                return "photosOld";
            default: return null;
        }
    }

    private boolean granted(String name) {
        if (name.equals("notif")) {
            return NotificationManagerCompat.from(getContext()).areNotificationsEnabled();
        }
        String[] perms = permsFor(name);
        if (perms == null) return false;
        if (perms.length == 0) return true;
        if (name.equals("photos") && Build.VERSION.SDK_INT >= 34) {
            // Android 14+: akses foto terpilih (VISUAL_USER_SELECTED) sudah cukup untuk memilih foto.
            return has("android.permission.READ_MEDIA_IMAGES") || has("android.permission.READ_MEDIA_VISUAL_USER_SELECTED");
        }
        for (String p : perms) if (!has(p)) return false;
        return true;
    }

    private SharedPreferences prefs() {
        return getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private JSObject stateOf(String name) {
        JSObject o = new JSObject();
        String state;
        boolean canAsk;
        if (granted(name)) {
            state = "granted";
            canAsk = false;
        } else {
            boolean asked = prefs().getBoolean("asked_" + name, false);
            boolean rationale = false;
            Activity act = getActivity();
            String[] perms = permsFor(name);
            if (act != null && perms != null) {
                for (String p : perms) {
                    if (ActivityCompat.shouldShowRequestPermissionRationale(act, p)) rationale = true;
                }
            }
            // Sudah pernah diminta dan Android tidak mau menampilkan dialog lagi => hanya bisa lewat Setelan.
            state = (asked && !rationale) ? "denied" : "prompt";
            canAsk = !asked || rationale;
        }
        o.put("state", state);
        o.put("canAsk", canAsk);
        return o;
    }

    @PluginMethod
    public void check(PluginCall call) {
        JSObject res = new JSObject();
        for (String n : new String[] { "mic", "camera", "photos", "notif" }) res.put(n, stateOf(n));
        res.put("sdk", Build.VERSION.SDK_INT);
        call.resolve(res);
    }

    @PluginMethod
    public void request(PluginCall call) {
        String name = call.getString("name");
        String alias = name == null ? null : aliasFor(name);
        if (alias == null) { call.reject("Nama izin tidak dikenal: " + name); return; }
        if (granted(name)) { call.resolve(stateOf(name)); return; }
        String[] perms = permsFor(name);
        if (perms == null || perms.length == 0) { call.resolve(stateOf(name)); return; }
        prefs().edit().putBoolean("asked_" + name, true).apply();
        try {
            requestPermissionForAlias(alias, call, "requestCb");
        } catch (Exception e) {
            call.resolve(stateOf(name));
        }
    }

    @PermissionCallback
    private void requestCb(PluginCall call) {
        String name = call.getString("name");
        call.resolve(stateOf(name == null ? "" : name));
    }

    @PluginMethod
    public void openSettings(PluginCall call) {
        try {
            Intent i = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
            i.setData(Uri.fromParts("package", getContext().getPackageName(), null));
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(i);
            call.resolve();
        } catch (Exception e) {
            call.reject("Tidak bisa membuka Setelan aplikasi: " + e.getMessage());
        }
    }
}
