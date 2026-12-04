#!/usr/bin/env bash
# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
# Zbieranie surowego stanu środowiska — WYŁĄCZNIE ODCZYT.
# Nie modyfikuje usług ani konfiguracji. Wynik idzie na stdout; raport końcowy
# redaguje e-Administrator na podstawie tych danych (patrz instrukcja.md).
#
# Użycie:  zbierz-stan.sh [usluga1 usluga2 ...]
# Domyślne usługi Danaco można nadpisać argumentami.
set -u

USLUGI=("${@:-danaco-hub danaco-mail danaco-hotmail danaco-eadmin-core}")
# rozbij domyślny łańcuch na tablicę, jeśli nie podano argumentów
if [ "$#" -eq 0 ]; then
  read -r -a USLUGI <<< "danaco-hub danaco-mail danaco-hotmail danaco-eadmin-core"
fi

sekcja() { printf '\n===== %s =====\n' "$1"; }

sekcja "DATA"
date -u '+%Y-%m-%d %H:%M:%S UTC'

sekcja "USLUGI (systemd)"
for u in "${USLUGI[@]}"; do
  if command -v systemctl >/dev/null 2>&1; then
    stan=$(systemctl is-active "$u" 2>/dev/null || echo "brak")
    printf '%-24s %s\n' "$u" "$stan"
  else
    printf '%-24s %s\n' "$u" "systemctl-niedostepny"
  fi
done

sekcja "PORTY NASLUCHUJACE (ss -tlnp)"
if command -v ss >/dev/null 2>&1; then
  ss -tlnp 2>/dev/null || ss -tln 2>/dev/null
else
  echo "ss niedostepny"
fi

sekcja "DYSK (df -h)"
df -h 2>/dev/null | grep -vE '^(tmpfs|udev|overlay)' || df -h

sekcja "PAMIEC (free -h)"
free -h 2>/dev/null || echo "free niedostepny"

sekcja "SWIEZE BLEDY (journalctl -p err, ostatnia godzina)"
if command -v journalctl >/dev/null 2>&1; then
  journalctl -p err --since '1 hour ago' -n 30 --no-pager 2>/dev/null \
    || echo "brak dostepu do journalctl"
else
  echo "journalctl niedostepny"
fi

sekcja "KONIEC"
