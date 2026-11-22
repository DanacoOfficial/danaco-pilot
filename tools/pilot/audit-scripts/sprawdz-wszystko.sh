#!/usr/bin/env bash
# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
# Jedno polecenie uruchamiające wszystkie kontrole modułu Danaco Pilot.
# Kod wyjścia 1, gdy którakolwiek nie przechodzi — nadaje się do pre-commit i CI.
#
#   ./sprawdz-wszystko.sh [adres]
#
# Domyślnie sprawdza podgląd z żywym zapleczem (posrednik.py na 8612).
#
# Kontrole są od siebie niezależne, więc biegną ROWNOLEGLE (po LIMIT naraz),
# ale wypisywane są w kolejności zgłoszenia — wynik czyta się tak samo, a
# czekanie skraca się kilkukrotnie. Seryjnie zestaw rósł do ~3 minut, czyli
# do progu, powyżej którego przestaje być uruchamiany przed zmianą.
set -u

ADRES="${1:-http://127.0.0.1:8612/index.html}"
PY=/danaco-server/danaco-services/runtimes/venv-hub/bin/python3
KATALOG="$(cd "$(dirname "$0")" && pwd)"
LIMIT="${ROWNOLEGLE:-6}"
ROBOCZY=$(mktemp -d)
trap 'rm -rf "$ROBOCZY"' EXIT

NAZWY=()
NUMER=0

# Zgłasza kontrolę do wykonania i od razu ją startuje w tle.
uruchom() {
  local nazwa="$1" plik="$2"
  NAZWY+=("$nazwa")
  local n=$NUMER
  NUMER=$((NUMER + 1))
  # Zapora współbieżności: czekaj, aż zwolni się miejsce.
  while [ "$(jobs -rp | wc -l)" -ge "$LIMIT" ]; do wait -n 2>/dev/null || break; done
  {
    if wynik=$("$PY" "$KATALOG/$plik" "$ADRES" 2>&1); then
      echo OK > "$ROBOCZY/$n.stan"
    else
      echo ZLE > "$ROBOCZY/$n.stan"
      echo "$wynik" | tail -6 | sed 's/^/      /' > "$ROBOCZY/$n.tresc"
    fi
  } &
}

echo "Kontrola modułu — $ADRES"
echo
uruchom "brama wyglądu"      sprawdz.py
uruchom "zachowanie"          proba-zachowania-modulu.py
uruchom "wysyłka i strumień"  proba-strumienia.py
uruchom "zatrzymanie biegu"   proba-stop.py
uruchom "trwałość po F5"      proba-trwalosci.py
uruchom "otwieranie sesji"    proba-sesji.py
uruchom "ustawienia"          proba-ustawien.py
uruchom "motyw i klawiatura"  proba-motyw-klawiatura.py
uruchom "zdarzenia biegu"      proba-zdarzen.py
uruchom "panele"              proba-paneli.py
uruchom "załącznik"           proba-zalacznika.py
uruchom "brak zaplecza"       proba-bez-zaplecza.py
uruchom "szczelność"          proba-szczelnosci.py
uruchom "schowek"             proba-schowka.py
uruchom "biblioteka"          proba-biblioteki.py
uruchom "zrzut katalogu"      proba-udostepnien.py
uruchom "cofanie biegu"       proba-cofania.py
uruchom "podgląd zmian"       proba-zmian.py
uruchom "konta modeli"        proba-kont.py
uruchom "odwzorowania API"    proba-odwzorowan.py
uruchom "trudna treść"        proba-trudnej-tresci.py
uruchom "ognisko w oknie"     proba-ogniska.py
uruchom "widoczność ogniska" proba-widocznosci-ogniska.py
uruchom "menu z klawiatury"   proba-menu-klawiatura.py
uruchom "orientacja i ruch"   proba-orientacji.py
uruchom "brak magazynu"       proba-bez-magazynu.py
uruchom "powiększony tekst"  proba-powiekszenia.py
uruchom "selektory kontroli"  audyt-selektorow.py
uruchom "żetony systemu"     sprawdz-zetony.py
uruchom "formatowanie treści" proba-formatowania.py
uruchom "podwójny czat"      proba-kolumn-duo.py
uruchom "pola zaplecza"       proba-pol-zaplecza.py
uruchom "pola zdarzeń"        audyt-pol.py
uruchom "gęstość list"        proba-gestosci.py
uruchom "panel zadań"         proba-zadan.py
uruchom "stany normalne"      proba-stanow.py
uruchom "spójne zamykanie"    proba-zamkniecia.py
uruchom "hierarchia nagłówków" proba-hierarchii.py
uruchom "dowód reguł bramy"   dowod-regul.py

wait

BLEDY=0
for n in "${!NAZWY[@]}"; do
  nazwa="${NAZWY[$n]}"
  # Dopełnienie liczone po ZNAKACH, nie po bajtach: polskie litery zajmują
  # po dwa bajty i przy dopełnianiu bajtowym kolumny się rozjeżdżają.
  dl=$(printf '%s' "$nazwa" | wc -m)
  printf '%s%*s ' "$nazwa" "$((23 - dl))" ''
  if [ "$(cat "$ROBOCZY/$n.stan" 2>/dev/null)" = OK ]; then
    echo "OK"
  else
    echo "NIE PRZESZŁO"
    cat "$ROBOCZY/$n.tresc" 2>/dev/null
    BLEDY=$((BLEDY + 1))
  fi
done

echo
if [ "$BLEDY" -gt 0 ]; then
  echo "NIE PRZESZŁO: $BLEDY"
  exit 1
fi
echo "WSZYSTKO PRZESZŁO"
