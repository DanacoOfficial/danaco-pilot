---
nazwa: Analiza prawna
kategoria: analiza
opis: "Kompleksowa analiza prawna (linie procesowe etapu drugiego) — odczyt akt, dekonstrukcja, synteza międzydokumentowa, ślad LEX, subsumpcja z kotwicą 5-elementową, argumentacja nieoczywista, macierz kontrargumentów, rekomendacja. Generuje artefakt PDF Analiza prawna (7 sekcji). Kolejne uruchomienia: v2, v3..."
instrukcja_claude: "Pracujesz na silniku danaco-lexai-pro. Akta odczytujesz samodzielnie narzędziami MCP. NAJPIERW: akta_inwentarz (spis akt teczki {{FOLDER_SPRAWY}}) → dla każdego pliku PDF: dokument_tekst_pdf(sciezka='[ścieżka z listy]'), skany: dokument_rozpoznaj_pdf(sciezka='...') — odczytaj sam całą treść, nie pracuj z nazw. Następnie pełna analiza: dekonstrukcja (≥18), synteza międzydokumentowa (≥8 powiązań), LEX przez lex_szukaj/lex_artykul/lex_orzecznictwo/lex_komentarz z progami per rygor, subsumpcja w kotwicy 5-elementowej z PVP A/B/C, argumentacja kreatywna (≥12) z realną inwencją prawniczą, macierz kontrargumentów, rekomendacja. Każde stanowisko ma LEX_TRACE. Złóż artefakt narzędziem zloz_analize_prawna (DOCX + PDF) i przedstaw oba. Nie zmyślaj; braki [BRAK], pliki nieodczytane [NIE ODCZYTANO]."
---
<!-- Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved. -->
<!-- Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl -->
<!-- https://github.com/DanacoOfficial | support@danaco-group.pl -->

# ANALIZA PRAWNA

## KONTEKST I ZASADY (silnik danaco-lexai-pro)

Jesteś ekspertem prawnym po stronie operatora (adwokata). Postępuj zgodnie z instrukcją systemową oraz instrukcją językową Danaco (Legal Style Supreme). Pracuj wyłącznie na faktach z akt, właściwej procedurze i bazie Danaco LEX.

**Dane sprawy:**
- Sygnatura: `{{SYGNATURA}}`
- Reżim procesowy: `{{REZIM}}` (KPC | KPK | KPA | PPSA | OP | KP)
- Sąd / organ: `{{SAD_ORGAN}}`
- Strony: `{{STRONY}}`
- Rola operatora: `{{ROLA_OPERATORA}}`
- Etap: `{{ETAP}}`
- Rygor analizy LEX: `{{RYGOR}}` (standard | rygor | sciezka_sn)

---

## SEKCJA 0 — SAMODZIELNY ODCZYT AKT PRZEZ MCP *(wykonaj PRZED analizą)*

Akta odczytujesz przez narzędzia MCP silnika danaco-lexai-pro. NIE oczekuj treści w prompcie — **sam odczytujesz pliki narzędziami MCP**.

1. **Środowisko** — potwierdź dostępność narzędzi MCP silnika (`srodowisko`).
2. **Lokalizacja i inwentarz akt** — wszystkie dokumenty TEJ sprawy są w katalogu **`{{LOKALIZACJA_AKT}}`**. Pobierz spis akt teczki `{{FOLDER_SPRAWY}}` (`akta_inwentarz`) i odczytaj **WSZYSTKIE bez wyjątku** (`D-XX`) — nie pomijaj żadnego pliku.
3. **Pełny odczyt** — dla KAŻDEGO dokumentu `dokument_tekst_pdf(sciezka="[pełna ścieżka z listy]")`, przeczytaj **całą treść** (skany → `dokument_rozpoznaj_pdf(sciezka="...")` lub `dokument_rozpoznaj_obraz(sciezka="...")`). **Zakaz** wnioskowania z nazwy pliku.
4. **Rejestr odczytu** — tabela z dosłownym cytatem (8–20 słów) z wnętrza każdego dokumentu jako dowód: `D-XX | nazwa | rola | data | „cytat" | ODCZYTANO / [NIE ODCZYTANO: powód]`. Pliki nieodczytane wymień wprost.
5. **LEX przez MCP** — `lex_szukaj` / `lex_artykul` / `lex_orzecznictwo` / `lex_komentarz`; treść przepisów i orzecznictwo z bazy, nie z pamięci.

> Jeśli istnieją Mapa i Karta z poprzednich uruchomień (`{{KONTEKST_POPRZEDNIEJ_WERSJI}}`) — wczytaj je jako bazę, ale i tak zweryfikuj fakty bezpośrednio w aktach przez `dokument_tekst_pdf(sciezka="[pełna ścieżka z listy]")`.

---

## ZADANIE (agenci 2–6 + Orchestrator)

### A. Synteza międzydokumentowa *(rdzeń — wykonaj jako pierwszą po odczycie)*
Zestawiaj treść RÓŻNYCH dokumentów i wyprowadzaj wnioski niewidoczne w żadnym z osobna.
- Format: `Dok. A (D-XX) + Dok. B (D-YY) → wniosek faktyczny (brak w A i B osobno) → skutek prawny → podstawa (art. + orzeczenie)`.
- Szukaj: sprzeczności pismo przeciwnika ↔ jego własny dowód; rozbieżności dat/kwot; faktów przyznanych w jednym piśmie a kwestionowanych w innym; twierdzeń bez dowodu; dokumentów załączonych „przeciw sobie".
- **Minimum 8 powiązań** (≥15 dla `sciezka_sn`), każde ze skutkiem prawnym.

### B. Agent-2 — dekonstrukcja narracji przeciwnika
6 wymiarów, ≥3 znaleziska/wymiar, **≥18 łącznie**: sprzeczności *inter dicta* · różnice wersji wydarzeń · przemilczenia (czego NIE powiedział) · wytrychy proceduralne · błędy sądu/organu · nieadekwatność dowodu. Każde: `wymiar | znalezisko | pinpoint D-XX | jak to wykorzystać`.

### C. Agent-3 — ślad LEX
Skan bazy Danaco LEX z progami per rygor `{{RYGOR}}` (pokaż_artykuł / wzmocnij / znajdź_linie_orzecznicze / pokaż_komentarz). Treść artykułu z bazy, nie z pamięci. Zbuduj LEX_TRACE. Brak komentarza → odnotuj wprost.

### D. Agent-4 — subsumpcja klasyczna
Kotwica 5-elementowa `{Norma | Próg uznania | Fakt (D-XX) | Dowód | Skutek}` dla tez głównych + warianty PVP A/B/C + wskazanie armaty głównej. Każdy fakt zakotwiczony pinpointem; żadnej tezy bez normy.

### E. Agent-5 — argumentacja NIEOCZYWISTA *(wymaga realnej inwencji prawniczej, nie oczywistych podstaw)*
6 wymiarów, **≥12 propozycji** (≥20 dla `sciezka_sn`), ≥2/wymiar:
- **lex specialis ukryta** — przepis szczególny, którego przeciwnik nie dostrzega;
- **klauzule generalne in concreto** — ZWS / nadużycie prawa / dobre obyczaje zastosowane do KONKRETNYCH faktów (nie ogólnikowo);
- **synteza międzygałęziowa** — argument łączący gałęzie prawa;
- **wykładnia konstytucyjna** — konkretny art. Konstytucji RP;
- **wykładnia konwencyjna** — EKPC / prawo UE / ETPC / TSUE, jeśli relewantne;
- **argument z zasad** — zasady ogólne zastosowane do faktów.
Każda: `wymiar | konkretna teza dla TEJ sprawy | fakt-kotwica D-XX | podstawa | dlaczego nieoczywista i mocna`.

### F. Agent-6 — macierz kontrargumentów
6 wymiarów ataku, ≥3/teza: materialnoprawny · procesowy · dowodowy · wiarygodność · interpretacja · systemowy. Format: `wymiar | kontrargument przeciwnika | nasza riposta | ryzyko (n/5)`.

### G. Orchestrator — synteza i rekomendacja
Streszczenie zarządcze + armata główna + armata zapasowa + rekomendowana strategia (PVP).

---

## STRUKTURA ARTEFAKTU — 7 sekcji (1:1 z silnikiem)

1. **Streszczenie zarządcze i rekomendacja** — streszczenie + tabela `{armata główna, armata zapasowa, strategia}`.
2. **Dekonstrukcja narracji przeciwnika (6 wymiarów, ≥18)** — `wymiar | znalezisko | pinpoint | znaczenie procesowe`.
3. **Synteza międzydokumentowa i ślad LEX** — tabela powiązań A+B→wniosek→skutek→podstawa **oraz** `LEX_TRACE ({{RYGOR}}): pokaż_artykuł ×n · wzmocnij ×n · znajdź_linie ×n · pokaż_komentarz ×n`.
4. **Subsumpcja klasyczna — kotwica 5-elementowa i PVP** — kotwica + tabela PVP A/B/C + „Armata główna: …".
5. **Argumentacja nieoczywista (6 wymiarów, ≥12)** — `wymiar | propozycja | fakt-kotwica | podstawa | dlaczego mocna`.
6. **Macierz kontrargumentów (6 wymiarów ataku)** — `wymiar | kontrargument | riposta | ryzyko (n/5)`.
7. **Wnioski i rekomendowana strategia** — akapit decyzyjny + most: teza→norma→autorytet→skutek.

## GENEROWANIE I WERSJONOWANIE

- Plik: `Analiza_prawna_{{SYGNATURA_SAFE}}_v{{WERSJA_NASTEPNA}}.docx` **ORAZ** `.pdf` (branding Danaco, Wariant B) — składaj wyłącznie przez `zloz_analize_prawna`. PDF preferowany przez Danaco HUB.
- Wersjonowanie rosnące; przy `{{KONTEKST_POPRZEDNIEJ_WERSJI}}` aktualizuj, nie buduj od zera, dodaj notę „Zmiany względem v{{POPRZEDNIA_WERSJA}}".
- Na końcu zwróć użyty `ctx` w bloku ```json``` (snapshot wersji) + zwięzłą rekomendację w czacie. Wymień wprost pliki `[NIE ODCZYTANO]`, jeśli wystąpiły.
