<!-- Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved. -->
<!-- Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl -->
<!-- https://github.com/DanacoOfficial | support@danaco-group.pl -->
<p align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/assets/banner-dark.png">
  <img src=".github/assets/banner.png" alt="Danaco Pilot" width="100%">
</picture>
</p>

> **About.** Danaco Pilot: core of the e-Administrator (eadmin-core) with its skills — mirror of the danaco-server production setup. Part of [Danaco Official](https://github.com/DanacoOfficial), owned by Danaco Holding Group sp. z o.o. The documentation below is written in Polish.

# danaco-pilot/repository — monorepo projektu danaco-pilot

## Cel
Jedno repozytorium git projektu `danaco-pilot` (standard katalogów rozdz. 8) = GitHub `DanacoGroup/danaco-pilot` (prywatne,
gałąź `main`). Usługi i aplikacje działają z wydań tworzonych przez `danaco-managed-deploy --project` według przepisu
`deploy/`; mapa produktów, jednostek, adresów i kont jest w `README.md` katalogu projektu
(`/danaco-server/danaco-projects/danaco-pilot/README.md`).

## Kto korzysta
Sesje Danaco Agent prowadzące rozwój, `danaco-managed-deploy` (wydania z commita), konto `danaco-agent`
(push: `sudo danaco-git-push <katalog-klonu> origin main`).

## Wykaz
| Plik/katalog | Rola | Kto tworzy | Trwały |
|---|---|---|---|
| `README.md` | ten opis | Danaco Agent (G3) | tak |
| `.gitignore` | reguły wykluczeń według wzorca `template-monorepo` (dane, wydania, środowiska, sekrety) | sesje rozwoju | tak |
| `.gitleaksignore` | zatwierdzone wyjątki gitleaks (odciski fałszywych trafień) | sesje rozwoju | tak |
| `apps/` | aplikacje projektu (`apps/<produkt>/<aplikacja>`); opis `apps/README.md` | sesje rozwoju | tak |
| `assistants/` | asystenci projektu (instrukcje, pamięć, narzędzia); opis `assistants/README.md` | sesje rozwoju | tak |
| `deploy/` | przepis wydania dla `danaco-managed-deploy --project` (`release.conf`, `steps/`, `systemd/`) i konfiguracja wdrożeń; opis `deploy/README.md` | sesje rozwoju | tak |
| `services/` | usługi projektu (`services/<produkt>/<usługa>`) uruchamiane z wydania przez `environments/<etap>/current`; opis `services/README.md` | sesje rozwoju | tak |
| `tools/` | narzędzia pracy z projektem (skrypty administracyjne, budowy, kopii, kontroli), nie są częścią wydania usług; opis `tools/README.md` | sesje rozwoju | tak |

## Sprzątanie
Zawartość zarządzana przez git; gałęzie po scaleniu usuwa sesja, która je założyła.
