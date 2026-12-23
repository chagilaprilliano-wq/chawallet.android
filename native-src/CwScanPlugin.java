package com.chagil.chawallet;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.util.Base64;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.text.TextRecognition;
import com.google.mlkit.vision.text.TextRecognizer;
import com.google.mlkit.vision.text.latin.TextRecognizerOptions;

import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * OCR struk native (ML Kit Text Recognition, model Latin ikut di dalam APK, 100% offline).
 * JS: Capacitor.Plugins.CwScan.recognize({ b64: "<JPEG base64 tanpa prefix data:>" }) -> { text }
 *     Capacitor.Plugins.CwScan.warmup() -> {}  (membuat recognizer lebih awal)
 * Gambar tidak pernah keluar dari HP.
 */
@CapacitorPlugin(name = "CwScan")
public class CwScanPlugin extends Plugin {
    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private volatile TextRecognizer rec;

    private TextRecognizer client() {
        TextRecognizer r = rec;
        if (r == null) {
            synchronized (this) {
                if (rec == null) rec = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS);
                r = rec;
            }
        }
        return r;
    }

    @PluginMethod
    public void warmup(final PluginCall call) {
        io.execute(new Runnable() {
            @Override public void run() {
                try { client(); } catch (Throwable ignored) { }
                call.resolve();
            }
        });
    }

    @PluginMethod
    public void recognize(final PluginCall call) {
        final String b64 = call.getString("b64");
        if (b64 == null || b64.isEmpty()) { call.reject("gambar kosong"); return; }
        io.execute(new Runnable() {
            @Override public void run() {
                Bitmap bmp = null;
                try {
                    byte[] raw = Base64.decode(b64, Base64.DEFAULT);
                    BitmapFactory.Options o = new BitmapFactory.Options();
                    o.inPreferredConfig = Bitmap.Config.ARGB_8888;
                    bmp = BitmapFactory.decodeByteArray(raw, 0, raw.length, o);
                    if (bmp == null) { call.reject("gambar tidak bisa dibaca"); return; }
                    final Bitmap keep = bmp;
                    client().process(InputImage.fromBitmap(keep, 0))
                        .addOnSuccessListener(new com.google.android.gms.tasks.OnSuccessListener<com.google.mlkit.vision.text.Text>() {
                            @Override public void onSuccess(com.google.mlkit.vision.text.Text t) {
                                JSObject res = new JSObject();
                                res.put("text", t.getText());
                                keep.recycle();
                                call.resolve(res);
                            }
                        })
                        .addOnFailureListener(new com.google.android.gms.tasks.OnFailureListener() {
                            @Override public void onFailure(Exception e) {
                                keep.recycle();
                                call.reject(e.getMessage() == null ? "ocr gagal" : e.getMessage());
                            }
                        });
                } catch (Throwable e) {
                    if (bmp != null) bmp.recycle();
                    call.reject(e.getMessage() == null ? "ocr gagal" : e.getMessage());
                }
            }
        });
    }
}
