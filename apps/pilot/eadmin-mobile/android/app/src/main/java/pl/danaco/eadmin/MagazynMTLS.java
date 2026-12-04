// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
package pl.danaco.eadmin;

import android.content.Context;

import java.io.InputStream;
import java.security.KeyStore;
import java.security.PrivateKey;
import java.security.cert.CertificateFactory;
import java.security.cert.X509Certificate;
import java.util.Enumeration;

import javax.net.ssl.KeyManagerFactory;
import javax.net.ssl.SSLContext;
import javax.net.ssl.TrustManager;
import javax.net.ssl.TrustManagerFactory;
import javax.net.ssl.X509TrustManager;

/**
 * Magazyn materiału mTLS aplikacji mobilnej (Fala E/z5).
 *
 * Ładuje jednorazowo:
 *  - certyfikat i klucz klienta z PKCS#12 (res/raw/klient_mobilna.p12,
 *    hasło w BuildConfig.MTLS_HASLO — wstrzykiwane z pliku android/mtls.properties
 *    trzymanego poza repozytorium),
 *  - lokalne CA Danaco (res/raw/danaco_ca.pem) jako JEDYNĄ kotwicę zaufania
 *    dla połączeń z rdzeniem.
 *
 * Uwaga bezpieczeństwa: PKCS#12 i hasło są wewnątrz APK — plik APK traktujemy
 * jako materiał wewnętrzny Danaco (dystrybucja wyłącznie kanałem własnym).
 */
final class MagazynMTLS {

    private static MagazynMTLS instancja;

    private final PrivateKey kluczPrywatny;
    private final X509Certificate[] lancuch;
    private final SSLContext kontekstTls;
    private final X509TrustManager zarzadcaZaufania;

    /** Zwraca współdzieloną instancję (leniwa inicjalizacja, wątkowo bezpieczna). */
    static synchronized MagazynMTLS pobierz(Context kontekst) throws Exception {
        if (instancja == null) {
            instancja = new MagazynMTLS(kontekst.getApplicationContext());
        }
        return instancja;
    }

    private MagazynMTLS(Context kontekst) throws Exception {
        char[] haslo = BuildConfig.MTLS_HASLO.toCharArray();

        // 1) Klucz + certyfikat klienta z PKCS#12.
        KeyStore magazynKlienta = KeyStore.getInstance("PKCS12");
        try (InputStream we = kontekst.getResources().openRawResource(R.raw.klient_mobilna)) {
            magazynKlienta.load(we, haslo);
        }
        String alias = null;
        for (Enumeration<String> e = magazynKlienta.aliases(); e.hasMoreElements(); ) {
            String a = e.nextElement();
            if (magazynKlienta.isKeyEntry(a)) { alias = a; break; }
        }
        if (alias == null) {
            throw new IllegalStateException("PKCS#12 nie zawiera wpisu z kluczem prywatnym.");
        }
        kluczPrywatny = (PrivateKey) magazynKlienta.getKey(alias, haslo);
        java.security.cert.Certificate[] surowy = magazynKlienta.getCertificateChain(alias);
        lancuch = new X509Certificate[surowy.length];
        for (int i = 0; i < surowy.length; i++) {
            lancuch[i] = (X509Certificate) surowy[i];
        }

        // 2) Zaufanie: wyłącznie lokalne CA Danaco („Danaco eAdmin CA (WG)").
        CertificateFactory fabryka = CertificateFactory.getInstance("X.509");
        KeyStore zaufane = KeyStore.getInstance(KeyStore.getDefaultType());
        zaufane.load(null, null);
        try (InputStream we = kontekst.getResources().openRawResource(R.raw.danaco_ca)) {
            zaufane.setCertificateEntry("danaco-ca", fabryka.generateCertificate(we));
        }
        TrustManagerFactory tmf =
            TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm());
        tmf.init(zaufane);
        X509TrustManager znaleziony = null;
        for (TrustManager t : tmf.getTrustManagers()) {
            if (t instanceof X509TrustManager) { znaleziony = (X509TrustManager) t; break; }
        }
        if (znaleziony == null) {
            throw new IllegalStateException("Brak X509TrustManager dla lokalnego CA.");
        }
        zarzadcaZaufania = znaleziony;

        // 3) Kontekst TLS: cert klienta + zaufanie do lokalnego CA.
        KeyManagerFactory kmf =
            KeyManagerFactory.getInstance(KeyManagerFactory.getDefaultAlgorithm());
        kmf.init(magazynKlienta, haslo);
        kontekstTls = SSLContext.getInstance("TLS");
        kontekstTls.init(kmf.getKeyManagers(), new TrustManager[]{ zarzadcaZaufania }, null);
    }

    PrivateKey kluczPrywatny() { return kluczPrywatny; }

    X509Certificate[] lancuchCertyfikatow() { return lancuch.clone(); }

    SSLContext kontekstTls() { return kontekstTls; }

    X509TrustManager zarzadcaZaufania() { return zarzadcaZaufania; }
}
