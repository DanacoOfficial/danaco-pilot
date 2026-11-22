// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
package pl.danaco.eadmin;

import android.os.Bundle;
import android.webkit.ClientCertRequest;
import android.webkit.WebView;

import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebViewClient;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Rejestracja lokalnej wtyczki mTLS PRZED inicjalizacją mostu.
        registerPlugin(GniazdoTls.class);
        super.onCreate(savedInstanceState);

        // Ścieżka (a) — awaryjna: gdyby WebView sam nawiązywał połączenia TLS do
        // rdzenia (np. fetch/XHR albo WebSocket bez wtyczki GniazdoTls), podaj
        // certyfikat klienta z magazynu mTLS. Ograniczenie (bez urządzenia nie do
        // zweryfikowania): Chromium/WebView NIE gwarantuje wywołania tego
        // callbacku dla uzgodnień WebSocket — dlatego GŁÓWNĄ drogą połączenia
        // jest natywne gniazdo TLS (wtyczka GniazdoTls, OkHttp).
        this.bridge.setWebViewClient(new BridgeWebViewClient(this.bridge) {
            @Override
            public void onReceivedClientCertRequest(WebView widok, ClientCertRequest zadanie) {
                try {
                    MagazynMTLS magazyn = MagazynMTLS.pobierz(getApplicationContext());
                    zadanie.proceed(magazyn.kluczPrywatny(), magazyn.lancuchCertyfikatow());
                } catch (Exception e) {
                    zadanie.ignore();
                }
            }
        });
    }
}
