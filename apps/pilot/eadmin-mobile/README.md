<!-- Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved. -->
<!-- Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl -->
<!-- https://github.com/DanacoOfficial | support@danaco-group.pl -->
# Danaco e-Administrator — aplikacja MOBILNA (Capacitor)

Pełnoprawna aplikacja mobilna e-Administratora Danaco. **Nie przeglądarka** —
natywna aplikacja (Android, opcjonalnie iOS) zbudowana z jednego kodu web przez
**Capacitor** (wariant **W2** z planu `11_eadmin-mobilny-PLAN.md`).

Aplikacja to **kolejny KLIENT** rdzenia **danaco-eadmin-core** (model M1): łączy
się przez WebSocket do tej samej **trwałej sesji i wspólnej pamięci**, co Danaco
Hub, Mail i Lynx. „Jeden e-Administrator — zawsze przy mnie."

> Status: **SZKIELET gotowy do zbudowania** na stacji z Android SDK. Kod web jest
> zbudowany i zwalidowany; projekt natywny Android dodaje się jedną komendą
> (`npx cap add android`). APK **nie** jest tu budowany (brak SDK/GUI w tym
> środowisku) — patrz `BUDOWA-ANDROID.md`.

---

## Co robi (zakres v1)

- **Pełnoekranowy czat strumieniowy** z e-Administratorem — odpowiedzi pojawiają
  się na żywo (zdarzenia `delta` z rdzenia), ze stopką biegu (czas / tury / koszt).
- **Duży przycisk mikrofonu** — sterowanie głosem (natywne rozpoznawanie mowy na
  telefonie, w przeglądarce fallback Web Speech API). Podgląd rozpoznawanej mowy,
  opcjonalne automatyczne wysłanie po dyktowaniu.
- **Wskaźnik połączenia** w górnym pasku (rozłączony / łączenie / autoryzacja /
  połączony / błąd).
- **Łącznik WS** z automatycznym **reconnectem**, **kolejką offline** (polecenia
  wpisane bez sieci wyślą się po połączeniu) i keepalive.
- **Powiadomienia** o zakończeniu biegu, gdy aplikacja jest w tle (natywne
  `@capacitor/local-notifications`, w przeglądarce fallback Web Notifications).
- **Ekran ustawień**: adres rdzenia, token, katalog roboczy, język głosu,
  przełączniki auto-wysyłki i powiadomień.
- **Motyw ciemny** z tokenów marki Danaco (granat + złoto), spójny z resztą
  systemu (`design-system/tokens.css`).

---

## Architektura kodu

```
eadmin-mobile/
├─ package.json            # nazwa danaco-eadmin-mobile, skrypty, zależności Capacitor
├─ tsconfig.json           # TS → ESM (bez bundlera), rootDir src/ts → outDir www/ts
├─ capacitor.config.json   # appId pl.danaco.eadmin, webDir www, cleartext (ws://)
├─ scripts/
│  ├─ kopiuj-statyczne.mjs # kopiuje HTML/CSS/SVG z src/ do www/ (pomija *.ts)
│  └─ serwer-dev.mjs       # statyczny serwer do podglądu www/ w przeglądarce
├─ src/                    # ŹRÓDŁO aplikacji web
│  ├─ index.html           # struktura ekranów (czat + ustawienia)
│  ├─ style.css            # style aplikacji (na tokenach Danaco)
│  ├─ assets/
│  │  ├─ tokens.css        # kopia tokenów systemu projektowego (motyw ciemny)
│  │  └─ logo-danaco.svg   # godło marki
│  └─ ts/                  # logika (TypeScript, moduły ES)
│     ├─ typy.ts           # typy protokołu WS + deklaracje mostu Capacitor
│     ├─ ustawienia.ts     # odczyt/zapis konfiguracji (localStorage)
│     ├─ polaczenie.ts     # łącznik WS: auth, reconnect, kolejka offline, ping
│     ├─ glos.ts           # sterowanie głosem (natywne / Web Speech)
│     ├─ powiadomienia.ts  # powiadomienia (natywne / Web Notifications)
│     ├─ ui.ts             # widok: strumień rozmowy, wskaźnik, toast
│     └─ main.ts           # punkt wejścia — spina wszystko
└─ www/                    # WYNIK budowania (generowany; webDir Capacitora)
```

**Dlaczego bez bundlera (Vite):** wtyczki natywne są używane przez globalny most
`window.Capacitor.Plugins.*` (wstrzykiwany w środowisku natywnym), a nie przez
importy pakietów w kodzie web. Dzięki temu kod web to czysty TS/HTML/CSS
kompilowany `tsc` do modułów ES — prościej, bez łańcucha bundlowania. Pakiety
`@capacitor/*` są zależnościami po to, by `cap sync` wgrał ich **kod natywny** do
projektu Android.

---

## Protokół (zgodny z danaco-eadmin-core)

Transport: WebSocket, ramki tekstowe JSON. Po połączeniu klient wysyła
`{"typ":"uwierzytelnij","token":"…"}`, następnie `{"typ":"polecenie","tekst":…}`.
Odbiera strumień: `start` → `delta`… → `wynik` (albo `blad`). Pełny opis:
`/danaco-server/danaco-projects/danaco-pilot/environments/production/current/services/pilot/eadmin-core/README.md`. Implementacja klienta: `src/ts/polaczenie.ts`.

---

## Uruchomienie i budowanie

Wymagany **Node 22**.

```bash
npm install            # zależności (Capacitor + TypeScript)

npm run check          # typecheck TypeScript (bez emisji)
npm run build:web      # czyści www/, kopiuje statyki, kompiluje TS → www/

# Podgląd w przeglądarce (wtyczki natywne nieaktywne → fallbacki webowe):
npm run serve          # http://localhost:5178
```

### Dodanie platformy Android i synchronizacja

```bash
npm run build:web            # najpierw zbuduj web
npx cap add android          # tworzy projekt android/ (jednorazowo)
npx cap sync                 # wgrywa web + wtyczki natywne do android/
```

Dalej: budowa APK na stacji z Android SDK — **patrz `BUDOWA-ANDROID.md`**.

Skróty w `package.json`: `android:build` = `build:web` + `cap sync android`.

---

## Dostęp do rdzenia — sieć

Rdzeń nasłuchuje na `127.0.0.1` i `10.66.0.1` (WireGuard) — **nie** na `0.0.0.0`.
Telefon łączy się do `ws://10.66.0.1:8790`.

- **Rekomendacja: WireGuard na telefonie** — najbezpieczniejszy dostęp; telefon
  dostaje adres w sieci `10.66.0.0/24` i widzi rdzeń pod `10.66.0.1`. Konfiguracja
  tunelu opisana w `BUDOWA-ANDROID.md`.
- **Fallback:** dowolny adres konfigurowalny w Ustawieniach (np. `wss://…` przez
  reverse-proxy Caddy z silnym auth, gdy VPN niedostępny).

Uwaga: `ws://` to ruch **nieszyfrowany** — bezpieczny wyłącznie wewnątrz tunelu
WireGuard. Poza VPN używaj `wss://`.

---

## Konfiguracja w aplikacji

Ekran **Ustawienia** (ikona koła zębatego): adres rdzenia, token (z pliku
`konfiguracja/token` rdzenia), katalog roboczy poleceń, język rozpoznawania mowy,
auto-wysyłka po dyktowaniu, powiadomienia. Zapis trwały (localStorage; docelowo
można podmienić na `@capacitor/preferences`).

---

## Ograniczenia szkieletu

- APK nie jest zbudowany (brak Android SDK w tym środowisku).
- Katalog `android/` powstaje dopiero po `npx cap add android` na stacji z SDK.
- Historia rozmowy nie jest utrwalana lokalnie między uruchomieniami (rdzeń trzyma
  sesję; lokalny cache to rozszerzenie v2).
- Do `ws://` przez cleartext na Androidzie potrzebna jest konfiguracja
  bezpieczeństwa sieci — instrukcja w `BUDOWA-ANDROID.md`.
