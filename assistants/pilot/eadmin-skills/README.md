<!-- Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved. -->
<!-- Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl -->
<!-- https://github.com/DanacoOfficial | support@danaco-group.pl -->
# Biblioteka kompetencji e-Administratora Danaco

Katalog kompetencji („skilli") e-Administratora. Wizja: e-Admin to **nie
czatbot**, lecz wykonawca realnych czynności — ma dziesiątki modułów do pisania,
kodowania, orkiestracji, tłumaczeń, budowania środowisk, zarządzania plikami i
raportowania. Ten katalog to biblioteka tych modułów wraz z ładowarką, którą
rdzeń `danaco-eadmin-core` może wykryć i udostępnić modelowi.

Lokalizacja: `/danaco-server/danaco-projects/danaco-pilot/environments/production/current/assistants/pilot/eadmin-skills` (nadpisywalna zmienną
`DANACO_EADMIN_SKILLE`). Zero zależności zewnętrznych — Python stdlib-only,
spójnie z rdzeniem i Hubem.

## Zawartość
| Plik / katalog | Rola |
|----------------|------|
| `ladowarka.py` | wykrywanie, walidacja i udostępnianie kompetencji (stdlib-only) |
| `katalog-kompetencji.json` | maszynowy indeks kompetencji (generowany przez ładowarkę) |
| `<nazwa>/manifest.json` | manifest kompetencji (nazwa, opis, wyzwalacze, uprawnienia) |
| `<nazwa>/instrukcja.md` | pełna procedura kompetencji (doładowywana na żądanie) |
| `<nazwa>/skrypty/…` | opcjonalne skrypty pomocnicze kompetencji |

## Kompetencje (zestaw startowy)
- **pisanie-pism** — redagowanie pism urzędowych/prawniczych/biznesowych w stylu Danaco (struktura, ton, kontrola przed wysłaniem).
- **kodowanie** — zmiany w kodzie wg konwencji Danaco: diagnoza, kopie `.bak`, zapis atomowy, walidacja `py_compile`/`node --check`, stdlib-only.
- **orkiestracja** — rozbijanie dużych zadań na fale agentów w rozłącznych obszarach (wzorzec Fala A/B) i integracja wyników.
- **tlumaczenia** — tłumaczenia PL↔EN i inne, z naciskiem na terminologię prawniczą, spójność terminów i wierność oryginałowi.
- **budowanie-srodowisk** — stawianie usług wzorem Hotmaila: unit systemd, plan portów, UFW, health-check, kopie przed zmianą.
- **zarzadzanie-plikami** — bezpieczne operacje na plikach: kopie zapasowe, zapis atomowy, kanonizacja ścieżek, ostrożne kasowanie.
- **raporty** — czytelne raporty stanu środowiska (usługi, porty, dysk, health-checki) z danych zbieranych tylko do odczytu.

## Format modułu kompetencji
Każda kompetencja to podkatalog o nazwie == polu `nazwa` w manifeście:
```
<nazwa>/
  manifest.json      # metadane i wyzwalacze (wymagany)
  instrukcja.md      # pełna procedura po polsku (wymagany)
  skrypty/           # opcjonalne skrypty pomocnicze
```

### manifest.json — schemat
```json
{
  "nazwa": "przyklad",                     // == nazwa katalogu (wymagane)
  "tytul": "Czytelny tytuł",
  "wersja": "1.0",
  "opis": "Jedno-dwa zdania: co robi i po co.",   // wymagane
  "wyzwalacze": {
    "slowa_kluczowe": ["słowo", "fraza"],  // dopasowanie po podłańcuchu (lower)
    "wzorce": ["regex-a", "regex-b"]       // dopasowanie regex (IGNORECASE)
  },
  "uprawnienia": {
    "narzedzia": ["Read", "Write", "Edit", "Bash"],  // z ZNANE_NARZEDZIA
    "powloka": false,                      // czy potrzebuje powłoki
    "zapis": true,                         // czy zapisuje pliki
    "siec": false,                         // czy sięga do sieci
    "uwaga": "Ograniczenia bezpieczeństwa."
  },
  "instrukcja": "instrukcja.md",           // ścieżka względna, w obrębie katalogu
  "skrypty": ["skrypty/pomoc.sh"]          // opcjonalne
}
```
Reguły walidacji (egzekwowane przez ładowarkę):
- manifest musi być poprawnym obiektem JSON,
- pola `nazwa` i `opis` są wymagane,
- `nazwa` musi być równa nazwie katalogu (przewidywalne wyzwalanie),
- `instrukcja` musi wskazywać istniejący plik **w obrębie** katalogu kompetencji
  (ścieżki wychodzące poza katalog są odrzucane).

### Zasady treści instrukcji (Danaco)
Każda `instrukcja.md` ma być UŻYTECZNA i zgodna z zasadami Danaco:
**diagnoza przed zmianą**, **kopie zapasowe** przed nadpisaniem, **zapis
atomowy**, **uprzedzanie o skutkach**, weryfikacja/walidacja przed oddaniem.
Po polsku, konkretne procedury — nie zaślepki.

## Ładowarka — użycie (diagnostyka)
```bash
python3 ladowarka.py --waliduj     # raport walidacji (kod wyjścia 0 = OK, 1 = błędy)
python3 ladowarka.py --lista       # lista kompetencji z opisem
python3 ladowarka.py --kontekst    # blok kontekstu do promptu systemowego
python3 ladowarka.py --narzedzia   # definicje narzędzi (JSON)
python3 ladowarka.py --dopasuj "napisz wezwanie do zapłaty"
python3 ladowarka.py --indeks      # zapisz/odśwież katalog-kompetencji.json (zapis atomowy)
```

## Jak dodać nową kompetencję
1. Utwórz katalog `<nazwa>/` (nazwa: małe litery, myślniki, bez spacji).
2. Dodaj `manifest.json` wg schematu powyżej (`nazwa` == nazwa katalogu).
3. Napisz `instrukcja.md` — konkretna procedura po polsku, z zasadami Danaco.
4. (Opcjonalnie) dodaj `skrypty/` — pomocnicze, najlepiej tylko do odczytu.
5. Zwaliduj: `python3 ladowarka.py --waliduj` (musi być `"ok": true`).
6. Odśwież indeks: `python3 ladowarka.py --indeks`.

## Integracja z rdzeniem danaco-eadmin-core
Ładowarka jest samodzielnym modułem — rdzenia NIE trzeba modyfikować, by ją
przetestować, a integracja jest kilkulinijkowa. Szczegóły i przykładowy kod:
**`INTEGRACJA.md`**.
