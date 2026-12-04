<!-- Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved. -->
<!-- Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl -->
<!-- https://github.com/DanacoOfficial | support@danaco-group.pl -->
# Budowa APK i wgranie na telefon — Danaco e-Administrator (mobilny)

Instrukcja dla **stacji z Android SDK**. To środowisko szkieletu **nie** ma SDK
ani GUI, więc APK budujesz na osobnej maszynie (Linux/macOS/Windows). Kod web jest
już gotowy i zwalidowany — tu opisujemy tylko warstwę natywną.

---

## 1. Wymagania na stacji budującej

- **Node 22** (jak w projekcie).
- **JDK 17** (wymagane przez Android Gradle Plugin dla Capacitora 6).
- **Android SDK** — najprościej:
  - **Android Studio** (zawiera SDK, `platform-tools`, emulator, kreator kluczy), lub
  - **cmdline-tools** + `sdkmanager` (bez GUI), pakiety:
    `platform-tools`, `platforms;android-34`, `build-tools;34.0.0`.
- Zmienne środowiskowe: `ANDROID_HOME` (albo `ANDROID_SDK_ROOT`) wskazujące na SDK,
  `JAVA_HOME` na JDK 17; `platform-tools` w `PATH` (dla `adb`).

Sprawdzenie: `adb --version`, `java -version` (17), `echo $ANDROID_HOME`.

---

## 2. Przygotowanie projektu

Skopiuj cały katalog `eadmin-mobile/` na stację (bez `node_modules/`, `www/`,
`android/` — regeneruje je build) i wykonaj:

```bash
cd eadmin-mobile
npm install                  # zależności Capacitor + TypeScript
npm run build:web            # buduje web do www/  (webDir Capacitora)
npx cap add android          # tworzy natywny projekt android/  (jednorazowo)
npx cap sync android         # wgrywa web + wtyczki natywne do android/
```

Po każdej zmianie kodu web: `npm run build:web && npx cap sync android`.

---

## 3. Cleartext dla `ws://` (WireGuard) — WAŻNE

Android domyślnie **blokuje ruch nieszyfrowany** (cleartext), a rdzeń wystawia
`ws://10.66.0.1:8790`. W `capacitor.config.json` mamy już `server.cleartext: true`
i `android.allowMixedContent: true`, ale dla pewności dodaj jawną konfigurację
bezpieczeństwa sieci ograniczoną do adresu WireGuard.

1. Utwórz plik **`android/app/src/main/res/xml/network_security_config.xml`**:

```xml
<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
    <!-- Cleartext (ws://) dozwolony wyłącznie dla rdzenia w tunelu WireGuard -->
    <domain-config cleartextTrafficPermitted="true">
        <domain includeSubdomains="false">10.66.0.1</domain>
    </domain-config>
    <base-config cleartextTrafficPermitted="false"/>
</network-security-config>
```

2. W `android/app/src/main/AndroidManifest.xml`, w znaczniku `<application …>`,
   dodaj atrybut (jeśli go nie ma):

```
android:networkSecurityConfig="@xml/network_security_config"
```

Dzięki temu cleartext działa **tylko** do `10.66.0.1` (rdzeń w VPN), a reszta
ruchu pozostaje wymagająco szyfrowana. Gdy wystawisz rdzeń przez `wss://`, ten
krok jest zbędny.

---

## 4. Uprawnienia (mikrofon, powiadomienia)

`cap sync` dołącza wtyczki, ale zweryfikuj w `AndroidManifest.xml`:

- **Mikrofon (rozpoznawanie mowy):** `<uses-permission android:name="android.permission.RECORD_AUDIO"/>`
  (wtyczka `@capacitor-community/speech-recognition` dodaje je sama; potwierdź).
- **Powiadomienia (Android 13+):** `<uses-permission android:name="android.permission.POST_NOTIFICATIONS"/>`
  (dodaje `@capacitor/local-notifications`).

O uprawnienia aplikacja prosi w czasie działania (kod w `glos.ts` /
`powiadomienia.ts`).

### Ikona powiadomień (opcjonalnie)

`capacitor.config.json` odwołuje się do `ic_stat_danaco`. Dodaj monochromatyczną
ikonę statusu jako `android/app/src/main/res/drawable/ic_stat_danaco.png`
(biała sylwetka na przezroczystym tle). Brak pliku = użyta zostanie ikona domyślna.

---

## 5. Budowa APK

### Wariant A — debug (najszybszy, do testów na własnym telefonie)

```bash
cd android
./gradlew assembleDebug
# wynik: android/app/build/outputs/apk/debug/app-debug.apk
```

### Wariant B — release podpisany (dystrybucja bez sklepu)

1. Wygeneruj klucz (jednorazowo):

```bash
keytool -genkey -v -keystore danaco-eadmin.keystore \
  -alias danaco -keyalg RSA -keysize 2048 -validity 10000
```

2. `android/keystore.properties` (nie commituj):

```
storeFile=../../danaco-eadmin.keystore
storePassword=****
keyAlias=danaco
keyPassword=****
```

3. W `android/app/build.gradle` wczytaj `keystore.properties` i podłącz
   `signingConfigs.release` do `buildTypes.release` (standardowy wzorzec
   dokumentacji Capacitora/Androida).

4. Zbuduj:

```bash
cd android
./gradlew assembleRelease
# wynik: android/app/build/outputs/apk/release/app-release.apk
```

APK podpisany możesz rozprowadzać bezpośrednio (rekomendacja z planu: **APK wprost
na urządzenia**, bez Google Play).

---

## 6. Wgranie na telefon bez sklepu

### Przez kabel USB (adb)

1. Na telefonie włącz **Opcje programisty** → **Debugowanie USB**.
2. Podłącz kablem, potwierdź na telefonie zaufanie do komputera.
3. `adb devices` (powinien pokazać urządzenie), następnie:

```bash
adb install -r android/app/build/outputs/apk/release/app-release.apk
```

Albo prościej z Android Studio: `npx cap open android`, wybierz urządzenie,
kliknij **Run**.

### Bez kabla (ręcznie)

1. Skopiuj plik `.apk` na telefon (e-mail, chmura, `adb push`, USB storage).
2. Na telefonie zezwól przeglądarce/menedżerowi plików na „Instalowanie z
   nieznanych źródeł" (Ustawienia → Aplikacje → dostęp specjalny).
3. Otwórz plik APK i zainstaluj.

Aktualizacje: zbuduj nowy APK z podniesionym `versionCode`/`versionName`
w `android/app/build.gradle` i zainstaluj `adb install -r` (nadpisuje z zachowaniem
danych). Rekomendowana dystrybucja aktualizacji: z własnego serwera Danaco.

---

## 7. WireGuard na telefonie (rekomendowany dostęp do rdzenia)

Rdzeń nasłuchuje na `10.66.0.1` (WireGuard). Telefon musi być w tej sieci VPN.

1. Zainstaluj oficjalną aplikację **WireGuard** (Google Play / F-Droid).
2. Na serwerze WireGuard (danaco-system) dodaj **peer** dla telefonu: wygeneruj
   parę kluczy telefonu, przydziel adres z podsieci (np. `10.66.0.20/32`),
   dopisz `PublicKey` telefonu do konfiguracji serwera i przeładuj tunel.
3. Konfiguracja klienta na telefonie (`[Interface]` z kluczem prywatnym telefonu i
   `Address = 10.66.0.20/32`; `[Peer]` z `PublicKey` serwera, `Endpoint` =
   publiczny adres:port serwera, `AllowedIPs = 10.66.0.0/24`,
   `PersistentKeepalive = 25`). Najwygodniej przez **kod QR** wygenerowany na
   serwerze — WireGuard na telefonie importuje tunel skanem.
4. Włącz tunel; sprawdź dostęp: rdzeń powinien być osiągalny pod `10.66.0.1`.
5. W aplikacji (Ustawienia) adres pozostaje domyślny `ws://10.66.0.1:8790`.

> Bezpieczeństwo: `AllowedIPs = 10.66.0.0/24` kieruje do tunelu **tylko** ruch do
> sieci Danaco (split tunnel) — reszta internetu telefonu działa normalnie.
> `ws://` jest bezpieczne, bo cały ruch do rdzenia idzie zaszyfrowanym tunelem.

---

## 8. iOS (opcjonalnie)

Wymaga **macOS + Xcode** oraz konta Apple Developer (99 USD/rok) dla dystrybucji.
Kroki analogiczne: `npm i @capacitor/ios`, `npx cap add ios`, `npx cap sync ios`,
budowa i podpis w Xcode, rozprowadzenie przez TestFlight/Ad Hoc. Poza zakresem
tego szkieletu (skupionego na Androidzie zgodnie z planem).

---

## 9. Szybka checklista

- [ ] `npm install && npm run build:web` — bez błędów
- [ ] `npx cap add android && npx cap sync android`
- [ ] `network_security_config.xml` + wpis w manifeście (cleartext do 10.66.0.1)
- [ ] uprawnienia RECORD_AUDIO / POST_NOTIFICATIONS w manifeście
- [ ] `./gradlew assembleDebug` (lub `assembleRelease` z podpisem)
- [ ] WireGuard na telefonie aktywny, `10.66.0.1` osiągalny
- [ ] `adb install -r …apk` i test: połączenie, czat, głos, powiadomienie

---

## AKTUALIZACJA — Fala E/z5 (2026-07-30): budowa NA danaco-system + mTLS

Instrukcja powyżej opisywała budowę na osobnej stacji. Od 2026-07-30:

- **danaco-system MA pełny toolchain**: JDK 17 (`openjdk-17-jdk-headless`),
  Android SDK w `/opt/android-sdk` (`ANDROID_HOME`; cmdline-tools 12.0,
  platform-tools, platforms;android-34, build-tools;34.0.0, licencje przyjęte).
  Budowa: `cd android && ANDROID_HOME=/opt/android-sdk ./gradlew assembleDebug`
  (release analogicznie). Wynikowe APK: katalog `wydania/`.
- **Rdzeń na 8790 wymaga mTLS** (`wss://`, cert klienta podpisany lokalnym CA;
  token pozostaje drugą warstwą). Domyślny adres aplikacji to teraz
  `wss://10.66.0.1:8790`. Sekcja 3 (cleartext dla `ws://`) pozostaje wyłącznie
  jako zabezpieczenie na wypadek powrotu rdzenia do `ws://`.
- **Warstwa mTLS w aplikacji** (patrz `src/ts/gniazdo.ts`):
  - główna droga: lokalna wtyczka Capacitor **GniazdoTls**
    (`android/app/src/main/java/pl/danaco/eadmin/GniazdoTls.java`, OkHttp) —
    natywne gniazdo WebSocket z certem klienta (PKCS#12) i zaufaniem wyłącznie
    do lokalnego CA Danaco;
  - droga awaryjna: `MainActivity` obsługuje `onReceivedClientCertRequest`
    (WebView może nie wywoływać go dla WebSocketów — nieprzetestowane bez
    urządzenia), a `network_security_config.xml` dodaje CA Danaco jako kotwicę
    zaufania dla `10.66.0.1`.
  - materiał: `android/app/src/main/res/raw/klient_mobilna.p12` (poza repo)
    + `danaco_ca.pem`; hasło PKCS#12 w `android/mtls.properties` (0600, poza
    repo) wstrzykiwane do `BuildConfig.MTLS_HASLO`.
  - **UWAGA**: PKCS#12 i hasło są w APK — APK rozprowadzamy wyłącznie kanałem
    wewnętrznym Danaco (nie publikujemy).
- **Podpis release**: `android/danaco-eadmin.keystore` (alias `danaco`) +
  `android/keystore.properties` (0600, poza repo) — `signingConfigs.release`
  podpięty w `android/app/build.gradle`.
- **WireGuard telefonu**: peer `10.66.0.20/32` dodany na danaco-system
  (utrwalony w `/etc/wireguard/wg0.conf`); gotowa konfiguracja klienta i kod QR:
  `wydania/wireguard-telefon.conf` + `wydania/wireguard-telefon.png` (0600).
- **Token**: wpis `operator-mobil` istnieje w `eadmin-core/konfiguracja/klienci.json`;
  token wpisuje się ręcznie w Ustawieniach aplikacji (NIE jest wbudowany w APK).
