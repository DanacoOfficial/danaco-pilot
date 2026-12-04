#!/usr/bin/env python3
# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""
DANACO Hub — Moduł bezpieczeństwa i zarządzania kopiami zapasowymi.

Funkcje:
1. Lista i restore backupów vault.json (z auto-rotacją)
2. Import/eksport vault.json
3. Eksport pełnego archiwum ZIP (vault + sprawy + LEX + szablony)
4. Statystyki bazy (counters + disk usage)
5. Czyszczenie folderów technicznych (cache, temp)
6. Windows Hello / PIN — biometryczna autentykacja (face IR / fingerprint)
7. Kosz: soft-delete z 30-dniowym retention
"""
from __future__ import annotations
import io
import json
import os
import shutil
import subprocess
import sys
import tempfile
import zipfile
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Optional


# ═══════════════════════════════════════════════════════════════════════
#  BACKUP MANAGEMENT — lista, restore, rotacja
# ═══════════════════════════════════════════════════════════════════════

def list_backups(backup_dir: Path) -> list:
    """Zwraca listę backupów vault.json z metadanymi.
    Sortowane od najnowszych.
    """
    if not backup_dir.exists():
        return []
    result = []
    for fp in backup_dir.glob('vault_*.json'):
        try:
            stat = fp.stat()
            # Spróbuj wyciągnąć liczbę spraw z meta (bez pełnego parsowania)
            cases_count = None
            try:
                with open(fp, 'r', encoding='utf-8') as f:
                    head = f.read(2048)
                    # Heurystyka — szukaj "cases": [
                    if '"cases"' in head:
                        # Pełen parse tylko gdy plik rozsądnie mały (<5 MB)
                        if stat.st_size < 5_000_000:
                            f.seek(0)
                            data = json.load(f)
                            cases_count = len(data.get('cases', []))
            except Exception:
                pass
            result.append({
                'plik': fp.name,
                'rozmiar_kb': round(stat.st_size / 1024, 1),
                'mtime_iso': datetime.fromtimestamp(stat.st_mtime).isoformat(),
                'liczba_spraw': cases_count,
            })
        except Exception as e:
            print(f'[backup_list] {fp.name}: {e}')
    # Sortuj od najnowszych
    result.sort(key=lambda x: x['mtime_iso'], reverse=True)
    return result


def restore_backup(backup_dir: Path, vault_path: Path, backup_filename: str) -> dict:
    """Przywraca vault.json ze wskazanego backupu.
    Najpierw tworzy „safety snapshot" obecnego vault (do cofnięcia restore).
    """
    if not backup_filename.startswith('vault_') or not backup_filename.endswith('.json'):
        raise ValueError('Niepoprawna nazwa backupu')
    if '..' in backup_filename or '/' in backup_filename or '\\' in backup_filename:
        raise ValueError('Niedozwolone znaki w nazwie')
    src = backup_dir / backup_filename
    if not src.exists():
        raise FileNotFoundError(f'Backup nie znaleziony: {backup_filename}')

    # 1. Safety snapshot: zapisz OBECNY vault.json zanim go nadpiszemy
    safety_name = f'vault_PRE_RESTORE_{datetime.now().strftime("%Y%m%d_%H%M%S")}.json'
    safety_path = backup_dir / safety_name
    if vault_path.exists():
        shutil.copy2(vault_path, safety_path)

    # 2. Walidacja JSON pliku backupu
    try:
        data = json.loads(src.read_text(encoding='utf-8'))
        if not isinstance(data, dict) or 'cases' not in data:
            raise ValueError('Plik backupu nie zawiera klucza "cases"')
    except Exception as e:
        raise ValueError(f'Backup uszkodzony lub niepoprawny JSON: {e}')

    # 3. Atomowa zamiana
    tmp = vault_path.with_suffix('.tmp')
    tmp.write_text(src.read_text(encoding='utf-8'), encoding='utf-8')
    tmp.replace(vault_path)

    return {
        'restored_from': backup_filename,
        'safety_snapshot': safety_name,
        'liczba_spraw_przywroconych': len(data.get('cases', [])),
        'rozmiar_kb': round(src.stat().st_size / 1024, 1),
    }


def rotate_backups(backup_dir: Path, policy: Optional[dict] = None) -> dict:
    """Stosuje politykę retencji backupów. Domyślna polityka:
      - <24h:  zachowaj wszystkie
      - <7 dni: zachowaj 1 na godzinę
      - <30 dni: zachowaj 1 dziennie
      - >30 dni: zachowaj 1 tygodniowo
      - >1 rok: zachowaj 1 miesięcznie
    Lub prosty limit: max_total (zachowuje N najnowszych).
    Zwraca liczbę usuniętych plików.
    """
    if not backup_dir.exists():
        return {'removed': 0, 'kept': 0}
    policy = policy or {}
    max_total = int(policy.get('max_total', 0))   # 0 = no limit, użyj polityki czasowej
    keep_pre_restore = bool(policy.get('keep_pre_restore', True))

    files = []
    for fp in backup_dir.glob('vault_*.json'):
        try:
            files.append((fp, datetime.fromtimestamp(fp.stat().st_mtime)))
        except Exception:
            pass
    files.sort(key=lambda x: x[1], reverse=True)  # od najnowszego

    now = datetime.now()
    to_keep = set()
    to_remove = []

    if max_total > 0:
        # Prosta polityka: zachowaj N najnowszych
        for fp, _ in files[:max_total]:
            to_keep.add(fp)
        for fp, _ in files[max_total:]:
            if keep_pre_restore and 'PRE_RESTORE' in fp.name:
                to_keep.add(fp)
            else:
                to_remove.append(fp)
    else:
        # Polityka tier-based: < 24h | < 7d | < 30d | < 365d | starsze
        # Dla każdego okna trzymamy 1 plik per (godzina/dzień/tydzień/miesiąc)
        buckets = {}
        for fp, mtime in files:
            age = now - mtime
            if keep_pre_restore and 'PRE_RESTORE' in fp.name:
                to_keep.add(fp)
                continue
            if age < timedelta(hours=24):
                # Zachowaj wszystkie z ostatnich 24h
                to_keep.add(fp)
            elif age < timedelta(days=7):
                # 1 na godzinę
                bucket = mtime.strftime('%Y%m%d%H')
                if buckets.get(('hour', bucket)) is None:
                    buckets[('hour', bucket)] = fp
                    to_keep.add(fp)
                else:
                    to_remove.append(fp)
            elif age < timedelta(days=30):
                # 1 dziennie
                bucket = mtime.strftime('%Y%m%d')
                if buckets.get(('day', bucket)) is None:
                    buckets[('day', bucket)] = fp
                    to_keep.add(fp)
                else:
                    to_remove.append(fp)
            elif age < timedelta(days=365):
                # 1 tygodniowo
                bucket = mtime.strftime('%Y%W')
                if buckets.get(('week', bucket)) is None:
                    buckets[('week', bucket)] = fp
                    to_keep.add(fp)
                else:
                    to_remove.append(fp)
            else:
                # 1 miesięcznie
                bucket = mtime.strftime('%Y%m')
                if buckets.get(('month', bucket)) is None:
                    buckets[('month', bucket)] = fp
                    to_keep.add(fp)
                else:
                    to_remove.append(fp)

    removed = 0
    for fp in to_remove:
        try:
            fp.unlink()
            removed += 1
        except Exception as e:
            print(f'[rotate] {fp.name}: {e}')

    return {
        'removed': removed,
        'kept': len(to_keep),
        'policy': 'max_total='+str(max_total) if max_total > 0 else 'tiered',
    }


# ═══════════════════════════════════════════════════════════════════════
#  ARCHIWUM ZIP — pełny eksport kancelarii
# ═══════════════════════════════════════════════════════════════════════

def stream_archive_zip(base: Path, sprawy_dir: Path, vault_path: Path,
                       settings_path: Path, lex_dir: Path,
                       szablony_dir: Path, audit_log: Path,
                       include_backups: bool = False) -> bytes:
    """Buduje ZIP zawierający wszystkie dane kancelarii.
    Zwraca bajty ZIP (in-memory).
    """
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, 'w', zipfile.ZIP_DEFLATED, compresslevel=6) as zf:
        ts = datetime.now().strftime('%Y%m%d_%H%M%S')
        root = f'DanacoHub_archiwum_{ts}'
        # 1) vault.json
        if vault_path.exists():
            zf.write(vault_path, f'{root}/vault.json')
        # 2) settings.json
        if settings_path.exists():
            zf.write(settings_path, f'{root}/settings.json')
        # 3) _audit.log
        if audit_log.exists():
            zf.write(audit_log, f'{root}/_audit.log')
        # 4) Katalog spraw procesowych — rekursywnie
        if sprawy_dir.exists():
            for fp in sprawy_dir.rglob('*'):
                if fp.is_file():
                    try:
                        rel = fp.relative_to(sprawy_dir)
                        zf.write(fp, f'{root}/Katalog_spraw_procesowych/{rel}')
                    except Exception as e:
                        print(f'[zip] sprawy {fp}: {e}')
        # 5) _lex/ — biblioteka materiałów LEX
        if lex_dir.exists():
            for fp in lex_dir.rglob('*'):
                if fp.is_file():
                    try:
                        rel = fp.relative_to(lex_dir)
                        zf.write(fp, f'{root}/_lex/{rel}')
                    except Exception as e:
                        print(f'[zip] lex {fp}: {e}')
        # 6) szablony/
        if szablony_dir.exists():
            for fp in szablony_dir.rglob('*'):
                if fp.is_file():
                    try:
                        rel = fp.relative_to(szablony_dir)
                        zf.write(fp, f'{root}/szablony/{rel}')
                    except Exception as e:
                        print(f'[zip] szab {fp}: {e}')
        # 7) Opcjonalnie _backups/
        if include_backups:
            backup_dir = base / '_backups'
            if backup_dir.exists():
                for fp in backup_dir.glob('vault_*.json'):
                    try:
                        zf.write(fp, f'{root}/_backups/{fp.name}')
                    except Exception:
                        pass
        # 8) README dla operatora archiwum
        readme = f"""# DANACO HUB — Archiwum kancelarii

Wygenerowano: {datetime.now().isoformat()}

## Zawartość:
- vault.json                  — główna baza spraw, dokumentów, terminów
- settings.json               — ustawienia aplikacji
- _audit.log                  — dziennik audytowy
- Katalog_spraw_procesowych/  — wszystkie pliki spraw (pisma, OCR, artefakty Claude)
- _lex/                       — biblioteka materiałów LEX (orzeczenia, doktryna)
- szablony/                   — szablony promptów Claude.ai
{('- _backups/                   — historia backupów vault.json' if include_backups else '')}

## Przywracanie:
1. Rozpakuj ZIP do pustego folderu
2. Skopiuj `vault.json` do głównego katalogu aplikacji Danaco HUB
3. Skopiuj `Katalog_spraw_procesowych/` obok aplikacji
4. Skopiuj `_lex/` i `szablony/` do katalogu aplikacji
5. Uruchom serwer Danaco HUB — wszystkie dane będą widoczne

## Tajemnica adwokacka:
To archiwum zawiera dane chronione tajemnicą adwokacką (art. 6 ust. 1 PoA).
Należy przechowywać w bezpiecznym miejscu, zabezpieczonym przed dostępem osób trzecich.
"""
        zf.writestr(f'{root}/README.md', readme)
    buf.seek(0)
    return buf.getvalue()


# ═══════════════════════════════════════════════════════════════════════
#  STATYSTYKI — counters + disk usage
# ═══════════════════════════════════════════════════════════════════════

def collect_stats(base: Path, sprawy_dir: Path, vault_path: Path,
                  lex_dir: Path, backup_dir: Path) -> dict:
    """Zwraca statystyki bazy: liczby + rozmiary."""
    stats = {
        'vault': {},
        'sprawy_dir': {},
        'lex': {},
        'backups': {},
        'cache': {},
        'total_disk_mb': 0,
    }

    # vault.json — liczby
    if vault_path.exists():
        try:
            v = json.loads(vault_path.read_text(encoding='utf-8'))
            cases = v.get('cases', [])
            total_docs = sum(len(c.get('dokumenty', [])) for c in cases)
            total_artefakty = sum(len(c.get('artefakty', [])) for c in cases)
            total_todo = sum(len(c.get('todo', [])) for c in cases)
            total_notatki = sum(len(c.get('notatki_sprawy', [])) for c in cases)
            total_terminy = sum(len(c.get('terminy', [])) for c in cases)
            stats['vault'] = {
                'rozmiar_kb': round(vault_path.stat().st_size / 1024, 1),
                'sprawy': len(cases),
                'dokumenty_total': total_docs,
                'artefakty_total': total_artefakty,
                'zarzadzenia_total': total_todo,
                'notatki_total': total_notatki,
                'terminy_total': total_terminy,
                'mtime_iso': datetime.fromtimestamp(vault_path.stat().st_mtime).isoformat(),
            }
        except Exception as e:
            stats['vault']['error'] = str(e)

    # Katalog spraw procesowych — rozmiar + liczba plików
    if sprawy_dir.exists():
        size_b = 0
        files_cnt = 0
        for fp in sprawy_dir.rglob('*'):
            if fp.is_file():
                try:
                    size_b += fp.stat().st_size
                    files_cnt += 1
                except Exception:
                    pass
        stats['sprawy_dir'] = {
            'rozmiar_mb': round(size_b / (1024*1024), 2),
            'liczba_plikow': files_cnt,
            'sciezka': str(sprawy_dir),
        }
        stats['total_disk_mb'] += size_b / (1024*1024)

    # _lex/
    if lex_dir.exists():
        size_b = 0
        files_cnt = 0
        for fp in lex_dir.rglob('*'):
            if fp.is_file():
                try:
                    size_b += fp.stat().st_size
                    files_cnt += 1
                except Exception:
                    pass
        # Liczba items z index.json (jeśli istnieje)
        items_cnt = 0
        idx = lex_dir / 'index.json'
        if idx.exists():
            try:
                items_cnt = len(json.loads(idx.read_text(encoding='utf-8')).get('items', []))
            except Exception:
                pass
        stats['lex'] = {
            'rozmiar_mb': round(size_b / (1024*1024), 2),
            'liczba_plikow': files_cnt,
            'liczba_materialow': items_cnt,
        }
        stats['total_disk_mb'] += size_b / (1024*1024)

    # _backups/
    if backup_dir.exists():
        size_b = 0
        files_cnt = 0
        oldest = None
        newest = None
        for fp in backup_dir.glob('vault_*.json'):
            try:
                stat = fp.stat()
                size_b += stat.st_size
                files_cnt += 1
                mt = datetime.fromtimestamp(stat.st_mtime)
                if oldest is None or mt < oldest:
                    oldest = mt
                if newest is None or mt > newest:
                    newest = mt
            except Exception:
                pass
        stats['backups'] = {
            'rozmiar_mb': round(size_b / (1024*1024), 2),
            'liczba_backupow': files_cnt,
            'najstarszy_iso': oldest.isoformat() if oldest else None,
            'najnowszy_iso': newest.isoformat() if newest else None,
        }
        stats['total_disk_mb'] += size_b / (1024*1024)

    # Cache: %TEMP%/DanacoHub_skaner
    cache_dir = Path(tempfile.gettempdir()) / 'DanacoHub_skaner'
    if cache_dir.exists():
        size_b = 0
        files_cnt = 0
        for fp in cache_dir.rglob('*'):
            if fp.is_file():
                try:
                    size_b += fp.stat().st_size
                    files_cnt += 1
                except Exception:
                    pass
        stats['cache'] = {
            'rozmiar_mb': round(size_b / (1024*1024), 2),
            'liczba_plikow': files_cnt,
            'sciezka': str(cache_dir),
        }

    stats['total_disk_mb'] = round(stats['total_disk_mb'], 2)
    return stats


# ═══════════════════════════════════════════════════════════════════════
#  CACHE CLEANUP — czyszczenie folderów technicznych
# ═══════════════════════════════════════════════════════════════════════

def clean_cache(dry_run: bool = False) -> dict:
    """Usuwa pliki z folderów technicznych (cache OCR/skanera/temp).
    dry_run=True — zwraca tylko co BY zostało usunięte, bez kasowania.
    """
    paths_to_clean = [
        Path(tempfile.gettempdir()) / 'DanacoHub_skaner',
    ]
    removed = 0
    freed_b = 0
    files_to_remove = []
    for p in paths_to_clean:
        if not p.exists():
            continue
        for fp in p.rglob('*'):
            if fp.is_file():
                try:
                    sz = fp.stat().st_size
                    files_to_remove.append((fp, sz))
                except Exception:
                    pass
    if not dry_run:
        for fp, sz in files_to_remove:
            try:
                fp.unlink()
                removed += 1
                freed_b += sz
            except Exception as e:
                print(f'[cache_clean] {fp}: {e}')
        # Usuń też puste podfoldery
        for p in paths_to_clean:
            if p.exists():
                for d in sorted(p.rglob('*'), key=lambda x: -len(str(x))):
                    if d.is_dir():
                        try:
                            d.rmdir()  # tylko jeśli pusty
                        except Exception:
                            pass
    else:
        removed = len(files_to_remove)
        freed_b = sum(sz for _, sz in files_to_remove)
    return {
        'removed': removed,
        'freed_mb': round(freed_b / (1024*1024), 2),
        'dry_run': dry_run,
    }


# ═══════════════════════════════════════════════════════════════════════
#  WINDOWS HELLO — biometryczna autentykacja (face IR / fingerprint / PIN)
# ═══════════════════════════════════════════════════════════════════════

# PowerShell skrypt wywołujący UWP API UserConsentVerifier.
# Wymaga Windows 10/11 z włączonym Hello (Settings → Sign-in options).
#
# WAŻNE: WinRT IAsyncOperation w PowerShell to ComObject — NIE MA metody GetAwaiter().
# Trzeba użyć System.WindowsRuntimeSystemExtensions.AsTask<T>() przez Reflection,
# żeby zamienić IAsyncOperation na System.Threading.Tasks.Task<T>, na którym można Wait().
# To kanoniczny pattern używany przez wszystkie skrypty PS pracujące z WinRT.
#
# Result codes (Windows.Security.Credentials.UI.UserConsentVerificationResult):
#   0 = Verified, 1 = DeviceNotPresent, 2 = NotConfiguredForUser,
#   3 = DisabledByPolicy, 4 = DeviceBusy, 5 = RetriesExhausted, 6 = Canceled
PS_HELLO_VERIFY = r'''
$ErrorActionPreference = 'Stop'

# Helper: zbierz wszystkie InnerException
function Get-FullException($exc) {
    $messages = @()
    $cur = $exc
    while ($cur -ne $null) {
        $messages += $cur.GetType().Name + ': ' + $cur.Message
        if ($cur -is [System.AggregateException]) {
            foreach ($ie in $cur.InnerExceptions) {
                $messages += 'AggregateInner: ' + $ie.GetType().Name + ': ' + $ie.Message
            }
        }
        $cur = $cur.InnerException
    }
    return ($messages -join ' | ')
}

try {
    # Załaduj WinRT typy do PowerShell session (potrzebne przed Add-Type)
    [void][Reflection.Assembly]::LoadWithPartialName('System.Runtime.WindowsRuntime')

    # Znajdź pełne ścieżki .winmd (Windows Metadata) — to są referencje typu WinRT,
    # bez nich C# compiler nie widzi przestrzeni nazw Windows.*
    $winmdDir = "$env:windir\System32\WinMetadata"
    $refs = @(
        'System.Runtime.WindowsRuntime.dll',
        (Join-Path $winmdDir 'Windows.Foundation.winmd'),
        (Join-Path $winmdDir 'Windows.Security.winmd')
    )
    # Sprawdź czy WinMetadata istnieje (Windows 10/11 — tak; starsze Windows — nie)
    if (-not (Test-Path $winmdDir)) {
        Write-Output "RESULT:UNAVAILABLE:WinMetadata folder nie istnieje (wymaga Windows 10+)"
        exit 0
    }
    foreach ($r in $refs[1..2]) {
        if (-not (Test-Path $r)) {
            Write-Output ("RESULT:UNAVAILABLE:Brak " + $r)
            exit 0
        }
    }

    # Embedded C# z referencjami winmd — kompilacja Add-Type z dostępem do WinRT
    Add-Type -ReferencedAssemblies $refs -TypeDefinition @"
using System;
using System.Threading;
using Windows.Foundation;
using Windows.Security.Credentials.UI;

public static class DanacoHelloAuth {
    public static int CheckAvail() {
        var op = UserConsentVerifier.CheckAvailabilityAsync();
        var done = new ManualResetEventSlim(false);
        int resultInt = -1;
        Exception err = null;
        op.Completed = new AsyncOperationCompletedHandler<UserConsentVerifierAvailability>(
            (sender, status) => {
                try { resultInt = (int)sender.GetResults(); }
                catch (Exception e) { err = e; }
                finally { done.Set(); }
            });
        if (!done.Wait(30000)) throw new TimeoutException("CheckAvailability timeout (30s)");
        if (err != null) throw err;
        return resultInt;
    }
    public static int Verify(string prompt) {
        var op = UserConsentVerifier.RequestVerificationAsync(prompt);
        var done = new ManualResetEventSlim(false);
        int resultInt = -1;
        Exception err = null;
        op.Completed = new AsyncOperationCompletedHandler<UserConsentVerificationResult>(
            (sender, status) => {
                try { resultInt = (int)sender.GetResults(); }
                catch (Exception e) { err = e; }
                finally { done.Set(); }
            });
        if (!done.Wait(180000)) throw new TimeoutException("Verification timeout (180s)");
        if (err != null) throw err;
        return resultInt;
    }
}
"@

    # 1. Sprawdź dostępność Hello
    $available = [DanacoHelloAuth]::CheckAvail()
    if ($available -ne 0) {
        $availName = switch ($available) {
            1 { "DeviceNotPresent (brak czytnika biometrii / kamery IR)" }
            2 { "NotConfigured (Hello niewlaczone w Settings - Sign-in options)" }
            3 { "DisabledByPolicy (zablokowane przez Group Policy / domene)" }
            4 { "DeviceBusy (urzadzenie zajete - inna aplikacja uzywa biometrii)" }
            default { "Unknown($available)" }
        }
        Write-Output ("RESULT:UNAVAILABLE:" + $availName)
        exit 0
    }

    # 2. Pokaż prompt Hello — face IR, fingerprint lub PIN
    $result = [DanacoHelloAuth]::Verify("Danaco HUB - autentykacja")

    switch ($result) {
        0 { Write-Output "RESULT:VERIFIED" }
        1 { Write-Output "RESULT:FAILED:DeviceNotPresent" }
        2 { Write-Output "RESULT:FAILED:NotConfigured" }
        3 { Write-Output "RESULT:FAILED:DisabledByPolicy" }
        4 { Write-Output "RESULT:FAILED:DeviceBusy" }
        5 { Write-Output "RESULT:FAILED:RetriesExhausted" }
        6 { Write-Output "RESULT:CANCELED" }
        default { Write-Output ("RESULT:FAILED:Unknown(" + $result + ")") }
    }
} catch {
    Write-Output ("RESULT:ERROR:" + (Get-FullException $_.Exception))
}
'''


def windows_hello_verify(prompt: str = 'Danaco HUB — autentykacja') -> dict:
    """Wywołuje Windows Hello prompt (face IR / fingerprint / PIN).
    Używa natywnego pakietu `winrt-Windows.Security.Credentials.UI` (oficjalny Python WinRT bridge).
    Zwraca dict z 'status' (verified/canceled/failed/unavailable) i 'detail'.

    Fallback: jeśli pakiet `winrt` nie jest zainstalowany, wracamy do PowerShell wrappera.
    """
    if not sys.platform.startswith('win'):
        return {'status': 'unavailable', 'detail': 'Nie-Windows OS', 'verified': False}

    # ─── Spróbuj natywnej implementacji winrt ───
    try:
        import asyncio
        from winrt.windows.security.credentials.ui import UserConsentVerifier  # type: ignore

        # 1. CheckAvailability — kod 0=Available, 1=DeviceNotPresent, 2=NotConfigured,
        #                       3=DisabledByPolicy, 4=DeviceBusy
        async def _check():
            return await UserConsentVerifier.check_availability_async()

        async def _verify(prompt_text):
            return await UserConsentVerifier.request_verification_async(prompt_text)

        # Każde wywołanie WinRT API z osobnym event loop (Python 3.10+ nie ma DeprecationWarning)
        try:
            avail_enum = asyncio.run(_check())
        except RuntimeError:
            # Już istnieje loop w wątku — utwórz nowy w wątku-helperze
            import threading
            res_box = {}
            def _runner():
                loop = asyncio.new_event_loop()
                asyncio.set_event_loop(loop)
                try: res_box['avail'] = loop.run_until_complete(_check())
                except Exception as e: res_box['err'] = e
                finally: loop.close()
            t = threading.Thread(target=_runner); t.start(); t.join(timeout=30)
            if 'err' in res_box: raise res_box['err']
            avail_enum = res_box.get('avail')

        avail_int = int(avail_enum)  # enum → int przez __int__

        if avail_int != 0:
            avail_names = {
                1: 'DeviceNotPresent (brak czytnika biometrii / kamery IR)',
                2: 'NotConfigured (Hello niewłączone w Settings → Sign-in options)',
                3: 'DisabledByPolicy (zablokowane przez Group Policy / domenę)',
                4: 'DeviceBusy (urządzenie zajęte — inna aplikacja używa biometrii)',
            }
            return {
                'status': 'unavailable',
                'detail': avail_names.get(avail_int, f'Unknown ({avail_int})'),
                'verified': False,
            }

        # 2. RequestVerification — pokaż prompt Hello
        try:
            result_enum = asyncio.run(_verify(prompt))
        except RuntimeError:
            import threading
            res_box = {}
            def _runner2():
                loop = asyncio.new_event_loop()
                asyncio.set_event_loop(loop)
                try: res_box['res'] = loop.run_until_complete(_verify(prompt))
                except Exception as e: res_box['err'] = e
                finally: loop.close()
            t = threading.Thread(target=_runner2); t.start(); t.join(timeout=180)
            if 'err' in res_box: raise res_box['err']
            result_enum = res_box.get('res')

        result_int = int(result_enum)
        # 0=Verified, 1=DeviceNotPresent, 2=NotConfigured, 3=DisabledByPolicy,
        # 4=DeviceBusy, 5=RetriesExhausted, 6=Canceled
        if result_int == 0:
            return {'status': 'verified', 'detail': 'Zweryfikowano przez Windows Hello', 'verified': True}
        elif result_int == 6:
            return {'status': 'canceled', 'detail': 'Anulowano przez użytkownika', 'verified': False}
        else:
            reason_names = {
                1: 'DeviceNotPresent', 2: 'NotConfigured', 3: 'DisabledByPolicy',
                4: 'DeviceBusy', 5: 'RetriesExhausted (zbyt wiele nieudanych prób)',
            }
            return {
                'status': 'failed',
                'detail': reason_names.get(result_int, f'Unknown ({result_int})'),
                'verified': False,
            }

    except ImportError:
        # winrt nie zainstalowany — wrócmy do PowerShell wrappera
        return _windows_hello_verify_powershell(prompt)
    except Exception as e:
        return {
            'status': 'error',
            'detail': f'{type(e).__name__}: {e}',
            'verified': False,
        }


def _windows_hello_verify_powershell(prompt: str) -> dict:
    """Fallback PowerShell — zachowany na wypadek braku pakietu winrt."""
    safe_prompt = prompt.replace('"', '`"').replace("'", "''")
    script = PS_HELLO_VERIFY.replace('Danaco HUB — autentykacja', safe_prompt)
    try:
        out = subprocess.run(
            ['powershell', '-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-Command', script],
            capture_output=True, text=True, timeout=180, encoding='utf-8', errors='replace'
        )
    except subprocess.TimeoutExpired:
        return {'status': 'canceled', 'detail': 'Timeout (>180s)', 'verified': False}
    except FileNotFoundError:
        return {'status': 'unavailable', 'detail': 'PowerShell niedostępny', 'verified': False}
    stdout = (out.stdout or '').strip()
    result_line = None
    for line in reversed(stdout.split('\n')):
        line = line.strip()
        if line.startswith('RESULT:'):
            result_line = line
            break
    if not result_line:
        return {'status': 'failed', 'detail': f'Brak RESULT: {stdout[:200]}', 'verified': False}
    parts = result_line.split(':', 2)
    code = parts[1] if len(parts) >= 2 else ''
    detail = parts[2] if len(parts) > 2 else ''
    status_map = {'VERIFIED': 'verified', 'CANCELED': 'canceled', 'UNAVAILABLE': 'unavailable', 'FAILED': 'failed', 'ERROR': 'error'}
    status = status_map.get(code, 'failed')
    return {'status': status, 'detail': detail or 'OK', 'verified': status == 'verified'}


# ═══════════════════════════════════════════════════════════════════════
#  PIN ZAPASOWY — fallback gdy Windows Hello niedostępne
#  Hash przez PBKDF2-HMAC-SHA256 (100k iteracji + random salt 16 B).
#  Wystarczająco silne dla 4-12 cyfrowego PIN-u przy lokalnej aplikacji.
# ═══════════════════════════════════════════════════════════════════════

def _hash_pin(pin: str, salt: bytes = None) -> dict:
    """Hashuje PIN. Jeśli salt=None — generuje nowy."""
    import hashlib, os
    if salt is None:
        salt = os.urandom(16)
    dk = hashlib.pbkdf2_hmac('sha256', pin.encode('utf-8'), salt, 100_000)
    import base64
    return {
        'algo': 'pbkdf2_sha256',
        'iter': 100_000,
        'salt_b64': base64.b64encode(salt).decode('ascii'),
        'hash_b64': base64.b64encode(dk).decode('ascii'),
    }


def verify_pin(pin: str, stored: dict) -> bool:
    """Weryfikuje PIN przeciwko zapisanemu hashowi."""
    if not stored or not isinstance(stored, dict):
        return False
    import base64, hmac
    try:
        salt = base64.b64decode(stored.get('salt_b64', ''))
        expected_hash = base64.b64decode(stored.get('hash_b64', ''))
        iterations = int(stored.get('iter', 100_000))
    except Exception:
        return False
    import hashlib
    dk = hashlib.pbkdf2_hmac('sha256', pin.encode('utf-8'), salt, iterations)
    # Constant-time compare
    return hmac.compare_digest(dk, expected_hash)


def set_pin(pin: str) -> dict:
    """Zwraca dict z hashem do zapisania w settings.json.

    Walidacja: PIN 4-12 cyfr/znaków.
    """
    if not pin or not isinstance(pin, str):
        raise ValueError('PIN musi być stringiem')
    if len(pin) < 4:
        raise ValueError('PIN za krótki (min 4 znaki)')
    if len(pin) > 32:
        raise ValueError('PIN za długi (max 32 znaki)')
    return _hash_pin(pin)


# ═══════════════════════════════════════════════════════════════════════
#  WEBAUTHN — Windows Hello przez przeglądarkę (face IR / fingerprint / PIN)
#  Działa bo przeglądarka MA "package identity" wymagane przez Windows Hello —
#  w odróżnieniu od zwykłych procesów Pythona/PowerShell.
# ═══════════════════════════════════════════════════════════════════════

# Tymczasowe wyzwania (challenges) per session — in-memory store z TTL
_webauthn_challenges = {}
_webauthn_lock = None
try:
    import threading
    _webauthn_lock = threading.Lock()
except Exception:
    pass


def _webauthn_store_challenge(challenge_b64: str, kind: str = 'auth'):
    """Zapisuje tymczasowy challenge (TTL 5 min)."""
    import time
    if _webauthn_lock:
        with _webauthn_lock:
            _webauthn_challenges[challenge_b64] = {
                'kind': kind,
                'expires_at': time.time() + 300,
            }
    else:
        _webauthn_challenges[challenge_b64] = {'kind': kind, 'expires_at': time.time() + 300}


def _webauthn_pop_challenge(challenge_b64: str, expected_kind: str = 'auth'):
    """Pobiera i usuwa challenge (one-time use). Zwraca True jeśli był valid."""
    import time
    if _webauthn_lock:
        with _webauthn_lock:
            entry = _webauthn_challenges.pop(challenge_b64, None)
    else:
        entry = _webauthn_challenges.pop(challenge_b64, None)
    if not entry:
        return False
    if entry['kind'] != expected_kind:
        return False
    if time.time() > entry['expires_at']:
        return False
    return True


def webauthn_registration_options(rp_id: str, rp_name: str, user_name: str, user_id: bytes):
    """Buduje opcje rejestracji credential — wymaga user_verification=required (Hello)."""
    from webauthn import generate_registration_options
    from webauthn.helpers.structs import (
        AuthenticatorSelectionCriteria, UserVerificationRequirement,
        AuthenticatorAttachment, ResidentKeyRequirement,
    )
    opts = generate_registration_options(
        rp_id=rp_id,
        rp_name=rp_name,
        user_id=user_id,
        user_name=user_name,
        user_display_name=user_name,
        authenticator_selection=AuthenticatorSelectionCriteria(
            authenticator_attachment=AuthenticatorAttachment.PLATFORM,   # Windows Hello (nie zewnętrzny klucz USB)
            user_verification=UserVerificationRequirement.REQUIRED,       # Wymuś biometrię / PIN
            resident_key=ResidentKeyRequirement.PREFERRED,
        ),
    )
    # Zapisz challenge
    import base64
    challenge_b64 = base64.urlsafe_b64encode(opts.challenge).decode('ascii').rstrip('=')
    _webauthn_store_challenge(challenge_b64, kind='register')
    # Zwróć JSON-friendly dict
    from webauthn.helpers import options_to_json
    return json.loads(options_to_json(opts))


def webauthn_registration_verify(credential_json: dict, expected_rp_id: str, expected_origin: str) -> dict:
    """Weryfikuje response z navigator.credentials.create(). Zwraca credential do zapisania."""
    from webauthn import verify_registration_response
    import base64

    # Wyciągnij challenge z clientDataJSON
    client_data_b64 = credential_json.get('response', {}).get('clientDataJSON', '')
    def _b64u_to_bytes(s):
        s = s + '=' * (-len(s) % 4)
        return base64.urlsafe_b64decode(s.encode('ascii'))
    try:
        client_data = json.loads(_b64u_to_bytes(client_data_b64))
        challenge_b64 = client_data.get('challenge', '')
    except Exception:
        challenge_b64 = ''
    if not _webauthn_pop_challenge(challenge_b64, expected_kind='register'):
        raise ValueError('Challenge nieważny / wygasły')

    # py_webauthn 2.7+ akceptuje dict bezpośrednio jako `credential` — bez Pydantic
    expected_challenge = _b64u_to_bytes(challenge_b64)
    verification = verify_registration_response(
        credential=credential_json,
        expected_challenge=expected_challenge,
        expected_rp_id=expected_rp_id,
        expected_origin=expected_origin,
        require_user_verification=True,
    )
    return {
        'credential_id': base64.urlsafe_b64encode(verification.credential_id).decode('ascii').rstrip('='),
        'credential_public_key': base64.urlsafe_b64encode(verification.credential_public_key).decode('ascii').rstrip('='),
        'sign_count': verification.sign_count,
        'registered_at': datetime.now().isoformat(),
    }


def webauthn_auth_options(rp_id: str, allowed_credentials: list):
    """Buduje opcje uwierzytelnienia. allowed_credentials: lista credential_id (base64url)."""
    from webauthn import generate_authentication_options
    from webauthn.helpers.structs import UserVerificationRequirement, PublicKeyCredentialDescriptor
    import base64

    def _b64u_to_bytes(s):
        s = s + '=' * (-len(s) % 4)
        return base64.urlsafe_b64decode(s.encode('ascii'))

    allow_list = [
        PublicKeyCredentialDescriptor(id=_b64u_to_bytes(c)) for c in allowed_credentials
    ] if allowed_credentials else []

    opts = generate_authentication_options(
        rp_id=rp_id,
        user_verification=UserVerificationRequirement.REQUIRED,
        allow_credentials=allow_list,
    )
    challenge_b64 = base64.urlsafe_b64encode(opts.challenge).decode('ascii').rstrip('=')
    _webauthn_store_challenge(challenge_b64, kind='auth')
    from webauthn.helpers import options_to_json
    return json.loads(options_to_json(opts))


def webauthn_auth_verify(credential_json: dict, expected_rp_id: str, expected_origin: str,
                         stored_credentials: list, wymagaj_uv: bool = True) -> dict:
    """Weryfikuje response z navigator.credentials.get(). stored_credentials: lista
    {credential_id, credential_public_key, sign_count} z settings.json.
    Zwraca {verified, credential_id, new_sign_count, user_verified, user_present}.

    wymagaj_uv (audyt v2 #25, F-04): domyślnie True — EGZEKWUJEMY User Verification.
    Rejestracja wymusza UV=REQUIRED, więc logowanie też musi sprawdzać realną flagę
    UV, inaczej odblokowanie następowało bez faktycznego potwierdzenia biometrii/PIN.
    Wartość jest przekazywana do verify_authentication_response(require_user_verification=...)
    ORAZ dodatkowo weryfikowana ręcznie z authenticatorData. Można wyłączyć
    (wymagaj_uv=False) dla rzadkich authenticatorów, które UV nie ustawiają —
    ale to świadoma decyzja wywołującego, nie domyślna."""
    from webauthn import verify_authentication_response
    import base64

    def _b64u_to_bytes(s):
        s = s + '=' * (-len(s) % 4)
        return base64.urlsafe_b64decode(s.encode('ascii'))

    client_data_b64 = credential_json.get('response', {}).get('clientDataJSON', '')
    client_data = json.loads(_b64u_to_bytes(client_data_b64))
    challenge_b64 = client_data.get('challenge', '')
    if not _webauthn_pop_challenge(challenge_b64, expected_kind='auth'):
        raise ValueError('Challenge nieważny / wygasły')

    cred_id_b64 = credential_json.get('id', '') or credential_json.get('rawId', '')
    matched = None
    for sc in stored_credentials:
        if sc.get('credential_id') == cred_id_b64:
            matched = sc
            break
    if not matched:
        raise ValueError(f'Credential niezarejestrowany: {cred_id_b64[:20]}…')

    # audyt v2 #25: py_webauthn 2.7+ akceptuje dict bezpośrednio. require_user_verification
    # przekazujemy wprost z parametru wymagaj_uv (domyślnie True) — biblioteka sama
    # odrzuci response bez flagi UV, gdy egzekwujemy. Wcześniej było na sztywno False,
    # co pozwalało zalogować się bez faktycznego potwierdzenia biometrii/PIN.
    verification = verify_authentication_response(
        credential=credential_json,
        expected_challenge=_b64u_to_bytes(challenge_b64),
        expected_rp_id=expected_rp_id,
        expected_origin=expected_origin,
        credential_public_key=_b64u_to_bytes(matched['credential_public_key']),
        credential_current_sign_count=int(matched.get('sign_count', 0)),
        require_user_verification=wymagaj_uv,
    )
    # Sprawdź realny status UV — przekaż do clienta
    # py_webauthn 2.7 nie wystawia flagi user_verified bezpośrednio,
    # więc parse'ujemy authenticatorData ręcznie (bit 2 w flags byte 32)
    auth_data_b64 = credential_json.get('response', {}).get('authenticatorData', '')
    try:
        ad = _b64u_to_bytes(auth_data_b64)
        flags = ad[32] if len(ad) > 32 else 0
        uv = bool(flags & 0x04)  # User Verified flag (RFC 8809)
        up = bool(flags & 0x01)  # User Present flag
    except Exception:
        uv = False
        up = True
    # F-04: opcjonalne egzekwowanie User Verification. Domyślnie wyłączone —
    # nic się nie zmienia. Gdy wywołujący wymaga UV, a authenticator go nie
    # potwierdził, podnosimy sygnał (niepowodzenie weryfikacji).
    if wymagaj_uv and not uv:
        raise ValueError('User Verification wymagana, ale authenticator jej nie potwierdził (uv=False)')
    return {
        'verified': True,
        'credential_id': cred_id_b64,
        'new_sign_count': verification.new_sign_count,
        'user_verified': uv,
        'user_present': up,
    }


# ═══════════════════════════════════════════════════════════════════════
#  KOSZ — soft-delete z 30-dniowym retention
# ═══════════════════════════════════════════════════════════════════════

def kosz_list(vault_path: Path) -> list:
    """Zwraca listę elementów w koszu (case-level + dokument-level)."""
    if not vault_path.exists():
        return []
    try:
        v = json.loads(vault_path.read_text(encoding='utf-8'))
    except Exception:
        return []
    items = []
    for c in v.get('cases', []):
        # Sprawa w koszu
        if c.get('_deleted'):
            items.append({
                'typ': 'sprawa',
                'id': c.get('id') or c.get('folder'),
                'nazwa': c.get('sygnatura') or c.get('klient') or c.get('folder'),
                'deleted_at': c.get('_deleted_at', ''),
                'case_folder': c.get('folder'),
            })
        else:
            # Dokument w koszu
            for d in c.get('dokumenty', []):
                if d.get('_deleted'):
                    items.append({
                        'typ': 'dokument',
                        'id': d.get('id'),
                        'nazwa': d.get('nazwa', ''),
                        'deleted_at': d.get('_deleted_at', ''),
                        'case_folder': c.get('folder'),
                        'case_sygnatura': c.get('sygnatura', ''),
                    })
    # Sortuj od najnowszych usunięć
    items.sort(key=lambda x: x.get('deleted_at', ''), reverse=True)
    return items


def kosz_restore(vault_path: Path, item_typ: str, case_folder: str, item_id: Optional[str] = None) -> dict:
    """Przywraca element z kosza (usuwa flagę _deleted)."""
    v = json.loads(vault_path.read_text(encoding='utf-8'))
    found = False
    for c in v.get('cases', []):
        if c.get('folder') == case_folder:
            if item_typ == 'sprawa' and c.get('_deleted'):
                c.pop('_deleted', None)
                c.pop('_deleted_at', None)
                found = True
                break
            elif item_typ == 'dokument' and item_id:
                for d in c.get('dokumenty', []):
                    if d.get('id') == item_id and d.get('_deleted'):
                        d.pop('_deleted', None)
                        d.pop('_deleted_at', None)
                        found = True
                        break
    if found:
        tmp = vault_path.with_suffix('.tmp')
        tmp.write_text(json.dumps(v, ensure_ascii=False, indent=2), encoding='utf-8')
        tmp.replace(vault_path)
    return {'restored': found, 'typ': item_typ, 'case': case_folder, 'id': item_id}


def kosz_purge(vault_path: Path, sprawy_dir: Path, item_typ: str,
               case_folder: str, item_id: Optional[str] = None) -> dict:
    """Permanentne usunięcie z kosza (vault.json + pliki na dysku)."""
    v = json.loads(vault_path.read_text(encoding='utf-8'))
    cases = v.get('cases', [])
    purged = False
    files_removed = 0

    if item_typ == 'sprawa':
        # Usuń całą sprawę z vault + folder z dysku
        for i, c in enumerate(cases):
            if c.get('folder') == case_folder and c.get('_deleted'):
                cases.pop(i)
                purged = True
                # Usuń folder sprawy z dysku
                case_dir = sprawy_dir / case_folder
                if case_dir.exists():
                    try:
                        # PRZED usunięciem — zrób ostatni backup
                        backup_folder = sprawy_dir.parent / '_backups' / f'usunieta_sprawa_{case_folder}_{datetime.now().strftime("%Y%m%d_%H%M%S")}'
                        backup_folder.parent.mkdir(parents=True, exist_ok=True)
                        shutil.move(str(case_dir), str(backup_folder))
                        files_removed = 1  # informacyjne — przeniesiono cały folder do _backups
                    except Exception as e:
                        print(f'[kosz_purge] {case_dir}: {e}')
                break
    elif item_typ == 'dokument' and item_id:
        for c in cases:
            if c.get('folder') == case_folder:
                docs = c.get('dokumenty', [])
                for i, d in enumerate(docs):
                    if d.get('id') == item_id and d.get('_deleted'):
                        # Usuń plik z dysku
                        rel = d.get('sciezka_wzgledna', '')
                        if rel:
                            fp = sprawy_dir / case_folder / rel
                            if fp.exists():
                                try:
                                    fp.unlink()
                                    files_removed = 1
                                except Exception as e:
                                    print(f'[kosz_purge] {fp}: {e}')
                        docs.pop(i)
                        purged = True
                        break
                break

    if purged:
        tmp = vault_path.with_suffix('.tmp')
        tmp.write_text(json.dumps(v, ensure_ascii=False, indent=2), encoding='utf-8')
        tmp.replace(vault_path)

    return {'purged': purged, 'files_removed': files_removed, 'typ': item_typ, 'case': case_folder, 'id': item_id}


def kosz_auto_cleanup(vault_path: Path, sprawy_dir: Path, retention_days: int = 30) -> dict:
    """Usuwa permanentnie elementy z kosza starsze niż retention_days."""
    if not vault_path.exists():
        return {'purged': 0}
    try:
        v = json.loads(vault_path.read_text(encoding='utf-8'))
    except Exception:
        return {'purged': 0, 'error': 'vault.json unreadable'}

    threshold = datetime.now() - timedelta(days=retention_days)
    threshold_iso = threshold.isoformat()
    purged = 0

    cases = v.get('cases', [])
    # Iteruj wstecz żeby bezpiecznie usuwać
    for i in range(len(cases) - 1, -1, -1):
        c = cases[i]
        if c.get('_deleted') and (c.get('_deleted_at', '') < threshold_iso):
            # Cała sprawa do permanentnego usunięcia
            res = kosz_purge(vault_path, sprawy_dir, 'sprawa', c.get('folder', ''))
            if res.get('purged'):
                purged += 1
                # Odczytaj vault ponownie (po zmianie)
                v = json.loads(vault_path.read_text(encoding='utf-8'))
                cases = v.get('cases', [])
        else:
            # Sprawdź dokumenty wewnątrz
            docs = c.get('dokumenty', [])
            for j in range(len(docs) - 1, -1, -1):
                d = docs[j]
                if d.get('_deleted') and (d.get('_deleted_at', '') < threshold_iso):
                    res = kosz_purge(vault_path, sprawy_dir, 'dokument', c.get('folder', ''), d.get('id'))
                    if res.get('purged'):
                        purged += 1
                        v = json.loads(vault_path.read_text(encoding='utf-8'))
                        cases = v.get('cases', [])

    return {'purged': purged, 'retention_days': retention_days, 'threshold_iso': threshold_iso}
