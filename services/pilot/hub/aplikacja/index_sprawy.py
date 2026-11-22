#!/usr/bin/env python3
# -*- coding: utf-8 -*-
# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""
DANACO Hub — Indekser spraw procesowych (v2)
Skanuje folder "Katalog spraw procesowych" i generuje vault.json.

Ekstrakcja parametrów PRZEDE WSZYSTKIM z ustrukturyzowanej nazwy folderu:
    "<Klient> - <sygnatura/ref> - [<przeciwnik/organ>] - <typ sprawy>"
plus fallback z nazw plików (tylko sygnatura).

Wyciąga: klient, sygnatura (sądowa + prokuratorska Ds + W + Nc + P-Pm),
sąd/organ, reżim, rodzaj, rola, strona przeciwna, etap, status,
liczba dokumentów, daty.

Uruchomienie:
    python index_sprawy.py "C:\\sciezka\\Katalog spraw procesowych" vault.json
"""
import sys, os, json, re
import shutil
from pathlib import Path
from datetime import datetime, timezone

# ════════════════════════════════════════════════════════════════════════════
#  VAULT 2.2 — KANON SCHEMATU (MASTER §6.3)  — KOPIA WIERNA
# ════════════════════════════════════════════════════════════════════════════
# Reindex (producent rekordu sprawy) zapisuje w nazewnictwie 2.2. HUB żyje w
# osobnym drzewie (brak importu danaco_most) — te stałe MUSZĄ pozostać IDENTYCZNE
# z danaco_most.skrzynka (kanon) i sync_back.py. Rozjazd = dryf K10.
VAULT_API_VERSION = "4"
VAULT_SCHEMA_WERSJA = "2.2"
VAULT_2_2_SEKCJE = (
    "ewidencja", "terminy", "chronologia", "akta", "briefing", "lex",
    "watki", "czat_historia", "notatki_operatora", "koszty", "dowody",
    "ryzyko", "prognoza_scenariusze", "ugoda", "gate_raport", "artefakty",
)
VAULT_2_2_KLUCZE = VAULT_2_2_SEKCJE + ("meta",)

# Które ISTNIEJĄCE pola rekordu reindexu świadczą, że dana sekcja 2.2 niesie
# treść (≠ pusty szkielet). Mapuje pola strategiczne (kotwica_5el w armata_glowna,
# atak_* w kontrargumenty) do briefing/ryzyko zamiast trzymać je poza schematem
# (MASTER §6.3, Dok.2 §5). Sekcja jest „wypełniona", gdy DOWOLNE z jej pól ma treść.
SEKCJA_2_2_ZRODLA = {
    "ewidencja":           ("identyfikacja", "klient_dane", "sprawa_dane", "opis_pulpit"),
    "terminy":             ("terminy",),
    "chronologia":         ("kalendarium", "dziennik", "timeline_as_proof", "stan_faktyczny"),
    "akta":                ("dokumenty", "karta_kompletnosc", "streszczenia"),
    "briefing":            ("synteza_strategiczna", "armata_glowna", "armata_zapasowa",
                            "brief_pisma", "subsumpcja_kotwice", "kandydaci_armaty",
                            "warianty_pvp", "strategia"),
    "lex":                 ("przepisy_bazowe", "komentarze_lex", "linie_orzecznicze",
                            "lex_trace", "orzecznictwo"),
    "watki":               ("watki",),
    "czat_historia":       ("sesje_claude", "czat_historia"),
    "notatki_operatora":   ("notatki_sprawy", "notatki_operatora"),
    "koszty":              ("koszty_kalkulacja",),
    "dowody":              ("dowody", "dowody_zabezpieczone"),
    "ryzyko":              ("ryzyka", "ryzyka_koncowe", "kontrargumenty", "macierz_ryzyka"),
    "prognoza_scenariusze":("prognoza_scenariusze", "scoring", "plan_dlugoterminowy"),
    "ugoda":               ("ugoda",),
    "gate_raport":         ("audyt_log", "audyt_gate", "bramy", "gate_raport"),
    "artefakty":           ("artefakty", "pisma", "liczba_artefaktow"),
}


def _ma_tresc(wart) -> bool:
    """Czy wartość niesie realną treść (nie pusty szkielet)? Pusty dict/list/str
    oraz dict zawierający WYŁĄCZNIE puste/„pending" wartości = brak treści."""
    if wart in (None, "", [], {}, ()):
        return False
    if isinstance(wart, dict):
        for k, v in wart.items():
            if k.startswith("_") or k == "status":
                continue
            if _ma_tresc(v):
                return True
        return False
    if isinstance(wart, list):
        return any(_ma_tresc(x) for x in wart)
    if isinstance(wart, str):
        return wart.strip() not in ("", "pending", "—", "— do uzupełnienia")
    return True


def sekcje_status_2_2(rekord: dict) -> dict:
    """Liczy {sekcja: {wymaga_uzupelnienia: bool}} dla 17 sekcji 2.2 z pól rekordu.
    Sekcja wymaga uzupełnienia, gdy ŻADNE z jej pól źródłowych nie niesie treści."""
    status = {}
    for sekcja in VAULT_2_2_SEKCJE:
        zasilona = any(_ma_tresc(rekord.get(p)) for p in SEKCJA_2_2_ZRODLA.get(sekcja, (sekcja,)))
        status[sekcja] = {"wymaga_uzupelnienia": not zasilona}
    return status


def stempel_meta_2_2(rekord: dict) -> dict:
    """Domyka rekord sprawy do kontraktu 2.2 (MASTER §6.3) — ADDYTYWNIE, idempotentnie.
    Dodaje api_version + meta.schema_wersja + meta.sekcje_status (wymaga_uzupelnienia
    per sekcja). NIE usuwa ani nie nadpisuje istniejących pól merytorycznych."""
    rekord["api_version"] = VAULT_API_VERSION
    meta = rekord.get("meta") if isinstance(rekord.get("meta"), dict) else {}
    meta["schema_wersja"] = VAULT_SCHEMA_WERSJA
    meta.setdefault("sygnatura", rekord.get("sygnatura", ""))
    meta.setdefault("katalog_sprawy", rekord.get("folder", ""))
    meta["sekcje_status"] = sekcje_status_2_2(rekord)
    rekord["meta"] = meta
    return rekord

# ─── SYGNATURY ───────────────────────────────────────────────────
# Sądowa: rzymski wydział + oznaczenie repertorium + numer/rok
#   I C 1059_25 · II K 1329_25 · II W 58_26 · I Nc 180_26 · IV P-Pm 146_25 · II SA/Bk 89_26
SYGN_SAD = re.compile(
    r'\b([IVX]{1,4})\s+(SA/[A-Z]{2}|[A-Za-z]{1,4}(?:-[A-Za-z]{1,3})?)\s+(\d+)[\s_/](\d{2,4})\b'
)
# Prokuratorska: 4048-4.Ds.2027.2025 · 4084-4.Ds.229.2026 · 4102-0.DS.848.2025
SYGN_PROK = re.compile(r'\b(\d{3,4})-(\d)\.([Dd][Ss])\.(\d+)\.(\d{4})\b')

# Repertoria → reżim
REP_REZIM = {
    'K':'KPK','Ko':'KPK','Kp':'KPK','Ds':'KPK',
    'W':'KPW','Wo':'KPW',
    'C':'KPC','Co':'KPC','Nc':'KPC','Ns':'KPC','Cz':'KPC','Cps':'KPC','C-upr':'KPC',
    'P':'KPC','Pm':'KPC','P-Pm':'KPC','Po':'KPC',
    'U':'KPC','RC':'KPC','Nc-e':'KPC',
    'SA':'PPSA','SAB':'PPSA',
}
# Repertoria → typowy sąd (gdy brak w nazwie)
REP_SAD_HINT = {
    'K':'Sąd Rejonowy','W':'Sąd Rejonowy','C':'Sąd Rejonowy','Nc':'Sąd Rejonowy',
    'P':'Sąd Rejonowy','Pm':'Sąd Rejonowy','P-Pm':'Sąd Rejonowy',
}

# ─── SĄD / ORGAN (word-boundary, BEZ łapania fragmentów) ─────────
SAD_RE = re.compile(
    r'\b(SR|SO|SA|NSA|WSA|SN|TK)\s+([A-ZŻŚĆŁŃÓ][\wżęąśćłńóź]+(?:[-\s][A-ZŻŚĆŁŃÓ][\wżęąśćłńóź]+)?)'
)
PROK_RE = re.compile(
    r'(Prokuratura(?:\s+(?:Rejonowa|Okręgowa|Apelacyjna|Krajowa))?\s+[A-ZŻŚĆŁŃÓ][\wżęąśćłńóź]+(?:[-\s][A-ZŻŚĆŁŃÓ][\wżęąśćłńóź]+)?)'
)
URZAD_RE = re.compile(
    r'((?:Pierwszy |Drugi |Trzeci )?Urząd\s+(?:Skarbowy|Miasta|Gminy)(?:\s+[A-ZŻŚĆŁŃÓ][\wżęąśćłńóź]+)?)'
)
# Akronimy instytucji — TYLKO wielkie litery, z granicami słowa (bez ignorecase!)
AKRONIM_RE = re.compile(r'\b(MOPS|ZUS|KRS|ORA|OIRP|KRUS|NFZ|US)\b')

# ─── RODZAJ + REŻIM z nazwy folderu ──────────────────────────────
RODZAJ_KEYWORDS = [
    ('prywatny akt oskarżenia', ('Karna · prywatny akt oskarżenia','KPK','pełnomocnik oskarżyciela prywatnego')),
    ('akt oskarżenia',          ('Karna · akt oskarżenia','KPK','obrońca')),
    ('pozew o ochronę dóbr',    ('Cywilna · ochrona dóbr osobistych','KPC','pełnomocnik powoda')),
    ('pozew o naruszenie dóbr', ('Cywilna · naruszenie dóbr osobistych','KPC','pełnomocnik powoda')),
    ('naruszenie dóbr',         ('Cywilna · naruszenie dóbr osobistych','KPC','pełnomocnik powoda')),
    ('zadośćuczynieni',         ('Cywilna · pozew o zadośćuczynienie','KPC','pełnomocnik powoda')),
    ('bezumowne korzystanie',   ('Cywilna · bezumowne korzystanie','KPC','pełnomocnik powoda')),
    ('zwrot wynagrodzenia',     ('Pracownicza · zwrot wynagrodzenia','KPC','pełnomocnik')),
    ('zwrot rzeczy',            ('Cywilna · zwrot rzeczy i zapłata','KPC','pełnomocnik powoda')),
    ('pozew o zapłatę',         ('Cywilna · pozew o zapłatę','KPC','pełnomocnik powoda')),
    ('pozew',                   ('Cywilna · pozew','KPC','pełnomocnik powoda')),
    ('wezwanie do zapłaty',     ('Cywilna · wezwanie do zapłaty','KPC','pełnomocnik')),
    ('delikcie',                ('Dyscyplinarna · delikt (OIRP)','RP','pełnomocnik')),
    ('zawiadomieni',            ('Karna · zawiadomienie o przestępstwie','KPK','pełnomocnik zawiadamiającego')),
    ('postępowanie mops',       ('Administracyjna · MOPS','KPA','pełnomocnik')),
    ('postepowanie mops',       ('Administracyjna · MOPS','KPA','pełnomocnik')),
    ('postępowanie zus',        ('Ubezpieczeniowa · ZUS','KPC','pełnomocnik')),
    ('postepowanie zus',        ('Ubezpieczeniowa · ZUS','KPC','pełnomocnik')),
    ('dokumentacja rejestrowa', ('Rejestrowa · KRS','KRS','pełnomocnik')),
    ('wniosek do krs',          ('Rejestrowa · KRS','KRS','pełnomocnik')),
    ('oświadczenie o stanie',   ('Dokumentacja · oświadczenie majątkowe','—','—')),
    ('wizytówka',               ('Dokumentacja pomocnicza','—','—')),
    ('dokumentacja',            ('Dokumentacja pomocnicza','—','—')),
]

# UWAGA: automatyczna kategoryzacja po nazwie pliku została wyłączona 2026-05-25.
# Heurystyka była błędna (np. „pozew" → „przeciw" choć klient zwykle JEST powodem).
# Wszystkie nowe dokumenty dostają domyślnie kategorię 'wlasne'.
# Użytkownik ręcznie zmienia kategorię w UI (hub-docs.js — akcja 🏷).
# Reindex zachowuje istniejące wartości pola `cat` (DOC_CRM_FIELDS w serwer_hub.py:_reindex).
DOC_KEYWORDS_CAT = []  # pusty zbiór = brak auto-kategoryzacji
VALID_EXT = {'.pdf','.docx','.doc','.txt','.rtf','.odt','.jpg','.jpeg','.png'}

def norm_sygn_sad(m):
    dz = m.group(1).upper()
    rep = m.group(2).replace('_','/')
    # zachowaj wielkość: SA/Bk, Nc, P-Pm, C, K, W
    rep = '/'.join(p if p.isupper() else (p[:1].upper()+p[1:]) for p in rep.split('/'))
    num = m.group(3); yr = m.group(4)[-2:]
    return f"{dz} {rep} {num}/{yr}", rep.split('/')[0].split('-')[0]

def detect_sygnatura(text):
    m = SYGN_SAD.search(text)
    if m:
        s, rep = norm_sygn_sad(m)
        return s, rep
    m = SYGN_PROK.search(text)
    if m:
        return f"{m.group(1)}-{m.group(2)}.Ds.{m.group(4)}.{m.group(5)}", 'Ds'
    return None, None

def detect_sad(text):
    m = SAD_RE.search(text)
    if m:
        full = {'SR':'Sąd Rejonowy','SO':'Sąd Okręgowy','SA':'Sąd Apelacyjny',
                'NSA':'NSA','WSA':'WSA','SN':'Sąd Najwyższy','TK':'TK'}.get(m.group(1).upper(), m.group(1))
        return f"{full} {m.group(2)}"
    return None

def detect_organ(text):
    m = PROK_RE.search(text)
    if m: return re.sub(r'\s+',' ',m.group(1)).strip()
    m = URZAD_RE.search(text)
    if m: return re.sub(r'\s+',' ',m.group(1)).strip()
    m = AKRONIM_RE.search(text)
    if m:
        return {'MOPS':'MOPS','ZUS':'ZUS','KRS':'Krajowy Rejestr Sądowy',
                'ORA':'Okręgowa Rada Adwokacka','OIRP':'OIRP','KRUS':'KRUS',
                'NFZ':'NFZ','US':'Urząd Skarbowy'}.get(m.group(1), m.group(1))
    return None

def detect_rodzaj(name):
    n = name.lower()
    for kw,(rodzaj,rezim,rola) in RODZAJ_KEYWORDS:
        if kw in n:
            return rodzaj, rezim, rola
    return 'Inna', '—', 'pełnomocnik'

def detect_doc_cat(fn):
    n = fn.lower()
    for kw,cat in DOC_KEYWORDS_CAT:
        if kw in n: return cat
    return 'wlasne'

def split_segments(name):
    return [s.strip() for s in name.split(' - ') if s.strip()]

def parse_folder(name):
    """Zwraca dict z parametrami wyłącznie z nazwy folderu."""
    segs = split_segments(name)
    out = {'klient': segs[0] if segs else name}
    sygn = sad = organ = przeciw = None
    rep = None
    for seg in segs[1:]:
        s, r = detect_sygnatura(seg)
        if s and not sygn:
            sygn, rep = s, r; continue
        d = detect_sad(seg)
        if d and not sad: sad = d; continue
        o = detect_organ(seg)
        if o and not organ: organ = o; continue
        # segment niebędący sygnaturą/sądem/typem → strona przeciwna
        if not detect_rodzaj_is_typ(seg) and not przeciw:
            przeciw = seg
    return out, sygn, rep, sad, organ, przeciw

TYP_HINTS = ('pozew','akt oskarż','wezwanie','zawiadomieni','postępowanie','postepowanie',
             'dokumentacja','oświadczenie','wizytówka','delikcie','skarga','wniosek')
def detect_rodzaj_is_typ(seg):
    s = seg.lower()
    return any(h in s for h in TYP_HINTS)

def scan_case_folder(case_path):
    name = case_path.name
    base, sygn, rep, sad, organ, przeciw = parse_folder(name)
    rodzaj, rezim, rola = detect_rodzaj(name)

    # reżim z repertorium (priorytet nad słowem-kluczem)
    if rep and rep in REP_REZIM:
        rezim = REP_REZIM[rep]
    # sąd: jeśli brak, a mamy repertorium sądowe → podpowiedź typu sądu
    if not sad and rep and rep in REP_SAD_HINT and rep != 'Ds':
        sad = REP_SAD_HINT[rep]

    docs = []; latest = 0
    _LEXDIR = re.compile(r'materi.*lex', re.I)
    for root, dirs, files in os.walk(case_path):
        # Skanuj tylko akta/pisma: pomijaj foldery techniczne i nie-dowodowe
        # (Danaco Artefakt = wyniki CRS, materiały lex = materiały pomocnicze,
        #  _claude/_log/_done/_backups = techniczne).
        dirs[:] = [d for d in dirs
                   if not d.startswith('.') and not d.startswith('_')
                   and d.lower() not in ('danaco artefakt', '__pycache__')
                   and not _LEXDIR.search(d)]
        for f in sorted(files):
            if f.startswith('.') or f.startswith('~$'): continue
            ext = Path(f).suffix.lower()
            if ext not in VALID_EXT: continue
            fp = Path(root)/f
            try: st = fp.stat()
            except OSError: continue
            mt = st.st_mtime; latest = max(latest, mt)
            docs.append({
                'id': f'D-{len(docs)+1:02d}',
                'nazwa': f,
                'sciezka_wzgledna': str(fp.relative_to(case_path)).replace('\\','/'),
                'rozmiar_kb': round(st.st_size/1024,1),
                'data_modyfikacji': datetime.fromtimestamp(mt).strftime('%Y-%m-%d'),
                'ext': ext,
                'cat': detect_doc_cat(f),
            })
            # fallback sygnatury z nazwy pliku
            if not sygn:
                s2, r2 = detect_sygnatura(f)
                if s2:
                    sygn, rep = s2, r2
                    if rep in REP_REZIM and rezim=='—': rezim = REP_REZIM[rep]

    # etap z typu sprawy
    nl = name.lower()
    if 'ds.' in (sygn or '').lower() or rep=='Ds' or 'prokuratura' in nl:
        etap = 'Postępowanie przygotowawcze'
    elif 'apelacj' in nl: etap = 'II instancja (apelacja)'
    elif rep in ('K','W','C','Nc','P','Pm','P-Pm'): etap = 'I instancja'
    elif rezim=='KRS': etap = 'Rejestracja'
    elif organ in ('MOPS','ZUS'): etap = 'Postępowanie administracyjne'
    else: etap = '—'


    strona_przeciw = przeciw or organ or '—'

    # ─── Wzbogacenie z treści dokumentów (komparycja) — bezpieczne, opcjonalne ───
    sygn_final = sygn
    sad_final = sad or organ or '— do uzupełnienia'
    wps = ''
    strony = []
    ekstr = None
    try:
        enr = enrich_from_docs(case_path, docs, sygn, rola, base['klient'])
        if (not sygn) and enr.get('sygn'):
            sygn_final = enr['sygn']
            r2 = enr.get('rep')
            if r2 and rezim == '—' and r2 in REP_REZIM:
                rezim = REP_REZIM[r2]
        if enr.get('sad'):
            sad_final = enr['sad']
        if enr.get('strona_przeciw'):
            strona_przeciw = enr['strona_przeciw']
        elif strona_przeciw == '—' and organ:
            strona_przeciw = organ
        wps = enr.get('wps', '')
        strony = enr.get('strony', [])
        ekstr = enr.get('_ekstrakcja')
    except Exception as e:
        ekstr = {'status': 'blad_ekstrakcji', 'uwagi': [str(e)[:120]]}

    dowody = build_dowody(docs)

    out = {
        'id': re.sub(r'[^a-zA-Z0-9_]+', '_', name)[:60],
        'folder': name,
        'klient': base['klient'],
        'strona_przeciw': strona_przeciw,
        'strony': strony,
        'rodzaj': rodzaj,
        'rezim': rezim,
        'rola': rola,
        'sygnatura': sygn_final or '— do uzupełnienia',
        'sad': sad_final,
        'organ': organ,
        'wps': wps,
        'etap': etap,
        'status': 'active',
        'liczba_dokumentow': len(docs),
        'ostatnia_czynnosc': datetime.fromtimestamp(latest).strftime('%Y-%m-%d') if latest else '—',
        'dokumenty': docs,
        'dowody': dowody,
    }
    if ekstr:
        out['_ekstrakcja'] = ekstr

    # ─── Szkielet danych sprawy (puste, wypełniane przez UI / import z Claude.ai) ───
    # Osobiste narzędzie procesowe — bez CRM klientów i bez rozliczeń.
    # Reindex NIE nadpisuje istniejących wartości — merge robi serwer (_reindex).
    out['klient_dane'] = {
        # "Strona/uczestnik postępowania" — Ja albo osoba dla której prowadzę sprawę.
        # Pole zachowuje historyczną nazwę 'klient_dane' dla kompatybilności,
        # ale UI tytułuje "Strona / uczestnik" — używane wyłącznie do nagłówków pism.
        'typ': 'osoba', 'imie': '', 'nazwisko': '', 'firma': '',
        'pesel': '', 'nip': '', 'krs': '',
        'adres': '', 'kod_pocztowy': '', 'miasto': '',
        'edoreczenia': '', 'notatka': '',
    }
    out['sprawa_dane'] = {
        'wydzial': '', 'sedzia': '', 'pelnomocnik_przeciw': '',
        'wps': wps or '', 'data_wszczecia': '', 'data_zakonczenia': '',
        'status_sprawy': 'aktywna', 'rezultat': '',
    }
    out['stan_faktyczny'] = []
    out['zarzuty'] = []
    out['dowody'] = []           # dowody D-XX
    out['strategia'] = []
    out['ryzyka'] = []
    out['terminy'] = []
    out['korespondencja'] = []   # z sądem / stroną przeciwną / organem (NIE z klientem)
    out['pisma'] = []
    out['sesje_claude'] = []
    out['orzecznictwo'] = []
    out['notatki_sprawy'] = []
    out['dziennik'] = []         # chronologia czynności procesowych (co/kiedy zrobiłem)
    out['todo'] = []             # zadania do wykonania z deadline + priorytetem
    out['watki'] = []            # wątki pism (Pozew→Odp→Replika, Apelacja→Odp, Wnioski incydentalne)

    # ═════════════════════════════════════════════════════════════
    #  DANACO CORE CRS 7.0 — pola pipeline'u silnika analitycznego
    # ═════════════════════════════════════════════════════════════
    # Reżim pracy silnika: liberalny / rygor / sciezka_sn
    out['rygor'] = 'rygor'
    # Status pipeline'u silnika danaco-core-crs. Wartości per agent: {status: 'pending'|'completed'|'in_progress', last_run: ISO, sections: []}
    # Klucze zgodne z AGENT_DETECTION w hub-crm.js (parser auto-aktualizuje).
    out['agent_status'] = {
        'agent_0_orchestrator': {'status': 'pending', 'last_run': '', 'sections': []},
        'agent_1_mapa': {'status': 'pending', 'last_run': '', 'sections': []},
        'agent_1_karta': {'status': 'pending', 'last_run': '', 'sections': []},
        'agent_2_dekonstrukcja': {'status': 'pending', 'last_run': '', 'sections': []},
        'agent_3_lex': {'status': 'pending', 'last_run': '', 'sections': []},
        'agent_4_subsumpcja_klasyczna': {'status': 'pending', 'last_run': '', 'sections': []},
        'agent_5_subsumpcja_kreatywna': {'status': 'pending', 'last_run': '', 'sections': []},
        'agent_6_contra': {'status': 'pending', 'last_run': '', 'sections': []},
        'agent_7_brief': {'status': 'pending', 'last_run': '', 'sections': []},
        'agent_8_redaktor': {'status': 'pending', 'last_run': '', 'sections': []},
        'agent_9_audyt': {'status': 'pending', 'last_run': '', 'sections': []},
        # Moduły dodatkowe
        'danaco_strategia': {'status': 'pending', 'last_run': '', 'sections': []},
        'danaco_mowa': {'status': 'pending', 'last_run': '', 'sections': []},
        'danaco_egzekucja': {'status': 'pending', 'last_run': '', 'sections': []},
        'danaco_koszty': {'status': 'pending', 'last_run': '', 'sections': []},
        'danaco_zarzuty': {'status': 'pending', 'last_run': '', 'sections': []},
    }

    # ── Agent-0: Synteza strategiczna i decyzja operatora ──
    out['synteza_strategiczna'] = {
        'teza_glowna': '', 'siatka_problemow': [],
        'wektor_strategiczny': '', 'koszt_szansy': '',
    }
    out['armata_glowna'] = {
        'tytul': '', 'norma': '', 'uzasadnienie': '',
        'kotwica_5el': {'norma': '', 'prog_uznania': '', 'fakt': '', 'dowod': '', 'skutek': ''},
    }
    out['armata_zapasowa'] = []   # alternatywne osie ataku (każda z kotwicą 5el)
    out['ryzyka_koncowe'] = []
    out['decyzja_operatora'] = {  # checkpoint po Agent-7
        'status': 'pending', 'wybor': '', 'uwagi': '', 'data': '',
    }

    # ── Agent-1: Mapa sprawy ──
    out['identyfikacja'] = {
        'sygnatura': sygn_final or '', 'sad': sad_final or '', 'rezim': rezim or '',
        'strony': {'powod': '', 'pozwany': '', 'role': []},
        'wps': wps or '', 'etap': etap or '',
    }
    out['kalendarium'] = []       # chronologia zdarzeń [{data, zdarzenie, dowod_id, znaczenie}]
    out['entity_tracking'] = {    # mapowanie osób/podmiotów
        'osoby': [], 'podmioty': [], 'role': {},
    }
    out['timeline_as_proof'] = [] # oś czasu jako konstrukcja dowodowa
    # ── Agent-1: Karta kompletności akt ──
    out['karta_kompletnosc'] = {
        'procent': 0, 'status': 'pending',
        'wymagane': [], 'posiadane': [], 'braki': [],
    }
    out['braki_akt'] = []
    out['dowody_zabezpieczone'] = []
    out['pisma_w_drodze'] = []
    out['rekomendacja_akt'] = ''

    # ── Agent-2: Dekonstrukcja 6 wymiarów ──
    out['dekonstrukcja'] = {
        'faktyczna': [], 'normatywna': [], 'dowodowa': [],
        'argumentacyjna': [], 'taktyczna': [], 'aksjologiczna': [],
    }

    # ── Agent-3: LEX ──
    out['przepisy_bazowe'] = []   # [{art, akt, tresc, znaczenie}]
    out['komentarze_lex'] = []    # [{autor, akt, art, teza, znaczenie}]
    out['linie_orzecznicze'] = [] # [{sygn, sad, data, teza, znaczenie}]
    out['lex_trace'] = []         # ślad wywołań LEX (progi liczbowe vs rygor)

    # ── Agent-4: Subsumpcja klasyczna ──
    out['subsumpcja_kotwice'] = []     # kotwice 5-elementowe
    out['warianty_pvp'] = {            # warianty PVP A/B/C
        'A': {'opis': '', 'sila': '', 'ryzyko': '', 'kotwica': {}},
        'B': {'opis': '', 'sila': '', 'ryzyko': '', 'kotwica': {}},
        'C': {'opis': '', 'sila': '', 'ryzyko': '', 'kotwica': {}},
    }
    out['kandydaci_armaty'] = []       # kandydaci na armatę główną

    # ── Agent-5: Subsumpcja kreatywna (6 wymiarów) ──
    out['subsumpcja_kreatywna'] = {
        'analogia': [], 'redukcja_ad_absurdum': [],
        'argumentum_a_fortiori': [], 'argumentum_a_contrario': [],
        'wykladnia_celowosciowa': [], 'wykladnia_systemowa': [],
    }

    # ── Agent-6: Kontrargumenty (6 wymiarów ataku) ──
    out['kontrargumenty'] = {
        'atak_normatywny': [], 'atak_dowodowy': [], 'atak_proceduralny': [],
        'atak_aksjologiczny': [], 'atak_chronologiczny': [], 'atak_kompetencyjny': [],
    }

    # ── Agent-7: Brief pisma (11 elementów — wymaga AKCEPTACJI OPERATORA) ──
    out['brief_pisma'] = {
        '_status': 'pending',           # 'awaiting_acceptance' po wygenerowaniu
        'data_akceptacji': '',
        'typ_pisma': '',
        'oznaczenie_stron': '',
        'petitum': '',
        'osnowa_zarzutow': [],
        'most_argumentacyjny': '',      # TEZA → NORMA → AUTORYTET → SKUTEK
        'dowody_do_powolania': [],
        'wnioski_dowodowe': [],
        'koszty_oplata': '',
        'zalaczniki': [],
        'sygn_armaty': '',              # referencja do armata_glowna
        'rygor_pisma': '',              # liberalny / rygor / sciezka_sn
    }

    # ── Agent-9: Audyt Gate 0-6 (per pismo) ──
    out['audyt_log'] = []  # [{pismo_id, gate_0..gate_6, konkluzja, PASS/FAIL, data}]

    # ── Dodatkowe moduły danaco-core-crs ──
    out['plan_dlugoterminowy'] = {     # strategia długoterminowa (kilka instancji)
        'cel_koncowy': '', 'kamienie_milowe': [], 'instancje': [],
    }
    out['mowa_przesluchania'] = {      # plan przesłuchania świadka/strony
        'cel': '', 'pytania': [], 'dowody_konfrontacji': [],
    }
    out['egzekucja_plan'] = {          # plan egzekucji wyroku
        'tytul_wykonawczy': '', 'majatek_dluznika': [], 'sciezka': '',
    }
    out['koszty_kalkulacja'] = {       # kalkulator kosztów procesowych
        'oplata_sadowa': 0, 'taryfa_radcowska': 0, 'biegli': 0,
        'inne': 0, 'razem': 0, 'pozycje': [],
    }
    out['zarzuty_zaskarzenia'] = {     # hierarchia zarzutów + granice zaskarżenia
        'hierarchia': [], 'granice': '', 'kasacyjne_szanse': '',
    }

    # ── Domknięcie kontraktu vault 2.2 (MASTER §6.3) — addytywnie na końcu, gdy
    # wszystkie pola merytoryczne już są w `out`. Stempluje api_version +
    # meta.schema_wersja + meta.sekcje_status (wymaga_uzupelnienia per 17 sekcji).
    stempel_meta_2_2(out)
    return out

# ═══════════════════════════════════════════════════════════════
#  WZBOGACENIE Z DOKUMENTÓW (komparycja) — wysoka precyzja
# ═══════════════════════════════════════════════════════════════
try:
    import docx as _docx
except Exception:
    _docx = None
try:
    import pdfplumber as _pdfplumber
except Exception:
    _pdfplumber = None

OWN_DOC = ['pozew', 'zazalenie', 'zażalenie', 'apelacja', 'wniosek',
           'odpowiedz', 'odpowiedź', 'sprzeciw', 'akt_oskar', 'akt oskar',
           'skarga', 'pismo']
NEG_DOC = ['lex', 'orzeczeni', 'poczta', 'komentarz', 'wzor', 'wzór', 'glosa']
DOWOD_ROLA = {'przeciw': 'dokument strony przeciwnej', 'sad': 'dokument sądu/organu',
              'bieg': 'opinia biegłego', 'protok': 'protokół'}

def _read_doc_text(fp, max_pages=2):
    ext = fp.suffix.lower()
    try:
        if ext == '.docx' and _docx:
            return "\n".join(p.text for p in _docx.Document(str(fp)).paragraphs if p.text.strip())
        if ext == '.pdf' and _pdfplumber:
            with _pdfplumber.open(str(fp)) as pdf:
                return "\n".join((pg.extract_text() or "") for pg in pdf.pages[:max_pages])
    except Exception:
        return ""
    return ""

def _pick_docs(case_path):
    fs = [f for f in case_path.iterdir()
          if f.is_file() and f.suffix.lower() in ('.docx', '.pdf') and not f.name.startswith('~$')]
    def sc(f):
        n = f.name.lower(); s = 0
        if any(k in n for k in OWN_DOC): s += 10
        if f.suffix.lower() == '.docx': s += 5
        if any(k in n for k in NEG_DOC): s -= 30
        return s
    return sorted(fs, key=sc, reverse=True)[:4]

def _header_window(txt):
    cut = len(txt)
    for kw in [r'\n\s*Pozew\b', r'\n\s*Zażalenie\b', r'\n\s*Apelacja\b', r'\n\s*Wniosek\b',
               r'\n\s*Odpowiedź na pozew', r'\n\s*Sprzeciw\b', r'\n\s*Akt oskarżenia',
               r'\bI\.\s*Zarzuty', r'\bUzasadnienie\b', r'\bwnoszę\b', r'\bwnosi\b']:
        m = re.search(kw, txt)
        if m: cut = min(cut, m.start())
    return txt[:min(cut, 1600)]

def _norm_party(s):
    s = s.strip().strip('—-•').strip()
    s = re.split(r',|\bul\.|\bAleje\b|\bAl\.|\d{2}-\d{3}|adres do|KRS|NIP|PESEL', s)[0].strip()
    return s[:70]

PARTY_ROLES = [
    (r'Powód(?:ka)?', 'powod', 'Powód'),
    (r'Pozwan[ya]', 'pozwany', 'Pozwany'),
    (r'Oskarżyciel(?:\s+prywatny)?', 'oskarzyciel', 'Oskarżyciel'),
    (r'Oskarżon[ya]', 'oskarzony', 'Oskarżony'),
    (r'Obwinion[ya]', 'obwiniony', 'Obwiniony'),
    (r'Wnioskodawc[ay]', 'wnioskodawca', 'Wnioskodawca'),
    (r'Uczestnik', 'uczestnik', 'Uczestnik'),
    (r'Skarżąc[ya]', 'skarzacy', 'Skarżący'),
]

def _INST_RE():
    return re.compile(r'(S\.?\s?A\.?|sp\.?\s*z\s*o\.?\s?o\.?|S\.?K\.?A|SE\b|Towarzystwo|Ubezpiecze|Bank|Insurance|PGNiG|LINK\s?4|Urząd|Prokuratura|Gmina|Skarb Państwa|spółk|S\.C\.|Fundacja|Stowarzyszenie)', re.I)

def _opposing(parties, rola, folder_klient):
    vals=[(k,v[0]) for k,v in parties.items() if v[0]]
    if len(vals)<2:
        return None
    INST=_INST_RE()
    insts=[v for k,v in vals if INST.search(v)]
    pers =[v for k,v in vals if not INST.search(v)]
    # jedna instytucja vs osoba → instytucja jest stroną przeciwną
    if len(insts)==1 and len(pers)>=1:
        return insts[0]
    # osoba vs osoba / wiele instytucji → strona różna od klienta (po nazwie folderu)
    fk=(folder_klient or '').lower()
    fk_key=fk[:14]
    non=[v for k,v in vals if not (v.lower()[:14] and (v.lower()[:14] in fk or fk_key in v.lower()))]
    if len(non)==1:
        return non[0]
    return None  # niejednoznaczne — nie ustawiaj (pokazujemy obie strony w 'strony')

def enrich_from_docs(case_path, docs, folder_sygn, rola, folder_klient=''):
    _FOLDER_KLIENT=[folder_klient]
    out = {'strony': []}
    if not (_docx or _pdfplumber):
        return out
    sygn = sad = wps = None
    rep = None
    parties = {}
    flags = []
    zrodlo = None
    for f in _pick_docs(case_path):
        txt = _read_doc_text(f)
        if len(txt) < 120:
            continue
        H = _header_window(txt)
        # sygnatura tylko w okolicy 'Sygn. akt' w nagłówku
        if not sygn:
            ms = re.search(r'[Ss]ygn\.?\s*akt', H)
            if ms:
                seg = H[ms.start():ms.start() + 70]
                s2, r2 = detect_sygnatura(seg)
                if s2:
                    if folder_sygn and 'uzupe' not in folder_sygn:
                        if s2 == folder_sygn:
                            sygn, rep = s2, r2
                        else:
                            flags.append('sygn-konflikt(dok:%s vs folder:%s)' % (s2, folder_sygn))
                    else:
                        sygn, rep = s2, r2
        # sąd z nagłówka (tylko Rejonowy/Okręgowy — unik cytatów SN/SA)
        if not sad:
            md = re.search(r'(Sąd\s+(?:Rejonowy|Okręgowy)\s+w\s+[A-ZŻŚĆŁŃÓ][\wżęąśćłńóź-]+)', H)
            if md:
                sad = re.sub(r'\s+', ' ', md.group(1))
        # strony z nagłówka
        for role, key, label in PARTY_ROLES:
            if key in parties:
                continue
            mm = re.search(role + r'\s*:?\s*\n+\s*([^\n]{3,90})', H)
            if mm:
                val = _norm_party(mm.group(1))
                if val:
                    parties[key] = (val, label)
        # WPS z całego tekstu (petitum)
        if not wps:
            mw = re.search(r'(?:wartość przedmiotu sporu|w\.?p\.?s\.?)[^0-9]{0,25}([\d  .]+,\d{2})\s*z[łl]', txt, re.I)
            if mw:
                wps = re.sub(r'\s+', ' ', mw.group(1)).strip() + ' zł'
        if not zrodlo and (sygn or parties):
            zrodlo = f.name[:60]
        if sygn and parties:
            break
    out['strony'] = [{'rola': lbl, 'nazwa': val} for (val, lbl) in parties.values()]
    sp = _opposing(parties, rola, _FOLDER_KLIENT[0] if _FOLDER_KLIENT else '')
    if sp:
        out['strona_przeciw'] = sp
    if sygn:
        out['sygn'] = sygn; out['rep'] = rep
    if sad:
        out['sad'] = sad
    if wps:
        out['wps'] = wps
    if zrodlo or flags:
        out['_ekstrakcja'] = {'zrodlo': zrodlo, 'status': 'do_weryfikacji'}
        if flags:
            out['_ekstrakcja']['uwagi'] = flags
    return out

def build_dowody(docs):
    pri = {'przeciw': 0, 'sad': 1, 'bieg': 2, 'protok': 3}
    ds = [d for d in docs if d.get('cat') in DOWOD_ROLA]
    ds = sorted(ds, key=lambda d: pri.get(d.get('cat'), 9))[:15]
    return [{'id': d['id'], 'nazwa': d['nazwa'], 'rola': DOWOD_ROLA.get(d.get('cat'), 'dokument')} for d in ds]

# ═══════════════════════════════════════════════════════════════
#  MAIN — CLI dla bezpośredniego uruchomienia z linii poleceń
# ═══════════════════════════════════════════════════════════════
def main(spr_dir, out_file, force=False):
    # GUARD CRM (B-07): CLI buduje ŚWIEŻY vault BEZ merge'u danych CRM (klient_dane,
    # korespondencja, terminy, pisma, sesje_claude, agent_status itp.). Nieostrożne
    # uruchomienie na istniejącym vaulcie skasowałoby te dane operatora/Claude.
    # Odmawiamy nadpisania bez jawnej flagi --force-overwrite.
    if not force and Path(out_file).exists():
        _CRM_POLA = ('klient_dane', 'korespondencja', 'terminy', 'pisma',
                     'sesje_claude', 'agent_status', 'notatki', 'finanse')
        try:
            _stary = json.loads(Path(out_file).read_text(encoding='utf-8'))
            _ma_crm = any(
                isinstance(c, dict) and any(c.get(k) for k in _CRM_POLA)
                for c in (_stary.get('cases') or [])
            )
        except Exception:
            _ma_crm = False
        if _ma_crm:
            print(f"BŁĄD: {out_file} zawiera dane CRM (klient_dane/korespondencja/terminy/…).\n"
                  f"CLI NIE robi merge'u CRM — nadpisanie skasowałoby te dane.\n"
                  f"Aby mimo to nadpisać, uruchom z flagą --force-overwrite.", file=sys.stderr)
            return
    p = Path(spr_dir)
    if not p.exists():
        print(f"BŁĄD: brak folderu: {spr_dir}", file=sys.stderr)
        sys.exit(1)
    cases, skipped = [], []
    for e in sorted(p.iterdir()):
        if not e.is_dir():
            continue
        if e.name.startswith('.') or e.name.startswith('_'):
            skipped.append(e.name)
            continue
        if e.name.lower() == 'claude.md':
            continue
        print(f'  [{len(cases) + 1:02d}] {e.name}', file=sys.stderr)
        cases.append(scan_case_folder(e))
    vault = {
        'api_version': VAULT_API_VERSION,
        '_meta': {
            'wersja_indeksu': '2.0',
            'schema_wersja': VAULT_SCHEMA_WERSJA,   # kontrakt vault 2.2 (MASTER §6.3)
            'wygenerowano': datetime.now(timezone.utc).isoformat(),
            'sciezka_zrodlowa': str(p),
            'liczba_spraw': len(cases),
            'pominiete': skipped,
        },
        'cases': cases,
    }
    with open(out_file, 'w', encoding='utf-8') as f:
        json.dump(vault, f, ensure_ascii=False, indent=2)
    td = sum(c['liczba_dokumentow'] for c in cases)
    print(f'\nWygenerowano: {out_file}\nSpraw: {len(cases)}  Dokumentów: {td}', file=sys.stderr)


# ═══════════════════════════════════════════════════════════════
#  MIGRACJA vault → 2.2  (MASTER §6.3, C-4)  — bez utraty danych
# ═══════════════════════════════════════════════════════════════
def migruj_rekord_2_2(cel: dict) -> dict:
    """Migruje POJEDYNCZY rekord vault.cases[] do schematu 2.2 — IN-PLACE, addytywnie.

    Gwarancje:
      - NIE TRACI DANYCH: nie usuwa ani nie nadpisuje żadnego istniejącego pola;
        dokłada wyłącznie api_version + meta (schema_wersja, sekcje_status) oraz
        — TYLKO dla sekcji nieobecnych — pusty kontener sekcji (lista/obiekt wg
        kontraktu), tak by stara sprawa renderowała placeholder, nie błąd;
      - wymaga_uzupelnienia: liczone z realnej treści pól źródłowych (sekcje_status_2_2),
        więc sekcja zasilona z pola strategicznego (kotwica_5el→briefing,
        atak_*→ryzyko) NIE dostaje fałszywego „do uzupełnienia".

    Idempotentna: powtórzenie na rekordzie już 2.2 nic nie psuje."""
    # Sekcje listowe vs obiektowe wg kontraktu §6.3 (terminy/chronologia/akta/watki/
    # czat_historia/notatki_operatora/dowody[lista w UI]/artefakty = listy; reszta = obiekty).
    SEKCJE_LISTA = {"terminy", "chronologia", "akta", "watki", "czat_historia",
                    "notatki_operatora", "artefakty"}
    for sekcja in VAULT_2_2_SEKCJE:
        if sekcja not in cel:
            cel[sekcja] = [] if sekcja in SEKCJE_LISTA else {}
    return stempel_meta_2_2(cel)


def migracja_2_2(vault: dict) -> tuple[dict, dict]:
    """Migruje CAŁY obiekt vault do schematu 2.2. Czysta (bez I/O) — zwraca
    (nowy_vault, raport). NIE modyfikuje wejścia (pracuje na głębokiej kopii).

    raport = {ok, liczba_spraw_przed, liczba_spraw_po, zmigrowane[], juz_2_2[],
              walidacja:{liczba_bez_zmian:bool, sekcje_komplet:bool}}.
    Walidacja jest twarda: liczba spraw MUSI być niezmieniona, a każdy rekord po
    migracji MUSI mieć komplet 17 sekcji + meta.schema_wersja."""
    import copy
    nowy = copy.deepcopy(vault) if isinstance(vault, dict) else {}
    cases = nowy.get("cases")
    if not isinstance(cases, list):
        return nowy, {"ok": False, "powod": "BRAK_CASES"}

    przed = len(cases)
    zmigrowane, juz_2_2 = [], []
    for c in cases:
        if not isinstance(c, dict):
            continue
        folder = c.get("folder") or c.get("id") or "?"
        bylo_2_2 = (isinstance(c.get("meta"), dict)
                    and c["meta"].get("schema_wersja") == VAULT_SCHEMA_WERSJA
                    and all(s in c for s in VAULT_2_2_SEKCJE))
        migruj_rekord_2_2(c)
        (juz_2_2 if bylo_2_2 else zmigrowane).append(folder)

    # meta vaulta (poziom dokumentu)
    nowy["api_version"] = VAULT_API_VERSION
    meta = nowy.get("_meta") if isinstance(nowy.get("_meta"), dict) else {}
    meta["schema_wersja"] = VAULT_SCHEMA_WERSJA
    nowy["_meta"] = meta

    po = len(nowy.get("cases", []))
    komplet = all(
        isinstance(c, dict)
        and all(s in c for s in VAULT_2_2_SEKCJE)
        and isinstance(c.get("meta"), dict)
        and c["meta"].get("schema_wersja") == VAULT_SCHEMA_WERSJA
        for c in nowy.get("cases", [])
    )
    raport = {
        "ok": (przed == po) and komplet,
        "liczba_spraw_przed": przed,
        "liczba_spraw_po": po,
        "zmigrowane": zmigrowane,
        "juz_2_2": juz_2_2,
        "walidacja": {"liczba_bez_zmian": przed == po, "sekcje_komplet": komplet},
    }
    return nowy, raport


def migruj_plik_2_2(vault_path, *, dry_run: bool = True) -> dict:
    """Migracja vault.json NA DYSKU do 2.2 z BACKUPEM i walidacją.

    dry_run=True (DOMYŚLNIE): NIC NIE ZAPISUJE — czyta plik, liczy migrację,
    zwraca raport z podglądem (`raport`) i ścieżką, gdzie powstałby backup.
    Operator/supervisor ogląda raport i dopiero świadomie woła dry_run=False.

    dry_run=False: (1) backup `vault.json` → `vault.json.bak-2.2-<ts>` PRZED
    jakimkolwiek zapisem; (2) migracja w pamięci; (3) gdy raport.ok i liczba
    spraw bez zmian → atomowy zapis (tmp→replace); inaczej ODMOWA, backup zostaje.

    Ten kod NIE jest uruchamiany automatycznie nigdzie w obiegu — to narzędzie
    jednorazowe wywoływane ręcznie przez supervisora."""
    vault_path = Path(vault_path)
    if not vault_path.exists():
        return {"ok": False, "powod": "BRAK_VAULT", "vault": str(vault_path)}
    try:
        vault = json.loads(vault_path.read_text(encoding="utf-8"))
    except Exception as e:
        return {"ok": False, "powod": "USZKODZONY_VAULT", "blad": f"{type(e).__name__}: {e}"}

    nowy, raport = migracja_2_2(vault)
    ts = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    backup = vault_path.with_name(vault_path.name + f".bak-2.2-{ts}")

    if dry_run:
        return {"ok": raport["ok"], "dry_run": True, "vault": str(vault_path),
                "backup_powstalby": str(backup), "raport": raport,
                "wskazowka": "podgląd — nic nie zapisano; po akceptacji wywołaj "
                             "migruj_plik_2_2(vault_path, dry_run=False)"}

    if not raport["ok"]:
        return {"ok": False, "dry_run": False, "powod": "WALIDACJA_NIEUDANA",
                "raport": raport, "wskazowka": "migracja ODMÓWIONA — plik nietknięty"}

    # backup PRZED zapisem — utrata stanu wykluczona
    shutil.copy2(vault_path, backup)
    tmp = vault_path.with_suffix(vault_path.suffix + ".tmp")
    tmp.write_text(json.dumps(nowy, ensure_ascii=False, indent=2), encoding="utf-8")
    os.replace(tmp, vault_path)
    return {"ok": True, "dry_run": False, "vault": str(vault_path),
            "backup": str(backup), "raport": raport}


if __name__ == '__main__':
    # --force-overwrite może wystąpić w dowolnym miejscu — wyłuskujemy go,
    # pozostałe argumenty pozycyjne zachowują dotychczasowe znaczenie.
    _force = '--force-overwrite' in sys.argv[1:]
    _args = [a for a in sys.argv[1:] if a != '--force-overwrite']
    sd = _args[0] if len(_args) > 0 else 'Katalog spraw procesowych'
    of = _args[1] if len(_args) > 1 else 'vault.json'
    main(sd, of, force=_force)
