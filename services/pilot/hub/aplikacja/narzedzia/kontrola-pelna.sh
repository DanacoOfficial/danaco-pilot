#!/usr/bin/env bash
# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
# Pełna bateria kontroli — jedna po drugiej, nigdy równolegle.
#
# Dwa Chromium liczące axe na drzewie ośmiu tysięcy węzłów wchodzą sobie
# w drogę i kończą przekroczeniem czasu, dlatego kolejność jest szeregowa
# mimo że pomiary są niezależne. Całość trwa kilkanaście minut.
#
# Uruchomienie:  bash narzedzia/kontrola-pelna.sh
# Kod wyjścia: 0 — wszystko na miejscu, 1 — któryś pomiar wypadł poza normę.
set -u
cd "$(dirname "${BASH_SOURCE[0]}")/.." || exit 1

WYNIK=0
PORT=18930

krok() {
  local nazwa="$1"; shift
  echo
  echo "═══ $nazwa ═══"
  if "$@"; then
    return 0
  fi
  echo "  ✗ $nazwa — poza normą"
  WYNIK=1
}

nastepny_port() { PORT=$((PORT + 1)); echo "$PORT"; }

krok "świeżość budowy" python3 narzedzia/kontrola-budowy.py
krok "testy modułów"   node --test testy/*.test.js
krok "ucieczki"        python3 narzedzia/kontrola-ucieczek.py
krok "tokeny"          python3 narzedzia/kontrola-tokenow.py
krok "stylelint"       npx --no-install stylelint "assets/**/*.css" "zrodlo/**/*.css" "*.html"
krok "typy"            npx --no-install tsc --noEmit
krok "eslint"          npx --no-install eslint .

echo
echo "═══ składnia skryptów ═══"
for plik in *.js zrodlo/*.js; do
  [ -e "$plik" ] || continue
  node --check "$plik" >/dev/null 2>&1 || { echo "  ✗ $plik"; WYNIK=1; }
done
echo "  (brak wierszy powyżej = wszystkie pliki parsują się)"

krok "składnia powłok" python3 narzedzia/kontrola-skladni-powlok.py
krok "warstwy"         python3 narzedzia/kontrola-warstw.py "$(nastepny_port)"
krok "wstrzyknięcie"   python3 narzedzia/test-wstrzykniecia.py
krok "kontrast"        python3 narzedzia/kontrola-kontrastu.py "$(nastepny_port)"
krok "dostępność"      python3 narzedzia/kontrola-dostepnosci.py bateria "$(nastepny_port)"
krok "struktura"       python3 narzedzia/kontrola-struktury.py "$(nastepny_port)"
krok "miara wiersza"   python3 narzedzia/kontrola-miary.py "$(nastepny_port)"
krok "odmontowanie"    python3 narzedzia/kontrola-odmontowania.py "$(nastepny_port)"
krok "ładunek"         python3 narzedzia/kontrola-ladunku.py "$(nastepny_port)"
krok "pamięć"          python3 narzedzia/kontrola-pamieci.py "$(nastepny_port)"
krok "responsywność"   python3 narzedzia/kontrola-responsywnosci.py bateria "$(nastepny_port)"

# Pomiar postępu paczki FUND-02 — nie bramka, więc na końcu i bez wpływu
# na kod wyjścia. Liczba w tym miejscu daje się porównać z poprzednim przebiegiem.
echo
echo "═══ postęp modułów ═══"
python3 narzedzia/kontrola-modulow.py

echo
if [ "$WYNIK" -eq 0 ]; then
  echo "WSZYSTKO NA MIEJSCU"
else
  echo "COŚ WYPADŁO POZA NORMĘ — patrz wiersze oznaczone ✗"
fi
exit "$WYNIK"
