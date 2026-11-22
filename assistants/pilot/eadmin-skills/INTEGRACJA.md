<!-- Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved. -->
<!-- Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl -->
<!-- https://github.com/DanacoOfficial | support@danaco-group.pl -->
# Integracja biblioteki kompetencji z rdzeniem danaco-eadmin-core

Cel: pozwolić rdzeniowi wykrywać kompetencje i udostępniać je modelowi jako
**kontekst** (świadomość zdolności) oraz opcjonalnie **narzędzia**, BEZ
modyfikacji istniejących plików rdzenia. Ładowarka to warstwa wyłącznie odczytu
(stdlib-only), więc jest bezpieczna do wpięcia.

## Zasada wpięcia
`ladowarka.py` jest samowystarczalna. Rdzeń importuje z niej
`BibliotekaKompetencji` i używa dwóch–trzech metod. Nic w rdzeniu nie trzeba
przepisywać — wystarczy dodać kilka linii tam, gdzie budowany jest prompt
systemowy sesji.

Dwa warianty podłączenia pliku:
- **A (bez kopiowania):** dodać katalog biblioteki do `sys.path` i importować,
  albo ustawić `PYTHONPATH=/danaco-server/danaco-projects/danaco-pilot/environments/production/current/assistants/pilot/eadmin-skills`.
- **B (dowiązanie/kopiowanie):** dowiązać `ladowarka.py` do drzewa rdzenia
  (`ln -s /danaco-server/danaco-projects/danaco-pilot/environments/production/current/assistants/pilot/eadmin-skills/ladowarka.py /danaco-server/danaco-projects/danaco-pilot/environments/production/current/services/pilot/eadmin-core/ladowarka.py`).
  Katalog biblioteki wskaż zmienną `DANACO_EADMIN_SKILLE`.

## Wariant 1 (zalecany na start): kompetencje jako KONTEKST promptu
Rdzeń tworzy silnik Claude z `system_prompt_file` (patrz `rdzen._utworz_silnik`
→ `SilnikClaude(system_prompt_file=...)`). Wystarczy dołożyć do promptu blok
kontekstu z biblioteki. Model dostaje świadomość swoich kompetencji i wyzwalaczy;
pełną instrukcję dociąga się dopiero na żądanie (lazy-load), co oszczędza kontekst.

```python
# gdziekolwiek rdzeń przygotowuje prompt systemowy sesji:
import os, sys
sys.path.insert(0, '/danaco-server/danaco-projects/danaco-pilot/environments/production/current/assistants/pilot/eadmin-skills')          # wariant A
from ladowarka import BibliotekaKompetencji

biblio = BibliotekaKompetencji()      # DANACO_EADMIN_SKILLE lub katalog obok pliku
biblio.wykryj()

blok_kompetencji = biblio.kontekst_systemowy()
# dołącz blok_kompetencji do treści promptu systemowego (np. dopisz do pliku
# promptu przekazywanego jako system_prompt_file, albo zbuduj prompt w pamięci).
```

`kontekst_systemowy()` zwraca zwięzłą listę: nazwa + opis + wyzwalacze każdej
kompetencji oraz przypomnienie zasad Danaco (diagnoza, kopie, zapis atomowy).

### Doładowanie pełnej instrukcji na żądanie
Gdy polecenie użytkownika pasuje do wyzwalaczy, rdzeń może dociągnąć pełną
instrukcję i wstrzyknąć ją do biegu (np. jako dodatkowy fragment kontekstu przed
poleceniem):

```python
trafienia = biblio.dopasuj(tekst_polecenia)   # [{'nazwa','wynik','opis'}, ...]
if trafienia:
    komp = biblio.znajdz(trafienia[0]['nazwa'])
    instrukcja = komp.wczytaj_instrukcje()     # pełna treść instrukcja.md
    # dołącz `instrukcja` do promptu tej tury.
```

## Wariant 2: kompetencje jako NARZĘDZIA (tools)
Jeśli rdzeń miałby wystawiać kompetencje jako osobne narzędzia (definicje
name/description/input_schema, styl Claude tool-use):

```python
narzedzia = biblio.jako_narzedzia()
# [{'name': 'kompetencja_pisanie_pism', 'description': ..., 'input_schema': {...},
#   'uprawnienia': {...}}, ...]
```
Wywołanie takiego narzędzia przez model rdzeń obsługuje, doładowując instrukcję
(`komp.wczytaj_instrukcje()`) i egzekwując `uprawnienia` (np. `narzedzia`,
`powloka`, `zapis`) w ramach własnej bramki bezpieczeństwa/profilu sesji.

## Egzekwowanie uprawnień (bramka bezpieczeństwa)
Manifesty deklarują potrzebne narzędzia i zakres (`powloka`/`zapis`/`siec`).
Rdzeń w PoC działa w profilu RO (Read/Grep/Glob; Bash/Write/Edit zablokowane).
Docelowo (filar F6/F7 planu) rdzeń może:
- pod daną kompetencję rozszerzyć profil o `komp.narzedzia_dozwolone()`
  (tylko narzędzia z listy `ZNANE_NARZEDZIA`),
- odmówić kompetencji wymagającej `powloka`/`zapis`, jeśli kanał/klient nie ma
  do tego prawa (uprawnienia per kanał — punkt „do produkcji" z README rdzenia).
Ładowarka SAMA niczego nie wykonuje ani nie uruchamia skryptów — decyzję i
egzekucję zostawia rdzeniowi.

## Odświeżanie
Biblioteka jest odczytywana przy starcie sesji. Po dodaniu/zmianie kompetencji:
- uruchom `python3 ladowarka.py --waliduj` (musi być `"ok": true`),
- `python3 ladowarka.py --indeks` (odśwież `katalog-kompetencji.json`),
- przy następnym budowaniu promptu rdzeń podniesie zmiany (albo wywołaj
  `biblio.wykryj()` ponownie w długożyjącej sesji).

## Bezpieczeństwo i zgodność
- **Stdlib-only**, brak zależności — spójne z konwencją rdzenia i Huba.
- **Tylko odczyt** — ładowarka czyta manifesty i instrukcje; nie zapisuje (poza
  jawnym `--indeks`, i to zapisem atomowym) i nie uruchamia skryptów.
- **Ścieżki kanonizowane** — instrukcje/skrypty muszą leżeć w obrębie katalogu
  swojej kompetencji (obrona przed „../" i dowiązaniami), wzorem `pamiec.py`.
- **Odporność** — błędny manifest jest pomijany z komunikatem w raporcie
  walidacji, nie wywraca całej biblioteki.
