<!-- Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved. -->
<!-- Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl -->
<!-- https://github.com/DanacoOfficial | support@danaco-group.pl -->
# danaco-eadmin-core — centralny rdzeń e-Administratora (model M1)

Fundament wizji „jeden e-Administrator wszędzie". Usługa na serwerze
**danaco-system**, która utrzymuje **JEDNĄ trwałą sesję Claude Code** i wystawia
**WebSocket API**. Klienci — przeglądarka **Danaco Lynx**, poczta **Danaco Mail**
i aplikacja **mobilna** — łączą się do rdzenia i pracują na **wspólnej, otwartej
sesji i pamięci** (model M1 z `/opt/danaco/_plan-rozbudowy/10_eadmin-wszedzie-PLAN.md`).

Status: **utwardzony do wdrożenia produkcyjnego** (wersja `0.2-utw`). Bazuje na
działającym PoC (streaming „PONG" + ciągłość sesji między osobnymi połączeniami),
rozszerzonym o: **zapis wspólnej pamięci**, **role per klient**, **trwały dziennik
biegów**, **odporność (resume/health-check/limit kolejki/timeouty)** oraz
**biblioteki klienckie WS** (Python + JS). Smoke-test (atrapa) pokrywa wszystkie
nowe funkcje.

## Co nowego względem PoC (utwardzenie)
- **Zapis wspólnej pamięci** (`pamiec-eadmin`): atomowy (tmp + `os.replace`),
  jeden fakt = jeden plik `.md` z nagłówkiem H1 i datą UTC, twarda walidacja nazw
  (bez path traversal). Wcześniej pamięć była tylko do odczytu.
- **Uprawnienia per klient/kanał**: wielu klientów z rolami — `operator` (pełne)
  i `obserwator` (tylko odczyt). Konfiguracja: `konfiguracja/klienci.json`.
  Domyślny token nadal działa (wsteczna kompatybilność, rola `operator`).
- **Trwały dziennik biegów** (`dziennik/biegi-RRRR-MM-DD.jsonl`) — każde polecenie
  i wynik jako linia JSON, **bez sekretów**.
- **Odporność**: `--resume <session_id>` po awarii procesu **oraz po restarcie
  usługi** (id sesji utrwalane w `konfiguracja/ostatnia-sesja`), health-check
  (`{"typ":"zdrowie"}`), limit kolejki, twarde timeouty biegu.
- **Biblioteki klienckie WS** wielokrotnego użytku: `klient_ws.py` (Python) i
  `klient_ws.js` (przeglądarka) — oba z auto-uwierzytelnieniem i rekonnektem.
- **Autonomia (filar F6)**: planista harmonogramu (zadania cykliczne/zaplanowane)
  oraz wyzwalacze plikowe (inbox). **Domyślnie WYŁĄCZONE** — nic nie biegnie
  autonomicznie bez świadomej decyzji Operatora. Konfiguracja:
  `konfiguracja/harmonogram.json`. Komendy WS: `harmonogram_lista`,
  `harmonogram_ustaw` (operator).

## Czym różni się od obecnego mostu Huba
Most Huba (`hub_eadmin.py`, ścieżka klasyczna) jest **jednostrzałowy**: nowy
proces `claude -p` na każdą wiadomość. Rdzeń trzyma **jeden długożyjący proces**
`claude` w trybie `--input-format stream-json` (kolejne tury wstrzykiwane przez
stdin — wzorowane na sprawdzonym klocku `_eadmin_strumien.SesjaStrumieniowa`).
Sesja **żyje między połączeniami klientów**; gdy proces padnie, następny bieg
odtwarza go z `--resume <session_id>` (kontynuacja tej samej rozmowy i pamięci).

## Decyzje techniczne
- **Język: Python 3** (spójność z Hub, konwencja „stdlib only"). Serwer i klient
  WebSocket napisane **bez zależności zewnętrznych** — brak pakietu `websockets`,
  własny kodek RFC 6455 (`ws_protokol.py`). Node 22 też jest dostępny, ale Python
  daje pełną spójność z Hubem i pozwolił wprost zaadaptować gotowy klocek sesji.
- **Silnik pluginowy**: `claude` (produkcja) albo `atrapa` (test protokołu bez
  zużycia subskrypcji). Wybór flagą `--silnik`.
- **Poświadczenia Claude**: konto e-Administratora — `CLAUDE_CONFIG_DIR=
  /danaco-server/danaco-projects/danaco-pilot/environments/production/data/claude-profiles/eadmin` (jak w `hub_eadmin._srodowisko_eadmin`).
- **Kolejka**: jeden bieg naraz na sesję; polecenia z dowolnego klienta idą do
  jednej kolejki i są realizowane po kolei.
- **Rozgłaszanie**: zdarzenia biegu (delta/wynik/błąd) trafiają do WSZYSTKICH
  podłączonych klientów — strumień jest naprawdę wspólny.

## Pliki
| Plik | Rola |
|------|------|
| `serwer.py` | usługa: konfiguracja, token, nasłuch WS, autoryzacja+role, routing |
| `rdzen.py` | serce: trwała sesja + kolejka(+limit) + rozgłaszanie + resume/health |
| `silnik.py` | `SilnikClaude` (trwała sesja stream-json) + `SilnikAtrapa` |
| `miejsce_code_cli.py` | wiersz polecenia sesji z miejsca Code CLI `pilot/eadmin-core` (`danaco-code-cli command`): program, model, narzędzia, tryb uprawnień, ustawienia, zmienne |
| `test_miejsce.py` | testy adaptera miejsca, wiersza polecenia `SilnikClaude` i tworzenia silnika (bez Claude) |
| `harmonogram.py` | **autonomia (F6)**: planista zadań + wyzwalacze plikowe (inbox) |
| `ws_protokol.py` | kodek WebSocket RFC 6455 (serwer i klient), tylko stdlib |
| `pamiec.py` | wspólna pamięć `pamiec-eadmin` — odczyt **oraz zapis atomowy** |
| `klienci.py` | rejestr klientów z rolami (operator/obserwator), z `klienci.json` |
| `dziennik.py` | trwały dziennik biegów (JSONL, bez sekretów) |
| `klient_ws.py` | **biblioteka** kliencka WS (Python) z rekonnektem |
| `klient_ws.js` | **biblioteka** kliencka WS (przeglądarka) z rekonnektem |
| `klient_test.py` | klient CLI do smoke-testu i komend pomocniczych |
| `smoke_test.sh` | automatyczny smoke-test (domyślnie silnik `atrapa`) |
| `danaco-eadmin-core.service` | jednostka systemd (**instalację robi e-Administrator**) |
| `konfiguracja/token` | domyślny token (generowany losowo przy 1. starcie) |
| `konfiguracja/klienci.json` | klienci z rolami (**sekret** — poza repo; wzór: `klienci.przyklad.json`) |
| `konfiguracja/ostatnia-sesja` | utrwalone id sesji Claude (do `--resume`) |
| `konfiguracja/harmonogram.json` | autonomia F6 (**domyślnie pusty/wyłączony**; poza repo; wzór: `harmonogram.przyklad.json`) |
| `konfiguracja/inbox/` | inbox wyzwalaczy plikowych (opcjonalny; poza repo) |
| `dziennik/biegi-*.jsonl` | trwały log biegów (poza repo) |

## Uruchomienie
```bash
# produkcja (Claude), nasłuch lokalny + WireGuard:
python3 serwer.py --port 8790 --host 127.0.0.1 --host 10.66.0.1 --silnik claude

# test protokołu bez Claude:
python3 serwer.py --port 8795 --host 127.0.0.1 --silnik atrapa

# smoke-test (atrapa):    ./smoke_test.sh
# smoke-test (Claude):    SILNIK=claude ./smoke_test.sh
```
Domyślne nasłuchy: `127.0.0.1` i `10.66.0.1` (WireGuard). Nasłuch na `0.0.0.0`
jest **twardo odrzucany**. Jeśli `10.66.0.1` nie jest przypisany (np. środowisko
bez WireGuard), rdzeń ostrzega i kontynuuje na pozostałych adresach.

## Autoryzacja i role (per klient/kanał)
Klient uwierzytelnia się **tokenem**; token mapuje się na **tożsamość** o
określonej **roli**:
- **`operator`** — pełny dostęp: `polecenie`, `stop`, `pamiec` (odczyt+zapis),
  `stan`, `historia`, `zdrowie`, `ping`.
- **`obserwator`** — tylko odczyt: `stan`, `historia`, `pamiec` (lista/czytaj),
  `zdrowie`, `ping`. Próba `polecenie`/`stop`/zapisu → błąd `brak_uprawnien`.

Konfiguracja klientów: **`konfiguracja/klienci.json`** (wzór:
`konfiguracja/klienci.przyklad.json`):
```json
{"klienci":[
  {"nazwa":"operator-lynx","token":"...","rola":"operator"},
  {"nazwa":"obserwator-mail","token":"...","rola":"obserwator"}
]}
```
**Wsteczna kompatybilność:** domyślny token z `konfiguracja/token` (generowany
`secrets.token_urlsafe(32)` przy 1. starcie, prawa `0600`) nadal działa i mapuje
się na wbudowanego klienta `domyslny` o roli `operator`.

Token podaje się w uzgodnieniu aplikacyjnym:
- pierwsza wiadomość klienta: `{"typ":"uwierzytelnij","token":"..."}`, albo
- token w zapytaniu URL uzgodnienia WS: `ws://host:port/?token=...`.
Porównanie tokenów jest odporne na atak czasowy (`hmac.compare_digest`).
Powitanie zwraca `nazwa` i `rola` uwierzytelnionego klienta.

---

# Protokół WebSocket (PL)

Transport: WebSocket (RFC 6455), ramki **tekstowe** z ładunkiem **JSON** (UTF-8).
Każda wiadomość ma pole `typ`.

## 1. Uzgodnienie i autoryzacja
Po nawiązaniu WS klient wysyła:
```json
{"typ":"uwierzytelnij","token":"<TOKEN>"}
```
Serwer odpowiada powitaniem albo błędem i zamyka połączenie przy złym tokenie:
```json
{"typ":"powitanie","ok":true,"wersja":"0.1-poc","silnik":"claude",
 "sesja":"<id sesji Claude lub null>","klient":"k000001@127.0.0.1"}
{"typ":"blad","kod":"autoryzacja","komunikat":"..."}
```
Po autoryzacji klient staje się **subskrybentem** — otrzymuje zdarzenia
wszystkich biegów sesji (także zleconych przez inne klienty).

## 2. Klient → rdzeń
| Wiadomość | Rola | Znaczenie |
|-----------|------|-----------|
| `{"typ":"polecenie","tekst":"...","katalog":"/danaco-server/danaco-projects"}` | operator | zleć bieg (pole `katalog` opcjonalne — domyślnie `--katalog`) |
| `{"typ":"stan"}` | każda | stan sesji, kolejki, liczby klientów |
| `{"typ":"zdrowie"}` | każda | health-check (żywotność silnika, kolejka, restarty) |
| `{"typ":"historia"}` | każda | ostatnie biegi (do 200 w pamięci) |
| `{"typ":"pamiec","akcja":"lista"}` | każda | lista notatek wspólnej pamięci |
| `{"typ":"pamiec","akcja":"czytaj","nazwa":"README.md"}` | każda | treść jednej notatki |
| `{"typ":"pamiec","akcja":"zapisz","nazwa":"fakt","tresc":"...","tytul":"...","nadpisz":false}` | operator | **zapisz notatkę** (atomowo, `.md`, nagłówek+data) |
| `{"typ":"stop"}` | operator | przerwij bieżący bieg |
| `{"typ":"harmonogram_lista"}` | każda | podgląd harmonogramu autonomii (zadania, wyzwalacze, flagi) |
| `{"typ":"harmonogram_ustaw","dane":{...}}` | operator | **zapisz nową konfigurację** harmonogramu (atomowo, na żywo) |
| `{"typ":"ping"}` | każda | zdrowie połączenia (→ `{"typ":"pong"}`) |

## 3. Rdzeń → klient (strumień biegu)
| Zdarzenie | Znaczenie |
|-----------|-----------|
| `{"typ":"przyjeto","id_biegu":"b000001","pozycja_w_kolejce":0}` | polecenie przyjęte (odpowiedź do zlecającego) |
| `{"typ":"start","id_biegu":...,"katalog":...,"klient":...}` | bieg ruszył (do wszystkich) |
| `{"typ":"delta","id_biegu":...,"tekst":"..."}` | fragment odpowiedzi asystenta |
| `{"typ":"myslenie","id_biegu":...,"tekst":"..."}` | blok „thinking" (jeśli jest) |
| `{"typ":"narzedzie","id_biegu":...,"nazwa":...,"wejscie":...}` | wywołanie narzędzia |
| `{"typ":"wynik","id_biegu":...,"ok":true,"tekst":"...","sesja":...,"koszt_usd":...,"tury":...,"czas_s":...}` | koniec biegu |
| `{"typ":"blad","id_biegu":...,"kod":...,"komunikat":...}` | błąd/limit/przerwanie/śmierć silnika |

Kody błędu: `autoryzacja`, `brak_uprawnien`, `kolejka_pelna`, `puste`,
`nieznany_typ`, `pamiec_akcja`, `silnik_start`, `silnik_padl`, `limit`,
`przerwano`, `wyjatek`.

## 4. Odpowiedzi komend pomocniczych
```json
{"typ":"stan","dane":{"silnik":"claude","sesja":"...","zyje":true,
  "aktywny_bieg":null,"w_kolejce":0,"katalog":"/danaco-server/danaco-projects","subskrybenci":1}}
{"typ":"historia","wpisy":[ {"id":"b000001","polecenie":"...","ok":true,...} ]}
{"typ":"pamiec","akcja":"lista","dane":{"katalog":"...","istnieje":true,
  "liczba":33,"notatki":[{"nazwa":"...","rozmiar_b":740,"zmieniony":...}]}}
{"typ":"pamiec","akcja":"czytaj","dane":{"ok":true,"nazwa":"...","tresc":"...","obciete":false}}
{"typ":"pamiec","akcja":"zapisz","dane":{"ok":true,"nazwa":"fakt.md","rozmiar_b":93}}
{"typ":"zdrowie","dane":{"ok":true,"silnik_zyje":true,"sesja":"...","w_kolejce":0,
  "limit_kolejki":100,"kolejka_pelna":false,"subskrybenci":1,
  "restarty_silnika":0,"ostatni_bieg_ts":...,"watek_roboczy_zyje":true}}
```

---

## Wspólna pamięć (odczyt + zapis)
Rdzeń korzysta z tej samej warstwy co e-Admin: `/danaco-server/danaco-projects/danaco-pilot/environments/production/data/eadmin-memory`
(nadpisywalne `DANACO_EADMIN_MEMORY`). Teraz **odczyt ORAZ zapis**:
- **Zapis atomowy**: notatka trafia do pliku tymczasowego w tym samym katalogu,
  następnie `os.replace()` (nigdy połowicznego pliku, nawet przy awarii).
- **Jeden fakt = jeden plik `.md`** z nagłówkiem H1 i datą UTC (dopisujemy
  automatycznie, jeśli treść nie zaczyna się własnym `# `).
- **Walidacja nazw**: nazwa sprowadzana do samego `basename`, biała lista znaków
  `[A-Za-z0-9._-]`, wymuszone `.md`, limit długości — **odporne na path
  traversal** (`../…` i ukośniki są neutralizowane, plik zostaje w katalogu
  pamięci). Wszystkie ścieżki dodatkowo kanonizowane i pilnowane.
- Zapis wymaga roli `operator` i jest odnotowywany w dzienniku (bez treści
  wrażliwych — tylko nazwa/rozmiar/klient).

## Trwały dziennik biegów
`dziennik/biegi-RRRR-MM-DD.jsonl` (rotacja dzienna, nadpisywalne
`DANACO_EADMIN_LOG`). Każdy zakończony bieg i każdy zapis pamięci to jedna
linia JSON dopisywana z `flush` (przeżywa awarię procesu). **Bez sekretów** —
nie logujemy tokenów ani poświadczeń; treść polecenia i odpowiedzi jest skracana.
Katalog jest tworzony automatycznie; błąd zapisu nie przerywa biegu.

## Odporność
- **Resume po awarii i po restarcie usługi**: id sesji Claude jest utrwalane
  atomowo w `konfiguracja/ostatnia-sesja`. Gdy proces `claude` padnie albo cała
  usługa się zrestartuje, następny bieg startuje z `--resume <session_id>` —
  kontynuacja tej samej rozmowy i pamięci modelu. Licznik `restarty_silnika`
  widoczny w `zdrowie`.
- **Health-check**: `{"typ":"zdrowie"}` zwraca żywotność silnika, stan kolejki,
  limit, liczbę restartów, znacznik ostatniego biegu i żywotność wątku roboczego.
- **Limit kolejki** (`--limit-kolejki`, domyślnie 100): przy przepełnieniu rdzeń
  odrzuca polecenie kodem `kolejka_pelna` zamiast rosnąć w nieskończoność.
- **Timeouty**: twardy limit biegu `--limit-s` (domyślnie 600 s) — po
  przekroczeniu bieg jest zamykany kodem `limit`, a silnik ubijany.

## Autonomia (filar F6): harmonogram i wyzwalacze
Rdzeń może działać **autonomicznie** — sam zlecać polecenia bez klienta na łączu.
Realizują to dwa niezależne wątki w rdzeniu (`harmonogram.py`), oba **domyślnie
WYŁĄCZONE** i zlecające biegi **tą samą kolejką** co klienci WS (jeden bieg naraz,
te same limity, ten sam dziennik). Wyłącznie biblioteka standardowa.

### 1. Planista (zadania cykliczne/zaplanowane)
Zadania w `konfiguracja/harmonogram.json` (wzór: `harmonogram.przyklad.json`):
```json
{"wlaczony": false, "zezwol_nieodwracalne": false,
 "zadania": [
   {"nazwa":"puls-zdrowia","kiedy":"co:15m","polecenie":"...",
    "katalog":"/danaco-server/danaco-projects","rola_wymagana":"obserwator",
    "wlaczone":false,"nieodwracalne":false}
 ],
 "wyzwalacze": {"wlaczone": false, "inbox":"konfiguracja/inbox",
                "rola_wymagana":"obserwator","interwal_s":5,"nieodwracalne":false}}
```
Pole **`kiedy`** — własny prosty parser (bez zależności):
- `interwal:300` albo `co:15m` / `30s` / `2h` / `1d` — **interwał** (pierwszy bieg
  po jednym pełnym okresie od startu, potem cyklicznie);
- `godzina:03:30` — **codziennie** o podanej godzinie (rozdzielczość minutowa);
- `cron:*/5 * * * *` — **pięciopolowy cron** (`min godz dom mies dow`; obsługa
  `*`, `*/n`, `a`, `a-b`, `a-b/n`, list `a,b,c`; dow `0`/`7` = niedziela; gdy
  ograniczone oba `dom` i `dow` — semantyka Vixie „OR").

### 2. Wyzwalacze (obserwator inboxu — most Hub)
Gdy w katalogu `inbox` (domyślnie `konfiguracja/inbox`) pojawi się plik, jego
**treść staje się poleceniem**. Plik jest natychmiast przenoszony do
`inbox/przetworzone/` ze stemplem czasu (**idempotencja** — bieg nie powtórzy się
nawet po awarii; audyt). Opcjonalne, **wyłączone domyślnie**
(`wyzwalacze.wlaczone: false`).

### 3. Bramka bezpieczeństwa (twarde zasady)
- **Nic nie startuje bez świadomej decyzji Operatora**: `wlaczony: true` (planista)
  ORAZ per-zadanie `wlaczone: true`; wyzwalacze osobno `wyzwalacze.wlaczone: true`.
- **Rola autonomicznego biegu** (`rola_wymagana`, domyślnie `obserwator` = profil
  RO). Rola jest **logowana** i widoczna w etykiecie klienta biegu
  (`harmonogram/<rola>(zadanie:<nazwa>)`, `wyzwalacz/<rola>(plik:<nazwa>)`).
- **Zakaz operacji nieodwracalnych bez flagi**: zadanie/wyzwalacz z
  `nieodwracalne: true` **NIE uruchomi się**, dopóki Operator nie ustawi globalnej
  `zezwol_nieodwracalne: true`. Odmowa jest zapisana w dzienniku.
- **Silnik pozostaje w profilu RO** (dawniej `ustawienia-ro.settings.json` — Read/Grep/Glob;
  Write/Edit/Bash zablokowane). To najmocniejsza gwarancja: nawet włączone zadanie
  strukturalnie nie zrobi nic destrukcyjnego. Rola/`zezwol_nieodwracalne` to warstwa
  polityki gotowa na przyszłe, szersze profile silnika — dziś świadomie wąska.
- **Wszystko logowane** do `dziennik/`: `harmonogram_wyzwolenie`, `harmonogram_odmowa`,
  `harmonogram_blad`, `wyzwalacz_wyzwolenie`, `wyzwalacz_odmowa`, `wyzwalacz_blad`,
  `wyzwalacz_pominiety`, `harmonogram_ustaw` oraz każdy powstały `bieg`.

### 4. Zarządzanie przez WS
- `{"typ":"harmonogram_lista"}` — podgląd (każda rola): flagi, zadania, wyzwalacze,
  błędy walidacji.
- `{"typ":"harmonogram_ustaw","dane":{...}}` — **tylko operator**: waliduje wszystkie
  pola `kiedy`, zapisuje **atomowo** (`tmp` + `os.replace`) i stosuje **na żywo** bez
  restartu usługi. Obserwator dostaje `brak_uprawnien`.

**Co Operator musi włączyć świadomie:** (a) `wlaczony: true`; (b) `wlaczone: true`
w wybranych zadaniach; (c) `wyzwalacze.wlaczone: true` dla inboxu; (d)
`zezwol_nieodwracalne: true` tylko jeśli naprawdę dopuszcza operacje nieodwracalne.
Domyślna konfiguracja produkcyjna jest **pusta i wyłączona**.

## Biblioteki klienckie WS (do ponownego użycia)
Gotowe do integracji przez **Lynx / Mail / mobilną** — oba klienty
uwierzytelniają się automatycznie i **same wznawiają połączenie (backoff)**:
- **`klient_ws.py`** (Python, stdlib + `ws_protokol`): klasa `KlientRdzenia` z
  callbackami (`na('wynik', ...)`, `na_kazde(...)`), metodami skrótowymi
  (`polecenie`, `pamiec_zapisz`, `zdrowie`, …) i wątkiem odbiorczym w tle.
- **`klient_ws.js`** (przeglądarka, natywne `WebSocket`, zero zależności): klasa
  `KlientRdzenia` (ES module + globalna), callbacki `na(typ, fn)` / `naKazde` /
  `naStan`, rekonnekt z backoffem, opcja tokenu w URL (`tokenWUrl`).
  `klient_test.py` pozostaje osobnym, prostym klientem CLI do smoke-testu.

## Do dalszego rozwoju (poza tym utwardzeniem)
- Wystawienie na `10.66.0.1` + reverse-proxy/WSS przy dostępie spoza WireGuard.
- Profil uprawnień silnika: dziś sesja działa w bezpiecznym profilu RO
  (Read/Grep/Glob; Bash/Write/Edit zablokowane w `ustawienia-ro.settings.json`).
  Zapis pamięci realizuje **rdzeń** (nie model) — bezpieczną, wąską ścieżką.
- Pełny „odcisk kontekstu" per polecenie (`--add-dir`, prompt), mid-turn
  injection (dziś kolejka serializuje tury — jeden bieg naraz).
- ~~Uwierzytelnianie mocniejsze niż token (mTLS w WireGuard)~~ — **przygotowane**
  (fala D, 2026-07-30): materiał w `konfiguracja/tls/`, obsługa za flagą `--tls`
  (domyślnie wyłączona), procedura włączenia niżej. Pozostaje: rotacja tokenów.

## mTLS — włączenie (przygotowane w fali D 2026-07-30; WŁĄCZA wyłącznie Operator)

> **WŁĄCZONE PRODUKCYJNIE 2026-07-30** (zadanie z1 z kolejki Operatora).
> Jednostka `danaco-eadmin-core.service` ma `Environment=DANACO_EADMIN_TLS=1`;
> nasłuch produkcyjny to `wss (mTLS)://127.0.0.1:8790` i `wss (mTLS)://10.66.0.1:8790`
> (czysty `ws://` i klient bez certu są odrzucane). Klienci przełączeni na `wss`:
> - **Danaco Mail** (danaco-data) — `src/eadmin/klient.ts` przez bibliotekę `ws`;
>   env w jednostce `danaco-mail.service`: `EADMIN_WS_URL=wss://10.66.0.1:8790`
>   + `EADMIN_TLS_CA/CERT/KEY` (materiał: `server/tls/`, cert `CN=danaco-mail`);
> - **Danaco Lynx** (danaco-system) — `app/eadmin-rdzen.js` przez bibliotekę `ws`;
>   materiał w `/danaco-server/danaco-projects/danaco-lynx/repositories/danaco-lynx/tls/` (cert `CN=danaco-lynx`), znane adresy
>   rdzenia podnoszone automatycznie do `wss://` (zmiana aktywna od następnego
>   startu aplikacji desktop);
> - **aplikacja mobilna** (`eadmin-mobile/src/ts/polaczenie.ts`) — NIE przełączona
>   (APK niezbudowany); wymaga certu `klient-mobilna` i obsługi wss przed wydaniem.
> Rollback: pkt 5 procedury niżej (usunięcie `Environment=` + powrót klientów na `ws`).

Kanał WS rdzenia (`ws://10.66.0.1:8790`) biegnie wyłącznie przez WireGuard i jest
chroniony tokenami — mTLS to **obrona w głębi** (drugi, kryptograficzny czynnik
per klient). Obsługa jest **gotowa i przetestowana** (port 8795, silnik `atrapa`):
klient z certyfikatem podpisanym lokalnym CA dostaje powitanie, klient bez
certyfikatu jest odrzucany (`TLSV13_ALERT_CERTIFICATE_REQUIRED`), klient czystym
tekstem jest odrzucany. **Produkcyjny nasłuch 8790 nadal działa czystym `ws://`**
— domyślnie mTLS jest WYŁĄCZONE.

### Materiał kryptograficzny — `konfiguracja/tls/` (katalog 0700, pliki 0600)
| Plik | Rola |
|------|------|
| `ca.crt` / `ca.klucz` | lokalne CA „Danaco eAdmin CA (WG)" (EC P-256, 10 lat) |
| `serwer.crt` / `serwer.klucz` | cert serwera, SAN: `10.66.0.1`, `127.0.0.1`, `danaco-system`, `localhost` (1095 dni) |
| `klient-mail.crt` / `.klucz` | cert klienta Danaco Mail (CN=danaco-mail, 1095 dni) |
| `klient-lynx.crt` / `.klucz` | cert klienta Danaco Lynx (CN=danaco-lynx, 1095 dni) |

Nowy cert kliencki (np. dla aplikacji mobilnej):
```bash
cd /danaco-server/danaco-projects/danaco-pilot/environments/production/data/eadmin-core/config/tls
openssl ecparam -name prime256v1 -genkey -noout -out klient-mobilna.klucz
openssl req -new -key klient-mobilna.klucz \
  -subj "/O=Danaco Group/OU=eadmin-klienci/CN=danaco-mobilna" -out /tmp/k.csr
openssl x509 -req -in /tmp/k.csr -CA ca.crt -CAkey ca.klucz -sha256 -days 1095 \
  -extfile klient.ext -out klient-mobilna.crt && rm /tmp/k.csr
chmod 600 klient-mobilna.klucz klient-mobilna.crt
```

### Strona serwera
- Flaga `--tls` (albo `Environment=DANACO_EADMIN_TLS=1` w jednostce systemd),
  opcjonalnie `--tls-katalog` (domyślnie `konfiguracja/tls`).
- Wymogi twarde: TLS ≥ 1.2, `CERT_REQUIRED` (bez ważnego certu klienta brak
  połączenia); brak któregoś pliku materiału = odmowa startu (nigdy „TLS bez
  weryfikacji"). Token pozostaje DRUGĄ warstwą uwierzytelnienia (bez zmian).

### Strona klienta (`klient_ws.py`)
```python
KlientRdzenia('10.66.0.1', 8790, token=TOKEN, tls=True,
              tls_ca='.../tls/ca.crt',
              tls_cert='.../tls/klient-mail.crt',
              tls_klucz='.../tls/klient-mail.klucz',
              tls_nazwa='10.66.0.1')   # nazwa/IP z SAN certu serwera
```

### Procedura włączenia (okno serwisowe, krok po kroku)
1. **Rozdaj materiał klientom**: na danaco-data (Danaco Mail) skopiuj `ca.crt`
   oraz `klient-mail.crt`/`klient-mail.klucz` (scp na `10.66.0.2`, prawa 0600)
   i przygotuj klienta na `wss` + certyfikat (konfiguracja aplikacji Mail).
2. **Test na 8795** (bez dotykania produkcji):
   `python3 serwer.py --port 8795 --host 127.0.0.1 --silnik atrapa --tls`
   — klient z certem musi dostać powitanie, klient bez certu musi zostać
   odrzucony. Po teście ubić proces i sprawdzić, że port jest wolny.
3. **Włączenie produkcyjne**: w `danaco-eadmin-core.service` dodać
   `Environment=DANACO_EADMIN_TLS=1`, potem `sudo systemctl daemon-reload`
   i restart usługi **wyłącznie decyzją Operatora, w uzgodnionym oknie**
   (restart zrywa na moment połączenia klientów; sesja Claude wraca przez
   `--resume` z `konfiguracja/ostatnia-sesja`).
4. **Health-check**: w logu usługi `mTLS WŁĄCZONE` i
   `nasłuch wss (mTLS)://10.66.0.1:8790`; klient z certem łączy się i dostaje
   powitanie; klient bez certu jest odrzucany; `{"typ":"zdrowie"}` zwraca ok.
5. **Rollback**: usunąć `Environment=DANACO_EADMIN_TLS=1`, `daemon-reload`,
   restart — powrót do czystego `ws://` (klienci muszą wrócić na `ws`).

## Wdrożenie (systemd — wykonuje e-Administrator)
Plik `danaco-eadmin-core.service`: `User=ubuntu`, start po WireGuard
(`After=…wg-quick@wg0.service`), `Restart=always`. **NIE instalujemy** go w tym
zadaniu. Docelowo:
```bash
sudo cp danaco-eadmin-core.service /etc/systemd/system/
sudo systemctl daemon-reload && sudo systemctl enable --now danaco-eadmin-core
```
Przed startem: utwórz `konfiguracja/klienci.json` (z `klienci.przyklad.json`)
i zapewnij zapisywalność `pamiec-eadmin` oraz `dziennik/` dla konta `ubuntu`
(w jednostce: `ReadWritePaths`).

## Ryzyka bezpieczeństwa
- **Tokeny w `klienci.json`** to sekret w pliku — trzymany poza repo (`.gitignore`),
  ustaw prawa `0600`. Wyciek tokenu `operator` = pełny dostęp do sesji i **zapisu
  pamięci**; rozważ mTLS/rotację. Token `obserwator` jest RO (mniejszy promień
  rażenia).
- **Jedna globalna sesja**: wszyscy klienci widzą ten sam strumień i pamięć —
  zgodne z wizją M1, ale brak izolacji kanałów (świadomie).
- **Zapis pamięci** rozszerza powierzchnię: łagodzony walidacją nazw (anty-
  traversal), limitem rozmiaru, atomowością i wymogiem roli `operator`. Zapis
  dotyczy WYŁĄCZNIE katalogu pamięci — model nie ma prawa Write/Bash.
- **Dziennik** świadomie nie zawiera sekretów, ale zawiera treść poleceń/odpowiedzi
  (skróconą) — traktuj katalog `dziennik/` jak dane wrażliwe (prawa dostępu).
- **Kodek WS własny** (minimalny RFC 6455) — pokrywa potrzeby, nie jest pełną
  implementacją (np. brak twardej walidacji ramek sterujących > 125 B). Nasłuch
  jest ograniczony do `127.0.0.1`/`10.66.0.1`; `0.0.0.0` twardo odrzucany.
- **Autonomia (F6)** rozszerza powierzchnię o biegi bez człowieka na łączu.
  Łagodzone: domyślnie wszystko wyłączone (pusty `harmonogram.json`), podwójny
  przełącznik (globalny + per-zadanie), profil silnika RO, twardy zakaz operacji
  nieodwracalnych bez `zezwol_nieodwracalne`, pełne logowanie. **Ryzyka do
  pilnowania przy włączaniu:** (a) pętla poleceń przy bardzo krótkim interwale —
  chroni kolejka (jeden bieg naraz) i limit kolejki, ale krótkie interwały
  generują koszt/zużycie; (b) inbox wyzwalaczy to **zdalny wektor sterowania** —
  kto może pisać do `konfiguracja/inbox/`, ten steruje e-Administratorem: trzymaj
  prawa `0700`/`0600` i włączaj tylko na zaufanym hoście; (c) `zezwol_nieodwracalne`
  i `rola_wymagana: operator` włączaj tylko świadomie i z zawężonym `polecenie`.

## Konfiguracja Code CLI sesji
Program Claude, model, narzędzia, tryb uprawnień, ustawienia (`--settings`) i zmienne środowiska pochodzą z miejsca Code CLI `pilot/eadmin-core`
w `danaco-config` (`danaco-code-cli command pilot/eadmin-core`), pobieranego przy każdym tworzeniu i odtwarzaniu procesu. Rdzeń dokłada
`--input-format stream-json`, `--system-prompt-file`, `--resume` i `--add-dir` oraz katalog konfiguracji i token bieżącego konta z rotacji.
Niedostępne miejsce przerywa bieg zdarzeniem `blad` (`kod: wyjatek`) z przyczyną. Zmienne `DANACO_HUB_CLAUDE` i `DANACO_EADMIN_MODEL`, opcja `--model`
i plik `konfiguracja/ustawienia-ro.settings.json` przestały działać (do usunięcia po przepięciu).
