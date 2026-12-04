<!-- Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved. -->
<!-- Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl -->
<!-- https://github.com/DanacoOfficial | support@danaco-group.pl -->
# Kompetencja: Raporty stanu środowiska

Cel: dostarczyć zwięzły, prawdziwy i powtarzalny raport o stanie środowiska
Danaco — tak, by operator w 30 sekund wiedział, co działa, co szwankuje i co
wymaga uwagi.

## Zasada nadrzędna
TYLKO ODCZYT + FAKTY. Raport zbiera dane wyłącznie poleceniami nieinwazyjnymi
(status, logi, `df`, `ss`). Nie restartujesz, nie „naprawiasz przy okazji", nie
zgadujesz. Każda pozycja raportu opiera się na realnie zebranej wartości; jeśli
czegoś nie dało się ustalić — napisz „brak danych", nie wymyślaj.

## Co zebrać (zakres domyślny)
1. **Usługi** (systemd): `systemctl is-active <usluga>` / `status --no-pager`
   dla usług Danaco (np. danaco-hub, danaco-mail, danaco-hotmail, rdzeń e-Admin).
   Odnotuj: active/failed, czas działania, ewentualna pętla restartów.
2. **Porty i nasłuchy**: `ss -tlnp` — czy usługi słuchają na oczekiwanych
   portach/interfejsach (127.0.0.1, wg0/10.66.0.1); brak nasłuchu na 0.0.0.0 tam,
   gdzie nie powinno go być.
3. **Health-check aplikacyjny**: `curl -sS -o /dev/null -w '%{http_code}'` na
   znane endpointy (np. 200 dla zdrowia, 401 dla chronionego API — jak Hotmail).
4. **Dysk i zasoby**: `df -h` (ostrzeż powyżej ~85% — w Danaco bywało 94%),
   ewentualnie `free -h`, obciążenie.
5. **Logi/błędy**: `journalctl -u <usluga> -p err -n 20 --no-pager` — świeże błędy.
6. **Ostatnie biegi e-Admina** (jeśli dotyczy): ogon `pamiec-eadmin/dziennik-eadmin.jsonl`.
7. **Certyfikaty/TLS** (jeśli istotne): data ważności, self-signed vs produkcyjny.

Pomocniczo możesz uruchomić skrypt `skrypty/zbierz-stan.sh` (read-only),
który zbiera surowe dane; raport i tak redagujesz sam.

## Format raportu
Nagłówek + sekcje + jasny werdykt. Wzór:
```
# Raport stanu środowiska Danaco — RRRR-MM-DD HH:MM UTC

## Werdykt
🟢 OK / 🟡 uwagi / 🔴 wymaga interwencji — jedno zdanie podsumowania.

## Usługi
| Usługa          | Stan    | Port/nasłuch      | Uwagi                 |
|-----------------|---------|-------------------|-----------------------|
| danaco-hotmail  | active  | 25/465/587/993    | TLS self-signed       |
| danaco-eadmin…  | active  | 127.0.0.1:8790    | —                     |

## Health-check
- https://mail.danaco-group.pl → 200; /api/hotmail/dostep → 401 (OK)

## Zasoby
- danaco-data / : 94% (13G wolne) 🔴 do posprzątania

## Błędy / logi
- (świeże błędy albo „brak")

## Do uwagi / rekomendacje
1. ...
```
Użyj sygnalizacji 🟢/🟡/🔴 spójnie: 🔴 tylko dla rzeczy realnie grożących awarią.

## Procedura
1. Ustal zakres (domyślny wyżej lub zawężony przez operatora) i listę usług/hostów.
2. Zbierz dane (odczyt) — najlepiej jednym przebiegiem, notując surowe wyniki.
3. Zredaguj raport wg formatu; policz i oznacz progi (dysk, kody HTTP).
4. Dodaj sekcję rekomendacji — konkretne, priorytetyzowane, BEZ wykonywania ich.
5. Zapis (opcjonalny): `raport-stanu-RRRR-MM-DD.md` do wskazanego katalogu,
   **zapis atomowy**; jeśli istnieje — kopia `.bak-…`.

## Zwrotka
Przekaż gotowy raport (werdykt + sekcje) oraz — jeśli zapisano — ścieżkę pliku.
Nie podejmuj działań naprawczych w ramach tej kompetencji; wskaż je jako rekomendacje.
