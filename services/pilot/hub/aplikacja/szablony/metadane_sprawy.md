---
nazwa: Metadane sprawy
kategoria: metadane
opis: "Krótki prompt — na podstawie akt sprawy ustala metadane do banera głównego sprawy (strona, strona przeciwna, sąd i wydział, reżim prawny, WPS, data wniesienia, etap, najbliższy termin, sygnatura, jednozdaniowy opis nagłówka). Zwraca WYŁĄCZNIE obiekt JSON o stałych kluczach — do sparsowania przez aplikację."
instrukcja_claude: "Na podstawie załączonych akt sprawy ustal metadane i zwróć WYŁĄCZNIE jeden obiekt JSON w bloku json o stałych kluczach (poniżej), bez żadnego tekstu przed ani po. Nie zmyślaj — wartości nieustalone z akt ustaw na null. Daty w formacie YYYY-MM-DD. Kwoty z walutą (np. 5 000,00 zł). Reżim jako Gałąź · przedmiot. Pole naglowek_opis to jedno zwięzłe zdanie."
---
<!-- Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved. -->
<!-- Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl -->
<!-- https://github.com/DanacoOfficial | support@danaco-group.pl -->

# METADANE SPRAWY (baner główny)

## KONTEKST I ZASADY

Pracujesz na silniku danaco-lexai-pro. Na podstawie **załączonych akt sprawy** ustal metadane do banera głównego sprawy w aplikacji Danaco HUB. To zadanie wyłącznie wydobywcze — **nie generujesz dokumentu**, nie prowadzisz analizy, zwracasz tylko ustrukturyzowane dane.

- Przeczytaj akta i ustal wartości pól. Nie zmyślaj — czego nie da się ustalić z akt, ustaw na `null`.
- Daty w formacie `YYYY-MM-DD`. Kwoty z walutą i separatorem (np. `5 000,00 zł`).
- Reżim jako `Gałąź · przedmiot` (np. `Cywilna · ochrona dóbr osobistych`).
- `naglowek_opis` to **jedno** zwięzłe zdanie opisujące przedmiot sprawy.

## FORMAT ODPOWIEDZI (parsowalny)

Zwróć **WYŁĄCZNIE** jeden obiekt JSON w bloku ```json``` — bez żadnego tekstu przed ani po, bez komentarzy. Klucze stałe (nie zmieniaj nazw):

| Klucz | Opis | Przykład |
| --- | --- | --- |
| `sygnatura` | sygnatura akt (lub null, jeśli nie nadano) | `I C 123/25` |
| `strona_klient` | strona reprezentowana (nazwa/imię i nazwisko) | `Dariusz Naharnowicz` |
| `rola_procesowa` | rola procesowa klienta | `powód` |
| `strona_przeciwna` | strona przeciwna + pełnomocnik/kancelaria, jeśli w aktach | `Anna Lisiecka-Słowińska (radca prawny, Kanc. New Legal, Żory) – pozwana` |
| `sad_wydzial` | sąd lub organ i wydział | `Sąd Okręgowy w Bielsku-Białej, I Wydział Cywilny` |
| `rezim_prawny` | gałąź · przedmiot | `Cywilna · ochrona dóbr osobistych` |
| `wps_wartosc` | wartość przedmiotu sporu / wartość | `5 000,00 zł` |
| `data_wniesienia` | data wniesienia (ISO) | `2026-05-08` |
| `etap_sprawy` | etap postępowania | `I instancja (pozew)` |
| `termin_najblizszy_data` | najbliższy termin/rozprawa (ISO) lub null | `2026-06-18` |
| `termin_najblizszy_opis` | krótki opis terminu lub null | `rozprawa` |
| `naglowek_opis` | jedno zdanie opisu nagłówka | `Pozew o ochronę dóbr osobistych.` |

**Wzór odpowiedzi** (wartości przykładowe — wypełnij na podstawie akt; nieustalone → `null`):

```json
{
  "sygnatura": null,
  "strona_klient": "Dariusz Naharnowicz",
  "rola_procesowa": "powód",
  "strona_przeciwna": "Anna Lisiecka-Słowińska (radca prawny, Kanc. New Legal, Żory) – pozwana",
  "sad_wydzial": "Sąd Okręgowy w Bielsku-Białej, I Wydział Cywilny",
  "rezim_prawny": "Cywilna · ochrona dóbr osobistych",
  "wps_wartosc": "5 000,00 zł",
  "data_wniesienia": "2026-05-08",
  "etap_sprawy": "I instancja (pozew)",
  "termin_najblizszy_data": null,
  "termin_najblizszy_opis": "do ustalenia",
  "naglowek_opis": "Pozew o ochronę dóbr osobistych."
}
```

Nie dodawaj pól spoza listy. Nie umieszczaj żadnego tekstu poza blokiem JSON.
