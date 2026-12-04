#!/usr/bin/env bash
# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
# =============================================================================
# statusline-guardrail.sh — pasek stanu sesji interaktywnej Claude Code
# uruchomionej wprost w katalogu Hub (/danaco-server/danaco-projects/danaco-pilot/environments/production/current/services/pilot/hub).
#
# Cel: widoczne potwierdzenie, że projektowy guardrail (.claude/settings.json
# z sekcją permissions.deny) jest wczytany i chroni .env, konfiguracja/,
# aplikacja/, Katalog spraw procesowych/ oraz akta e-admina.
#
# Wywoływany przez Claude Code z konfiguracji "statusLine" (typ command).
# Na wejściu (stdin) dostaje JSON opisu sesji — pochłaniamy go i nie zależymy
# od jego zawartości, żeby pasek był niezawodny.
#
# Danaco Core CRS / © Danaco Holding Group
# =============================================================================
set -euo pipefail

# Pochłonięcie JSON-a wejściowego (bez tego niektóre wersje mogą blokować się
# na niezczytanym stdin). Błędy ignorujemy — pasek ma zawsze się wypisać.
cat >/dev/null 2>&1 || true

printf 'DANACO HUB · guardrail projektu'
