# -*- coding: utf-8 -*-
# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Przelaczanie subskrypcji Claude per kanal.

Subskrypcja = katalog CLAUDE_CONFIG_DIR + opcjonalny <katalog>/oauth-token.
Tokenow ani poswiadczen nie logujemy i nie zwracamy w wyjatkach.
Modul jest w sciezce produkcyjnej: hub_eadmin.py oraz hub_czat.py.
Kanaly i zachowanie fail-safe: 15-decyzje-subskrypcje-strumien.md
"""

import json
import os
import tempfile
import threading
import time

# --- Sciezki bazowe

KATALOG_EADMIN = "/danaco-server/danaco-projects/danaco-pilot/environments/production/data/claude-profiles/eadmin"
KATALOG_DOMYSLNY = os.path.expanduser("~/.claude")   # profil kanalu "harvey"
KATALOG_HUB = "/danaco-server/danaco-projects/danaco-pilot/environments/production/data/claude-profiles/hub"

# Znany, wbudowany zestaw katalogow-profili (kolejnosc = priorytet wykrywania).
# KATALOG_HUB celowo poza lista: /danaco-server/danaco-projects/danaco-pilot/environments/production/data/claude-profiles/hub to katalog ustawien
# (settings.json + statusline-guardrail.sh), nie profil konta — nie ma tam ani
# .claude.json, ani tokenu. Wykrywany jako profil pokazywal sie w przelaczniku
# jako pusty wpis bez adresu e-mail.
ZNANE_KATALOGI = [KATALOG_EADMIN, KATALOG_DOMYSLNY]

# Opcjonalny rejestr dodatkowych profili: lista {"id":..., "katalog":...}.
# Pozwala DODAC trzecia subskrypcje bez zmiany kodu.
PLIK_REJESTR = "/danaco-server/danaco-projects/danaco-pilot/environments/production/data/hub/konfiguracja/subskrypcje.json"

# Plik stanu: aktywny profil per kanal.
PLIK_STAN = "/danaco-server/danaco-projects/danaco-pilot/environments/production/data/hub/konfiguracja/subskrypcje-aktywne.json"

# Kanaly i ich DOMYSLNE katalogi.
KANALY = {
    "eadmin": KATALOG_EADMIN,
    "harvey": KATALOG_DOMYSLNY,
}


# --- Pomocnicze

def _canon(sciezka):
    """Kanoniczna postac sciezki (do porownan/deduplikacji)."""
    try:
        return os.path.normpath(os.path.realpath(os.path.expanduser(sciezka)))
    except Exception:
        return os.path.normpath(os.path.expanduser(sciezka))


def _czytaj_email(katalog):
    """Zwraca oauthAccount.emailAddress profilu albo None.

    Sprawdza <katalog>/.claude.json i <katalog>.json; czyta WYLACZNIE e-mail."""
    kandydaci = [
        os.path.join(katalog, ".claude.json"),
        os.path.normpath(katalog) + ".json",
    ]
    for sciezka in kandydaci:
        try:
            with open(sciezka, "r", encoding="utf-8") as fh:
                dane = json.load(fh)
        except (OSError, ValueError):
            continue
        try:
            email = dane.get("oauthAccount", {}).get("emailAddress")
        except AttributeError:
            email = None
        if email:
            return email
    return None


def _ma_credentiale(katalog):
    """True jesli profil ma poswiadczenie: .credentials.json ALBO oauth-token.

    Sam token roczny musi liczyc sie jako zalogowany, inaczej ustaw() odmawia
    przelaczenia. Sprawdzamy tylko ISTNIENIE plikow, tresci tokenu nie czytamy."""
    return (os.path.isfile(os.path.join(katalog, ".credentials.json"))
            or os.path.isfile(os.path.join(katalog, "oauth-token")))


def _id_profilu(katalog, email, jawne_id=None):
    """Stabilny id profilu: jawny id z rejestru -> e-mail -> nazwa katalogu."""
    if jawne_id:
        return str(jawne_id)
    if email:
        return email
    baza = os.path.basename(os.path.normpath(katalog))
    return baza or _canon(katalog)


def _wczytaj_rejestr():
    """Zwraca pary (jawne_id|None, katalog) z rejestru dodatkowych profili.

    Odporne na brak pliku i uszkodzony JSON."""
    wynik = []
    try:
        with open(PLIK_REJESTR, "r", encoding="utf-8") as fh:
            dane = json.load(fh)
    except (OSError, ValueError):
        return wynik
    if not isinstance(dane, list):
        return wynik
    for wpis in dane:
        if not isinstance(wpis, dict):
            continue
        katalog = wpis.get("katalog")
        if not katalog:
            continue
        wynik.append((wpis.get("id"), os.path.expanduser(str(katalog))))
    return wynik


# --- API publiczne

def lista_profili():
    """Zwraca liste profili: id, email, katalog, zalogowany.

    Zrodla: ZNANE_KATALOGI + PLIK_REJESTR, deduplikacja po kanonicznej sciezce,
    tylko istniejace katalogi. "zalogowany" wg e-maila lub _ma_credentiale."""
    zrodla = [(None, k) for k in ZNANE_KATALOGI] + _wczytaj_rejestr()

    profile = []
    widziane = set()
    for jawne_id, katalog in zrodla:
        kanon = _canon(katalog)
        if kanon in widziane:
            continue
        if not os.path.isdir(katalog):
            continue
        widziane.add(kanon)

        email = _czytaj_email(katalog)
        zalogowany = bool(email) or _ma_credentiale(katalog)
        profile.append({
            "id": _id_profilu(katalog, email, jawne_id),
            "email": email,
            "katalog": kanon,
            "zalogowany": zalogowany,
        })
    return profile


def _profil_wg_id(id_profilu, profile=None):
    """Zwraca dict profilu o danym id albo None."""
    if profile is None:
        profile = lista_profili()
    for p in profile:
        if p["id"] == id_profilu:
            return p
    return None


def _domyslne(profile=None):
    """Domyslne kanal -> id_profilu (fail-safe); brak katalogu profilu -> None."""
    if profile is None:
        profile = lista_profili()
    wg_katalogu = {p["katalog"]: p for p in profile}
    wynik = {}
    for kanal, katalog in KANALY.items():
        p = wg_katalogu.get(_canon(katalog))
        wynik[kanal] = p["id"] if p else None
    return wynik


def aktywne():
    """Zwraca aktywny profil kazdego kanalu wg pliku stanu.

    Fail-safe: brak lub uszkodzony plik, brak wpisu, nieznany profil -> domyslny."""
    profile = lista_profili()
    domyslne = _domyslne(profile)

    stan = {}
    try:
        with open(PLIK_STAN, "r", encoding="utf-8") as fh:
            zawartosc = json.load(fh)
        if isinstance(zawartosc, dict):
            stan = zawartosc
    except (OSError, ValueError):
        stan = {}

    wynik = {}
    for kanal in KANALY:
        wskazany = stan.get(kanal)
        if wskazany and _profil_wg_id(wskazany, profile) is not None:
            wynik[kanal] = wskazany
        else:
            wynik[kanal] = domyslne[kanal]
    return wynik


def _zapisz_stan_atomowo(stan):
    """Atomowy zapis stanu (tmp + os.replace) z prawami 600."""
    katalog = os.path.dirname(PLIK_STAN)
    os.makedirs(katalog, exist_ok=True)
    fd, tmp = tempfile.mkstemp(prefix=".subskrypcje-aktywne.", dir=katalog)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as fh:
            json.dump(stan, fh, ensure_ascii=False, indent=2, sort_keys=True)
            fh.write("\n")
            fh.flush()
            os.fsync(fh.fileno())
        os.chmod(tmp, 0o600)
        os.replace(tmp, PLIK_STAN)
    except Exception:
        try:
            os.unlink(tmp)
        except OSError:
            pass
        raise


def ustaw(kanal, id_profilu):
    """Ustawia aktywny profil kanalu i zwraca nowy stan (jak aktywne()).

    Walidacja: kanal z KANALY, profil istniejacy i zalogowany. Zapis atomowy 600."""
    if kanal not in KANALY:
        raise ValueError("Nieznany kanal: %r (dozwolone: %s)"
                         % (kanal, ", ".join(sorted(KANALY))))

    profile = lista_profili()
    profil = _profil_wg_id(id_profilu, profile)
    if profil is None:
        raise ValueError("Nieznany profil: %r" % (id_profilu,))
    if not profil["zalogowany"]:
        raise ValueError("Profil %r nie jest zalogowany" % (id_profilu,))

    # Bazujemy na aktualnie aktywnych, nadpisujemy jeden kanal.
    biezace = aktywne()
    biezace[kanal] = id_profilu
    _zapisz_stan_atomowo(biezace)
    return aktywne()


def _czytaj_token(katalog):
    """Zwraca <katalog>/oauth-token albo None. Wartosc jest sekretem i NIGDY
    nie jest logowana; kazdy blad odczytu -> None."""
    sciezka = os.path.join(katalog, "oauth-token")
    if not os.path.isfile(sciezka):
        return None
    try:
        with open(sciezka, "r", encoding="utf-8") as fh:
            token = fh.read().strip()
    except OSError:
        return None
    return token or None


def resolwuj(kanal):
    """Zwraca katalog CLAUDE_CONFIG_DIR i token dla kanalu wg aktywnego profilu.

    Token trafia do srodowiska tylko wtedy, gdy nie jest None. Fail-safe:
    nieznany profil w stanie -> katalog DOMYSLNY kanalu."""
    if kanal not in KANALY:
        raise ValueError("Nieznany kanal: %r (dozwolone: %s)"
                         % (kanal, ", ".join(sorted(KANALY))))

    profile = lista_profili()
    id_profilu = aktywne()[kanal]
    profil = _profil_wg_id(id_profilu, profile)

    if profil is not None:
        katalog = profil["katalog"]
    else:
        katalog = _canon(KANALY[kanal])

    return {"katalog": katalog, "token": _czytaj_token(katalog)}


# P1-7: stan zdrowia kanalu (wyczerpanie limitu / wygasly token)
# Pamiec PROCESU, nie plik. Wpis MA TERMIN WAZNOSCI i daje sie skasowac bez
# restartu uslugi — poprawka W2-B1; wpis bezterminowy blokowal wczesniej kanal
# ostrzezeniem az do restartu calej uslugi (patrz dokument decyzji).
_WYCZERPANE = {}
_WYCZERPANE_BLOKADA = threading.Lock()

# Okna limitow Anthropic rozliczaja sie w godzinach — 3600 s to kompromis
# miedzy ostrzezeniem a trzymaniem nieaktualnego stanu.
TTL_WYCZERPANIA_S = 3600


def oznacz_wyczerpanie(kanal, reset=None, ttl_s=None):
    """Odnotowuje TWARDE 429 na koncie aktywnego profilu kanalu.

    Wolac WYLACZNIE przy jednoznacznym sygnale (HTTP 429 / rate_limit_error),
    nigdy po podciagu w tresci bledu. Best-effort: nieznany kanal -> brak zapisu."""
    if kanal not in KANALY:
        return
    try:
        ttl = float(ttl_s) if ttl_s else float(TTL_WYCZERPANIA_S)
    except (TypeError, ValueError):
        ttl = float(TTL_WYCZERPANIA_S)
    if ttl <= 0:
        ttl = float(TTL_WYCZERPANIA_S)
    teraz = time.time()
    with _WYCZERPANE_BLOKADA:
        _WYCZERPANE[kanal] = {"od": teraz,
                              "wygasa": teraz + ttl,
                              "reset": str(reset) if reset else None}
    # Rotacja kont (07.10.2026): konto na limicie odpoczywa, kanal przechodzi
    # na kolejny profil z poswiadczeniem, ktory nie jest na limicie.
    try:
        katalog = resolwuj(kanal)["katalog"]
        with _WYCZERPANE_BLOKADA:
            _WYCZERPANE_PROFILE[_canon(katalog)] = teraz + ttl
        if _przelacz_na_kolejny(kanal, katalog):
            wyczysc_wyczerpanie(kanal)
    except Exception:  # noqa: BLE001 — rotacja jest best-effort
        pass


_WYCZERPANE_PROFILE = {}


def _przelacz_na_kolejny(kanal, katalog_biezacy):
    """Ustawia kanalowi kolejny profil z poswiadczeniem, ktory nie jest na limicie."""
    teraz = time.time()
    profile = [p for p in lista_profili() if p["zalogowany"]]
    kanony = [p["katalog"] for p in profile]
    start = kanony.index(_canon(katalog_biezacy)) if _canon(katalog_biezacy) in kanony else -1
    for i in range(1, len(profile) + 1):
        p = profile[(start + i) % len(profile)]
        if p["katalog"] == _canon(katalog_biezacy):
            continue
        with _WYCZERPANE_BLOKADA:
            if _WYCZERPANE_PROFILE.get(p["katalog"], 0) > teraz:
                continue
        biezace = aktywne()
        biezace[kanal] = p["id"]
        _zapisz_stan_atomowo(biezace)
        return True
    return False


def wyczysc_wyczerpanie(kanal=None):
    """Kasuje odnotowane wyczerpanie BEZ restartu uslugi.

    kanal=None -> wszystkie kanaly. Zwraca True, gdy cokolwiek skasowano."""
    with _WYCZERPANE_BLOKADA:
        if kanal is None:
            bylo = bool(_WYCZERPANE)
            _WYCZERPANE.clear()
            return bylo
        return _WYCZERPANE.pop(kanal, None) is not None


def stan_wyczerpania(kanal):
    """Zwraca wpis wyczerpania albo None. Wpis przeterminowany jest usuwany,
    wiec stan nie ma sciezki bez wyjscia i nie wymaga restartu uslugi."""
    teraz = time.time()
    with _WYCZERPANE_BLOKADA:
        wpis = _WYCZERPANE.get(kanal)
        if not wpis:
            return None
        wygasa = wpis.get("wygasa")
        if wygasa is None:                       # wpis ze starego formatu
            wygasa = float(wpis.get("od") or 0) + float(TTL_WYCZERPANIA_S)
        try:
            przeterminowany = teraz >= float(wygasa)
        except (TypeError, ValueError):
            przeterminowany = True
        if przeterminowany:
            _WYCZERPANE.pop(kanal, None)
            return None
        return dict(wpis)


def zdrowie(kanal):
    """Zwraca stan zdrowia kanalu BEZ SEKRETOW (klucze — patrz wynik nizej).

    "sprawny" = komplet danych logowania i brak odnotowanego 429; "wygasa" =
    epoch konca waznosci wpisu. Fail-safe: kazdy blad odczytu -> sprawny False
    z opisem powodu, nigdy wyjatek (wolane z endpointu statusu)."""
    if kanal not in KANALY:
        raise ValueError("Nieznany kanal: %r" % (kanal,))
    wynik = {"kanal": kanal, "id_profilu": None, "email": None,
             "zalogowany": False, "token_jest": False,
             "wyczerpane": False, "reset": None, "wygasa": None,
             "sprawny": False, "powod": ""}
    try:
        profile = lista_profili()
        id_profilu = aktywne()[kanal]
        profil = _profil_wg_id(id_profilu, profile)
        katalog = profil["katalog"] if profil else _canon(KANALY[kanal])
        wynik["id_profilu"] = id_profilu
        wynik["email"] = (profil or {}).get("email")
        wynik["zalogowany"] = bool((profil or {}).get("zalogowany"))
        wynik["token_jest"] = _czytaj_token(katalog) is not None
    except (OSError, ValueError, KeyError, TypeError) as blad:
        wynik["powod"] = "Nie udalo sie odczytac profilu kanalu: %s" % (blad,)
        return wynik

    stan = stan_wyczerpania(kanal)      # sam odsiewa wpisy przeterminowane
    if stan:
        wynik["wyczerpane"] = True
        wynik["reset"] = stan.get("reset")
        wynik["wygasa"] = stan.get("wygasa")

    if not wynik["zalogowany"] and not wynik["token_jest"]:
        wynik["powod"] = ("Profil kanalu nie jest zalogowany i nie ma tokenu "
                          "OAuth — odnow przez `claude setup-token` i wgraj "
                          "w Ustawieniach.")
    elif wynik["wyczerpane"]:
        wynik["powod"] = ("Limit konta zostal wyczerpany"
                          + (" (reset: %s)" % wynik["reset"]
                             if wynik["reset"] else "")
                          + " — przelacz subskrypcje w Ustawieniach.")
    else:
        wynik["sprawny"] = True
    return wynik
