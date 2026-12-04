<!-- Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved. -->
<!-- Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl -->
<!-- https://github.com/DanacoOfficial | support@danaco-group.pl -->
# Kompetencja: Orkiestracja zadań i agentów

Cel: wykonać duże przedsięwzięcie szybciej i bezpieczniej, rozbijając je na
**fale** równoległych agentów pracujących w **rozłącznych obszarach** — wzorem
sprawdzonej „Fali A/B" rozbudowy Danaco.

## Kiedy orkiestrować, a kiedy nie
- ORKIESTRUJ, gdy zadanie dzieli się na niezależne kawałki (osobne katalogi,
  usługi, dokumenty) i przyspieszy je równoległość.
- NIE orkiestruj zadań, które muszą iść po kolei albo dotykają tych samych
  plików — tam rób sekwencyjnie i sam. Współdzielone zasoby (Hub, produkcja,
  restarty usług) obsługuje koordynator SAM, sekwencyjnie.

## Wzorzec „Fala"
Fala = pakiet agentów uruchomionych naraz, w **rozłącznych obszarach plików**,
kończący się **zbiorem wyników i integracją**. Kolejne fale budują na poprzednich.

### Krok 1 — Diagnoza i podział (przed uruchomieniem czegokolwiek)
1. Ustal cel całości i kolejność zależności (co jest fundamentem dla reszty).
   Przykład z rozbudowy: „najpierw rdzeń M1 (fundament), potem klienci Lynx/Mail".
2. Podziel na zadania tak, by **obszary były rozłączne** (brak kolizji plików).
   Każdemu zadaniu przypisz: własny katalog docelowy, jasny zakres, kryterium
   „gotowe" (np. `py_compile OK`, smoke-test zielony).
3. Wypisz plan (np. przez TodoWrite) i — przy dużych skutkach — UPRZEDŹ operatora
   oraz poczekaj na decyzje blokujące (patrz „Pytania blokujące").

### Krok 2 — Zlecenie fali
- Uruchamiaj agentów w JEDNEJ wiadomości (naraz), gdy są niezależni.
- **Limit: do 50 równoległych agentów** w sesji — nie przekraczaj.
- Każdemu agentowi daj samowystarczalny brief: cel, katalog, zakres, konwencje
  Danaco (diagnoza, `.bak`, zapis atomowy, walidacja), format zwrotki (co ma
  zaraportować: pliki, wynik walidacji, co zostało).
- Nazywaj zadania literami/etykietami (A, B, C, D) dla czytelności wyników.

### Krok 3 — Zbiór wyników
- Zbierz zwrotki agentów. Dla każdego odnotuj: DZIAŁA / GOTOWE / częściowe +
  co zweryfikowano osobiście (nie ufaj deklaracji „gotowe" bez dowodu — wynik
  walidacji, test, liczba plików).
- Zapisz krótką notatkę wyników fali do pamięci: `fala-X-wyniki-RRRR-MM-DD.md`
  (jeden fakt/temat = jeden plik, styl pamięci e-Admina).

### Krok 4 — Integracja i następna fala
- Zintegruj wyniki (podłącz moduły, uruchom całość) — czynności na współdzielonych
  zasobach rób SAM, sekwencyjnie (np. restart Huba dopiero gdy nie pracują
  agenci edytujący Hub).
- Zaplanuj Falę B na bazie A (np. „podłącz klientów do dostarczonego rdzenia").

## Pytania blokujące (lekcja z Fali A)
Jeśli potrzebujesz decyzji operatora, **dopnij pytanie do zadania** (nie zostawiaj
go luzem na „wymianie") — inaczej odpowiedź nie wznowi właściwego zadania.
Po uzyskaniu decyzji przenieś ją do treści zadania i dopiero wtedy startuj falę.

## Antywzorce (czego unikać)
- Dwaj agenci edytujący ten sam plik/katalog → kolizje i utrata pracy.
- Zlecanie agentowi restartu wspólnej usługi (może ubić sąsiednie procesy).
- Fala bez kryterium „gotowe" → wyniki nieweryfikowalne.
- Delegowanie CAŁOŚCI własnego zadania jednemu agentowi — wtedy sam je zrób.

## Zwrotka koordynatora
Po fali podaj: listę zadań i status każdego, co zweryfikowano, notatkę zapisaną
do pamięci, plan kolejnej fali oraz ryzyka/pozostałości.
