#!/usr/bin/env bash
# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
# Smoke-test rdzenia danaco-eadmin-core (wersja utwardzona).
# Uruchamia rdzeń na porcie testowym (tylko 127.0.0.1) i sprawdza:
#   1) strumień "napisz PONG",
#   2) stan + zdrowie (health-check),
#   3) odczyt pamięci,
#   4) ZAPIS pamięci (do katalogu TESTOWEGO w /tmp — NIGDY prawdziwej pamięci),
#   5) role: obserwator NIE może zlecić polecenia (RO),
#   6) dziennik biegów (jsonl) — powstał i zawiera wpis.
# Domyślnie SILNIK=atrapa (deterministycznie, bez zużycia subskrypcji).
# Aby przetestować prawdziwy Claude:  SILNIK=claude ./smoke_test.sh
set -u
BAZA="$(cd "$(dirname "$0")" && pwd)"
PORT="${PORT:-8799}"
SILNIK="${SILNIK:-atrapa}"
PY="${PY:-python3}"
LOG="$(mktemp)"

# Izolowane katalogi TESTOWE (pamięć, dziennik, klienci) — sprzątane na końcu.
TMP="$(mktemp -d /tmp/eadmin-smoke.XXXXXX)"
PAMIEC_TEST="$TMP/pamiec"
DZIENNIK_TEST="$TMP/dziennik"
KLIENCI_TEST="$TMP/klienci.json"
mkdir -p "$PAMIEC_TEST" "$DZIENNIK_TEST"

# Token operatora bierzemy z realnej konfiguracji (wsteczna kompatybilność),
# a token obserwatora definiujemy w testowym klienci.json.
TOKEN_OP="$(cat "$BAZA/konfiguracja/token" 2>/dev/null)"
TOKEN_OBS="obserwator-token-testowy-0001"
cat >"$KLIENCI_TEST" <<JSON
{"klienci":[{"nazwa":"obserwator-test","token":"$TOKEN_OBS","rola":"obserwator"}]}
JSON

sprzatnij() {
    kill "$PID" 2>/dev/null
    rm -rf "$TMP" "$LOG" 2>/dev/null
}
trap sprzatnij EXIT

echo "== smoke-test danaco-eadmin-core (silnik=$SILNIK, port=$PORT) =="
echo "   pamięć TEST:  $PAMIEC_TEST"
echo "   dziennik TEST:$DZIENNIK_TEST"

DANACO_EADMIN_MEMORY="$PAMIEC_TEST" \
"$PY" "$BAZA/serwer.py" --silnik "$SILNIK" --host 127.0.0.1 \
    --port "$PORT" --katalog /danaco-server/danaco-projects --limit-s 120 \
    --klienci "$KLIENCI_TEST" --dziennik "$DZIENNIK_TEST" \
    >"$LOG" 2>&1 &
PID=$!

for _ in $(seq 1 40); do
    grep -q 'GOTOWY' "$LOG" && break
    sleep 0.25
done
echo "--- log startu rdzenia ---"; cat "$LOG"; echo "--------------------------"

BLEDY=0

echo "== 1) polecenie 'napisz PONG' (operator) =="
"$PY" "$BAZA/klient_test.py" --host 127.0.0.1 --port "$PORT" \
    --token "$TOKEN_OP" --polecenie "napisz PONG" --oczekuj "PONG"
[ $? -eq 0 ] || BLEDY=$((BLEDY+1))

echo "== 2) zdrowie (health-check) =="
"$PY" "$BAZA/klient_test.py" --host 127.0.0.1 --port "$PORT" \
    --token "$TOKEN_OP" --zdrowie || BLEDY=$((BLEDY+1))

echo "== 3) pamiec (lista) =="
"$PY" "$BAZA/klient_test.py" --host 127.0.0.1 --port "$PORT" \
    --token "$TOKEN_OP" --pamiec || BLEDY=$((BLEDY+1))

echo "== 4) ZAPIS pamięci (operator) — do katalogu TESTOWEGO =="
"$PY" "$BAZA/klient_test.py" --host 127.0.0.1 --port "$PORT" \
    --token "$TOKEN_OP" --pamiec-zapisz "fakt-testowy-smoke" \
    --tytul "Fakt testowy" --tresc "To jest zapis ze smoke-testu."
if [ $? -eq 0 ] && [ -f "$PAMIEC_TEST/fakt-testowy-smoke.md" ]; then
    echo "   [OK] plik notatki powstał:"
    sed 's/^/       /' "$PAMIEC_TEST/fakt-testowy-smoke.md"
else
    echo "   [BŁĄD] notatka nie powstała"; BLEDY=$((BLEDY+1))
fi

echo "== 4b) ochrona przed path traversal (nazwa '../wyjscie') =="
"$PY" "$BAZA/klient_test.py" --host 127.0.0.1 --port "$PORT" \
    --token "$TOKEN_OP" --pamiec-zapisz "../wyjscie" --tresc "x" >/dev/null 2>&1
if [ -f "$TMP/wyjscie.md" ] || [ -f "$TMP/wyjscie" ]; then
    echo "   [BŁĄD] path traversal PRZESZEDŁ!"; BLEDY=$((BLEDY+1))
else
    echo "   [OK] path traversal odrzucony (brak pliku poza katalogiem pamięci)"
fi

echo "== 5) rola obserwator: odczyt OK, polecenie ZABRONIONE =="
"$PY" "$BAZA/klient_test.py" --host 127.0.0.1 --port "$PORT" \
    --token "$TOKEN_OBS" --stan >/dev/null && echo "   [OK] obserwator: stan RO"
"$PY" "$BAZA/klient_test.py" --host 127.0.0.1 --port "$PORT" \
    --token "$TOKEN_OBS" --polecenie "napisz PONG" >/dev/null 2>&1
if [ $? -ne 0 ]; then
    echo "   [OK] obserwator: polecenie odrzucone (brak uprawnień)"
else
    echo "   [BŁĄD] obserwator zdołał zlecić polecenie!"; BLEDY=$((BLEDY+1))
fi

echo "== 6) dziennik biegów (jsonl) =="
PLIK_DZ="$(ls "$DZIENNIK_TEST"/biegi-*.jsonl 2>/dev/null | head -1)"
if [ -n "$PLIK_DZ" ] && grep -q '"zdarzenie": "bieg"' "$PLIK_DZ"; then
    echo "   [OK] dziennik zawiera wpisy biegów: $PLIK_DZ"
    echo "   ostatni wpis:"; tail -1 "$PLIK_DZ" | sed 's/^/       /'
else
    echo "   [BŁĄD] brak wpisów w dzienniku"; BLEDY=$((BLEDY+1))
fi

echo
if [ "$BLEDY" -eq 0 ]; then
    echo "SMOKE-TEST: ZALICZONY (wszystkie kontrole OK)"
    exit 0
else
    echo "SMOKE-TEST: NIEZALICZONY ($BLEDY błąd(ów))"
    exit 1
fi
