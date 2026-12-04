<!-- Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved. -->
<!-- Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl -->
<!-- https://github.com/DanacoOfficial | support@danaco-group.pl -->
# services/pilot/hub/aplikacja — aplikacja webowa Huba

## Cel
Interfejs webowy Huba operatora (hub.danaco-core.pl): źródła `zrodlo/`, szablony `szablony/`, zasoby `assets/`, narzędzia budowy `narzedzia/`, testy `testy/`, konfiguracja Vite. Budowany krokiem `deploy/steps/build` do wydania; usługa `danaco-hub` serwuje wynik z `environments/production/current`.

## Kto korzysta
Usługa `danaco-hub` (wynik budowy w wydaniu), sesje Danaco Agent rozwijające Hub, `deploy/steps/build`.

## Wykaz
| Plik/katalog | Rola | Kto tworzy | Trwały |
|---|---|---|---|
| `README.md` | ten opis (wykaz wygenerowany z pierwszych wierszy plików, pakiet luki-g4 A42, 14.10.2026) | admin | tak |
| `.githooks/` | — (1 plików) | sesje Pilota | tak |
| `.gitignore` | ══════════════════════════════════════════════════════════════════ | sesje Pilota | tak |
| `CLAUDE.md` | Danaco Hub — aplikacja operatora (Danaco LexAI Pro) | sesje Pilota | tak |
| `DanacoHub.redesign.html` | — | sesje Pilota | tak |
| `INSTRUKCJA_OPEROWANIA_DANACO_MOST.md` | Wersja:** 2026-06-10 · pełne pokrycie funkcji HUB względem pluginu `danaco-core-crs`. | sesje Pilota | tak |
| `_canvas_bridge.py` | Most: artefakty silnika z danaco-canvas -> format wyswietlany przez HUB (_claude/<typ>/v{N}_<ts>.<ext>). | sesje Pilota | tak |
| `_eadmin_strumien.py` | Żywa sesja strumieniowa `claude` (T0 krok 1 — IZOLACJA). | sesje Pilota | tak |
| `_logrotate.conf` | Rotacja logów Danaco HUB — uruchamiana z crona danaco (bez sudo). | sesje Pilota | tak |
| `_srodowiska.py` | — | sesje Pilota | tak |
| `_subskrypcje.py` | Przelaczanie subskrypcji Claude per kanal. | sesje Pilota | tak |
| `akta_ekstraktor.py` | — | sesje Pilota | tak |
| `artefakty.py` | — | sesje Pilota | tak |
| `assets/` | — (123 plików) | sesje Pilota | tak |
| `bezpieczenstwo.py` | — | sesje Pilota | tak |
| `biblioteka.py` | — | sesje Pilota | tak |
| `caddy-hardening.snippet` | ════════════════════════════════════════════════════════════════ | sesje Pilota | tak |
| `czat-udostepnienia.js` | czat-udostepnienia.js — „Udostępnij katalog": Operator udostępnia modelowi | sesje Pilota | tak |
| `danaco_logo.ico` | — | sesje Pilota | tak |
| `danaco_logo.png` | — | sesje Pilota | tak |
| `danaco_skaner_agent.py` | DANACO HUB — lokalny mostek skanera (eSCL / AirScan). | sesje Pilota | tak |
| `docx_minimal.py` | — | sesje Pilota | tak |
| `eadmin-biblioteka.js` | eadmin-biblioteka.js — biblioteka skryptów (.sh/.py): zapis, lista, kosz, | sesje Pilota | tak |
| `eadmin-czynnosci.js` | eadmin-czynnosci.js — żywy podgląd czynności modelu w zakładce „Czynności": | sesje Pilota | tak |
| `eadmin-do-kompozytora.js` | eadmin-do-kompozytora.js — przycisk „Do kompozytora" w bibliotece skryptów: | sesje Pilota | tak |
| `eadmin-duo.js` | eadmin-duo.js — PODWÓJNY CZAT: drugi blok rozmowy obok głównego. | sesje Pilota | tak |
| `eadmin-kompozytor.js` | eadmin-kompozytor.js — pasek chipów kompozytora Danaco Pilota. | sesje Pilota | tak |
| `eadmin-konfiguracja.js` | eadmin-konfiguracja.js — edytor konfiguracji Danaco Pilota (menu „+" → | sesje Pilota | tak |
| `eadmin-link.js` | Danaco Pilot Danaco Group — pozycja menu w Danaco Hub. Jedyna | sesje Pilota | tak |
| `eadmin-most.js` | eadmin-most.js — E-2 fundament: wspolne API sesji, transkryptu, zadan | sesje Pilota | tak |
| `eadmin-mowa.js` | eadmin-mowa.js — mikrofon (mowa→tekst) w kompozytorze Danaco Pilot, Web Speech | sesje Pilota | tak |
| `eadmin-pamiec.js` | eadmin-pamiec.js — panel PAMIĘĆ: przegląd, edycja i kasowanie notatek | sesje Pilota | tak |
| `eadmin-panele.js` | eadmin-panele.js — panele nagłówka Danaco Pilota: menu ustawień, dziennik | sesje Pilota | tak |
| `eadmin-pliki.js` | eadmin-pliki.js — E-4: panel "Pliki" (#ea-rail-tresc-pliki). Agregowana | sesje Pilota | tak |
| `eadmin-schowek.js` | eadmin-schowek.js — schowek przypiętych odpowiedzi modelu (localStorage). | sesje Pilota | tak |
| `eadmin-sesje.js` | eadmin-sesje.js — E-2: panel historii sesji serwerowych (#ea-sesje-panel). | sesje Pilota | tak |
| `eadmin-skille.js` | eadmin-skille.js — wgrywanie skilli (ZIP z SKILL.md) do katalogu | sesje Pilota | tak |
| `eadmin-tablice.js` | Danaco Pilot Danaco Group — eadmin-tablice.js (Faza 2, frontend). | sesje Pilota | tak |
| `eadmin-terminal-link.js` | eadmin-terminal-link.js — terminal PTY jako nakladka w oknie Huba (zakladka | sesje Pilota | tak |
| `eadmin-transkrypt-tryb.js` | eadmin-transkrypt-tryb.js — tryby widoku transkryptu (Normal/Thinking/ | sesje Pilota | tak |
| `eadmin-zadania.js` | eadmin-zadania.js — E-3: panel "Zadania w tle" (Background tasks) w | sesje Pilota | tak |
| `eadmin.html` | — | sesje Pilota | tak |
| `eadmin.js` | DANACO PILOT DANACO GROUP — logika osobnego okna (eadmin.html). | sesje Pilota | tak |
| `eslint.config.mjs` | — | sesje Pilota | tak |
| `hub-admin.js` | ══════════════════════════════════════════════════════════════════════ | sesje Pilota | tak |
| `hub-autorefresh.js` | ═════════════════════════════════════════════════════════════ | sesje Pilota | tak |
| `hub-biblioteka.js` | ═════════════════════════════════════════════════════════════ | sesje Pilota | tak |
| `hub-case-sections.js` | ═════════════════════════════════════════════════════════════ | sesje Pilota | tak |
| `hub-casebody.redesign.js` | ════════════════════════════════════════════════════════════════ | sesje Pilota | tak |
| `hub-core.js` | ═════════════════════════════════════════════════════════════ | sesje Pilota | tak |
| `hub-crm.js` | ═════════════════════════════════════════════════════════════ | sesje Pilota | tak |
| `hub-czat-ustawienia.js` | DANACO Hub — hub-czat-ustawienia.js | sesje Pilota | tak |
| `hub-czat.js` | ═════════════════════════════════════════════════════════════ | sesje Pilota | tak |
| `hub-docs.redesign.js` | ═════════════════════════════════════════════════════════════ | sesje Pilota | tak |
| `hub-edytor.js` | ═════════════════════════════════════════════════════════════ | sesje Pilota | tak |
| `hub-konsola.js` | hub-konsola.js — pasek kart nad bocznym panelem czatu (#dcz-panel). | sesje Pilota | tak |
| `hub-lex.js` | ═════════════════════════════════════════════════════════════ | sesje Pilota | tak |
| `hub-lockscreen.js` | ═══════════════════════════════════════════════════════════════ | sesje Pilota | tak |
| `hub-minimal.js` | ═════════════════════════════════════════════════════════════ | sesje Pilota | tak |
| `hub-nav.js` | ═════════════════════════════════════════════════════════════ | sesje Pilota | tak |
| `hub-pozostale.js` | ═══════════════════════════════════════════════════════════════ | sesje Pilota | tak |
| `hub-protokol.js` | ═════════════════════════════════════════════════════════════ | sesje Pilota | tak |
| `hub-pulpit.redesign.js` | ═════════════════════════════════════════════════════════════ | sesje Pilota | tak |
| `hub-silnik.js` | ════════════════════════════════════════════════════════════════════ | sesje Pilota | tak |
| `hub-skaner.js` | ═════════════════════════════════════════════════════════════ | sesje Pilota | tak |
| `hub-sprawa-akcje.js` | ═════════════════════════════════════════════════════════════ | sesje Pilota | tak |
| `hub-terminarz.redesign.js` | ════════════════════════════════════════════════════════════════ | sesje Pilota | tak |
| `hub-topbar.js` | ═════════════════════════════════════════════════════════════ | sesje Pilota | tak |
| `hub-ux.js` | ═════════════════════════════════════════════════════════════ | sesje Pilota | tak |
| `hub-watki.js` | ═════════════════════════════════════════════════════════════ | sesje Pilota | tak |
| `hub-zadania.redesign.js` | ════════════════════════════════════════════════════════════════ | sesje Pilota | tak |
| `hub_czat.py` | — | sesje Pilota | tak |
| `hub_czat_konfig.py` | — | sesje Pilota | tak |
| `hub_czat_rozmowy.py` | Synchronizacja rozmów czatu Huba między urządzeniami (15.09.2026). | sesje Pilota | tak |
| `hub_decyzje.py` | DANACO Hub — Rejestr okien decyzyjnych Senior Partnera (Harvey). | sesje Pilota | tak |
| `hub_eadmin.py` | — | sesje Pilota | tak |
| `hub_terminal.py` | — | sesje Pilota | tak |
| `hub_udostepnienia.py` | — | sesje Pilota | tak |
| `index_sprawy.py` | — | sesje Pilota | tak |
| `integralnosc.py` | — | sesje Pilota | tak |
| `konwerter_lo.py` | — | sesje Pilota | tak |
| `lex.py` | — | sesje Pilota | tak |
| `mcp_dokumenty.py` | Serwer MCP (stdio) „hub-dokumenty” — tekst dokumentów biurowych z akt dla czatu Huba. | sesje Pilota | tak |
| `miejsce_code_cli.py` | Wiersz polecenia Claude z miejsc Code CLI (`danaco-code-cli command pilot/<miejsce>`). | sesje Pilota | tak |
| `most_watcher.py` | — | sesje Pilota | tak |
| `narzedzia/` | Narzędzia kontroli — Danaco Hub (30 plików) | sesje Pilota | tak |
| `package-lock.json` | — | sesje Pilota | tak |
| `package.json` | — | sesje Pilota | tak |
| `pismo_szablon.py` | — | sesje Pilota | tak |
| `poczta.py` | — | sesje Pilota | tak |
| `poczta_app.html` | — | sesje Pilota | tak |
| `poczta_client.css` | ═══════════════════════════════════════════════════════════════ | sesje Pilota | tak |
| `poczta_client.js` | ═══════════════════════════════════════════════════════════════ | sesje Pilota | tak |
| `poczta_pdf.py` | — | sesje Pilota | tak |
| `requirements-ocr.txt` | Danaco HUB — zależności OCR / manipulacja PDF (warstwa serwerowa/chmurowa). | sesje Pilota | tak |
| `serwer_hub.py` | — | sesje Pilota | tak |
| `skaner.py` | — | sesje Pilota | tak |
| `skaner_device.py` | — | sesje Pilota | tak |
| `skaner_escl.py` | DANACO Hub — Skanowanie przez eSCL/AirScan (REST API HP MFP). | sesje Pilota | tak |
| `stylelint.config.mjs` | Reguły stylu Danaco Hub. | sesje Pilota | tak |
| `sync_back.py` | sync_back.py — G1 (krytyczna): synchronizacja wyników silnika → vault.json. | sesje Pilota | tak |
| `szablony/` | — (14 plików) | sesje Pilota | tak |
| `terminal.html` | — | sesje Pilota | tak |
| `terminal.js` | Terminal (PTY) — Danaco Pilot Danaco Group. | sesje Pilota | tak |
| `test_czat_miejsce.py` | Testy wiersza polecenia czatu bocznego z miejsca Code CLI pilot/hub-czat (bez uruchamiania Claude). | sesje Pilota | tak |
| `test_eadmin_miejsce.py` | Testy wiersza polecenia biegu Danaco Pilota z miejsc Code CLI pilot/hub-eadmin i pilot/hub-eadmin-strumien (bez uruchamiania Claude). | sesje Pilota | tak |
| `test_konfig.py` | Testy jednostkowe hub_czat_konfig.py — białe listy nazw, kopie zapasowe, | sesje Pilota | tak |
| `test_miejsce_code_cli.py` | Testy adaptera miejsc Code CLI Hub: sprawdzanie wyniku `danaco-code-cli command` (nakładka), scalanie ustawień, błędy pobrania. | sesje Pilota | tak |
| `test_most_web.py` | Testy jednostkowe mostu czat→silnik — strona web (Agent-WEB). | sesje Pilota | tak |
| `test_naprawy.py` | Testy napraw bezpieczeństwa D2 i D3 rdzenia czatu Harveya (hub_czat). | sesje Pilota | tak |
| `test_rdzen.py` | Testy jednostkowe rdzenia czatu Harveya (hub_czat) — pauza/wznowienie. | sesje Pilota | tak |
| `test_rozmowy.py` | Testy synchronizacji rozmów czatu (hub_czat_rozmowy). | sesje Pilota | tak |
| `test_sesje.py` | Testy jednostkowe sesji autoryzacji (serwer_hub) — trwałość, TTL, sliding. | sesje Pilota | tak |
| `test_slugify.py` | Test jednostkowy sanitizera artefakty.slugify / canonical_type (B3). | sesje Pilota | tak |
| `test_udostepnienia.py` | Testy jednostkowe hub_udostepnienia.py — sanityzacja ścieżek, polityka | sesje Pilota | tak |
| `testy/` | — (20 plików) | sesje Pilota | tak |
| `tsconfig.json` | ════════════════════════════════════════════════════════════════════ | sesje Pilota | tak |
| `vendor/` | — (3 plików) | sesje Pilota | tak |
| `vite.config.js` | ════════════════════════════════════════════════════════════════════ | sesje Pilota | tak |
| `vite.pomocnicze.js` | Wspólne ustawienia obu budów. Wyniki (assets/zbudowane/*.js) wchodzą do | sesje Pilota | tak |
| `vite.wspolne.config.js` | ════════════════════════════════════════════════════════════════════ | sesje Pilota | tak |
| `zrodlo/` | — (28 plików) | sesje Pilota | tak |

## Sprzątanie
Pliki tymczasowe i wyniki uruchomień nie trafiają do repozytorium (`.gitignore`); usuwanie przez `git rm` w commicie.
