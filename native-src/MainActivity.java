package com.chagil.chawallet;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Plugin lokal harus didaftarkan SEBELUM super.onCreate agar masuk ke PluginHeaders.
        registerPlugin(CwPermissionsPlugin.class);
        registerPlugin(CwScanPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
