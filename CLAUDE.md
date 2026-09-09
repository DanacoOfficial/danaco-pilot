# Danaco Hub — aplikacja operatora (Danaco LexAI Pro)

Aplikacja webowa operatora systemu Danaco LexAI Pro. Wdrożenie na
**danaco-system**: `/srv/danaco/danaco-hub/aplikacja/aplikacja` (usługa `danaco-hub`,
nasłuch 127.0.0.1:18765; wystawienie przez odwrotne proxy Caddy — po
decyzji Operatora o subdomenie). UI: `DanacoHub.redesign.html` (ładuje
wyłącznie `*.redesign.js`).

## Pochodzenie i zakres adaptacji
To środowisko jest adaptacją zatwierdzonej przez Operatora aplikacji Hub
z poprzedniej edycji. W adaptacji:
- usunięto dane klientów i sekrety (vault, biblioteka, konta poczty, logi,
  klucze) — objęte `.gitignore`; nie należą do repozytorium,
- ścieżki systemowe wyłącznie ze zmiennych środowiskowych (bez zaszytych
  `/srv/danaco/app|mcp`),
- most z silnikiem pojednany z warstwą integracji `hub/integracja/`
  (jeden kanał skrzynki zleceń).

## Most z systemem (jeden kanał)
Operator składa zlecenia w aplikacji Hub → katalog skrzynki zleceń
(`DANACO_HUB_ZLECENIA`, domyślnie `/srv/danaco/danaco-hub/aplikacja/zlecenia`). Obserwator
`hub/integracja/obserwator_zlecen.py` (usługa `danaco-hub-obserwator`)
uruchamia bezokienkowo Claude Code (`claude -p`, autoryzacja subskrypcją,
bez klucza API) na module umiejętności `most-hub`, po czym odkłada wynik do
skrzynki wyników (`DANACO_HUB_WYNIKI`, domyślnie `/srv/danaco/danaco-hub/aplikacja/wyniki`).
Odbicie stanu spraw do magazynu Hub: `hub/integracja/odbicie_stanu.py`.
Stan sprawy — jedyne źródło prawdy — w repertorium serwera MCP
(`/srv/danaco/danaco-hub/repertorium/sprawy/*/pliki-rej/`).

## Zmienne środowiskowe (plik `/srv/danaco/danaco-hub/aplikacja/.env`, poza repozytorium)
- `DANACO_REPERTORIUM` — repertorium akt (jedno źródło prawdy),
- `DANACO_HUB_ZLECENIA` / `DANACO_HUB_WYNIKI` — skrzynki zleceń i wyników,
- `DANACO_MCP_INBOX` / `DANACO_MCP_OUTBOX` — wskazane na te same skrzynki
  (jeden kanał backendu i obserwatora),
- `DANACO_HUB_MAGAZYN` — magazyn spraw aplikacji Hub,
- `DANACO_SERWER_SZABLONY` — katalog szablonów pisma serwera MCP.

## Zasady
- Sekrety wyłącznie w `/srv/danaco/danaco-hub/aplikacja/.env` (token, hasło operatora, konta
  poczty) — nigdy w kodzie ani w repozytorium.
- Dane runtime (magazyn spraw, biblioteka, skany, logi) poza repozytorium.
- Pliki `*.legacy.js` i bliźniaki nieaktywne — do usunięcia przy dalszym
  porządkowaniu; UI żywe to `*.redesign.js`.
