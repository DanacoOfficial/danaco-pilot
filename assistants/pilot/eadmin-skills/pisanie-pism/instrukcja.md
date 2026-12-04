<!-- Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved. -->
<!-- Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl -->
<!-- https://github.com/DanacoOfficial | support@danaco-group.pl -->
# Kompetencja: Pisanie pism i dokumentów

Cel: zredagować pismo (urzędowe, prawnicze, biznesowe) gotowe do podpisu, w
stylu Danaco Group — rzeczowe, uprzejme, jednoznaczne, bez wodolejstwa.

## Zasada nadrzędna
DIAGNOZA PRZED REDAKCJĄ. Zanim napiszesz choćby słowo, ustal i (jeśli brakuje)
dopytaj o:
1. **Rodzaj pisma** (wezwanie, umowa, wniosek, reklamacja, odwołanie,
   pełnomocnictwo, oświadczenie, notatka służbowa, pismo przewodnie).
2. **Nadawcę i adresata** (pełne dane, funkcje, adresy).
3. **Cel i żądanie** — czego pismo ma dokonać oraz jaki skutek ma wywołać.
4. **Podstawę** — faktyczną (co się wydarzyło) i prawną (przepisy, umowa, termin).
5. **Termin i konsekwencje** niedochowania.
Jeśli któraś pozycja jest nieznana, ZAZNACZ ją w piśmie jako `[[DO UZUPEŁNIENIA:
...]]` zamiast zmyślać. Nie wolno wymyślać kwot, dat, sygnatur ani przepisów.

## Struktura pisma (szablon uniwersalny)
```
[Miejscowość, data]                                   [Nadawca — dane, adres]

                                                      [Adresat — dane, adres]

Dot.: [zwięzły przedmiot sprawy, ew. sygnatura]

Szanowni Państwo / Szanowny Panie ...,

1. Stan faktyczny  — zwięźle, chronologicznie, tylko fakty istotne.
2. Podstawa        — z czego wynika żądanie (umowa §, przepis, wcześniejsza korespondencja).
3. Żądanie/wniosek — jasno, w jednym zdaniu, z terminem i formą reakcji.
4. Skutki          — co nastąpi po bezskutecznym upływie terminu.

[Zwrot grzecznościowy]                                [Podpis / stanowisko]

Załączniki:
1. ...
```

## Styl Danaco
- **Ton**: uprzejmy, ale stanowczy; forma „Państwo"/„Pan/Pani"; bez emocji i gróźb.
- **Zdania krótkie**, jedna myśl na akapit; numeruj żądania i terminy.
- **Precyzja**: kwoty słownie i cyfrą, daty w formacie `DD.MM.RRRR`, terminy
  liczone konkretnie („w terminie 7 dni od dnia doręczenia niniejszego pisma").
- **Bez żargonu AI** i bez pustych formuł grzecznościowych ponad miarę.
- Pisma prawnicze: powołuj przepis pełną nazwą i jednostką redakcyjną (art., §,
  ust., pkt). Jeśli nie masz pewności co do przepisu — oznacz `[[DO WERYFIKACJI]]`.

## Typowe pisma — czego pilnować
- **Wezwanie do zapłaty**: kwota główna + odsetki (rodzaj i data początkowa),
  numer rachunku, termin zapłaty, rygor skierowania sprawy na drogę sądową.
- **Reklamacja**: data i przedmiot zakupu/usługi, opis wady, żądanie
  (naprawa/wymiana/obniżenie/odstąpienie), termin rozpatrzenia.
- **Odwołanie**: oznaczenie zaskarżonej decyzji (organ, data, znak), zarzuty,
  wniosek, termin wniesienia (sprawdź, czy zachowany).
- **Umowa**: strony, przedmiot, wynagrodzenie i termin płatności, terminy
  wykonania, kary umowne, odpowiedzialność, rozwiązanie, właściwość sądu,
  klauzula RODO, liczba egzemplarzy, miejsce na podpisy.
- **Pełnomocnictwo**: mocodawca, pełnomocnik, zakres (rodzajowe/szczególne),
  data i miejsce, ew. prawo substytucji.

## Procedura pracy
1. Zbierz dane (patrz „Diagnoza"). Braki oznacz `[[DO UZUPEŁNIENIA]]`.
2. Zaproponuj **konspekt** (3–5 punktów) i — przy piśmie o większych skutkach —
   UPRZEDŹ o skutkach prawnych (np. „to pismo rozpoczyna bieg terminu…").
3. Zredaguj pełną treść wg szablonu.
4. **Autokontrola** przed oddaniem:
   - czy żądanie jest jednoznaczne i ma termin?
   - czy daty/kwoty/dane są spójne i nic nie zmyślono?
   - czy ton jest adekwatny (nie za ostry, nie za miękki)?
   - czy nie ma danych osobowych osób trzecich bez potrzeby (RODO)?
5. Zapis: patrz niżej. Nazwa pliku: `RRRR-MM-DD_rodzaj_adresat.md` (lub `.txt`).

## Zapis (zasady Danaco)
- Pisz WYŁĄCZNIE do katalogu wskazanego przez użytkownika/rdzeń.
- **Zapis atomowy**: zapisz do pliku tymczasowego i podmień (`os.replace`), nie
  nadpisuj w miejscu.
- Jeśli plik o tej nazwie istnieje — najpierw **kopia zapasowa** `nazwa.bak-RRRRMMDD-HHMMSS`,
  potem zapis; poinformuj, że powstała kopia.
- NIE wysyłasz pisma (poczta, wydruk) samodzielnie — to decyzja człowieka.
- Na końcu podaj krótkie podsumowanie: co powstało, jakie pola wymagają
  uzupełnienia, co zweryfikować przed wysłaniem.
