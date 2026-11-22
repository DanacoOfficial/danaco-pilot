#!/usr/bin/env bash
# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
# ══════════════════════════════════════════════════════════════════════════
# Nadanie e-Administratorowi Danaco pełnego sudo na danaco-system.
# URUCHAMIA OPERATOR jako root:   sudo bash nadaj-sudo.sh
#
# e-Administrator NIE MOŻE tego wykonać sam — właśnie brak sudo jest tu barierą,
# a jego proces dziedziczy NoNewPrivileges z danaco-hub.service.
#
# ⚠️ TEN SKRYPT RESTARTUJE danaco-hub.service — czyli proces, w którym żyje
#    bieżąca sesja e-Administratora. Sesja na chwilę zniknie i wróci już z sudo.
#    To także ~kilkusekundowa przerwa aplikacji operatora (Hub).
# ⚠️ Obniża utwardzenie procesu Huba (patrz eadmin-sudo.conf). Świadomy wybór.
# ══════════════════════════════════════════════════════════════════════════
set -euo pipefail
KAT="$(cd "$(dirname "$0")" && pwd)"

if [ "$(id -u)" -ne 0 ]; then echo "Uruchom jako root: sudo bash nadaj-sudo.sh"; exit 1; fi

echo "[1/5] Kopia zapasowa bieżącego stanu..."
STAMP=$(date +%Y%m%d-%H%M%S)
mkdir -p "$KAT/_backup-$STAMP"
cp -a /etc/systemd/system/danaco-hub.service "$KAT/_backup-$STAMP/" 2>/dev/null || true
[ -f /etc/sudoers.d/danaco-eadmin ] && cp -a /etc/sudoers.d/danaco-eadmin "$KAT/_backup-$STAMP/" || true

echo "[2/5] Instaluję sudoers (walidacja visudo)..."
install -m 0440 -o root -g root "$KAT/danaco-eadmin.sudoers" /etc/sudoers.d/danaco-eadmin
visudo -cf /etc/sudoers.d/danaco-eadmin

echo "[3/5] Instaluję drop-in systemd zdejmujący NoNewPrivileges i pokrewne..."
install -d -m 0755 /etc/systemd/system/danaco-hub.service.d
install -m 0644 "$KAT/eadmin-sudo.conf" /etc/systemd/system/danaco-hub.service.d/eadmin-sudo.conf

echo "[4/5] daemon-reload..."
systemctl daemon-reload

echo "[5/5] Restart danaco-hub.service (sesja e-Administratora wróci z sudo)..."
systemctl restart danaco-hub.service
sleep 3
echo "--- weryfikacja: NoNewPrivs procesu Huba ---"
HUBPID=$(systemctl show -p MainPID --value danaco-hub.service)
echo "MainPID=$HUBPID"; grep -i nonewpriv /proc/$HUBPID/status 2>/dev/null || true
echo "GOTOWE. Po powrocie sesji e-Administrator sam sprawdzi: sudo -n true"
