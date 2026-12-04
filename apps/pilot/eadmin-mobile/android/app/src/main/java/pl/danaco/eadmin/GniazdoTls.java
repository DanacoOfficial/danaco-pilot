// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
package pl.danaco.eadmin;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.Response;
import okhttp3.WebSocket;
import okhttp3.WebSocketListener;
import okio.ByteString;

/**
 * Wtyczka Capacitor „GniazdoTls" (Fala E/z5) — natywne gniazdo WebSocket po TLS
 * z pełnym mTLS: certyfikat klienta (PKCS#12) + zaufanie wyłącznie do lokalnego
 * CA Danaco. Powód: przeglądarkowy WebSocket w WebView nie gwarantuje
 * przedstawienia certyfikatu klienta, a rdzeń (wss://10.66.0.1:8790) go wymaga.
 *
 * Zdarzenia do strony TS (filtrowane po `id` gniazda):
 *   'otwarte'   { id }
 *   'wiadomosc' { id, dane }
 *   'zamkniete' { id, kod, powod }
 *   'blad'      { id, komunikat }
 */
@CapacitorPlugin(name = "GniazdoTls")
public class GniazdoTls extends Plugin {

    private final Map<String, WebSocket> gniazda = new ConcurrentHashMap<>();
    private OkHttpClient klient;

    /** Klient OkHttp z wpiętym materiałem mTLS (tworzony leniwie, jeden na wtyczkę). */
    private synchronized OkHttpClient klientTls() throws Exception {
        if (klient == null) {
            MagazynMTLS magazyn = MagazynMTLS.pobierz(getContext());
            // Uwaga: celowo BEZ pingInterval — rdzeń ma własny, minimalny kodek WS,
            // a aplikacja utrzymuje keepalive aplikacyjny ({"typ":"ping"}).
            klient = new OkHttpClient.Builder()
                .sslSocketFactory(
                    magazyn.kontekstTls().getSocketFactory(),
                    magazyn.zarzadcaZaufania())
                .build();
        }
        return klient;
    }

    @PluginMethod
    public void polacz(PluginCall wywolanie) {
        String id = wywolanie.getString("id");
        String adres = wywolanie.getString("adres");
        if (id == null || adres == null) {
            wywolanie.reject("Wymagane pola: id, adres.");
            return;
        }
        // OkHttp przyjmuje adresy http(s):// — schemat WS negocjowany nagłówkami.
        String url = adres
            .replaceFirst("^wss://", "https://")
            .replaceFirst("^ws://", "http://");
        try {
            Request zadanie = new Request.Builder().url(url).build();
            WebSocket gniazdo = klientTls().newWebSocket(zadanie, new Nasluch(id));
            gniazda.put(id, gniazdo);
            wywolanie.resolve();
        } catch (Exception e) {
            wywolanie.reject("Nie udało się nawiązać połączenia TLS: " + e.getMessage());
        }
    }

    @PluginMethod
    public void wyslij(PluginCall wywolanie) {
        String id = wywolanie.getString("id");
        String dane = wywolanie.getString("dane");
        WebSocket gniazdo = (id != null) ? gniazda.get(id) : null;
        if (gniazdo == null) {
            wywolanie.reject("Nieznane gniazdo: " + id);
            return;
        }
        if (dane == null) dane = "";
        if (gniazdo.send(dane)) {
            wywolanie.resolve();
        } else {
            wywolanie.reject("Gniazdo zamknięte — nie wysłano.");
        }
    }

    @PluginMethod
    public void zamknij(PluginCall wywolanie) {
        String id = wywolanie.getString("id");
        Integer kod = wywolanie.getInt("kod");
        String powod = wywolanie.getString("powod");
        WebSocket gniazdo = (id != null) ? gniazda.remove(id) : null;
        if (gniazdo != null) {
            try {
                gniazdo.close(kod != null ? kod : 1000, powod);
            } catch (Exception e) {
                gniazdo.cancel();
            }
        }
        wywolanie.resolve();
    }

    private JSObject zdarzenie(String id) {
        JSObject dane = new JSObject();
        dane.put("id", id);
        return dane;
    }

    /** Nasłuch OkHttp jednego gniazda — tłumaczy zdarzenia na notifyListeners. */
    private final class Nasluch extends WebSocketListener {
        private final String id;

        Nasluch(String id) { this.id = id; }

        @Override
        public void onOpen(WebSocket gniazdo, Response odpowiedz) {
            notifyListeners("otwarte", zdarzenie(id));
        }

        @Override
        public void onMessage(WebSocket gniazdo, String tekst) {
            JSObject dane = zdarzenie(id);
            dane.put("dane", tekst);
            notifyListeners("wiadomosc", dane);
        }

        @Override
        public void onMessage(WebSocket gniazdo, ByteString bajty) {
            // Rdzeń nadaje tekstowy JSON; ramkę binarną tłumaczymy jako UTF-8.
            JSObject dane = zdarzenie(id);
            dane.put("dane", bajty.utf8());
            notifyListeners("wiadomosc", dane);
        }

        @Override
        public void onClosing(WebSocket gniazdo, int kod, String powod) {
            // Odpowiedz zamknięciem po swojej stronie (grzeczne zamknięcie WS).
            try { gniazdo.close(kod, powod); } catch (Exception ignorowany) { }
        }

        @Override
        public void onClosed(WebSocket gniazdo, int kod, String powod) {
            gniazda.remove(id);
            JSObject dane = zdarzenie(id);
            dane.put("kod", kod);
            dane.put("powod", powod);
            notifyListeners("zamkniete", dane);
        }

        @Override
        public void onFailure(WebSocket gniazdo, Throwable blad, Response odpowiedz) {
            gniazda.remove(id);
            JSObject szczegolyBledu = zdarzenie(id);
            szczegolyBledu.put("komunikat", String.valueOf(blad));
            notifyListeners("blad", szczegolyBledu);
            JSObject zamkniecie = zdarzenie(id);
            zamkniecie.put("kod", 1006);
            zamkniecie.put("powod", "awaria połączenia");
            notifyListeners("zamkniete", zamkniecie);
        }
    }
}
