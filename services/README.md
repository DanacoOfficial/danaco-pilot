# repositories/danaco-pilot/services — usługi projektu

## Cel
Katalog `services/` monorepo `danaco-pilot`: usługi projektu (`services/<produkt>/<usługa>`) uruchamiane z wydania przez `environments/<etap>/current`.

## Kto korzysta
Jednostki systemd z `deploy/systemd`, budowa wydania.

## Wykaz
| Plik/katalog | Rola | Kto tworzy | Trwały |
|---|---|---|---|
| `README.md` | ten opis | Danaco Agent (G3) | tak |
| `pilot/` | produkt `pilot`: `eadmin-core/` (centralny rdzeń e-Administratora (model M1)), `hub/` | sesje rozwoju | tak |

## Sprzątanie
Zawartość zarządzana przez git; zmiany przez commit w repozytorium projektu. Pozycję spoza wykazu dopisuje ten, kto ją zakłada.
