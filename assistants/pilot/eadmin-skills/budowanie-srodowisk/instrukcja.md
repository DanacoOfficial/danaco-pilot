<!-- Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved. -->
<!-- Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl -->
<!-- https://github.com/DanacoOfficial | support@danaco-group.pl -->
# Kompetencja: Budowanie środowisk i usług

Cel: postawić usługę na serwerze tak, by była **trwała** (przeżywa restart i
wylogowanie), miała **jasny plan portów**, **health-check** i nie psuła sąsiadów
— wzorem wdrożenia Danaco Hotmail (Stalwart na `danaco-system`).

## Zasada nadrzędna
DIAGNOZA I KOPIA PRZED ZMIANĄ. Zanim cokolwiek uruchomisz na serwerze:
1. Sprawdź, co już działa: `systemctl status`, `ss -tlnp` (zajęte porty),
   `journalctl -u <usluga>`.
2. Zrób **kopię obok** każdego pliku konfiguracji, który ruszasz
   (`cp -p <plik> <plik>.przed-<opis>-RRRRMMDD`, także `.env`). Archiwów tar.gz
   na serwerze nie tworzysz: jedyną kopią danych jest Veeam (polityka właściciela
   z 03.10.2026), kopie doraźne całych katalogów tylko po zgodzie właściciela.
3. UPRZEDŹ operatora o skutkach (zwłaszcza o restartach i zajmowaniu portów).

## Trwałość: nigdy `nohup`, zawsze systemd
Lekcja Hotmaila: proces uruchomiony `nohup` w cgroup Huba **zginął przy restarcie
Huba**. Usługi produkcyjne stawiaj jako unit systemd — własny cgroup, auto-restart,
start przy bootcie.

Szkielet unita (`/etc/systemd/system/<usluga>.service`):
```ini
[Unit]
Description=Danaco <usluga>
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=<uzytkownik>
WorkingDirectory=/danaco-server/danaco-projects/<projekt>/environments/<etap>/app
ExecStart=/usr/bin/python3 serwer.py --port <port> --host 127.0.0.1
Restart=on-failure
RestartSec=3
# Porty < 1024 bez roota:
# AmbientCapabilities=CAP_NET_BIND_SERVICE

[Install]
WantedBy=multi-user.target
```
Instalacja:
```bash
sudo cp <usluga>.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now <usluga>.service
systemctl status <usluga>.service --no-pager
```
Uwaga o uprawnieniach: porty < 1024 (25/465/587/993) wymagają
`AmbientCapabilities=CAP_NET_BIND_SERVICE`; w powłoce z `NoNewPrivileges=1`
sudo nie zadziała bez zdjęcia bariery przez operatora.

## Plan portów (ustal PRZED startem)
- Wypisz porty i nasłuchy z góry, unikając kolizji (Hotmail: https na
  `127.0.0.1:8443`, bo `:443` zajmuje Caddy).
- **Nasłuch najwęższy z możliwych**: `127.0.0.1` i sieć WireGuard `10.66.0.1`;
  `0.0.0.0` tylko świadomie i tylko dla usług publicznych. Rdzeń wręcz twardo
  odrzuca `0.0.0.0`.
- Zapory: otwieraj punktowo, np. `sudo ufw allow 587/tcp`, a usługi wewnętrzne
  tylko na interfejsie WG: `sudo ufw allow in on wg0 to any port 2580 proto tcp`.
- Sekrety (tokeny, hasła) w pliku `0600`, poza repo.

## Health-check (bez tego usługa nie jest „gotowa")
Po starcie POTWIERDŹ działanie realnym testem, nie samą deklaracją:
- HTTP: `curl -sS -o /dev/null -w '%{http_code}\n' http://127.0.0.1:<port>/…`
  (spodziewany kod, np. 200 dla zdrowia, 401 dla chronionego API — jak w Hotmailu).
- TCP/TLS: `ss -tlnp` (nasłuch), `openssl s_client -connect host:993` (TLS).
- Log: `journalctl -u <usluga> -n 50 --no-pager` — brak pętli restartów.
Zapisz oczekiwane wyniki w dokumentacji usługi, by health-check był powtarzalny.

## Restart i sąsiedzi
- Restart usługi/Huba potrafi **ubić procesy w tym samym cgroup** — zaplanuj
  okno, uprzedź, i rób to SAM (nie zlecaj agentowi).
- Po restarcie ZAWSZE uruchom health-check ponownie.

## Procedura wdrożenia (skrót)
1. Diagnoza (status, porty, logi) + kopia zapasowa + `.env.bak`.
2. Plan portów i nasłuchów; sekrety `0600`.
3. Unit systemd → `daemon-reload` → `enable --now`.
4. Zapora (UFW) punktowo.
5. Health-check (HTTP/TCP/TLS/log) — potwierdź osobiście.
6. Krótka notatka do pamięci: `<usluga>-wdrozona-RRRR-MM-DD.md` (porty, testy,
   co zostało: TLS produkcyjny, DNS, itp.).

## Zwrotka
Podaj: nazwę unita i stan (`active`), listę portów/nasłuchów, wyniki health-checku
(z kodami), utworzone kopie zapasowe oraz pozostałości (np. „TLS self-signed do
wymiany po przełączeniu DNS").
