# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""
DANACO Poczta — wbudowany klient pocztowy IMAP/SMTP.

Funkcje:
- Wiele kont (Gmail, Outlook, OVH, Onet, WP, custom)
- IMAP: lista folderów, lista maili, treść, załączniki, flagi, move, delete
- SMTP: send, reply, forward, załączniki
- Stopki HTML per konto
- Wątki (threading po References + In-Reply-To)
- Wyszukiwanie (IMAP SEARCH)

Storage:
- _poczta_konta.json — konta (hasła obfuskowane base64+XOR z fixed key)
- _poczta_sig/<acct_id>.html — stopki HTML
- _poczta_cache/<acct_id>/<folder>.json — cache nagłówków (opcjonalny, dla performance)

Bez zewnętrznych zależności (tylko Python stdlib: imaplib, smtplib, email).
"""
from __future__ import annotations
import base64
import email
import email.header
import email.utils
import hashlib
import hmac
import imaplib
import json
import os
import re
import secrets
import smtplib
import socket
import ssl
import uuid
from datetime import datetime, timezone
from email.message import EmailMessage
from email.mime.application import MIMEApplication
from email.mime.base import MIMEBase
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from pathlib import Path
from typing import Optional


BASE = Path(__file__).parent
KONTA_FILE = BASE / '_poczta_konta.json'
SIG_DIR = BASE / '_poczta_sig'
SIG_DIR.mkdir(exist_ok=True)


# ─── PRESETY popularnych dostawców ──────────────────────────────
PROVIDER_PRESETS = {
    'gmail': {
        'nazwa': 'Gmail / Google Workspace',
        'imap_host': 'imap.gmail.com',
        'imap_port': 993,
        'imap_ssl': True,
        'smtp_host': 'smtp.gmail.com',
        'smtp_port': 587,
        'smtp_starttls': True,
        'smtp_ssl': False,
        'notes': 'Wymaga App Password (16-znakowy) gdy masz 2FA. Wygeneruj w https://myaccount.google.com/apppasswords',
    },
    'outlook': {
        'nazwa': 'Outlook / Office 365 / outlook.com',
        'imap_host': 'outlook.office365.com',
        'imap_port': 993,
        'imap_ssl': True,
        'smtp_host': 'smtp.office365.com',
        'smtp_port': 587,
        'smtp_starttls': True,
        'smtp_ssl': False,
        'notes': 'Może wymagać włączenia IMAP w panelu Outlooka i akceptacji aplikacji firm trzecich.',
    },
    'ovh': {
        'nazwa': 'OVH MX Plan (hosting OVH / kancelaria.pl)',
        'imap_host': 'ssl0.ovh.net',
        'imap_port': 993,
        'imap_ssl': True,
        'smtp_host': 'ssl0.ovh.net',
        'smtp_port': 587,
        'smtp_starttls': True,
        'smtp_ssl': False,
        'notes': 'OVH MX Plan (Europa): IMAP ssl0.ovh.net:993 SSL, SMTP ssl0.ovh.net:587 STARTTLS. Login = pełny adres email. Alternatywne hosty: imap.mail.ovh.net / smtp.mail.ovh.net (Europa) lub imap.mail.ovh.ca / smtp.mail.ovh.ca (Ameryka/Asia).',
    },
    'ovh_alt': {
        'nazwa': 'OVH MX Plan (alternatywne hosty)',
        'imap_host': 'imap.mail.ovh.net',
        'imap_port': 993,
        'imap_ssl': True,
        'smtp_host': 'smtp.mail.ovh.net',
        'smtp_port': 587,
        'smtp_starttls': True,
        'smtp_ssl': False,
        'notes': 'OVH MX Plan z dedykowanymi nazwami serwerów: imap.mail.ovh.net / smtp.mail.ovh.net. Niektóre nowsze konta OVH wymagają tych hostów zamiast ssl0.ovh.net.',
    },
    'wp': {
        'nazwa': 'WP.pl',
        'imap_host': 'imap.wp.pl',
        'imap_port': 993,
        'imap_ssl': True,
        'smtp_host': 'smtp.wp.pl',
        'smtp_port': 465,
        'smtp_starttls': False,
        'smtp_ssl': True,
        'notes': 'Login = pełny adres email.',
    },
    'onet': {
        'nazwa': 'Onet.pl',
        'imap_host': 'imap.poczta.onet.pl',
        'imap_port': 993,
        'imap_ssl': True,
        'smtp_host': 'smtp.poczta.onet.pl',
        'smtp_port': 465,
        'smtp_starttls': False,
        'smtp_ssl': True,
        'notes': 'Login = pełny adres email.',
    },
    'o2': {
        'nazwa': 'O2.pl',
        'imap_host': 'poczta.o2.pl',
        'imap_port': 993,
        'imap_ssl': True,
        'smtp_host': 'poczta.o2.pl',
        'smtp_port': 465,
        'smtp_starttls': False,
        'smtp_ssl': True,
        'notes': 'Login = pełny adres email.',
    },
    'interia': {
        'nazwa': 'Interia.pl',
        'imap_host': 'imap.poczta.interia.pl',
        'imap_port': 993,
        'imap_ssl': True,
        'smtp_host': 'poczta.interia.pl',
        'smtp_port': 465,
        'smtp_starttls': False,
        'smtp_ssl': True,
        'notes': 'Login = pełny adres email.',
    },
    'icloud': {
        'nazwa': 'iCloud Mail (Apple)',
        'imap_host': 'imap.mail.me.com',
        'imap_port': 993,
        'imap_ssl': True,
        'smtp_host': 'smtp.mail.me.com',
        'smtp_port': 587,
        'smtp_starttls': True,
        'smtp_ssl': False,
        'notes': 'Wymaga App-Specific Password z appleid.apple.com',
    },
    'custom': {
        'nazwa': 'Własny serwer / inny dostawca',
        'imap_host': '',
        'imap_port': 993,
        'imap_ssl': True,
        'smtp_host': '',
        'smtp_port': 587,
        'smtp_starttls': True,
        'smtp_ssl': False,
        'notes': 'Wpisz ręcznie host i port. Sprawdź w panelu dostawcy.',
    },
}


# ─── Obfuskacja haseł (NIE szyfrowanie cryptographic — to local-only)
# Pamiętaj: aplikacja lokalna, chroniona przez Windows ACL.
# Hasło NIGDY nie wraca do frontendu — tylko backend ma do niego dostęp.
#
# v2 (F-03): klucz NIE jest już literałem w repo. Pozyskiwany per-maszyna
# (env DANACO_POCZTA_KEY → plik poza repo → wygenerowany losowo i zapisany).
# Keystream = HMAC-SHA256(key, counter) rozszerzony na długość danych (lepszy
# XOR niż powtarzany klucz). Nowo zapisywane wartości mają prefix 'v2:'.
#
# _XOR_KEY — TYLKO MIGRACJA, NIE UŻYWAĆ DO ZAPISU. Pozostaje wyłącznie do
# odczytu legacy (wartości bez prefiksu 'v2:'), aby nie złamać istniejących kont.
#
# audyt v2 #5: klucz pozostaje WYŁĄCZNIE jako wewnętrzna ścieżka migracyjna
# legacy→v3 wywoływana przy ODCZYCIE konta (_migrate_legacy_passwords). NIE jest
# używany do żadnego nowego ZAPISU (te idą wyłącznie v3/Fernet w _obfuscate).
# Po pierwszym pełnym cyklu odczytu kont plik _poczta_konta.json nie zawiera już
# wartości odwracalnych tym kluczem — usunięcie stałej będzie wtedy bezpieczne.
_XOR_KEY = b'DANACO_POCZTA_v1_obfuscation_key_2026'

_V2_PREFIX = 'v2:'
_V3_PREFIX = 'v3:'
_machine_key_cache: Optional[bytes] = None

# audyt v2 #32: sentinel zwracany przez _deobfuscate gdy hasło JEST zaszyfrowane
# (prefix v3/v2), ALE klucza maszynowego lub biblioteki cryptography brak (np. po
# migracji serwera bez przeniesienia klucza). ODRÓŻNIALNY od pustego hasła — warstwa
# logowania (_imap_connect/_smtp_connect) rozpoznaje go i zgłasza czytelny błąd
# „brak klucza maszynowego" zamiast cicho próbować logować pustym hasłem.
_BRAK_KLUCZA_SENTINEL = '__BRAK_KLUCZA_MASZYNOWEGO__'

# F-K2: AEAD (Fernet) zamiast XOR. cryptography jest w venv HUB; gdy niedostępne,
# _obfuscate jest fail-closed (nie zapisuje słabszym szyfrem).
try:
    from cryptography.fernet import Fernet as _Fernet
    _FERNET_OK = True
except ImportError:
    _Fernet = None
    _FERNET_OK = False


def _machine_key_path() -> Path:
    """Ścieżka pliku klucza maszynowego (poza repo). Preferuje %APPDATA% na
    Windows, w przeciwnym wypadku ~/.danaco/poczta.key."""
    appdata = os.environ.get('APPDATA')
    if appdata:
        return Path(appdata) / 'danaco' / 'poczta.key'
    return Path(os.path.expanduser('~/.danaco/poczta.key'))


def _get_machine_key() -> Optional[bytes]:
    """Pozyskuje klucz maszynowy (cache w pamięci procesu).
    Kolejność: env DANACO_POCZTA_KEY → plik poza repo → generacja + zapis.
    Zwraca None gdy nie udało się pozyskać/zapisać (wtedy caller robi fallback
    do legacy XOR — nie psujemy poczty)."""
    global _machine_key_cache
    if _machine_key_cache is not None:
        return _machine_key_cache
    # 1) Zmienna środowiskowa (hex lub base64 lub surowy tekst ≥16 znaków)
    env_val = os.environ.get('DANACO_POCZTA_KEY')
    if env_val:
        key = _coerce_key(env_val)
        if key:
            _machine_key_cache = key
            return key
    # 2) Plik poza repo
    kp = _machine_key_path()
    try:
        if kp.exists():
            raw = kp.read_bytes().strip()
            if raw:
                key = _coerce_key(raw.decode('ascii', 'ignore')) or raw
                if len(key) >= 16:
                    _machine_key_cache = key
                    return key
    except Exception as e:
        print(f'[poczta] odczyt klucza maszynowego nieudany: {e}')
    # 3) Generacja + zapis (per-maszyna, poza repo)
    try:
        key = secrets.token_bytes(32)
        kp.parent.mkdir(parents=True, exist_ok=True)
        # Zapis jako hex (czytelne, ASCII-safe)
        kp.write_text(key.hex(), encoding='ascii')
        _machine_key_cache = key
        return key
    except Exception as e:
        # Brak praw do zapisu itp. — NIE wywalaj się; fallback do legacy XOR.
        print(f'[poczta] OSTRZEŻENIE: nie udało się pozyskać klucza maszynowego ({e}); '
              f'awaryjnie używam starej obfuskacji (mniej bezpieczne).')
        return None


def _coerce_key(val: str) -> Optional[bytes]:
    """Próbuje zdekodować klucz z env/pliku: hex → base64 → surowe UTF-8.
    Zwraca bytes (≥16 B) lub None."""
    val = (val or '').strip()
    if not val:
        return None
    # hex (32 lub 64 znaki itp.)
    try:
        if len(val) >= 32 and all(c in '0123456789abcdefABCDEF' for c in val):
            b = bytes.fromhex(val)
            if len(b) >= 16:
                return b
    except Exception:
        pass
    # base64
    try:
        b = base64.b64decode(val, validate=True)
        if len(b) >= 16:
            return b
    except Exception:
        pass
    # surowy tekst
    b = val.encode('utf-8')
    return b if len(b) >= 16 else None


def _keystream(key: bytes, n: int) -> bytes:
    """Generuje n bajtów keystreamu: HMAC-SHA256(key, counter) sklejone."""
    out = bytearray()
    counter = 0
    while len(out) < n:
        out.extend(hmac.new(key, counter.to_bytes(8, 'big'), hashlib.sha256).digest())
        counter += 1
    return bytes(out[:n])


def _xor(data: bytes) -> bytes:
    """LEGACY (v1) — XOR ze stałym _XOR_KEY. TYLKO odczyt migracyjny."""
    return bytes(b ^ _XOR_KEY[i % len(_XOR_KEY)] for i, b in enumerate(data))


def _xor_stream(data: bytes, key: bytes) -> bytes:
    """v2 — XOR z keystreamem HMAC (klucz maszynowy)."""
    ks = _keystream(key, len(data))
    return bytes(b ^ ks[i] for i, b in enumerate(data))


def _fernet():
    """Instancja Fernet z klucza maszynowego (SHA-256 → 32 B → urlsafe-b64); None gdy brak."""
    if not _FERNET_OK:
        return None
    key = _get_machine_key()
    if key is None:
        return None
    return _Fernet(base64.urlsafe_b64encode(hashlib.sha256(key).digest()))


def _obfuscate(plain: str) -> str:
    # F-K2: szyfrowanie AEAD (Fernet, prefix 'v3:') kluczem maszynowym spoza repo.
    # FAIL-CLOSED — bez klucza/biblioteki NIE zapisujemy słabszym szyfrem (koniec
    # XOR przy zapisie). Klucz: env DANACO_POCZTA_KEY (np. /etc/danaco/hub.env).
    f = _fernet()
    if f is None:
        raise RuntimeError('POCZTA_BRAK_KLUCZA: brak klucza maszynowego lub biblioteki '
                           'cryptography — odmawiam zapisu hasła słabszym szyfrem.')
    return _V3_PREFIX + f.encrypt(plain.encode('utf-8')).decode('ascii')


def _deobfuscate(encoded: str) -> str:
    if not encoded:
        return ''
    try:
        if encoded.startswith(_V3_PREFIX):
            f = _fernet()
            # audyt v2 #32: hasło zaszyfrowane v3, ale brak klucza/biblioteki →
            # sentinel (NIE pusty string), by warstwa logowania odróżniła „brak
            # klucza maszynowego" od „brak hasła".
            if f is None:
                return _BRAK_KLUCZA_SENTINEL
            return f.decrypt(encoded[len(_V3_PREFIX):].encode('ascii')).decode('utf-8')
        if encoded.startswith(_V2_PREFIX):
            # v2 (keystream-XOR) — wymaga klucza maszynowego; czytane dla migracji.
            key = _get_machine_key()
            # audyt v2 #32: jak wyżej — odróżnialny sentinel zamiast pustego stringa.
            if key is None:
                return _BRAK_KLUCZA_SENTINEL
            payload = base64.b64decode(encoded[len(_V2_PREFIX):])
            return _xor_stream(payload, key).decode('utf-8')
        # LEGACY (bez prefiksu) — XOR ze stałym _XOR_KEY; TYLKO odczyt/migracja.
        # XOR nie potrzebuje klucza maszynowego, więc tu sentinel nie wystąpi.
        return _xor(base64.b64decode(encoded)).decode('utf-8')
    except Exception:
        return ''


# ─── Storage kont ──────────────────────────────────────────────
def load_konta() -> list:
    """Wczytuje listę kont (BEZ haseł — tylko publiczne dane)."""
    if not KONTA_FILE.exists():
        return []
    try:
        data = json.loads(KONTA_FILE.read_text(encoding='utf-8'))
        # Zwracamy bez pola password (tylko has_password flag)
        out = []
        for k in data:
            kk = {x: v for x, v in k.items() if x != 'password_enc'}
            kk['has_password'] = bool(k.get('password_enc'))
            out.append(kk)
        return out
    except Exception as e:
        print(f'[poczta] load_konta failed: {e}')
        return []


def _migrate_legacy_passwords(konta: list) -> list:
    """audyt v2 #5: jednorazowa migracja haseł legacy(base64+XOR v1)/v2 → v3 (Fernet)
    przy ODCZYCIE konta, z NADPISANIEM pliku _poczta_konta.json. Cel: usunąć z dysku
    wartości odwracalne stałym _XOR_KEY (trywialnie odzyskiwalne) — po jednym cyklu
    odczytu wszystkich kont plik zawiera już wyłącznie password_enc w formacie v3.

    Bezpieczeństwo migracji:
    - migrujemy TYLKO gdy hasło NIE jest już v3 i da się je poprawnie zdeobfuskować
      (realny tekst, nie sentinel braku klucza, nie pusty),
    - re-szyfrowanie idzie przez _obfuscate (v3); jeśli klucz maszynowy/cryptography
      niedostępne, _obfuscate rzuca RuntimeError — wtedy NIE ruszamy konta (zostaje
      legacy do następnego uruchomienia, odczyt nadal działa przez _xor),
    - plik nadpisujemy tylko gdy faktycznie coś zmigrowaliśmy.
    Zwraca tę samą listę (zmodyfikowaną in-place dla zmigrowanych pozycji).
    """
    changed = False
    for k in konta:
        enc = k.get('password_enc')
        if not enc or enc.startswith(_V3_PREFIX):
            continue  # brak hasła lub już v3 — nic do roboty
        plain = _deobfuscate(enc)
        # Nie migruj gdy nie udało się odzyskać hasła (sentinel/pusty/błąd):
        # nie chcemy nadpisać poprawnego legacy zaszyfrowanym pustym stringiem.
        if not plain or plain == _BRAK_KLUCZA_SENTINEL:
            continue
        try:
            k['password_enc'] = _obfuscate(plain)  # v3 (Fernet)
            changed = True
        except Exception as e:
            # Brak klucza maszynowego/cryptography — odłóż migrację, nie psuj odczytu.
            print(f'[poczta] migracja hasła legacy→v3 odłożona dla {k.get("id")}: {e}')
            continue
    if changed:
        try:
            KONTA_FILE.write_text(json.dumps(konta, ensure_ascii=False, indent=2), encoding='utf-8')
        except Exception as e:
            print(f'[poczta] OSTRZEŻENIE: nie udało się zapisać zmigrowanych haseł: {e}')
    return konta


def _load_konta_with_passwords() -> list:
    """Internal — wczytuje konta wraz z hasłami (do użycia IMAP/SMTP).
    audyt v2 #5: przy każdym odczycie wymusza migrację legacy/v2 → v3 i nadpisuje
    plik, więc wartości odwracalne stałym _XOR_KEY znikają z dysku po pierwszym cyklu.
    """
    if not KONTA_FILE.exists():
        return []
    try:
        konta = json.loads(KONTA_FILE.read_text(encoding='utf-8'))
    except Exception:
        return []
    return _migrate_legacy_passwords(konta)


def save_konto(cfg: dict) -> dict:
    """Zapisuje/aktualizuje konto. cfg powinien zawierać:
       id (opcjonalnie), nazwa, email, imap_host, imap_port, imap_ssl,
       smtp_host, smtp_port, smtp_starttls, smtp_ssl, user, password,
       from_name (opcjonalnie), reply_to (opcjonalnie).
    """
    konta = _load_konta_with_passwords()
    # Wymagane pola
    required = ['nazwa', 'email', 'imap_host', 'imap_port', 'smtp_host', 'smtp_port', 'user']
    missing = [k for k in required if not cfg.get(k)]
    if missing:
        raise ValueError(f'Brakujące pola: {", ".join(missing)}')
    # Obfuskuj hasło
    if cfg.get('password'):
        cfg['password_enc'] = _obfuscate(cfg['password'])
    cfg.pop('password', None)
    cfg.pop('has_password', None)
    # ID
    if not cfg.get('id'):
        cfg['id'] = 'acct_' + uuid.uuid4().hex[:10]
        cfg['data_utworzenia'] = datetime.now(timezone.utc).isoformat()
    cfg['data_modyfikacji'] = datetime.now(timezone.utc).isoformat()
    # Defaults
    cfg.setdefault('imap_ssl', True)
    cfg.setdefault('smtp_starttls', cfg.get('smtp_port') == 587)
    cfg.setdefault('smtp_ssl', cfg.get('smtp_port') == 465)
    # Upsert
    idx = next((i for i, k in enumerate(konta) if k.get('id') == cfg['id']), -1)
    if idx >= 0:
        # Zachowaj stare hasło jeśli nie podano nowego
        if not cfg.get('password_enc') and konta[idx].get('password_enc'):
            cfg['password_enc'] = konta[idx]['password_enc']
        konta[idx] = cfg
    else:
        konta.append(cfg)
    KONTA_FILE.write_text(json.dumps(konta, ensure_ascii=False, indent=2), encoding='utf-8')
    # Return without password
    out = {x: v for x, v in cfg.items() if x != 'password_enc'}
    out['has_password'] = bool(cfg.get('password_enc'))
    return out


def delete_konto(acct_id: str) -> bool:
    konta = _load_konta_with_passwords()
    new = [k for k in konta if k.get('id') != acct_id]
    if len(new) == len(konta):
        return False
    KONTA_FILE.write_text(json.dumps(new, ensure_ascii=False, indent=2), encoding='utf-8')
    # Usuń stopkę
    sig = SIG_DIR / f'{acct_id}.html'
    if sig.exists():
        try: sig.unlink()
        except Exception: pass
    return True


def _get_konto(acct_id: str) -> Optional[dict]:
    konta = _load_konta_with_passwords()
    return next((k for k in konta if k.get('id') == acct_id), None)


# ─── IMAP — połączenie ──────────────────────────────────────────
def _imap_connect(acct: dict) -> imaplib.IMAP4:
    """Łączy się z serwerem IMAP, loguje, zwraca obiekt."""
    host = acct['imap_host']
    port = int(acct.get('imap_port', 993))
    use_ssl = acct.get('imap_ssl', True)
    if use_ssl:
        ctx = ssl.create_default_context()
        imap = imaplib.IMAP4_SSL(host, port, ssl_context=ctx, timeout=30)
    else:
        imap = imaplib.IMAP4(host, port, timeout=30)
    user = acct.get('user') or acct.get('email')
    password = _deobfuscate(acct.get('password_enc', ''))
    # audyt v2 #32: hasło zaszyfrowane, lecz brak klucza maszynowego — czytelny błąd
    # zamiast cichej próby logowania pustym hasłem (np. po migracji serwera bez klucza).
    if password == _BRAK_KLUCZA_SENTINEL:
        raise ValueError('Brak klucza maszynowego — nie można odszyfrować hasła konta. '
                         'Ustaw DANACO_POCZTA_KEY lub przenieś plik klucza maszynowego.')
    if not password:
        raise ValueError('Brak hasła dla konta — skonfiguruj ponownie')
    imap.login(user, password)
    return imap


def _smtp_connect(acct: dict) -> smtplib.SMTP:
    host = acct['smtp_host']
    port = int(acct.get('smtp_port', 587))
    use_ssl = acct.get('smtp_ssl', False)
    use_starttls = acct.get('smtp_starttls', False)
    user = acct.get('user') or acct.get('email')
    password = _deobfuscate(acct.get('password_enc', ''))
    # audyt v2 #32: jak w _imap_connect — odróżnij brak klucza maszynowego od pustego hasła.
    if password == _BRAK_KLUCZA_SENTINEL:
        raise ValueError('Brak klucza maszynowego — nie można odszyfrować hasła konta. '
                         'Ustaw DANACO_POCZTA_KEY lub przenieś plik klucza maszynowego.')
    if not password:
        raise ValueError('Brak hasła dla konta — skonfiguruj ponownie')
    if use_ssl:
        ctx = ssl.create_default_context()
        smtp = smtplib.SMTP_SSL(host, port, context=ctx, timeout=30)
    else:
        smtp = smtplib.SMTP(host, port, timeout=30)
        smtp.ehlo()
        if use_starttls:
            ctx = ssl.create_default_context()
            smtp.starttls(context=ctx)
            smtp.ehlo()
    smtp.login(user, password)
    return smtp


# ─── Test połączenia ──────────────────────────────────────────
def test_connection(acct_id: str) -> dict:
    """Testuje połączenie IMAP i SMTP — bez fetchowania danych."""
    acct = _get_konto(acct_id)
    if not acct:
        return {'ok': False, 'error': 'Konto nie znalezione'}
    result = {'imap': {'ok': False}, 'smtp': {'ok': False}}
    # IMAP
    try:
        imap = _imap_connect(acct)
        status, _ = imap.list()
        result['imap'] = {'ok': True, 'status': status.decode() if isinstance(status, bytes) else str(status)}
        try: imap.logout()
        except Exception: pass
    except Exception as e:
        result['imap'] = {'ok': False, 'error': str(e)}
    # SMTP
    try:
        smtp = _smtp_connect(acct)
        smtp.noop()
        try: smtp.quit()
        except Exception: pass
        result['smtp'] = {'ok': True}
    except Exception as e:
        result['smtp'] = {'ok': False, 'error': str(e)}
    result['ok'] = result['imap']['ok'] and result['smtp']['ok']
    return result


# ─── IMAP — listing folderów ──────────────────────────────────
def list_folders(acct_id: str) -> list:
    """Zwraca listę folderów IMAP (INBOX, Sent, Drafts, Trash, custom)."""
    acct = _get_konto(acct_id)
    if not acct: return []
    try:
        imap = _imap_connect(acct)
        status, data = imap.list()
        folders = []
        if status == 'OK':
            for entry in data:
                if not entry: continue
                if isinstance(entry, bytes): entry = entry.decode('utf-8', errors='replace')
                # Format: (\HasNoChildren) "/" "INBOX"
                m = re.match(r'^\((?P<flags>[^)]*)\)\s+"(?P<sep>[^"]+)"\s+"?(?P<name>[^"]+)"?$', entry)
                if not m: continue
                name = m.group('name')
                flags = m.group('flags')
                # IMAP nazwy są UTF-7 modyfikowane (RFC 3501)
                try:
                    display_name = _decode_imap_utf7(name)
                except Exception:
                    display_name = name
                # Mapowanie standardowych folderów + przyjazne nazwy polskie
                lowname = display_name.lower()
                # Strip INBOX. prefix dla porównania (OVH używa INBOX.Sent itp.)
                lowname_stripped = lowname.replace('inbox.', '').replace('inbox/', '').strip()
                kind = 'custom'
                friendly_pl = display_name  # default = oryginalna nazwa
                if lowname in ('inbox', 'odebrane', 'odebrana'):
                    kind = 'inbox'; friendly_pl = 'Odebrane'
                elif 'sent' in lowname_stripped or 'wysłan' in lowname_stripped or 'wyslan' in lowname_stripped:
                    kind = 'sent'; friendly_pl = 'Wysłane'
                elif 'draft' in lowname_stripped or 'robocz' in lowname_stripped:
                    kind = 'drafts'; friendly_pl = 'Robocze'
                elif 'trash' in lowname_stripped or 'kosz' in lowname_stripped or 'deleted' in lowname_stripped:
                    kind = 'trash'; friendly_pl = 'Kosz'
                elif 'spam' in lowname_stripped or 'junk' in lowname_stripped:
                    kind = 'spam'; friendly_pl = 'Spam'
                elif 'archive' in lowname_stripped or 'archiw' in lowname_stripped:
                    kind = 'archive'; friendly_pl = 'Archiwum'
                else:
                    # Folder własny — strip INBOX. prefix dla wyświetlania jeśli jest
                    if display_name.startswith('INBOX.'):
                        friendly_pl = display_name[6:]
                    elif display_name.startswith('INBOX/'):
                        friendly_pl = display_name[6:]
                folders.append({
                    'name': name,
                    'display_name': friendly_pl,
                    'raw_name': display_name,  # zachowaj oryginalną na wszelki wypadek
                    'flags': flags,
                    'kind': kind,
                })
        # Dodaj liczbę nieprzeczytanych przez IMAP STATUS (jeden round-trip per folder)
        # — używamy tej samej sesji IMAP, więc szybko (bez logout/login dla każdego)
        for f in folders:
            try:
                status, data = imap.status(_imap_arg(f['name']), '(UNSEEN MESSAGES)')
                if status == 'OK' and data and data[0]:
                    line = data[0].decode('utf-8', errors='replace') if isinstance(data[0], bytes) else str(data[0])
                    m_unseen = re.search(r'UNSEEN\s+(\d+)', line)
                    m_total = re.search(r'MESSAGES\s+(\d+)', line)
                    f['unread'] = int(m_unseen.group(1)) if m_unseen else 0
                    f['total'] = int(m_total.group(1)) if m_total else 0
                else:
                    f['unread'] = 0; f['total'] = 0
            except Exception:
                f['unread'] = 0; f['total'] = 0
        try: imap.logout()
        except Exception: pass
        # Sortuj: INBOX pierwszy, potem standardowe, potem custom alphabetically
        order = {'inbox': 0, 'sent': 1, 'drafts': 2, 'archive': 3, 'spam': 4, 'trash': 5, 'custom': 99}
        folders.sort(key=lambda f: (order.get(f['kind'], 99), f['display_name'].lower()))
        return folders
    except Exception as e:
        print(f'[poczta] list_folders fail: {e}')
        return []


def _decode_imap_utf7(s: str) -> str:
    """Dekoduje IMAP modified UTF-7 (RFC 3501).
    Bezpieczny parser segmentowy: ',' jest specjalny TYLKO wewnątrz sekcji &...-,
    poza nimi pozostaje normalnym znakiem ASCII (np. nazwa „Inne, ważne")."""
    if not s or '&' not in s:
        return s
    out = []
    i = 0
    n = len(s)
    while i < n:
        ch = s[i]
        if ch == '&':
            # &- → literal '&'
            if i + 1 < n and s[i+1] == '-':
                out.append('&')
                i += 2
                continue
            # Znajdź koniec sekcji
            end = s.find('-', i + 1)
            if end < 0:
                out.append(s[i:])  # malformed — wstaw raw resztę
                break
            b64 = s[i+1:end].replace(',', '/')
            pad = '=' * ((4 - len(b64) % 4) % 4)
            try:
                decoded = base64.b64decode(b64 + pad).decode('utf-16-be')
                out.append(decoded)
            except Exception:
                out.append(s[i:end+1])  # nie udało się zdekodować — wstaw raw
            i = end + 1
        else:
            out.append(ch)
            i += 1
    return ''.join(out)


def _encode_imap_utf7(name: str) -> bytes:
    """Koduje nazwę folderu w IMAP modified UTF-7 (RFC 3501).
    Bez tego folder ze znakami spoza ASCII (np. polskie ł, ę, ą) powoduje
    'ascii codec can't encode' przy tworzeniu/wyborze folderu w imaplib.

    Wynik to BYTES — można bezpiecznie przekazać do imap.create/select/append/list/...
    """
    if name is None:
        return b''
    # Jeśli już bytes, zwróć as-is
    if isinstance(name, bytes):
        return name
    if not name:
        return b''
    res = bytearray()
    pending = []

    def _flush(buf):
        if not buf:
            return b''
        encoded = ''.join(buf).encode('utf-16-be')
        b64 = base64.b64encode(encoded).rstrip(b'=').replace(b'/', b',')
        return b'&' + b64 + b'-'

    for ch in name:
        oc = ord(ch)
        if 0x20 <= oc <= 0x7e:
            # ASCII printable
            if pending:
                res += _flush(pending)
                pending = []
            if ch == '&':
                res += b'&-'
            else:
                res.append(oc)
        else:
            pending.append(ch)
    if pending:
        res += _flush(pending)
    return bytes(res)


def _imap_arg(name) -> str:
    """Zwraca nazwę folderu jako string gotowy dla imaplib.

    KLUCZOWE: musi być IDEMPOTENT — bo `name` z list_folders/find_folder_by_kind
    jest już w wire format (IMAP UTF-7 z serwera, np. 'INBOX.Wys&AUI-ane'),
    a użytkownik nowej nazwy folderu wprowadza zwykły Unicode (np. 'Wysłane').

    Heurystyka:
    - bytes → decode latin-1
    - pusty → pusty string
    - czysty ASCII (bez znaków >0x7e ani control) → zwracamy as-is (idempotent dla
      'INBOX', 'INBOX.Sent', 'INBOX.Wys&AUI-ane' itp.)
    - zawiera non-ASCII (polskie ł/ą/ó itp.) → enkodujemy do IMAP UTF-7
    """
    if name is None:
        return ''
    if isinstance(name, bytes):
        return name.decode('latin-1')
    if not name:
        return ''
    # Czy zawiera jakikolwiek znak spoza printable ASCII?
    for ch in name:
        oc = ord(ch)
        if oc > 0x7e or oc < 0x20:
            # Polskie znaki / inne → enkoduj
            return _encode_imap_utf7(name).decode('latin-1')
    # Czysty ASCII → idempotent (nazwa już zenkodowana lub bez specjalnych znaków)
    return name


# ─── IMAP — fetch listy maili ──────────────────────────────────
def fetch_folder(acct_id: str, folder: str = 'INBOX', limit: int = 50, offset: int = 0,
                 search: str = '') -> dict:
    """Pobiera listę maili z folderu (sortowane: najnowsze pierwszy).
    Zwraca dict: {messages: [...], total: N, folder: str}.
    Każda wiadomość: {uid, subject, from, to, date, flags, has_attachments, size}.
    audyt v2 #11: NIE buduje pola 'snippet' (fetch tylko HEADER.FIELDS, bez treści).
    Treść dociągana jest leniwie tam, gdzie potrzebna (auto_link_scan →
    _peek_text_snippet) albo pełna przez fetch_message — żeby listing pozostał szybki.
    """
    acct = _get_konto(acct_id)
    if not acct: return {'messages': [], 'total': 0, 'error': 'Konto nie znalezione'}
    try:
        imap = _imap_connect(acct)
        # Select folder
        status, count = imap.select(_imap_arg(folder), readonly=False)
        if status != 'OK':
            try: imap.logout()
            except Exception: pass
            return {'messages': [], 'total': 0, 'error': f'Nie mogę otworzyć folderu: {folder}'}
        # Search
        if search:
            # IMAP SEARCH — szukamy w temacie i nadawcy
            search_q = '(OR SUBJECT "%s" FROM "%s")' % (search, search)
            status, msg_nums = imap.search(None, search_q.encode('utf-8'))
        else:
            status, msg_nums = imap.search(None, 'ALL')
        if status != 'OK':
            try: imap.logout()
            except Exception: pass
            return {'messages': [], 'total': 0, 'error': 'IMAP SEARCH failed'}
        nums = msg_nums[0].split()
        total = len(nums)
        # Najnowsze pierwsze
        nums = list(reversed(nums))
        # Paginacja
        nums_page = nums[offset:offset + limit]
        if not nums_page:
            try: imap.logout()
            except Exception: pass
            return {'messages': [], 'total': total, 'folder': folder}
        # Fetch BODY[HEADER.FIELDS] + FLAGS + RFC822.SIZE + UID
        nums_str = b','.join(nums_page)
        fetch_q = '(UID FLAGS RFC822.SIZE BODYSTRUCTURE BODY.PEEK[HEADER.FIELDS (FROM TO CC SUBJECT DATE MESSAGE-ID IN-REPLY-TO REFERENCES)])'
        status, fetched = imap.fetch(nums_str, fetch_q)
        messages = []
        if status == 'OK':
            # Parsowanie odpowiedzi IMAP — niełatwe, każda wiadomość = 2-3 elementy
            i = 0
            while i < len(fetched):
                part = fetched[i]
                if not isinstance(part, tuple) or len(part) < 2:
                    i += 1
                    continue
                meta_line = part[0].decode('utf-8', errors='replace') if isinstance(part[0], bytes) else str(part[0])
                header_bytes = part[1]
                # Parse FLAGS, UID, SIZE z meta_line
                uid_m = re.search(r'UID\s+(\d+)', meta_line)
                flags_m = re.search(r'FLAGS\s+\(([^)]*)\)', meta_line)
                size_m = re.search(r'RFC822\.SIZE\s+(\d+)', meta_line)
                bs_m = re.search(r'BODYSTRUCTURE\s+(.+?)\s+BODY\[HEADER', meta_line)
                uid = uid_m.group(1) if uid_m else ''
                flags = (flags_m.group(1) if flags_m else '').split()
                size = int(size_m.group(1)) if size_m else 0
                bs_raw = bs_m.group(1) if bs_m else ''
                has_attachments = 'attachment' in (bs_raw or '').lower()
                # Parse headers
                try:
                    msg = email.message_from_bytes(header_bytes)
                    subj = _decode_header_str(msg.get('Subject', ''))
                    frm = _decode_header_str(msg.get('From', ''))
                    to = _decode_header_str(msg.get('To', ''))
                    date_raw = msg.get('Date', '')
                    date_parsed = email.utils.parsedate_to_datetime(date_raw) if date_raw else None
                    date_iso = date_parsed.isoformat() if date_parsed else ''
                    msg_id = msg.get('Message-ID', '')
                    in_reply_to = msg.get('In-Reply-To', '')
                    references = msg.get('References', '')
                except Exception as e:
                    subj = frm = to = date_iso = msg_id = in_reply_to = references = ''
                messages.append({
                    'uid': uid,
                    'subject': subj or '(brak tematu)',
                    'from': frm,
                    'to': to,
                    'date': date_iso,
                    'flags': flags,
                    'seen': '\\Seen' in flags,
                    'answered': '\\Answered' in flags,
                    'flagged': '\\Flagged' in flags,
                    'size': size,
                    'has_attachments': has_attachments,
                    'message_id': msg_id.strip('<>'),
                    'in_reply_to': in_reply_to.strip('<>'),
                    'references': references,
                })
                # Skok przez tuple
                i += 1
                while i < len(fetched) and not isinstance(fetched[i], tuple):
                    i += 1
        try: imap.logout()
        except Exception: pass
        return {'messages': messages, 'total': total, 'folder': folder}
    except Exception as e:
        return {'messages': [], 'total': 0, 'error': str(e)}


def _decode_header_str(s: str) -> str:
    """Dekoduje header zakodowany w RFC 2047 (=?utf-8?B?...?=)."""
    if not s: return ''
    try:
        parts = email.header.decode_header(s)
        out = ''
        for part, enc in parts:
            if isinstance(part, bytes):
                out += part.decode(enc or 'utf-8', errors='replace')
            else:
                out += part
        return out
    except Exception:
        return s


# ─── IMAP — fetch pojedynczej wiadomości ──────────────────────
def fetch_message(acct_id: str, folder: str, uid: str) -> dict:
    """Pobiera pełną treść wiadomości (HTML + text + załączniki)."""
    acct = _get_konto(acct_id)
    if not acct: return {'error': 'Konto nie znalezione'}
    try:
        imap = _imap_connect(acct)
        imap.select(_imap_arg(folder), readonly=False)
        status, data = imap.uid('fetch', uid, '(RFC822 FLAGS)')
        if status != 'OK' or not data or not data[0]:
            try: imap.logout()
            except Exception: pass
            return {'error': f'Wiadomość {uid} nie znaleziona'}
        # Parse
        raw = data[0][1] if isinstance(data[0], tuple) else data[0]
        msg = email.message_from_bytes(raw)
        # Headery
        subject = _decode_header_str(msg.get('Subject', ''))
        from_ = _decode_header_str(msg.get('From', ''))
        to = _decode_header_str(msg.get('To', ''))
        cc = _decode_header_str(msg.get('Cc', ''))
        bcc = _decode_header_str(msg.get('Bcc', ''))
        date_raw = msg.get('Date', '')
        try:
            date_parsed = email.utils.parsedate_to_datetime(date_raw)
            date_iso = date_parsed.isoformat()
        except Exception:
            date_iso = ''
        msg_id = msg.get('Message-ID', '').strip('<>')
        in_reply_to = msg.get('In-Reply-To', '').strip('<>')
        references = msg.get('References', '')
        # Treść — preferuj HTML, fallback do plain text
        body_html = ''
        body_text = ''
        attachments = []
        for i, part in enumerate(msg.walk()):
            ctype = part.get_content_type()
            disp = str(part.get('Content-Disposition', ''))
            if part.is_multipart():
                continue
            filename = part.get_filename()
            if filename:
                # Załącznik
                filename = _decode_header_str(filename)
                payload = part.get_payload(decode=True) or b''
                attachments.append({
                    'index': i,
                    'filename': filename,
                    'content_type': ctype,
                    'size': len(payload),
                    'cid': part.get('Content-ID', '').strip('<>'),
                })
            elif 'attachment' in disp.lower():
                payload = part.get_payload(decode=True) or b''
                attachments.append({
                    'index': i,
                    'filename': f'attachment_{i}',
                    'content_type': ctype,
                    'size': len(payload),
                    'cid': '',
                })
            else:
                if ctype == 'text/html' and not body_html:
                    payload = part.get_payload(decode=True) or b''
                    charset = part.get_content_charset() or 'utf-8'
                    try: body_html = payload.decode(charset, errors='replace')
                    except Exception: body_html = payload.decode('utf-8', errors='replace')
                elif ctype == 'text/plain' and not body_text:
                    payload = part.get_payload(decode=True) or b''
                    charset = part.get_content_charset() or 'utf-8'
                    try: body_text = payload.decode(charset, errors='replace')
                    except Exception: body_text = payload.decode('utf-8', errors='replace')
        # Oznacz jako przeczytane (auto przy otworzeniu)
        try:
            imap.uid('store', uid, '+FLAGS', '(\\Seen)')
        except Exception: pass
        try: imap.logout()
        except Exception: pass
        return {
            'uid': uid,
            'subject': subject,
            'from': from_,
            'to': to,
            'cc': cc,
            'bcc': bcc,
            'date': date_iso,
            'message_id': msg_id,
            'in_reply_to': in_reply_to,
            'references': references,
            'body_html': body_html,
            'body_text': body_text,
            'attachments': attachments,
        }
    except Exception as e:
        return {'error': str(e)}


def fetch_attachment(acct_id: str, folder: str, uid: str, index: int) -> Optional[dict]:
    """Pobiera pojedynczy załącznik. Zwraca {filename, content_type, bytes}."""
    acct = _get_konto(acct_id)
    if not acct: return None
    try:
        imap = _imap_connect(acct)
        imap.select(_imap_arg(folder), readonly=True)
        status, data = imap.uid('fetch', uid, '(RFC822)')
        if status != 'OK' or not data or not data[0]:
            try: imap.logout()
            except Exception: pass
            return None
        raw = data[0][1] if isinstance(data[0], tuple) else data[0]
        msg = email.message_from_bytes(raw)
        for i, part in enumerate(msg.walk()):
            if i == index:
                filename = _decode_header_str(part.get_filename() or f'attachment_{i}')
                ctype = part.get_content_type()
                payload = part.get_payload(decode=True) or b''
                try: imap.logout()
                except Exception: pass
                return {'filename': filename, 'content_type': ctype, 'bytes': payload}
        try: imap.logout()
        except Exception: pass
        return None
    except Exception as e:
        print(f'[poczta] fetch_attachment fail: {e}')
        return None


# ─── IMAP — akcje na wiadomościach ─────────────────────────────
def set_flag(acct_id: str, folder: str, uid: str, flag: str, value: bool = True) -> bool:
    """Ustawia/zdejmuje flagę IMAP: \\Seen, \\Flagged, \\Deleted, \\Answered."""
    acct = _get_konto(acct_id)
    if not acct: return False
    try:
        imap = _imap_connect(acct)
        imap.select(_imap_arg(folder), readonly=False)
        op = '+FLAGS' if value else '-FLAGS'
        imap.uid('store', uid, op, f'({flag})')
        try: imap.logout()
        except Exception: pass
        return True
    except Exception as e:
        print(f'[poczta] set_flag fail: {e}')
        return False


def move_message(acct_id: str, src_folder: str, uid: str, dest_folder: str) -> bool:
    """Przenosi wiadomość do innego folderu (COPY + DELETE + EXPUNGE)."""
    acct = _get_konto(acct_id)
    if not acct: return False
    try:
        imap = _imap_connect(acct)
        imap.select(_imap_arg(src_folder), readonly=False)
        # Spróbuj MOVE (IMAP4 RFC 6851), fallback do COPY+DELETE
        try:
            status, _ = imap.uid('move', uid, _imap_arg(dest_folder))
            if status == 'OK':
                try: imap.logout()
                except Exception: pass
                return True
        except Exception:
            pass
        # Fallback
        imap.uid('copy', uid, _imap_arg(dest_folder))
        imap.uid('store', uid, '+FLAGS', '(\\Deleted)')
        imap.expunge()
        try: imap.logout()
        except Exception: pass
        return True
    except Exception as e:
        print(f'[poczta] move fail: {e}')
        return False


def delete_message(acct_id: str, folder: str, uid: str) -> bool:
    """Usuwa wiadomość (oznacza \\Deleted + EXPUNGE)."""
    return set_flag(acct_id, folder, uid, '\\Deleted', True) and _expunge(acct_id, folder)


def _expunge(acct_id: str, folder: str) -> bool:
    acct = _get_konto(acct_id)
    if not acct: return False
    try:
        imap = _imap_connect(acct)
        imap.select(_imap_arg(folder), readonly=False)
        imap.expunge()
        try: imap.logout()
        except Exception: pass
        return True
    except Exception as e:
        print(f'[poczta] expunge fail: {e}')
        return False


# ─── SMTP — wysyłka ──────────────────────────────────────────
def send_message(acct_id: str, to: list, subject: str, body_html: str = '', body_text: str = '',
                 cc: list = None, bcc: list = None, reply_to: str = '',
                 in_reply_to: str = '', references: str = '',
                 attachments: list = None, append_signature: bool = True,
                 priority: str = '3',
                 signature_html_override: str = None,
                 extra_headers: dict = None) -> dict:
    """Wysyła wiadomość SMTP + zapisuje kopię w folderze Sent.
    attachments: lista dict {filename, content_type, bytes} (bytes może być base64 str też).
    priority: '1' (wysoki), '3' (normalny), '5' (niski) — X-Priority header.
    """
    acct = _get_konto(acct_id)
    if not acct: return {'ok': False, 'error': 'Konto nie znalezione'}
    if not to: return {'ok': False, 'error': 'Brak odbiorcy'}
    try:
        # Stopka HTML
        sig_html = ''
        if signature_html_override is not None:
            sig_html = signature_html_override
        elif append_signature:
            sig_html = load_signature(acct_id)
        # Normalizacja adresów — wyciągnij czysty mail z formatów typu "Jan <jan@a.pl>".
        # Konieczne, bo smtp.sendmail() przy złym envelope-recipient po cichu odrzuca albo
        # tworzy bounce, a kopia w Sent zostaje zapisana z popsutym Message-ID.
        def _clean_addr_list(x):
            if not x: return []
            if isinstance(x, str): x = [x]
            out = []
            for s in x:
                s = (s or '').strip()
                if not s: continue
                # email.utils.parseaddr → ('display', 'email@domain')
                _, e = email.utils.parseaddr(s)
                if e and '@' in e:
                    out.append(e)
            return out
        to_clean  = _clean_addr_list(to)
        cc_clean  = _clean_addr_list(cc)
        bcc_clean = _clean_addr_list(bcc)
        if not to_clean:
            return {'ok': False, 'error': 'Brak prawidłowego odbiorcy (sprawdź format adresu)'}
        # MIME message
        msg = MIMEMultipart('mixed')
        from_addr = acct.get('email')
        from_name = acct.get('from_name', '')
        msg['From'] = email.utils.formataddr((from_name, from_addr)) if from_name else from_addr
        # Nagłówki To / Cc — używamy wyświetlanych wersji jeśli były (z display name),
        # ale do envelope poniżej idą TYLKO czyste adresy
        msg['To'] = ', '.join(to) if isinstance(to, list) else to
        if cc: msg['Cc'] = ', '.join(cc) if isinstance(cc, list) else cc
        # UWAGA: nagłówka Bcc NIE dodajemy do wiadomości — odbiorcy nie powinni widzieć
        # listy ukrytych adresatów. Bcc trafia tylko do envelope SMTP poniżej.
        msg['Subject'] = subject
        msg['Date'] = email.utils.formatdate(localtime=True)
        msg['Message-ID'] = email.utils.make_msgid(domain=from_addr.split('@')[1] if '@' in from_addr else None)
        if reply_to or acct.get('reply_to'):
            msg['Reply-To'] = reply_to or acct['reply_to']
        if in_reply_to:
            msg['In-Reply-To'] = f'<{in_reply_to.strip("<>")}>'
        if references:
            msg['References'] = references
        # X-Priority header (Microsoft & wielu klientów respektuje)
        if priority and priority != '3':
            msg['X-Priority'] = priority
            if priority == '1':
                msg['X-MSMail-Priority'] = 'High'
                msg['Importance'] = 'High'
            elif priority == '5':
                msg['X-MSMail-Priority'] = 'Low'
                msg['Importance'] = 'Low'
        msg['X-Mailer'] = 'Danaco Poczta 1.0 (Danaco HUB)'
        # Extra headers (np. Disposition-Notification-To dla read receipts)
        if extra_headers:
            for hk, hv in extra_headers.items():
                try:
                    if hk in msg:
                        msg.replace_header(hk, hv)
                    else:
                        msg[hk] = hv
                except Exception:
                    pass
        # Treść — alternative HTML/text
        alt = MIMEMultipart('alternative')
        if not body_text and body_html:
            # Wygeneruj plain text z HTML (proste strip tagów)
            body_text = re.sub(r'<[^>]+>', '', body_html)
            body_text = re.sub(r'\s+', ' ', body_text).strip()
        if body_text:
            alt.attach(MIMEText(body_text, 'plain', 'utf-8'))
        # Dołącz stopkę do HTML
        final_html = (body_html or body_text.replace('\n', '<br>')) + (sig_html or '')
        alt.attach(MIMEText(final_html, 'html', 'utf-8'))
        msg.attach(alt)
        # Załączniki
        for att in (attachments or []):
            fname = att.get('filename', 'attachment')
            ctype = att.get('content_type', 'application/octet-stream')
            data = att.get('bytes')
            if isinstance(data, str):
                # Base64
                try: data = base64.b64decode(data)
                except Exception: data = data.encode('utf-8')
            if not data: continue
            maintype, subtype = (ctype.split('/', 1) + ['octet-stream'])[:2]
            part = MIMEBase(maintype, subtype)
            part.set_payload(data)
            email.encoders.encode_base64(part)
            part.add_header('Content-Disposition', f'attachment; filename="{fname}"')
            msg.attach(part)
        # Send — envelope-recipients muszą być CZYSTE adresy (bez display name).
        # smtp.sendmail() zwraca dict {addr: (code, msg)} dla adresatów ODRZUCONYCH
        # przez serwer — jeśli odrzucił wszystkich, rzuca SMTPRecipientsRefused.
        smtp = _smtp_connect(acct)
        all_to = list(to_clean)
        all_to.extend(cc_clean)
        all_to.extend(bcc_clean)
        smtp_refused = {}
        try:
            smtp_refused = smtp.sendmail(from_addr, all_to, msg.as_string())
        except smtplib.SMTPRecipientsRefused as e:
            try: smtp.quit()
            except Exception: pass
            return {'ok': False, 'error': f'Serwer SMTP odrzucił wszystkich adresatów: {e.recipients}'}
        except smtplib.SMTPSenderRefused as e:
            try: smtp.quit()
            except Exception: pass
            return {'ok': False, 'error': f'Serwer odrzucił nadawcę {from_addr}: {e}'}
        except smtplib.SMTPDataError as e:
            try: smtp.quit()
            except Exception: pass
            return {'ok': False, 'error': f'Serwer SMTP odrzucił treść: {e}'}
        except smtplib.SMTPException as e:
            try: smtp.quit()
            except Exception: pass
            return {'ok': False, 'error': f'Błąd SMTP: {e}'}
        try: smtp.quit()
        except Exception: pass
        # Log do diagnostyki
        try:
            with open(BASE / '_poczta_send.log', 'a', encoding='utf-8') as f:
                f.write(f'{datetime.now().isoformat()} OK from={from_addr} to={all_to} subj={subject!r} refused={smtp_refused}\n')
        except Exception: pass
        # Skopiuj do folderu Sent (IMAP APPEND) — auto-twórz jeśli brak.
        # Strategia: weź WSZYSTKIE foldery z list_folders i znajdź te z kind='sent'.
        # Dzięki temu trafimy w prawdziwy folder na dowolnym serwerze (OVH używa
        # 'INBOX.Sent' lub 'INBOX.Wys&AUI-ane', Gmail '[Gmail]/Wysłane', itp.).
        appended = False
        sent_folder_name = None
        append_errors = []
        try:
            # Zbuduj listę kandydatów: WSZYSTKIE sent z list_folders +
            # fallback hardkodowane (gdyby list_folders zawiódł).
            sent_candidates = []
            try:
                all_folders = list_folders(acct_id)
                # Najpierw wszystkie zaklasyfikowane jako 'sent'
                for f in all_folders:
                    if f.get('kind') == 'sent':
                        sent_candidates.append(f['name'])
            except Exception as ee:
                append_errors.append(f'list_folders: {ee}')

            # Plus fallback statyczne (gdyby żaden folder typu sent nie istniał)
            sent_candidates += ['Sent', 'INBOX.Sent', 'Sent Items', 'Sent Messages',
                               'Wysłane', 'INBOX.Wysłane',
                               '[Gmail]/Wysłane', '[Gmail]/Sent Mail']

            # Auto-utworzenie folderu jeśli żadnego sent nie znaleźliśmy
            if not any(f.get('kind') == 'sent' for f in (all_folders if 'all_folders' in dir() else [])):
                try:
                    created = _ensure_folder_of_kind(acct_id, 'sent')
                    if created and created not in sent_candidates:
                        sent_candidates.insert(0, created)
                except Exception as ee:
                    append_errors.append(f'ensure_sent: {ee}')

            # Otwórz nową sesję IMAP i próbuj kandydatów po kolei
            imap = _imap_connect(acct)
            tried_already = set()
            for cand in sent_candidates:
                if not cand: continue
                if cand in tried_already: continue
                tried_already.add(cand)
                try:
                    status, resp = imap.append(_imap_arg(cand), '(\\Seen)',
                                               imaplib.Time2Internaldate(_time.time()),
                                               msg.as_bytes())
                    if status == 'OK':
                        appended = True
                        sent_folder_name = cand
                        break
                    else:
                        append_errors.append(f'{cand}: {status} {resp}')
                except Exception as ee:
                    append_errors.append(f'{cand}: EXC {ee}')
                    continue
            try: imap.logout()
            except Exception: pass
        except Exception as e:
            print(f'[poczta] append to Sent fail: {e}')
            append_errors.append(f'outer: {e}')
        # Diagnostyka: zapisz pełny log próby (przydatne gdy appended=False)
        try:
            with open(BASE / '_poczta_send.log', 'a', encoding='utf-8') as f:
                f.write(f'{datetime.now().isoformat()} SENT-FOLDER appended={appended} folder={sent_folder_name!r} tried={list(tried_already) if "tried_already" in dir() else []} errors={append_errors}\n')
        except Exception: pass
        return {
            'ok': True,
            'message_id': msg['Message-ID'],
            'appended_to_sent': appended,
            'sent_folder': sent_folder_name,
            'append_errors': append_errors if not appended else None,
            'refused_recipients': smtp_refused if smtp_refused else None,
            'envelope_to': all_to,
        }
    except Exception as e:
        try:
            with open(BASE / '_poczta_send.log', 'a', encoding='utf-8') as f:
                import traceback
                f.write(f'{datetime.now().isoformat()} EXC {e}\n{traceback.format_exc()}\n')
        except Exception: pass
        return {'ok': False, 'error': str(e)}


# ─── Stopki HTML ────────────────────────────────────────────────
def load_signature(acct_id: str) -> str:
    """Wczytuje stopkę HTML dla konta."""
    fp = SIG_DIR / f'{acct_id}.html'
    if not fp.exists(): return ''
    try: return fp.read_text(encoding='utf-8')
    except Exception: return ''


def save_signature(acct_id: str, html: str) -> bool:
    fp = SIG_DIR / f'{acct_id}.html'
    try:
        fp.write_text(html or '', encoding='utf-8')
        return True
    except Exception as e:
        print(f'[poczta] save_signature fail: {e}')
        return False


# ─── Wątki (threading) ─────────────────────────────────────────
def fetch_thread(acct_id: str, folder: str, message_id: str) -> list:
    """Znajduje wszystkie wiadomości w wątku po Message-ID/References.
    Zwraca listę wiadomości w kolejności chronologicznej."""
    acct = _get_konto(acct_id)
    if not acct: return []
    try:
        imap = _imap_connect(acct)
        imap.select(_imap_arg(folder), readonly=True)
        # IMAP SEARCH HEADER "References" "msgid" OR HEADER "Message-ID" "msgid"
        search_q = f'(OR HEADER References "{message_id}" HEADER Message-ID "<{message_id}>")'
        status, nums = imap.search(None, search_q.encode('utf-8'))
        thread = []
        if status == 'OK' and nums[0]:
            for n in nums[0].split():
                status2, data = imap.fetch(n, '(UID BODY.PEEK[HEADER.FIELDS (FROM SUBJECT DATE MESSAGE-ID)])')
                if status2 == 'OK' and data and data[0]:
                    raw_meta = data[0][0].decode('utf-8', errors='replace') if isinstance(data[0][0], bytes) else str(data[0][0])
                    raw_hdr = data[0][1] if isinstance(data[0], tuple) and len(data[0]) > 1 else b''
                    uid_m = re.search(r'UID\s+(\d+)', raw_meta)
                    uid = uid_m.group(1) if uid_m else ''
                    try:
                        msg = email.message_from_bytes(raw_hdr)
                        thread.append({
                            'uid': uid,
                            'subject': _decode_header_str(msg.get('Subject', '')),
                            'from': _decode_header_str(msg.get('From', '')),
                            'date': msg.get('Date', ''),
                            'message_id': msg.get('Message-ID', '').strip('<>'),
                        })
                    except Exception: pass
        try: imap.logout()
        except Exception: pass
        # Sortuj chronologicznie
        thread.sort(key=lambda m: m['date'])
        return thread
    except Exception as e:
        print(f'[poczta] fetch_thread fail: {e}')
        return []


# ═══════════════════════════════════════════════════════════════
# FAZA A: ZARZĄDZANIE FOLDERAMI (CREATE/DELETE/RENAME/EMPTY)
# ═══════════════════════════════════════════════════════════════

def create_folder(acct_id: str, name: str) -> dict:
    """Tworzy nowy folder IMAP. Nazwa jest enkodowana w IMAP UTF-7 — pozwala
    używać polskich znaków (Wysłane, Archiwum, Sprawy Cieszyńskie itp.)."""
    acct = _get_konto(acct_id)
    if not acct: return {'ok': False, 'error': 'Konto nie znalezione'}
    if not name or not str(name).strip():
        return {'ok': False, 'error': 'Pusta nazwa folderu'}
    try:
        imap = _imap_connect(acct)
        status, data = imap.create(_imap_arg(name))
        try: imap.logout()
        except Exception: pass
        if status == 'OK':
            return {'ok': True, 'name': name}
        return {'ok': False, 'error': f'IMAP CREATE failed: {data}'}
    except Exception as e:
        return {'ok': False, 'error': str(e)}


def delete_folder(acct_id: str, name: str) -> dict:
    """Usuwa folder IMAP (UWAGA: musi być pusty lub IMAP wymusi)."""
    acct = _get_konto(acct_id)
    if not acct: return {'ok': False, 'error': 'Konto nie znalezione'}
    try:
        imap = _imap_connect(acct)
        status, data = imap.delete(_imap_arg(name))
        try: imap.logout()
        except Exception: pass
        if status == 'OK':
            return {'ok': True}
        return {'ok': False, 'error': f'IMAP DELETE failed: {data}'}
    except Exception as e:
        return {'ok': False, 'error': str(e)}


def rename_folder(acct_id: str, old_name: str, new_name: str) -> dict:
    """Zmienia nazwę folderu IMAP."""
    acct = _get_konto(acct_id)
    if not acct: return {'ok': False, 'error': 'Konto nie znalezione'}
    try:
        imap = _imap_connect(acct)
        status, data = imap.rename(_imap_arg(old_name), _imap_arg(new_name))
        try: imap.logout()
        except Exception: pass
        if status == 'OK':
            return {'ok': True, 'old_name': old_name, 'new_name': new_name}
        return {'ok': False, 'error': f'IMAP RENAME failed: {data}'}
    except Exception as e:
        return {'ok': False, 'error': str(e)}


def empty_folder(acct_id: str, folder: str) -> dict:
    """Trwale opróżnia folder (np. Kosz/SPAM). Oznacza wszystko \\Deleted + EXPUNGE."""
    acct = _get_konto(acct_id)
    if not acct: return {'ok': False, 'error': 'Konto nie znalezione'}
    try:
        imap = _imap_connect(acct)
        imap.select(_imap_arg(folder), readonly=False)
        # Oznacz wszystkie maile \Deleted
        status, nums = imap.search(None, 'ALL')
        if status == 'OK' and nums[0]:
            all_uids = nums[0].decode() if isinstance(nums[0], bytes) else str(nums[0])
            imap.store('1:*', '+FLAGS', '(\\Deleted)')
            count = len(nums[0].split())
        else:
            count = 0
        imap.expunge()
        try: imap.logout()
        except Exception: pass
        return {'ok': True, 'deleted': count}
    except Exception as e:
        return {'ok': False, 'error': str(e)}


# ═══════════════════════════════════════════════════════════════
# FAZA A: AKCJE NA WIADOMOŚCIACH (mark spam, archive, priorytet)
# ═══════════════════════════════════════════════════════════════

def find_folder_by_kind(acct_id: str, kind: str) -> Optional[str]:
    """Znajduje nazwę folderu o danym 'kind' (inbox/sent/drafts/trash/spam/archive)."""
    folders = list_folders(acct_id)
    for f in folders:
        if f.get('kind') == kind:
            return f.get('name')
    return None


def _ensure_folder_of_kind(acct_id: str, kind: str) -> Optional[str]:
    """Znajduje folder typu kind, tworzy go jeśli nie istnieje."""
    # Najpierw spróbuj znaleźć (z smart matching)
    folder = find_folder_by_kind_smart(acct_id, kind) if 'find_folder_by_kind_smart' in globals() else find_folder_by_kind(acct_id, kind)
    if folder:
        return folder
    # Nie znaleziono — spróbuj utworzyć z listy kandydatów
    candidates = STANDARD_FOLDER_CANDIDATES.get(kind, []) if 'STANDARD_FOLDER_CANDIDATES' in globals() else []
    for candidate in candidates:
        r = create_folder(acct_id, candidate)
        if r.get('ok'):
            return candidate
    return None


def mark_spam(acct_id: str, folder: str, uid: str) -> dict:
    """Oznacza jako SPAM i przenosi do folderu Junk/Spam."""
    spam_folder = _ensure_folder_of_kind(acct_id, 'spam')
    if not spam_folder:
        return {'ok': False, 'error': 'Nie można znaleźć/utworzyć folderu SPAM'}
    set_flag(acct_id, folder, uid, '$Junk', True)
    ok = move_message(acct_id, folder, uid, spam_folder)
    return {'ok': ok, 'moved_to': spam_folder}


def archive_message(acct_id: str, folder: str, uid: str) -> dict:
    """Przenosi do folderu Archive (tworzy jeśli nie istnieje)."""
    archive_folder = _ensure_folder_of_kind(acct_id, 'archive')
    if not archive_folder:
        return {'ok': False, 'error': 'Nie można znaleźć/utworzyć folderu Archive'}
    ok = move_message(acct_id, folder, uid, archive_folder)
    return {'ok': ok, 'moved_to': archive_folder}


def move_to_trash(acct_id: str, folder: str, uid: str) -> dict:
    """Przenosi do folderu Kosz/Trash. Jeśli jesteśmy JUŻ w koszu — trwale usuń."""
    trash_folder = _ensure_folder_of_kind(acct_id, 'trash')
    if not trash_folder:
        return {'ok': delete_message(acct_id, folder, uid), 'moved_to': '(deleted permanently)'}
    # Jeśli już w koszu — trwałe usunięcie
    if folder == trash_folder or folder.lower() in [c.lower() for c in STANDARD_FOLDER_CANDIDATES.get('trash', [])]:
        ok = delete_message(acct_id, folder, uid)
        return {'ok': ok, 'moved_to': '(deleted permanently)'}
    ok = move_message(acct_id, folder, uid, trash_folder)
    return {'ok': ok, 'moved_to': trash_folder}


def bulk_action(acct_id: str, folder: str, uids: list, action: str, target: str = None) -> dict:
    """Wykonuje akcję na wielu wiadomościach naraz.
    action: 'mark_read', 'mark_unread', 'flag', 'unflag', 'trash', 'archive',
            'spam', 'delete', 'move' (wymaga target)."""
    results = {'ok': 0, 'fail': 0, 'errors': []}
    for uid in uids:
        try:
            if action == 'mark_read':   ok = set_flag(acct_id, folder, uid, '\\Seen', True)
            elif action == 'mark_unread': ok = set_flag(acct_id, folder, uid, '\\Seen', False)
            elif action == 'flag':       ok = set_flag(acct_id, folder, uid, '\\Flagged', True)
            elif action == 'unflag':     ok = set_flag(acct_id, folder, uid, '\\Flagged', False)
            elif action == 'trash':      ok = move_to_trash(acct_id, folder, uid).get('ok', False)
            elif action == 'archive':    ok = archive_message(acct_id, folder, uid).get('ok', False)
            elif action == 'spam':       ok = mark_spam(acct_id, folder, uid).get('ok', False)
            elif action == 'delete':     ok = delete_message(acct_id, folder, uid)
            elif action == 'move':       ok = move_message(acct_id, folder, uid, target) if target else False
            else:                        ok = False
            if ok: results['ok'] += 1
            else:  results['fail'] += 1
        except Exception as e:
            results['fail'] += 1
            results['errors'].append(str(e))
    return results


# ═══════════════════════════════════════════════════════════════
# FAZA A: WYSZUKIWANIE FULLTEXT (BODY + HEADER)
# ═══════════════════════════════════════════════════════════════

def search_fulltext(acct_id: str, folder: str, query: str, limit: int = 100) -> dict:
    """Pełnotekstowe wyszukiwanie — szuka w BODY + nadawcy + temacie."""
    acct = _get_konto(acct_id)
    if not acct: return {'messages': [], 'error': 'Konto nie znalezione'}
    try:
        imap = _imap_connect(acct)
        imap.select(_imap_arg(folder), readonly=True)
        # IMAP SEARCH umożliwia wyszukiwanie w BODY, FROM, TO, SUBJECT
        # Składamy OR po wszystkich polach (uważaj na escapowanie)
        q = query.replace('"', '')[:200]
        search_q = f'(OR (OR (OR SUBJECT "{q}" FROM "{q}") TO "{q}") BODY "{q}")'
        status, nums = imap.search(None, search_q.encode('utf-8'))
        if status != 'OK':
            try: imap.logout()
            except Exception: pass
            return {'messages': [], 'error': 'IMAP SEARCH failed'}
        uid_list = nums[0].split()[:limit]
        if not uid_list:
            try: imap.logout()
            except Exception: pass
            return {'messages': [], 'total': 0}
        # Fetch headers dla znalezionych
        nums_str = b','.join(uid_list)
        status, fetched = imap.fetch(nums_str, '(UID FLAGS RFC822.SIZE BODY.PEEK[HEADER.FIELDS (FROM TO SUBJECT DATE)])')
        results = []
        if status == 'OK':
            i = 0
            while i < len(fetched):
                part = fetched[i]
                if isinstance(part, tuple) and len(part) >= 2:
                    meta_line = part[0].decode('utf-8', errors='replace') if isinstance(part[0], bytes) else str(part[0])
                    header_bytes = part[1]
                    uid_m = re.search(r'UID\s+(\d+)', meta_line)
                    flags_m = re.search(r'FLAGS\s+\(([^)]*)\)', meta_line)
                    uid = uid_m.group(1) if uid_m else ''
                    flags = (flags_m.group(1) if flags_m else '').split()
                    try:
                        msg = email.message_from_bytes(header_bytes)
                        date_raw = msg.get('Date', '')
                        try:
                            date_iso = email.utils.parsedate_to_datetime(date_raw).isoformat()
                        except Exception: date_iso = ''
                        results.append({
                            'uid': uid,
                            'subject': _decode_header_str(msg.get('Subject', '')) or '(brak tematu)',
                            'from': _decode_header_str(msg.get('From', '')),
                            'date': date_iso,
                            'seen': '\\Seen' in flags,
                            'flagged': '\\Flagged' in flags,
                        })
                    except Exception: pass
                i += 1
                while i < len(fetched) and not isinstance(fetched[i], tuple):
                    i += 1
        try: imap.logout()
        except Exception: pass
        return {'messages': results, 'total': len(results), 'query': query}
    except Exception as e:
        return {'messages': [], 'error': str(e)}


# ═══════════════════════════════════════════════════════════════
# FAZA B: DRAFTS (ZAPISYWANIE WERSJI ROBOCZYCH)
# ═══════════════════════════════════════════════════════════════

def save_draft(acct_id: str, draft: dict) -> dict:
    """Zapisuje wersję roboczą do folderu Drafts (auto-tworzy jeśli brak).
    Dynamicznie próbuje WSZYSTKICH folderów z kind='drafts'."""
    acct = _get_konto(acct_id)
    if not acct: return {'ok': False, 'error': 'Konto nie znalezione'}
    try:
        # Buduj MIME
        msg = MIMEMultipart('alternative')
        msg['From'] = acct.get('email', '')
        msg['To'] = ', '.join(draft.get('to', [])) if isinstance(draft.get('to'), list) else (draft.get('to') or '')
        if draft.get('cc'):
            msg['Cc'] = ', '.join(draft['cc']) if isinstance(draft['cc'], list) else draft['cc']
        msg['Subject'] = draft.get('subject', '(bez tematu)')
        msg['Date'] = email.utils.formatdate(localtime=True)
        msg['X-Danaco-Draft'] = 'true'
        body = draft.get('body_text', '') or ''
        body_html = draft.get('body_html', '') or body.replace('\n', '<br>')
        msg.attach(MIMEText(body, 'plain', 'utf-8'))
        msg.attach(MIMEText(body_html, 'html', 'utf-8'))
        # Buduj listę kandydatów (dynamiczna z list_folders + fallback)
        candidates = []
        try:
            for f in list_folders(acct_id):
                if f.get('kind') == 'drafts':
                    candidates.append(f['name'])
        except Exception: pass
        if not candidates:
            created = _ensure_folder_of_kind(acct_id, 'drafts')
            if created: candidates.append(created)
        candidates += ['Drafts', 'INBOX.Drafts', 'Robocze', 'INBOX.Robocze', 'Draft']
        # APPEND
        imap = _imap_connect(acct)
        tried = set()
        errors = []
        for cand in candidates:
            if not cand or cand in tried: continue
            tried.add(cand)
            try:
                status, data = imap.append(_imap_arg(cand), '(\\Draft)',
                                           imaplib.Time2Internaldate(_time.time()), msg.as_bytes())
                if status == 'OK':
                    try: imap.logout()
                    except Exception: pass
                    return {'ok': True, 'folder': cand}
                errors.append(f'{cand}: {status} {data}')
            except Exception as ee:
                errors.append(f'{cand}: EXC {ee}')
                continue
        try: imap.logout()
        except Exception: pass
        return {'ok': False, 'error': f'APPEND nie powiódł się dla żadnego folderu Drafts. Próby: {errors}'}
    except Exception as e:
        return {'ok': False, 'error': str(e)}


# ═══════════════════════════════════════════════════════════════
# FAZA C: USTAWIENIA UŻYTKOWNIKA (sortowanie, kolumny, papeteria,
# sposób cytowania, priorytet domyślny, auto-refresh)
# ═══════════════════════════════════════════════════════════════

PREF_FILE = BASE / '_poczta_preferencje.json'

DEFAULT_PREFS = {
    'sort': 'date_desc',                # date_desc, date_asc, from_asc, from_desc, subject_asc, size_desc
    'reply_quote_position': 'above',    # 'above' (cytat poniżej, odpowiedź u góry) / 'below' (cytat na górze)
    'reply_quote_style': 'standard',    # 'standard' (>) / 'indent' (margin-left)
    'compose_default_font': 'Inter, system-ui, sans-serif',
    'compose_default_size': '14px',
    'compose_default_color': '#1a1a1a',
    'auto_refresh_interval': 0,         # sekundy (0 = wyłączone)
    'auto_archive_days': 0,             # 0 = wyłączone
    'page_size': 50,                    # ile maili na stronę
    'column_widths': {                  # szerokości kolumn w px
        'sidebar': 240,
        'maillist': 360,
    },
    'toolbar_buttons': [                # konfigurowalny toolbar (kolejność + on/off)
        {'id': 'reply', 'visible': True, 'label': 'Odpowiedz', 'icon': '↩'},
        {'id': 'reply_all', 'visible': True, 'label': 'Odp. wszystkim', 'icon': '↩↩'},
        {'id': 'forward', 'visible': True, 'label': 'Prześlij', 'icon': '→'},
        {'id': 'flag', 'visible': True, 'label': 'Oflaguj', 'icon': '⭐'},
        {'id': 'mark_unread', 'visible': True, 'label': 'Nieprzeczytane', 'icon': '✉'},
        {'id': 'archive', 'visible': True, 'label': 'Archiwizuj', 'icon': '📦'},
        {'id': 'spam', 'visible': True, 'label': 'SPAM', 'icon': '⚠'},
        {'id': 'move', 'visible': True, 'label': 'Przenieś', 'icon': '📁'},
        {'id': 'delete', 'visible': True, 'label': 'Do kosza', 'icon': '🗑'},
        {'id': 'priority', 'visible': False, 'label': 'Priorytet', 'icon': '⚡'},
    ],
    'folder_aliases': {},               # ścieżka_IMAP → przyjazna nazwa
    'templates': [],                    # lista szablonów wiadomości
}


def load_prefs(acct_id: str = None) -> dict:
    """Wczytuje preferencje (per konto lub globalne)."""
    if not PREF_FILE.exists():
        return DEFAULT_PREFS.copy()
    try:
        all_prefs = json.loads(PREF_FILE.read_text(encoding='utf-8'))
    except Exception:
        return DEFAULT_PREFS.copy()
    if acct_id and acct_id in all_prefs:
        # Merge z defaults (zachowaj nowe klucze)
        merged = DEFAULT_PREFS.copy()
        for k, v in all_prefs[acct_id].items():
            merged[k] = v
        return merged
    return all_prefs.get('_global', DEFAULT_PREFS.copy())


def save_prefs(acct_id: str, prefs: dict) -> bool:
    """Zapisuje preferencje per konto."""
    try:
        all_prefs = {}
        if PREF_FILE.exists():
            try: all_prefs = json.loads(PREF_FILE.read_text(encoding='utf-8'))
            except Exception: pass
        all_prefs[acct_id or '_global'] = prefs
        PREF_FILE.write_text(json.dumps(all_prefs, ensure_ascii=False, indent=2), encoding='utf-8')
        return True
    except Exception as e:
        print(f'[poczta] save_prefs fail: {e}')
        return False


# ═══════════════════════════════════════════════════════════════
# FAZA D: EKSPORT MBOX (backup folderu do pliku)
# ═══════════════════════════════════════════════════════════════

def export_folder_mbox(acct_id: str, folder: str) -> Optional[bytes]:
    """Eksportuje folder do formatu .mbox (RFC 4155 — standard kopii zapasowych)."""
    acct = _get_konto(acct_id)
    if not acct: return None
    try:
        imap = _imap_connect(acct)
        imap.select(_imap_arg(folder), readonly=True)
        status, nums = imap.search(None, 'ALL')
        if status != 'OK' or not nums[0]:
            try: imap.logout()
            except Exception: pass
            return b''
        out = bytearray()
        for num in nums[0].split():
            status, data = imap.fetch(num, '(RFC822)')
            if status != 'OK' or not data or not data[0]: continue
            raw = data[0][1] if isinstance(data[0], tuple) else data[0]
            # Mbox separator: "From <addr> <date>"
            try:
                msg = email.message_from_bytes(raw)
                from_addr = (msg.get('From', 'unknown@local') or 'unknown@local').split('<')[-1].split('>')[0].strip()
                date_str = msg.get('Date', email.utils.formatdate())
            except Exception:
                from_addr = 'unknown@local'
                date_str = email.utils.formatdate()
            out.extend(f'From {from_addr} {date_str}\n'.encode('utf-8'))
            # Escape "From " w treści (każde "From " na początku linii → ">From ")
            escaped = raw.replace(b'\nFrom ', b'\n>From ')
            out.extend(escaped)
            out.extend(b'\n\n')
        try: imap.logout()
        except Exception: pass
        return bytes(out)
    except Exception as e:
        print(f'[poczta] export_mbox fail: {e}')
        return None


# ═══════════════════════════════════════════════════════════════
# REGUŁY AUTO-ACTION (np. od X → folder Y)
# ═══════════════════════════════════════════════════════════════

RULES_FILE = BASE / '_poczta_reguly.json'


def load_rules(acct_id: str) -> list:
    """Wczytuje reguły dla konta."""
    if not RULES_FILE.exists():
        return []
    try:
        data = json.loads(RULES_FILE.read_text(encoding='utf-8'))
        return data.get(acct_id, [])
    except Exception:
        return []


def save_rules(acct_id: str, rules: list) -> bool:
    """Zapisuje reguły."""
    try:
        data = {}
        if RULES_FILE.exists():
            try: data = json.loads(RULES_FILE.read_text(encoding='utf-8'))
            except Exception: pass
        data[acct_id] = rules
        RULES_FILE.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding='utf-8')
        return True
    except Exception:
        return False


# audyt v2 #12: wspierane warunki dopasowania reguły. Reguła bez ANI JEDNEGO z nich
# jest pomijana (nie wolno traktować jej jako match-all na całej skrzynce).
_RULE_MATCH_KEYS = ('from', 'to', 'subject_contains', 'body_contains')


def apply_rules(acct_id: str, folder: str = 'INBOX', limit: int = 100) -> dict:
    """Aplikuje zdefiniowane reguły na ostatnich N wiadomościach w folderze.
    Schema reguły:
      { name: str, match: {from?, subject_contains?, to?, body_contains?}, action: {move_to?, mark?, flag?} }
    audyt v2 #12: reguła z pustym/bez-warunkowym 'match' jest POMIJANA (nie jest
    już traktowana jak match-all). 'body_contains' jest realnie sprawdzany —
    treść dociągana leniwie przez BODY.PEEK[TEXT] (bez ustawiania \\Seen).
    """
    rules = load_rules(acct_id)
    if not rules:
        return {'ok': True, 'matched': 0, 'msg': 'Brak reguł'}
    msgs = fetch_folder(acct_id, folder, limit=limit).get('messages', [])
    matched = 0
    skipped_rules = 0
    # Leniwa sesja IMAP do dociągania treści dla 'body_contains'. Otwierana tylko
    # gdy jakaś reguła faktycznie potrzebuje treści — oszczędza logowanie.
    acct_cfg = _get_konto(acct_id)
    body_imap = None
    snippet_cache = {}  # uid → snippet (jeden fetch treści na wiadomość, nie na regułę)

    def _get_snippet(uid: str) -> str:
        nonlocal body_imap
        if uid in snippet_cache:
            return snippet_cache[uid]
        snip = ''
        if acct_cfg:
            try:
                if body_imap is None:
                    body_imap = _imap_connect(acct_cfg)
                    body_imap.select(_imap_arg(folder), readonly=True)
                snip = _peek_text_snippet(body_imap, uid)
            except Exception as e:
                print(f'[rules] dociągnięcie treści (body_contains) nieudane uid={uid}: {e}')
        snippet_cache[uid] = snip
        return snip

    try:
      for m in msgs:
        for rule in rules:
            match = rule.get('match', {}) or {}
            # audyt v2 #12: pomiń regułę bez żadnego wspieranego warunku (match-all guard).
            if not any(match.get(k) for k in _RULE_MATCH_KEYS):
                skipped_rules += 1
                continue
            ok = True
            if match.get('from') and match['from'].lower() not in (m.get('from','').lower()):
                ok = False
            if match.get('to') and match['to'].lower() not in (m.get('to','').lower()):
                ok = False
            if match.get('subject_contains') and match['subject_contains'].lower() not in (m.get('subject','').lower()):
                ok = False
            # audyt v2 #12: 'body_contains' — sprawdzany na realnej treści (lazy fetch).
            if ok and match.get('body_contains'):
                snippet = _get_snippet(str(m.get('uid') or ''))
                if match['body_contains'].lower() not in (snippet or '').lower():
                    ok = False
            if ok:
                action = rule.get('action', {})
                try:
                    if action.get('move_to'):
                        move_message(acct_id, folder, m['uid'], action['move_to'])
                    if action.get('mark') == 'read':
                        set_flag(acct_id, folder, m['uid'], '\\Seen', True)
                    if action.get('flag'):
                        set_flag(acct_id, folder, m['uid'], '\\Flagged', True)
                    matched += 1
                except Exception as e:
                    print(f'[rules] apply failed: {e}')
                break  # tylko pierwsza pasująca reguła
    finally:
        if body_imap is not None:
            try: body_imap.logout()
            except Exception: pass
    return {'ok': True, 'matched': matched, 'total_scanned': len(msgs),
            'skipped_rules': skipped_rules}


def apply_auto_archive(acct_id: str, days: int = 30) -> dict:
    """Przenosi wiadomości starsze niż N dni z INBOX do Archive."""
    if days <= 0:
        return {'ok': True, 'archived': 0}
    archive_folder = find_folder_by_kind(acct_id, 'archive')
    if not archive_folder:
        # Spróbuj utworzyć
        for cand in ['Archive', 'Archiwum']:
            r = create_folder(acct_id, cand)
            if r.get('ok'):
                archive_folder = cand
                break
    if not archive_folder:
        return {'ok': False, 'error': 'Brak folderu Archive'}
    msgs = fetch_folder(acct_id, 'INBOX', limit=1000).get('messages', [])
    cutoff = datetime.now(timezone.utc).timestamp() - (days * 86400)
    archived = 0
    for m in msgs:
        try:
            d = datetime.fromisoformat(m['date']).timestamp()
            if d < cutoff:
                move_message(acct_id, 'INBOX', m['uid'], archive_folder)
                archived += 1
        except Exception:
            pass
    return {'ok': True, 'archived': archived, 'to_folder': archive_folder}


def get_unread_count(acct_id: str, folder: str = 'INBOX') -> int:
    """Zwraca liczbę nieprzeczytanych wiadomości w folderze."""
    acct = _get_konto(acct_id)
    if not acct: return 0
    try:
        imap = _imap_connect(acct)
        imap.select(_imap_arg(folder), readonly=True)
        status, data = imap.search(None, 'UNSEEN')
        try: imap.logout()
        except Exception: pass
        if status == 'OK' and data and data[0]:
            return len(data[0].split())
    except Exception: pass
    return 0


# ═══════════════════════════════════════════════════════════════
# AUTO-TWORZENIE STANDARDOWYCH FOLDERÓW
# Wiele serwerów IMAP (OVH MX Plan, niektóre konfiguracje) nie tworzy
# automatycznie folderów Sent/Drafts/Trash/Spam/Archive. Trzeba je utworzyć
# pierwszym uruchomieniu konta, inaczej wysłane wiadomości nie zostaną zapisane
# w "Wysłane", a usunięte nie trafią do "Kosz".
# ═══════════════════════════════════════════════════════════════

# Mapowanie kind → kandydaci nazw (kolejność = priorytet)
STANDARD_FOLDER_CANDIDATES = {
    'sent':     ['Sent', 'Wysłane', 'INBOX.Sent', 'Sent Items', 'Sent Messages'],
    'drafts':   ['Drafts', 'Robocze', 'INBOX.Drafts', 'Draft'],
    'trash':    ['Trash', 'Kosz', 'INBOX.Trash', 'Deleted Items', 'Deleted'],
    'spam':     ['Junk', 'Spam', 'INBOX.Spam', 'Junk E-mail', 'Bulk Mail'],
    'archive':  ['Archive', 'Archiwum', 'INBOX.Archive', 'All Mail'],
}


def ensure_standard_folders(acct_id: str) -> dict:
    """Sprawdza czy istnieją standardowe foldery (Sent, Drafts, Trash, Spam, Archive).
    Jeśli któregoś brakuje — tworzy go pierwszą nazwą z listy kandydatów.
    Zwraca info które foldery utworzono i które już były.
    """
    acct = _get_konto(acct_id)
    if not acct: return {'ok': False, 'error': 'Konto nie znalezione'}

    # Pobierz istniejące foldery
    existing = list_folders(acct_id)
    existing_by_kind = {f['kind']: f['name'] for f in existing if f.get('kind') != 'custom'}
    existing_names_lower = [f['name'].lower() for f in existing] + [f['display_name'].lower() for f in existing]

    created = []
    already_exists = []

    for kind, candidates in STANDARD_FOLDER_CANDIDATES.items():
        if kind in existing_by_kind:
            already_exists.append({'kind': kind, 'name': existing_by_kind[kind]})
            continue
        # Spróbuj utworzyć
        for candidate in candidates:
            # Pomiń jeśli już istnieje (case-insensitive)
            if candidate.lower() in existing_names_lower:
                already_exists.append({'kind': kind, 'name': candidate})
                break
            r = create_folder(acct_id, candidate)
            if r.get('ok'):
                created.append({'kind': kind, 'name': candidate})
                break
            # Jeśli nie powiodło się — spróbuj kolejnego kandydata
        else:
            # Wszystkie kandydaty się nie udały
            print(f'[ensure_standard_folders] nie można utworzyć folderu typu {kind}')

    return {'ok': True, 'created': created, 'already_exists': already_exists}


def find_folder_by_kind_smart(acct_id: str, kind: str) -> Optional[str]:
    """Inteligentne znajdowanie folderu po typie:
    1. Najpierw przez auto-mapping (kind w list_folders)
    2. Potem przez przeszukanie kandydatów z STANDARD_FOLDER_CANDIDATES
    3. Jeśli nic — None.
    """
    # Krok 1: standardowe mapowanie
    f = find_folder_by_kind(acct_id, kind)
    if f: return f
    # Krok 2: szukaj po kandydatach (może folder istnieje ale ma niezestandaryzowaną nazwę)
    folders = list_folders(acct_id)
    folder_names = [f['name'].lower() for f in folders]
    folder_display = [f['display_name'].lower() for f in folders]
    for candidate in STANDARD_FOLDER_CANDIDATES.get(kind, []):
        if candidate.lower() in folder_names:
            return next(f['name'] for f in folders if f['name'].lower() == candidate.lower())
        if candidate.lower() in folder_display:
            return next(f['name'] for f in folders if f['display_name'].lower() == candidate.lower())
    return None


# ═══════════════════════════════════════════════════════════════════════════
# ROZSZERZENIA: Książka adresowa, Tagi, Pin, Snooze, Blokada, Snippety,
#               Wiele stopek, Wysyłka zaplanowana, Wirtualne foldery, AI,
#               Powiązania z e-akta sprawy.
# ═══════════════════════════════════════════════════════════════════════════

import threading
import time as _time

KONTAKTY_FILE = BASE / '_poczta_kontakty.json'
TAGI_FILE = BASE / '_poczta_tagi.json'
PIN_FILE = BASE / '_poczta_pin.json'
SNOOZE_FILE = BASE / '_poczta_snooze.json'
BLOCKLIST_FILE = BASE / '_poczta_blocklist.json'
SNIPPETS_FILE = BASE / '_poczta_snippets.json'
KOLEJKA_FILE = BASE / '_poczta_kolejka.json'
VIRTUAL_FILE = BASE / '_poczta_virtual.json'
LINK_SPRAWY_FILE = BASE / '_poczta_link_sprawy.json'
MUTE_FILE = BASE / '_poczta_mute.json'
READ_RECEIPT_FILE = BASE / '_poczta_read_receipts.json'
SCAN_LOG_FILE = BASE / '_poczta_scan.log'


def _read_json(path: Path, default):
    try:
        if path.exists():
            return json.loads(path.read_text(encoding='utf-8'))
    except Exception as e:
        print(f'[_read_json] {path.name}: {e}')
    return default


def _write_json(path: Path, data) -> bool:
    try:
        path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding='utf-8')
        return True
    except Exception as e:
        print(f'[_write_json] {path.name}: {e}')
        return False


# ─── KSIĄŻKA ADRESOWA ──────────────────────────────────────────────────────
def load_kontakty() -> list:
    """Lista kontaktów.

    Schemat kontaktu:
    {
      "id": "uuid",
      "email": "..@..",
      "imie": "Jan",
      "nazwisko": "Kowalski",
      "firma": "Kancelaria X",
      "telefon": "+48...",
      "kategoria": "klient" | "sad" | "prokuratura" | "kontrahent" | "inne",
      "notatki": "...",
      "tagi": ["VIP", "Sprawa Y"],
      "created": ISO8601,
      "updated": ISO8601
    }
    """
    return _read_json(KONTAKTY_FILE, [])


def save_kontakty(lista: list) -> bool:
    return _write_json(KONTAKTY_FILE, lista)


def add_kontakt(dane: dict) -> dict:
    lista = load_kontakty()
    email_ = (dane.get('email') or '').strip().lower()
    if not email_:
        return {'ok': False, 'error': 'Brak adresu email'}
    # Sprawdź duplikat
    for k in lista:
        if k.get('email', '').lower() == email_:
            return {'ok': False, 'error': 'Kontakt z tym adresem już istnieje', 'kontakt': k}
    now = datetime.now(timezone.utc).isoformat()
    kontakt = {
        'id': uuid.uuid4().hex[:12],
        'email': email_,
        'imie': dane.get('imie', '').strip(),
        'nazwisko': dane.get('nazwisko', '').strip(),
        'firma': dane.get('firma', '').strip(),
        'telefon': dane.get('telefon', '').strip(),
        'kategoria': dane.get('kategoria', 'inne'),
        'notatki': dane.get('notatki', ''),
        'tagi': dane.get('tagi') or [],
        'created': now,
        'updated': now,
    }
    lista.append(kontakt)
    save_kontakty(lista)
    return {'ok': True, 'kontakt': kontakt}


def update_kontakt(kid: str, patch: dict) -> dict:
    lista = load_kontakty()
    for k in lista:
        if k['id'] == kid:
            for field in ['imie', 'nazwisko', 'firma', 'telefon', 'kategoria', 'notatki', 'tagi', 'email']:
                if field in patch:
                    k[field] = patch[field]
            k['updated'] = datetime.now(timezone.utc).isoformat()
            save_kontakty(lista)
            return {'ok': True, 'kontakt': k}
    return {'ok': False, 'error': 'Nie znaleziono kontaktu'}


def delete_kontakt(kid: str) -> dict:
    lista = load_kontakty()
    przed = len(lista)
    lista = [k for k in lista if k['id'] != kid]
    if len(lista) == przed:
        return {'ok': False, 'error': 'Nie znaleziono kontaktu'}
    save_kontakty(lista)
    return {'ok': True}


def autocomplete_adresy(prefix: str, limit: int = 10) -> list:
    """Sugestie adresów: z książki adresowej + historii wysyłki."""
    prefix = (prefix or '').strip().lower()
    if not prefix:
        return []
    wyniki = []
    seen = set()
    # 1. Z książki adresowej
    for k in load_kontakty():
        em = k.get('email', '').lower()
        nazwa = f"{k.get('imie', '')} {k.get('nazwisko', '')}".strip()
        firma = k.get('firma', '')
        if (em.startswith(prefix) or nazwa.lower().startswith(prefix) or
                prefix in em or prefix in nazwa.lower() or prefix in firma.lower()):
            if em not in seen:
                seen.add(em)
                display = f'{nazwa} <{em}>' if nazwa else em
                if firma:
                    display = f'{display} — {firma}'
                wyniki.append({'email': em, 'display': display, 'source': 'kontakt'})
                if len(wyniki) >= limit:
                    return wyniki
    return wyniki


def import_kontakty_vcf(content: str) -> dict:
    """Bardzo prosty parser .vcf — tylko pola podstawowe."""
    blocks = re.split(r'BEGIN:VCARD', content, flags=re.IGNORECASE)
    dodane = 0
    pominiete = 0
    for blk in blocks:
        if not blk.strip():
            continue
        email_ = None
        imie = ''
        nazwisko = ''
        firma = ''
        telefon = ''
        for line in blk.splitlines():
            line = line.strip()
            if line.upper().startswith('EMAIL'):
                m = re.search(r':([^:;]+)', line)
                if m: email_ = m.group(1).strip()
            elif line.upper().startswith('N:'):
                parts = line[2:].split(';')
                if len(parts) > 1: imie = parts[1]
                if len(parts) > 0: nazwisko = parts[0]
            elif line.upper().startswith('FN:'):
                if not (imie or nazwisko):
                    full = line[3:].strip()
                    sp = full.split(' ', 1)
                    imie = sp[0]
                    nazwisko = sp[1] if len(sp) > 1 else ''
            elif line.upper().startswith('ORG:'):
                firma = line[4:].strip()
            elif line.upper().startswith('TEL'):
                m = re.search(r':([^:;]+)', line)
                if m: telefon = m.group(1).strip()
        if email_:
            r = add_kontakt({
                'email': email_, 'imie': imie, 'nazwisko': nazwisko,
                'firma': firma, 'telefon': telefon, 'kategoria': 'inne',
            })
            if r.get('ok'): dodane += 1
            else: pominiete += 1
    return {'ok': True, 'dodane': dodane, 'pominiete': pominiete}


def export_kontakty_vcf() -> str:
    """Eksport książki adresowej do formatu vCard 3.0."""
    out = []
    for k in load_kontakty():
        out.append('BEGIN:VCARD')
        out.append('VERSION:3.0')
        imie = k.get('imie', '')
        nazw = k.get('nazwisko', '')
        out.append(f'N:{nazw};{imie};;;')
        out.append(f'FN:{(imie + " " + nazw).strip() or k.get("email", "")}')
        if k.get('firma'):
            out.append(f'ORG:{k["firma"]}')
        if k.get('email'):
            out.append(f'EMAIL;TYPE=INTERNET:{k["email"]}')
        if k.get('telefon'):
            out.append(f'TEL:{k["telefon"]}')
        if k.get('notatki'):
            out.append(f'NOTE:{k["notatki"].replace(chr(10), "\\n")}')
        out.append('END:VCARD')
    return '\n'.join(out)


# ─── TAGI / ETYKIETY ──────────────────────────────────────────────────────
def load_tagi() -> dict:
    """Zwraca:
    {
      "definicje": [ {"id":..., "nazwa":"Pilne", "kolor":"#aa8748"}, ... ],
      "przypisania": { "<acct_id>:<folder>:<uid>": [tag_id, ...] }
    }
    """
    return _read_json(TAGI_FILE, {'definicje': [], 'przypisania': {}})


def save_tagi(data: dict) -> bool:
    return _write_json(TAGI_FILE, data)


def add_tag(nazwa: str, kolor: str = '#aa8748') -> dict:
    data = load_tagi()
    for t in data['definicje']:
        if t['nazwa'].lower() == nazwa.lower():
            return {'ok': False, 'error': 'Tag o tej nazwie już istnieje'}
    tag = {'id': uuid.uuid4().hex[:8], 'nazwa': nazwa, 'kolor': kolor}
    data['definicje'].append(tag)
    save_tagi(data)
    return {'ok': True, 'tag': tag}


def delete_tag(tag_id: str) -> dict:
    data = load_tagi()
    data['definicje'] = [t for t in data['definicje'] if t['id'] != tag_id]
    # Usuń przypisania
    for key in list(data['przypisania'].keys()):
        data['przypisania'][key] = [tid for tid in data['przypisania'][key] if tid != tag_id]
        if not data['przypisania'][key]:
            del data['przypisania'][key]
    save_tagi(data)
    return {'ok': True}


def assign_tag(acct_id: str, folder: str, uid: str, tag_id: str) -> dict:
    data = load_tagi()
    key = f'{acct_id}:{folder}:{uid}'
    if key not in data['przypisania']:
        data['przypisania'][key] = []
    if tag_id not in data['przypisania'][key]:
        data['przypisania'][key].append(tag_id)
    save_tagi(data)
    return {'ok': True}


def unassign_tag(acct_id: str, folder: str, uid: str, tag_id: str) -> dict:
    data = load_tagi()
    key = f'{acct_id}:{folder}:{uid}'
    if key in data['przypisania']:
        data['przypisania'][key] = [tid for tid in data['przypisania'][key] if tid != tag_id]
        if not data['przypisania'][key]:
            del data['przypisania'][key]
    save_tagi(data)
    return {'ok': True}


def get_tags_for(acct_id: str, folder: str, uid: str) -> list:
    data = load_tagi()
    key = f'{acct_id}:{folder}:{uid}'
    ids = data['przypisania'].get(key, [])
    return [t for t in data['definicje'] if t['id'] in ids]


# ─── PIN / PRZYPIĘCIE ─────────────────────────────────────────────────────
def load_pin() -> dict:
    return _read_json(PIN_FILE, {})


def toggle_pin(acct_id: str, folder: str, uid: str) -> dict:
    data = load_pin()
    key = f'{acct_id}:{folder}'
    if key not in data:
        data[key] = []
    if uid in data[key]:
        data[key].remove(uid)
        op = 'unpinned'
    else:
        data[key].append(uid)
        op = 'pinned'
    _write_json(PIN_FILE, data)
    return {'ok': True, 'op': op}


def is_pinned(acct_id: str, folder: str, uid: str) -> bool:
    data = load_pin()
    return uid in data.get(f'{acct_id}:{folder}', [])


# ─── SNOOZE / UŚPIENIE ────────────────────────────────────────────────────
def load_snooze() -> dict:
    return _read_json(SNOOZE_FILE, {})


def snooze_message(acct_id: str, folder: str, uid: str, until_iso: str) -> dict:
    """Uśpij wiadomość — schowaj z widoku do daty `until_iso`."""
    data = load_snooze()
    key = f'{acct_id}:{folder}'
    if key not in data:
        data[key] = {}
    data[key][uid] = until_iso
    _write_json(SNOOZE_FILE, data)
    return {'ok': True}


def unsnooze_message(acct_id: str, folder: str, uid: str) -> dict:
    data = load_snooze()
    key = f'{acct_id}:{folder}'
    if key in data and uid in data[key]:
        del data[key][uid]
        if not data[key]:
            del data[key]
        _write_json(SNOOZE_FILE, data)
    return {'ok': True}


def get_snoozed_for_folder(acct_id: str, folder: str) -> dict:
    """Zwraca dict { uid: until_iso } dla aktywnie uśpionych (jeszcze nie wybudzonych)."""
    data = load_snooze()
    key = f'{acct_id}:{folder}'
    if key not in data:
        return {}
    now = datetime.now(timezone.utc).isoformat()
    return {uid: ts for uid, ts in data[key].items() if ts > now}


def wakeup_snoozed():
    """Funkcja wywoływana cyklicznie — usuwa wpisy snooze które już minęły."""
    data = load_snooze()
    now = datetime.now(timezone.utc).isoformat()
    zmiany = False
    for key in list(data.keys()):
        for uid in list(data[key].keys()):
            if data[key][uid] <= now:
                del data[key][uid]
                zmiany = True
        if not data[key]:
            del data[key]
            zmiany = True
    if zmiany:
        _write_json(SNOOZE_FILE, data)


# ─── BLOKADA NADAWCY ──────────────────────────────────────────────────────
def load_blocklist() -> list:
    return _read_json(BLOCKLIST_FILE, [])


def block_sender(email_addr: str, powod: str = '') -> dict:
    lista = load_blocklist()
    email_addr = email_addr.strip().lower()
    if not email_addr:
        return {'ok': False, 'error': 'Pusty adres'}
    for b in lista:
        if b['email'] == email_addr:
            return {'ok': False, 'error': 'Już zablokowany'}
    lista.append({
        'email': email_addr,
        'powod': powod,
        'kiedy': datetime.now(timezone.utc).isoformat(),
    })
    _write_json(BLOCKLIST_FILE, lista)
    return {'ok': True}


def unblock_sender(email_addr: str) -> dict:
    lista = load_blocklist()
    email_addr = email_addr.strip().lower()
    przed = len(lista)
    lista = [b for b in lista if b['email'] != email_addr]
    if len(lista) == przed:
        return {'ok': False, 'error': 'Nie znaleziono'}
    _write_json(BLOCKLIST_FILE, lista)
    return {'ok': True}


def is_blocked(email_addr: str) -> bool:
    email_addr = (email_addr or '').strip().lower()
    return any(b['email'] == email_addr for b in load_blocklist())


# ─── MUTE WĄTKU ───────────────────────────────────────────────────────────
def load_mute() -> list:
    return _read_json(MUTE_FILE, [])


def mute_thread(thread_subject: str, acct_id: str) -> dict:
    """Wycisza wątek po znormalizowanym temacie."""
    lista = load_mute()
    norm = re.sub(r'^(Re|Fw|Fwd|Odp|PD)\s*:\s*', '', thread_subject, flags=re.IGNORECASE).strip().lower()
    if not norm:
        return {'ok': False, 'error': 'Pusty temat'}
    for m in lista:
        if m['temat'] == norm and m['acct_id'] == acct_id:
            return {'ok': False, 'error': 'Już wyciszony'}
    lista.append({
        'temat': norm,
        'acct_id': acct_id,
        'kiedy': datetime.now(timezone.utc).isoformat(),
    })
    _write_json(MUTE_FILE, lista)
    return {'ok': True}


def is_muted(thread_subject: str, acct_id: str) -> bool:
    norm = re.sub(r'^(Re|Fw|Fwd|Odp|PD)\s*:\s*', '', thread_subject or '', flags=re.IGNORECASE).strip().lower()
    return any(m['temat'] == norm and m['acct_id'] == acct_id for m in load_mute())


def unmute_thread(thread_subject: str, acct_id: str) -> dict:
    lista = load_mute()
    norm = re.sub(r'^(Re|Fw|Fwd|Odp|PD)\s*:\s*', '', thread_subject, flags=re.IGNORECASE).strip().lower()
    przed = len(lista)
    lista = [m for m in lista if not (m['temat'] == norm and m['acct_id'] == acct_id)]
    if len(lista) == przed:
        return {'ok': False, 'error': 'Nie znaleziono'}
    _write_json(MUTE_FILE, lista)
    return {'ok': True}


# ─── SNIPPETY / SZABLONY WSTAWIANE ────────────────────────────────────────
def load_snippets() -> list:
    """Snippety to krótkie szablony wstawiane do treści (np. powitania, formuły kończące).

    Schemat:
    {
      "id": "...", "skrot": "/pwit", "tytul": "Powitanie formalne",
      "tresc": "Szanowni Państwo,",
      "kategoria": "powitanie" | "zakonczenie" | "klauzula" | "inne"
    }
    """
    return _read_json(SNIPPETS_FILE, [])


def save_snippets(lista: list) -> bool:
    return _write_json(SNIPPETS_FILE, lista)


def add_snippet(dane: dict) -> dict:
    lista = load_snippets()
    skrot = dane.get('skrot', '').strip()
    if not skrot:
        return {'ok': False, 'error': 'Brak skrótu'}
    for s in lista:
        if s['skrot'].lower() == skrot.lower():
            return {'ok': False, 'error': 'Skrót już istnieje'}
    snip = {
        'id': uuid.uuid4().hex[:10],
        'skrot': skrot,
        'tytul': dane.get('tytul', skrot),
        'tresc': dane.get('tresc', ''),
        'kategoria': dane.get('kategoria', 'inne'),
        'created': datetime.now(timezone.utc).isoformat(),
    }
    lista.append(snip)
    save_snippets(lista)
    return {'ok': True, 'snippet': snip}


def update_snippet(sid: str, patch: dict) -> dict:
    lista = load_snippets()
    for s in lista:
        if s['id'] == sid:
            for f in ['skrot', 'tytul', 'tresc', 'kategoria']:
                if f in patch:
                    s[f] = patch[f]
            save_snippets(lista)
            return {'ok': True, 'snippet': s}
    return {'ok': False, 'error': 'Nie znaleziono'}


def delete_snippet(sid: str) -> dict:
    lista = load_snippets()
    przed = len(lista)
    lista = [s for s in lista if s['id'] != sid]
    if len(lista) == przed:
        return {'ok': False, 'error': 'Nie znaleziono'}
    save_snippets(lista)
    return {'ok': True}


# ─── WIELE STOPEK ─────────────────────────────────────────────────────────
def list_signatures(acct_id: str) -> list:
    """Zwraca listę stopek dla konta. Schemat pliku: <acct_id>__<nazwa>.html
    Stara stopka <acct_id>.html jest traktowana jako 'default'."""
    out = []
    default_path = SIG_DIR / f'{acct_id}.html'
    if default_path.exists():
        out.append({
            'id': 'default',
            'nazwa': 'Domyślna',
            'html': default_path.read_text(encoding='utf-8'),
        })
    for p in SIG_DIR.glob(f'{acct_id}__*.html'):
        nazwa = p.stem.replace(f'{acct_id}__', '')
        out.append({
            'id': nazwa,
            'nazwa': nazwa,
            'html': p.read_text(encoding='utf-8'),
        })
    return out


def save_signature(acct_id: str, sig_id: str, html: str) -> dict:
    if sig_id == 'default':
        path = SIG_DIR / f'{acct_id}.html'
    else:
        # sanitize
        clean = re.sub(r'[^a-zA-Z0-9_-]', '_', sig_id)[:40]
        path = SIG_DIR / f'{acct_id}__{clean}.html'
    path.write_text(html, encoding='utf-8')
    return {'ok': True, 'id': sig_id}


def delete_signature(acct_id: str, sig_id: str) -> dict:
    if sig_id == 'default':
        path = SIG_DIR / f'{acct_id}.html'
    else:
        clean = re.sub(r'[^a-zA-Z0-9_-]', '_', sig_id)[:40]
        path = SIG_DIR / f'{acct_id}__{clean}.html'
    if path.exists():
        path.unlink()
        return {'ok': True}
    return {'ok': False, 'error': 'Nie znaleziono'}


# ─── KOLEJKA WYSYŁKI ZAPLANOWANEJ + UNDO SEND ─────────────────────────────
def load_kolejka() -> list:
    """Wpis w kolejce:
    {
      "id": "...",
      "acct_id": "...",
      "wyslac_o": ISO8601,  # kiedy ma być wysłane
      "dane": { to, cc, bcc, temat, tresc_html, zalaczniki, priorytet, ... },
      "typ": "scheduled" | "undo",  # undo = krótkie opóźnienie (np. 10s)
      "status": "queued" | "sent" | "cancelled" | "error",
      "error": "..."
    }
    """
    return _read_json(KOLEJKA_FILE, [])


def save_kolejka(lista: list) -> bool:
    return _write_json(KOLEJKA_FILE, lista)


def schedule_send(acct_id: str, dane: dict, wyslac_o_iso: str, typ: str = 'scheduled') -> dict:
    lista = load_kolejka()
    entry = {
        'id': uuid.uuid4().hex[:12],
        'acct_id': acct_id,
        'wyslac_o': wyslac_o_iso,
        'dane': dane,
        'typ': typ,
        'status': 'queued',
        'created': datetime.now(timezone.utc).isoformat(),
    }
    lista.append(entry)
    save_kolejka(lista)
    return {'ok': True, 'entry': entry}


def cancel_scheduled(entry_id: str) -> dict:
    lista = load_kolejka()
    for e in lista:
        if e['id'] == entry_id:
            if e['status'] != 'queued':
                return {'ok': False, 'error': f'Status: {e["status"]} — nie można anulować'}
            e['status'] = 'cancelled'
            e['cancelled_at'] = datetime.now(timezone.utc).isoformat()
            save_kolejka(lista)
            return {'ok': True}
    return {'ok': False, 'error': 'Nie znaleziono'}


def _dane_to_send_kwargs(dane: dict) -> dict:
    """Mapuje polski/płaski słownik z UI na kwargs send_message()."""
    def _att_map(att_list):
        """Mapuje {nazwa, mime, tresc_b64} -> {filename, content_type, bytes}."""
        if not att_list:
            return []
        out = []
        for a in att_list:
            if 'filename' in a:
                out.append(a)
                continue
            out.append({
                'filename': a.get('nazwa') or a.get('filename', 'attachment'),
                'content_type': a.get('mime') or a.get('content_type', 'application/octet-stream'),
                'bytes': a.get('tresc_b64') or a.get('bytes'),
            })
        return out

    return {
        'to': dane.get('to') or dane.get('do') or [],
        'subject': dane.get('subject') or dane.get('temat') or '',
        'body_html': dane.get('body_html') or dane.get('tresc_html') or dane.get('tresc') or '',
        'body_text': dane.get('body_text') or dane.get('tresc_txt') or '',
        'cc': dane.get('cc') or [],
        'bcc': dane.get('bcc') or [],
        'reply_to': dane.get('reply_to') or '',
        'in_reply_to': dane.get('in_reply_to') or '',
        'references': dane.get('references') or '',
        'attachments': _att_map(dane.get('attachments') or dane.get('zalaczniki') or []),
        'append_signature': dane.get('append_signature', True),
        'priority': str(dane.get('priority') or dane.get('priorytet') or '3'),
        'signature_html_override': dane.get('stopka_html') or dane.get('signature_html_override'),
        'extra_headers': dane.get('extra_headers') or {},
    }


def process_kolejka_once():
    """Sprawdza kolejkę i wysyła wpisy których czas już minął."""
    lista = load_kolejka()
    now_iso = datetime.now(timezone.utc).isoformat()
    zmiany = False
    for e in lista:
        if e['status'] != 'queued':
            continue
        if e['wyslac_o'] <= now_iso:
            try:
                kw = _dane_to_send_kwargs(e['dane'])
                r = send_message(e['acct_id'], **kw)
                if r.get('ok'):
                    e['status'] = 'sent'
                    e['sent_at'] = datetime.now(timezone.utc).isoformat()
                else:
                    e['status'] = 'error'
                    e['error'] = r.get('error', 'Nieznany błąd')
            except Exception as ex:
                e['status'] = 'error'
                e['error'] = str(ex)
            zmiany = True
    if zmiany:
        save_kolejka(lista)


def _kolejka_scanner_thread():
    """Wątek tła — co 5 sekund sprawdza kolejkę i snooze."""
    while True:
        try:
            process_kolejka_once()
            wakeup_snoozed()
        except Exception as e:
            try:
                with open(SCAN_LOG_FILE, 'a', encoding='utf-8') as f:
                    f.write(f'{datetime.now().isoformat()} ERR {e}\n')
            except Exception:
                pass
        _time.sleep(5)


_scanner_started = False
def start_background_scanner():
    """Uruchamia wątek skanera (idempotentne — można wywołać wielokrotnie)."""
    global _scanner_started
    if _scanner_started:
        return
    t = threading.Thread(target=_kolejka_scanner_thread, daemon=True, name='poczta-scanner')
    t.start()
    _scanner_started = True


# ─── WIRTUALNE FOLDERY ────────────────────────────────────────────────────
def load_virtual_folders() -> list:
    """Wirtualne foldery = zapisane filtry. Schemat:
    {
      "id": "...",
      "nazwa": "Nieprzeczytane VIP",
      "ikona": "★",
      "filtry": {
        "nieprzeczytane": true,
        "tagi": ["VIP"],
        "od": "klient@...",
        "temat_zawiera": "umowa",
        "ma_zalacznik": true,
        "konto": "...",  # opcjonalnie filtr po koncie
        "okres_dni": 30
      }
    }
    """
    return _read_json(VIRTUAL_FILE, [])


def save_virtual_folders(lista: list) -> bool:
    return _write_json(VIRTUAL_FILE, lista)


def add_virtual_folder(dane: dict) -> dict:
    lista = load_virtual_folders()
    v = {
        'id': uuid.uuid4().hex[:10],
        'nazwa': dane.get('nazwa', 'Nowy filtr'),
        'ikona': dane.get('ikona', '★'),
        'filtry': dane.get('filtry', {}),
        'created': datetime.now(timezone.utc).isoformat(),
    }
    lista.append(v)
    save_virtual_folders(lista)
    return {'ok': True, 'virtual': v}


def delete_virtual_folder(vid: str) -> dict:
    lista = load_virtual_folders()
    lista = [v for v in lista if v['id'] != vid]
    save_virtual_folders(lista)
    return {'ok': True}


# ─── POWIĄZANIE EMAIL ↔ SPRAWA ────────────────────────────────────────────
def load_link_sprawy() -> dict:
    """Powiązania wiadomości ze sprawami.
    {
      "<acct_id>:<folder>:<uid>": {
        "sprawa_id": "kk-1234",
        "kiedy": ISO8601,
        "manual": true
      }
    }
    """
    return _read_json(LINK_SPRAWY_FILE, {})


def link_email_to_sprawa(acct_id: str, folder: str, uid: str, sprawa_id: str, manual: bool = True) -> dict:
    data = load_link_sprawy()
    key = f'{acct_id}:{folder}:{uid}'
    data[key] = {
        'sprawa_id': sprawa_id,
        'kiedy': datetime.now(timezone.utc).isoformat(),
        'manual': manual,
    }
    _write_json(LINK_SPRAWY_FILE, data)
    return {'ok': True}


def unlink_email(acct_id: str, folder: str, uid: str) -> dict:
    data = load_link_sprawy()
    key = f'{acct_id}:{folder}:{uid}'
    if key in data:
        del data[key]
        _write_json(LINK_SPRAWY_FILE, data)
    return {'ok': True}


def get_email_link(acct_id: str, folder: str, uid: str) -> Optional[dict]:
    data = load_link_sprawy()
    return data.get(f'{acct_id}:{folder}:{uid}')


def emails_for_sprawa(sprawa_id: str) -> list:
    """Lista email-key powiązanych ze sprawą."""
    data = load_link_sprawy()
    out = []
    for key, link in data.items():
        if link.get('sprawa_id') == sprawa_id:
            try:
                acct_id, folder, uid = key.split(':', 2)
                out.append({
                    'acct_id': acct_id, 'folder': folder, 'uid': uid,
                    'kiedy': link.get('kiedy'),
                    'manual': link.get('manual', False),
                })
            except Exception:
                continue
    return out


# ─── AI AUTO-LINK (heurystyka po sygnaturze sprawy) ───────────────────────
def auto_detect_sprawa(temat: str, tresc: str, sprawy: list) -> Optional[str]:
    """Spróbuj wykryć ID sprawy w temacie/treści (np. 'sygn. K 123/24' lub
    nazwa kontrahenta zgodna z polem strona w sprawie).
    `sprawy` to lista dict z vault.cases (musi zawierać id, sygnatura, nazwa, strony).
    Zwraca sprawa_id lub None.
    """
    if not sprawy:
        return None
    text = ((temat or '') + ' ' + (tresc or '')).lower()
    # 1. Po sygnaturze sprawy — szukamy sygnatury KAŻDEJ sprawy w treści.
    #    Normalizacja agresywna (spacje/kropki/myślniki/podkreślenia → nic),
    #    bo maile piszą „II K 1329/25", „II K 1329_25", „IIK1329/25" itd.
    #    (Poprzedni regex gubił człon rzymski: „II K 1329/25" → match tylko „K 1329/25"
    #    → porównanie z pełną sygnaturą zawsze False — stąd puste powiązania.)
    def _norm_sig(x):
        return re.sub(r'[\s._\-]+', '', (x or '').lower()).replace('\\', '/')
    norm_text = _norm_sig(text)
    norm_text_noslash = norm_text.replace('/', '')
    best = None
    best_len = 0
    for s in sprawy:
        syg = _norm_sig(s.get('sygnatura', ''))
        if len(syg) < 4:
            continue
        if syg in norm_text or syg.replace('/', '') in norm_text_noslash:
            # Preferuj najdłuższe (najbardziej specyficzne) dopasowanie
            if len(syg) > best_len:
                best, best_len = s.get('id'), len(syg)
    if best:
        return best
    # 2. Po nazwie sprawy lub stronie
    for s in sprawy:
        nazwa = (s.get('nazwa') or '').lower()
        if nazwa and len(nazwa) > 4 and nazwa in text:
            return s.get('id')
        strony = s.get('strony') or []
        for st in strony:
            n = (st.get('nazwa') or '').lower()
            if n and len(n) > 4 and n in text:
                return s.get('id')
    return None


def _peek_text_snippet(imap: imaplib.IMAP4, uid: str, max_chars: int = 500) -> str:
    """audyt v2 #11: pobiera ~max_chars znaków treści wiadomości przez
    BODY.PEEK[TEXT] (PEEK = NIE ustawia \\Seen, więc skan nie oznacza poczty jako
    przeczytanej). Folder musi być już wybrany (select) na podanej sesji IMAP.
    Zwraca surowy fragment tekstu (best-effort) lub '' przy błędzie.
    """
    try:
        # BODY.PEEK[TEXT]<0.N> — częściowy fetch treści bez efektu ubocznego \Seen.
        status, data = imap.uid('fetch', uid, f'(BODY.PEEK[TEXT]<0.{max_chars * 4}>)')
        if status != 'OK' or not data:
            return ''
        for part in data:
            if isinstance(part, tuple) and len(part) > 1 and part[1]:
                raw = part[1]
                if isinstance(raw, bytes):
                    txt = raw.decode('utf-8', errors='replace')
                else:
                    txt = str(raw)
                # Zgrubne odtagowanie HTML, by sygnatura w treści była porównywalna.
                txt = re.sub(r'<[^>]+>', ' ', txt)
                return txt[:max_chars]
    except Exception:
        return ''
    return ''


def auto_link_scan(sprawy: list, limit_per_folder: int = 150) -> dict:
    """Indeksacja powiązań sprawa↔e-mail: skanuje skrzynki wszystkich kont
    (INBOX/Wysłane/Archiwum/foldery własne) i auto-linkuje wiadomości do spraw
    po sygnaturze/nazwie (auto_detect_sprawa). Istniejących powiązań NIE nadpisuje
    (w szczególności ręcznych). Zwraca statystyki skanu.

    audyt v2 #11: gdy sygnatura nie pada w temacie, dla każdej jeszcze
    niepowiązanej wiadomości dociągamy fragment treści (BODY.PEEK[TEXT]) i
    ponawiamy detekcję — korespondencja sądowa z sygnaturą w treści jest teraz
    auto-powiązywalna (wcześniej 'snippet' był zawsze pusty).
    """
    data = load_link_sprawy()
    added = 0
    checked = 0
    errors = []
    for acct in load_konta():
        acct_id = acct.get('id')
        if not acct_id:
            continue
        try:
            folders = list_folders(acct_id)
        except Exception as e:
            errors.append(f'{acct_id}: foldery — {e}')
            continue
        for f in folders:
            name = f.get('name') if isinstance(f, dict) else str(f)
            kind = (f.get('kind') if isinstance(f, dict) else '') or 'custom'
            # Pomijamy kosz/spam/robocze — tam nie ma korespondencji procesowej
            if kind in ('trash', 'spam', 'drafts'):
                continue
            try:
                res = fetch_folder(acct_id, name, limit=limit_per_folder)
            except Exception as e:
                errors.append(f'{acct_id}/{name}: {e}')
                continue
            # audyt v2 #11: leniwa sesja IMAP do dociągania treści (BODY.PEEK[TEXT]).
            # Otwierana dopiero gdy detekcja po temacie zawiedzie — oszczędza round-tripy
            # i nie loguje się niepotrzebnie, gdy wszystko trafia po temacie.
            body_imap = None
            try:
                acct_cfg = _get_konto(acct_id)
                for m in res.get('messages', []):
                    uid = str(m.get('uid') or '')
                    if not uid:
                        continue
                    checked += 1
                    key = f'{acct_id}:{name}:{uid}'
                    if key in data:
                        continue
                    # 1) Próba po temacie (tanio, bez IMAP).
                    sid = auto_detect_sprawa(m.get('subject', ''), '', sprawy)
                    # 2) Brak trafienia → dociągnij realną treść i ponów detekcję.
                    if not sid and acct_cfg:
                        try:
                            if body_imap is None:
                                body_imap = _imap_connect(acct_cfg)
                                body_imap.select(_imap_arg(name), readonly=True)
                            snippet = _peek_text_snippet(body_imap, uid)
                            if snippet:
                                sid = auto_detect_sprawa(m.get('subject', ''), snippet, sprawy)
                        except Exception as e:
                            errors.append(f'{acct_id}/{name}/{uid}: treść — {e}')
                    if sid:
                        data[key] = {
                            'sprawa_id': sid,
                            'kiedy': datetime.now(timezone.utc).isoformat(),
                            'manual': False,
                        }
                        added += 1
            finally:
                if body_imap is not None:
                    try: body_imap.logout()
                    except Exception: pass
    if added:
        _write_json(LINK_SPRAWY_FILE, data)
    return {'ok': True, 'sprawdzono': checked, 'powiazano': added,
            'razem_powiazan': len(data), 'bledy': errors}


# ─── GENEROWANIE .ICS (zaproszenie kalendarzowe) ──────────────────────────
def generate_ics(dane: dict) -> str:
    """Generuje plik .ics — zaproszenie kalendarzowe.
    dane = {
      "tytul": "Spotkanie",
      "opis": "...",
      "lokalizacja": "...",
      "start": ISO8601 (UTC),
      "end": ISO8601 (UTC),
      "organizator": "email@...",
      "uczestnicy": ["a@b", "c@d"]
    }
    """
    def _fmt(ts):
        # ISO -> 20260527T120000Z
        try:
            d = datetime.fromisoformat(ts.replace('Z', '+00:00'))
            d = d.astimezone(timezone.utc)
            return d.strftime('%Y%m%dT%H%M%SZ')
        except Exception:
            return datetime.utcnow().strftime('%Y%m%dT%H%M%SZ')

    def _esc(s):
        return (s or '').replace('\\', '\\\\').replace(',', '\\,').replace(';', '\\;').replace('\n', '\\n')

    uid_str = uuid.uuid4().hex + '@danaco-hub'
    now = datetime.utcnow().strftime('%Y%m%dT%H%M%SZ')
    lines = [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'PRODID:-//Danaco HUB//Poczta//PL',
        'CALSCALE:GREGORIAN',
        'METHOD:REQUEST',
        'BEGIN:VEVENT',
        f'UID:{uid_str}',
        f'DTSTAMP:{now}',
        f'DTSTART:{_fmt(dane.get("start", ""))}',
        f'DTEND:{_fmt(dane.get("end", ""))}',
        f'SUMMARY:{_esc(dane.get("tytul", "Spotkanie"))}',
        f'DESCRIPTION:{_esc(dane.get("opis", ""))}',
        f'LOCATION:{_esc(dane.get("lokalizacja", ""))}',
    ]
    if dane.get('organizator'):
        lines.append(f'ORGANIZER;CN={_esc(dane["organizator"])}:mailto:{dane["organizator"]}')
    for u in dane.get('uczestnicy', []) or []:
        lines.append(f'ATTENDEE;ROLE=REQ-PARTICIPANT;RSVP=TRUE:mailto:{u}')
    lines.append('STATUS:CONFIRMED')
    lines.append('SEQUENCE:0')
    lines.append('END:VEVENT')
    lines.append('END:VCALENDAR')
    return '\r\n'.join(lines)


# ─── WYSYŁKA Z ROZSZERZONYMI OPCJAMI (read receipts, ICS, schedule) ───────
def send_message_advanced(acct_id: str, dane: dict) -> dict:
    """Wrapper na send_message z dodatkowymi opcjami:
    - read_receipt: bool → dodaje nagłówek Disposition-Notification-To
    - ics: dict → dołącza zaproszenie kalendarzowe jako załącznik
    - schedule_for: ISO8601 → kolejkuje zamiast wysłać teraz
    - undo_seconds: int → kolejkuje z opóźnieniem
    - signature_id: str → wybiera konkretną stopkę (default jeśli brak)
    """
    schedule_for = dane.pop('schedule_for', None)
    undo_seconds = dane.pop('undo_seconds', None)
    read_receipt = dane.pop('read_receipt', False)
    ics_data = dane.pop('ics', None)
    signature_id = dane.pop('signature_id', None)

    # Read receipt
    if read_receipt:
        konta = load_konta()
        kn = next((k for k in konta if k['id'] == acct_id), None)
        if kn:
            extra = dane.get('extra_headers', {}) or {}
            extra['Disposition-Notification-To'] = kn['email']
            extra['Return-Receipt-To'] = kn['email']
            dane['extra_headers'] = extra

    # ICS attachment
    if ics_data:
        ics_text = generate_ics(ics_data)
        zal = dane.get('zalaczniki', []) or []
        zal.append({
            'nazwa': 'invite.ics',
            'mime': 'text/calendar; method=REQUEST',
            'tresc_b64': base64.b64encode(ics_text.encode('utf-8')).decode('ascii'),
        })
        dane['zalaczniki'] = zal

    # Stopka (multiple signatures)
    if signature_id and signature_id != 'default':
        sigs = list_signatures(acct_id)
        sig = next((s for s in sigs if s['id'] == signature_id), None)
        if sig:
            dane['stopka_html'] = sig['html']

    # Schedule
    if schedule_for:
        return schedule_send(acct_id, dane, schedule_for, 'scheduled')
    if undo_seconds and undo_seconds > 0:
        from datetime import timedelta
        until = (datetime.now(timezone.utc) + timedelta(seconds=int(undo_seconds))).isoformat()
        return schedule_send(acct_id, dane, until, 'undo')

    # Wyślij od razu
    kw = _dane_to_send_kwargs(dane)
    return send_message(acct_id, **kw)


# ═══════════════════════════════════════════════════════════════
#  DIAGNOSTYKA KONTA — pełen raport co działa a co nie.
#  Używaj gdy „nie wiem dlaczego mail nie idzie / Sent pusty".
# ═══════════════════════════════════════════════════════════════
def diagnose_account(acct_id: str) -> dict:
    """Pełna diagnoza konta — IMAP login + lista folderów + próbny APPEND
    do każdego sent-folder + SMTP login. Zwraca strukturalny raport.
    """
    report = {
        'acct_id': acct_id,
        'kiedy': datetime.now(timezone.utc).isoformat(),
        'kroki': [],
        'ostrzezenia': [],
    }
    def add(krok: str, ok: bool, detail: str = '', dane: dict = None):
        report['kroki'].append({
            'krok': krok, 'ok': ok, 'detail': detail, 'dane': dane or {},
        })

    acct = _get_konto(acct_id)
    if not acct:
        add('Konto', False, f'Konto {acct_id} nie znalezione w bazie')
        return report
    add('Konto', True, f'{acct.get("email")}', {
        'email': acct.get('email'),
        'imap_host': acct.get('imap_host'),
        'imap_port': acct.get('imap_port'),
        'imap_ssl': acct.get('imap_ssl'),
        'smtp_host': acct.get('smtp_host'),
        'smtp_port': acct.get('smtp_port'),
        'smtp_starttls': acct.get('smtp_starttls'),
        'smtp_ssl': acct.get('smtp_ssl'),
    })

    # ── KROK 1: IMAP login ──
    try:
        imap = _imap_connect(acct)
        add('IMAP login', True, f'Połączono z {acct.get("imap_host")}:{acct.get("imap_port")}')
    except Exception as e:
        add('IMAP login', False, str(e))
        return report

    # ── KROK 2: Lista folderów ──
    folders = []
    try:
        folders = list_folders(acct_id)  # to robi swoje połączenie, ale OK
        folder_summary = [{
            'name': f['name'], 'display': f.get('display_name'),
            'kind': f.get('kind'), 'total': f.get('total'),
        } for f in folders]
        add('Lista folderów', True, f'{len(folders)} folderów', {'folders': folder_summary})
    except Exception as e:
        add('Lista folderów', False, str(e))

    # ── KROK 3: Foldery typu 'sent' (czyli „Wysłane") ──
    sent_folders = [f for f in folders if f.get('kind') == 'sent']
    if not sent_folders:
        add('Folder Wysłane', False,
            'Brak folderów oznaczonych jako „sent" na koncie. '
            'Należy go utworzyć (np. Wysłane lub INBOX.Sent) albo aplikacja '
            'utworzy automatycznie przy pierwszej wysyłce.', {'sent_count': 0})
        report['ostrzezenia'].append(
            'KRYTYCZNE: na koncie nie ma żadnego folderu typu Sent. '
            'Bez niego kopia wysłanej wiadomości nie ma gdzie wylądować.'
        )
    else:
        add('Folder Wysłane', True,
            f'Znaleziono {len(sent_folders)} folderów typu sent',
            {'sent_folders': [{'name': f['name'], 'display': f.get('display_name')} for f in sent_folders]})

    # ── KROK 4: Próbny IMAP APPEND do każdego sent-folder ──
    try:
        imap2 = _imap_connect(acct)
        test_msg = MIMEText(
            f'Wiadomość testowa DanacoHub diagnostyki — {datetime.now().isoformat()}. '
            'Tę wiadomość możesz bezpiecznie usunąć.',
            'plain', 'utf-8'
        )
        test_msg['From'] = acct.get('email', '')
        test_msg['To'] = acct.get('email', '')
        test_msg['Subject'] = f'[DIAG] Test APPEND {datetime.now().strftime("%Y-%m-%d %H:%M:%S")}'
        test_msg['Date'] = email.utils.formatdate(localtime=True)

        append_results = []
        candidates_to_test = [f['name'] for f in sent_folders] or \
            ['Sent', 'INBOX.Sent', 'Wysłane', 'INBOX.Wysłane', 'Sent Items']
        for cand in candidates_to_test:
            try:
                status, resp = imap2.append(_imap_arg(cand), '(\\Seen)',
                                            imaplib.Time2Internaldate(_time.time()),
                                            test_msg.as_bytes())
                resp_text = resp[0].decode('utf-8', errors='replace') if (resp and isinstance(resp[0], bytes)) else str(resp)
                append_results.append({
                    'folder_raw': cand,
                    'folder_encoded': _imap_arg(cand),
                    'status': str(status),
                    'response': resp_text[:200],
                    'ok': status == 'OK',
                })
            except Exception as ee:
                append_results.append({
                    'folder_raw': cand,
                    'folder_encoded': _imap_arg(cand),
                    'status': 'EXC',
                    'response': str(ee)[:200],
                    'ok': False,
                })
        try: imap2.logout()
        except Exception: pass

        any_ok = any(r['ok'] for r in append_results)
        add('Próbny APPEND', any_ok,
            'Udało się dla co najmniej jednego folderu' if any_ok
            else 'IMAP APPEND zawiódł dla wszystkich folderów — sprawdź uprawnienia konta',
            {'wyniki': append_results})
    except Exception as e:
        add('Próbny APPEND', False, f'Błąd globalny: {e}')

    # ── KROK 5: SMTP login ──
    try:
        smtp = _smtp_connect(acct)
        add('SMTP login', True, f'Połączono i zalogowano na {acct.get("smtp_host")}:{acct.get("smtp_port")}')
        try: smtp.quit()
        except Exception: pass
    except Exception as e:
        add('SMTP login', False, str(e))
        report['ostrzezenia'].append(
            f'KRYTYCZNE: SMTP login nie działa — wiadomości NIE SĄ WYSYŁANE. Sprawdź hasło, port (OVH: 587 STARTTLS), użytkownika.'
        )

    # ── KROK 6: Czytanie logu wysyłki (jeśli istnieje) ──
    log_path = BASE / '_poczta_send.log'
    if log_path.exists():
        try:
            content = log_path.read_text(encoding='utf-8', errors='replace')
            lines = content.strip().split('\n')
            last_lines = lines[-30:]  # ostatnie 30 wpisów
            add('Log wysyłki', True, f'{len(lines)} wpisów w _poczta_send.log',
                {'ostatnie_30': last_lines, 'sciezka': str(log_path)})
        except Exception as e:
            add('Log wysyłki', False, str(e))
    else:
        add('Log wysyłki', True, 'Brak pliku _poczta_send.log (jeszcze nie było wysyłek)')

    return report


# ═══════════════════════════════════════════════════════════════
#  LIKWIDACJA DUPLIKATÓW FOLDERÓW
#  OVH MX Plan często ma INBOX.Sent + Wysłane (oba kind='sent'),
#  INBOX.Drafts + Robocze itp. Ta sekcja pomaga to uporządkować.
# ═══════════════════════════════════════════════════════════════
def find_duplicate_folders(acct_id: str) -> dict:
    """Znajduje grupy folderów o tym samym 'kind' (czyli wszystkie sent,
    wszystkie drafts itp.). Grupa z >1 folderem = duplikaty do scalenia."""
    folders = list_folders(acct_id)
    by_kind = {}
    for f in folders:
        k = f.get('kind')
        if not k or k == 'custom' or k == 'inbox':
            continue
        by_kind.setdefault(k, []).append({
            'name': f['name'],
            'display': f.get('display_name', f['name']),
            'total': f.get('total', 0),
            'unread': f.get('unread', 0),
        })
    duplicates = {k: v for k, v in by_kind.items() if len(v) > 1}
    return {
        'duplicates': duplicates,
        'all_kinds_count': {k: len(v) for k, v in by_kind.items()},
    }


def merge_folders(acct_id: str, src_folder: str, dst_folder: str,
                  delete_src: bool = True) -> dict:
    """Przenosi WSZYSTKIE wiadomości z src do dst, potem (jeśli delete_src) kasuje src.

    Bezpieczne: jeśli przeniesienie się nie powiedzie, src NIE jest usuwany —
    masz drugą szansę. Używa IMAP UID MOVE (RFC 6851) jeśli serwer wspiera,
    w przeciwnym wypadku fallback COPY + STORE \\Deleted + EXPUNGE.

    Zwraca: {'ok': bool, 'moved': N, 'failed': N, 'deleted': bool, 'errors': [...]}
    """
    acct = _get_konto(acct_id)
    if not acct:
        return {'ok': False, 'error': 'Konto nie znalezione'}
    if src_folder == dst_folder:
        return {'ok': False, 'error': 'Folder źródłowy i docelowy są takie same'}

    moved = 0
    failed = 0
    errors = []
    try:
        imap = _imap_connect(acct)
        status, _ = imap.select(_imap_arg(src_folder), readonly=False)
        if status != 'OK':
            try: imap.logout()
            except Exception: pass
            return {'ok': False, 'error': f'Nie można otworzyć folderu źródłowego {src_folder}: {status}'}

        status, data = imap.uid('search', None, 'ALL')
        if status != 'OK':
            try: imap.logout()
            except Exception: pass
            return {'ok': False, 'error': 'IMAP SEARCH nie powiódł się'}
        uids = data[0].split() if data and data[0] else []

        if not uids:
            # Pusty folder — po prostu usuń
            try: imap.close()
            except Exception: pass
            deleted = False
            if delete_src:
                d = delete_folder(acct_id, src_folder)
                deleted = d.get('ok', False)
                if not deleted:
                    errors.append(f'delete_folder: {d.get("error")}')
            try: imap.logout()
            except Exception: pass
            return {
                'ok': True, 'moved': 0, 'failed': 0,
                'deleted': deleted, 'src_was_empty': True,
                'src_folder': src_folder, 'dst_folder': dst_folder,
                'errors': errors,
            }

        # Próba IMAP UID MOVE (atomowe, szybkie)
        uid_str = b','.join(uids).decode('ascii')
        try:
            status, resp = imap.uid('move', uid_str, _imap_arg(dst_folder))
            if status == 'OK':
                moved = len(uids)
            else:
                raise Exception(f'UID MOVE returned {status}: {resp}')
        except Exception as move_err:
            # Fallback: COPY + DELETE
            errors.append(f'UID MOVE niedostępne ({move_err}), używam COPY+DELETE')
            try:
                status, resp = imap.uid('copy', uid_str, _imap_arg(dst_folder))
                if status == 'OK':
                    imap.uid('store', uid_str, '+FLAGS', '(\\Deleted)')
                    imap.expunge()
                    moved = len(uids)
                else:
                    failed = len(uids)
                    errors.append(f'COPY failed: {resp}')
            except Exception as copy_err:
                failed = len(uids)
                errors.append(f'COPY exception: {copy_err}')

        try: imap.close()
        except Exception: pass

        deleted = False
        if delete_src and moved == len(uids) and failed == 0:
            d = delete_folder(acct_id, src_folder)
            deleted = d.get('ok', False)
            if not deleted:
                errors.append(f'delete_folder po scaleniu: {d.get("error")}')

        try: imap.logout()
        except Exception: pass

        return {
            'ok': failed == 0,
            'moved': moved,
            'failed': failed,
            'deleted': deleted,
            'src_folder': src_folder,
            'dst_folder': dst_folder,
            'errors': errors,
        }

    except Exception as e:
        return {'ok': False, 'error': str(e), 'moved': moved, 'failed': failed, 'errors': errors}


# ═══════════════════════════════════════════════════════════════
#  MULTI-ACCOUNT — zunifikowana skrzynka (wszystkie konta razem)
# ═══════════════════════════════════════════════════════════════
def fetch_unified(limit_per_acct: int = 30) -> dict:
    """Zbiera INBOX ze WSZYSTKICH kont, scala i sortuje po dacie (najnowsze).
    Każda wiadomość wzbogacona o acct_id + acct_email (skąd pochodzi).
    """
    konta = load_konta()
    all_msgs = []
    errors = []
    for k in konta:
        aid = k.get('id')
        try:
            # Znajdź folder INBOX dla konta (zwykle 'INBOX')
            inbox = 'INBOX'
            r = fetch_folder(aid, inbox, limit=limit_per_acct, offset=0)
            for m in r.get('messages', []):
                m['acct_id'] = aid
                m['acct_email'] = k.get('email', '')
                m['acct_nazwa'] = k.get('nazwa', '') or k.get('email', '')
                m['folder'] = inbox
                all_msgs.append(m)
        except Exception as e:
            errors.append({'acct': aid, 'error': str(e)})
    # Sortuj po dacie malejąco
    def _key(m):
        return m.get('date') or ''
    all_msgs.sort(key=_key, reverse=True)
    return {
        'messages': all_msgs,
        'total': len(all_msgs),
        'accounts': len(konta),
        'errors': errors,
    }
