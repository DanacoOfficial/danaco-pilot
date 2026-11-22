#!/usr/bin/env bash
# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
# Owijka cron dla healthcheck-mcp.sh: przy awarii zostawia flagę + wpis w logu;
# przy powrocie do sprawności kasuje flagę. Log trzyma tylko zdarzenia (nie każdy OK).
#
# ODPORNOŚĆ NA FAŁSZYWE ALARMY (2026-07):
#  1) LEKKI pre-check portu MCP zanim odpalimy ciężki test przez `claude -p`.
#     Żywy serwer odpowiada na HTTP (u nas 401 „Brak uprawnienia." bez tokenu) —
#     dla sondy liczy się SAM fakt odpowiedzi HTTP, nie jej treść. Brak połączenia
#     (curl http_code=000 / timeout) = realna niedostępność portu.
#  2) HISTEREZA: flagę/alarm ustawiamy dopiero po MIN_AWARIE kolejnych
#     niepowodzeniach (licznik w pliku _mcp_licznik), a nie po jednym timeoutcie
#     ciężkiego testu przy żywym porcie. Sukces zeruje licznik.
LOG=/danaco-server/danaco-projects/danaco-pilot/environments/production/current/services/pilot/hub/automatyzacja/healthcheck-mcp.log
FLAGA=/danaco-server/danaco-projects/danaco-pilot/environments/production/current/services/pilot/hub/automatyzacja/_mcp_niedostepny.flag
LICZNIK=/danaco-server/danaco-projects/danaco-pilot/environments/production/current/services/pilot/hub/automatyzacja/_mcp_licznik
# Port MCP po przeprowadzce: usługa danaco-mcp na 127.0.0.1:8766 (dawny 8760 nie istnieje; audyt 07.10.2026).
SONDA_URL="${DANACO_SONDA_URL:-http://127.0.0.1:8766/mcp}"
MIN_AWARIE=2
TS=$(date -u +'%Y-%m-%dT%H:%M:%SZ')

# Legenda zgodna z RZECZYWISTYMI kodami wyjścia healthcheck-mcp.sh
#   3=timeout / 4=autoryzacja(401) / 5=niejednoznaczny / 6=brak claude
# oraz kodem pre-checku owijki:
#   7=port MCP nie odpowiada (pre-check)
LEGENDA="3=timeout / 4=autoryzacja(401) / 5=niejednoznaczny / 6=brak claude / 7=port MCP nie odpowiada"

# Pre-check żywotności portu: żywy = otrzymaliśmy jakikolwiek kod HTTP (1xx-5xx);
# martwy = 000 / brak połączenia / timeout sondy.
sonda_zywa() {
    local code
    code=$(curl -s -o /dev/null -m 5 -w '%{http_code}' "$SONDA_URL" 2>/dev/null)
    case "$code" in
        [1-5][0-9][0-9]) return 0 ;;
        *)               return 1 ;;
    esac
}

biezacy_licznik() {
    local n
    n=$(cat "$LICZNIK" 2>/dev/null)
    [[ "$n" =~ ^[0-9]+$ ]] || n=0
    printf '%s' "$n"
}

sukces() {
    rm -f "$LICZNIK"
    if [ -f "$FLAGA" ]; then
        echo "$TS  OK — MCP znów dostępny (flaga skasowana)" >> "$LOG"
        rm -f "$FLAGA"
    fi
    exit 0
}

niepowodzenie() {
    local kod="$1" n
    n=$(biezacy_licznik); n=$((n + 1))
    printf '%s' "$n" > "$LICZNIK"
    if [ "$n" -ge "$MIN_AWARIE" ]; then
        # Wpis AWARIA tylko przy przejściu w stan awarii (gdy flagi jeszcze nie ma),
        # żeby log nie „falował" przy dłuższej niedostępności.
        [ -f "$FLAGA" ] || echo "$TS  AWARIA — healthcheck MCP exit=$kod (n=$n) ($LEGENDA)" >> "$LOG"
        echo "$TS exit=$kod n=$n" > "$FLAGA"
    fi
    exit "$kod"
}

# 1) LEKKI pre-check — jeśli port nie odpowiada, to realna niedostępność (kod 7).
if ! sonda_zywa; then
    niepowodzenie 7
fi

# 2) Port żyje → dopiero teraz CIĘŻKI test z perspektywy klienta.
if /danaco-server/danaco-projects/danaco-core/serwer-mcp-stdio/healthcheck-mcp.sh >/dev/null 2>&1; then
    sukces
else
    KOD=$?
    niepowodzenie "$KOD"
fi
