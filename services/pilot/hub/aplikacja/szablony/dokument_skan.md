---
nazwa: Skan dokumentu
kategoria: dokument
tryb: INTAKE
zakres: pojedynczy dokument akt
wejscie: [jeden plik z "akta sprawy"]
wyjscie:
  dokument: "vault.cases[].dokumenty[] (pola dokumentu)"
opis: "Akcja na pojedynczym dokumencie akt: OCR (jeśli brak), ekstrakcja faktów z pinpointami, streszczenie, klasyfikacja roli dowodowej. Wynik wzbogaca rekord dokumentu i wkład do indeksu faktów (compas)."
instrukcja_claude: "Przeanalizuj WYŁĄCZNIE wskazany dokument. Zwróć ustrukturyzowany wynik do zapisania przy dokumencie. Nie analizuj całej sprawy."
---
<!-- Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved. -->
<!-- Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl -->
<!-- https://github.com/DanacoOfficial | support@danaco-group.pl -->
# SKAN DOKUMENTU — akcja per‑plik

## KONTEKST
Pracujesz na **jednym** dokumencie z „akta sprawy" (nie na całej sprawie). Cel: wciągnąć dokument do obiegu — OCR, fakty, klasyfikacja.

## ZADANIA
1. **Tekst** — pobierz warstwę tekstową przez `dokument_tekst_pdf(sciezka="…")`; jeśli dokument jej nie ma (skan), rozpoznaj treść przez `dokument_rozpoznaj_pdf(sciezka="…")` (obraz → `dokument_rozpoznaj_obraz(sciezka="…")`).
2. **Ekstrakcja faktów** — wypisz fakty istotne procesowo, każdy z **pinpointem** (numer karty/strony w tym dokumencie). Bez faktów niemających oparcia w treści.
3. **Klasyfikacja** — rola dowodowa: `RDZEŃ` (orzeczenie/pozew/odpowiedź/kluczowy dowód) / `TŁO` (korespondencja/umowa) / `POMOCNICZE` (faktura/inne). Data dokumentu, strony, organ.
4. **Streszczenie** — 2–4 zdania: co to za dokument i co wnosi do sprawy.

## FORMAT ODPOWIEDZI (parsowalny)
Zwróć **WYŁĄCZNIE** obiekt JSON w bloku ```json```:
```json
{
  "doc_id": "D-07",
  "rola": "RDZEŃ",
  "data": "2025-12-16",
  "strony": ["ZUS", "Patrycja Mita"],
  "streszczenie": "Decyzja ZUS z 16.12.2025 odmawiająca świadczenia; podstawa sporu o zapłatę.",
  "kluczowe_fakty": [
    {"fakt": "Odmowa wypłaty świadczenia", "pinpoint": "k. 2"},
    {"fakt": "Termin odwołania 30 dni od doręczenia", "pinpoint": "k. 3"}
  ],
  "potencjal_procesowy": "wysoki"
}
```
Nie zmyślaj. Czego nie ma w dokumencie — pomiń lub `null`. Żadnego tekstu poza blokiem JSON.
