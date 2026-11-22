#!/usr/bin/env python3
# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""
DANACO Hub — Sterowanie skanerem/drukarką wielofunkcyjną przez WIA (Windows Image Acquisition).

Funkcje:
- list_devices() — wykrywanie skanerów (WIA, COM przez PowerShell)
- scan_document(device_id, params) — skan z parametrami (DPI, kolor, źródło, papier, duplex,
  jasność, kontrast, format wyjściowy, ilość stron), automatyczne łączenie wielu stron z ADF
- scan_with_dialog() — fallback: natywny dialog Windows WIA (gdy parametry nie działają)

Wymagania:
- Windows + PowerShell (preinstalowane od XP) + zainstalowany sterownik WIA dla urządzenia
- Brak zewnętrznych zależności Pythona (poza Pillow do łączenia stron w PDF)

Stałe WIA Property IDs (referencja MSDN):
- 6146  WIA_IPS_CUR_INTENT          (1=Unspecified, 2=Color, 4=Grayscale, 6=Text/BW)
- 6147  WIA_IPS_XRES                (horizontal resolution / DPI)
- 6148  WIA_IPS_YRES                (vertical resolution / DPI)
- 6149  WIA_IPS_XPOS                (x offset)
- 6150  WIA_IPS_YPOS                (y offset)
- 6151  WIA_IPS_XEXTENT             (width)
- 6152  WIA_IPS_YEXTENT             (height)
- 4104  WIA_IPA_DATATYPE
- 4108  WIA_IPA_DEPTH               (bits per pixel)
- 4112  WIA_IPA_FORMAT              (output format GUID)
- 3088  WIA_DPS_DOCUMENT_HANDLING_SELECT (1=Feeder, 2=Flatbed, 4=Duplex, 0x100=AutoDetect)
- 3096  WIA_DPS_PAGES               (liczba stron z ADF, 0=wszystkie)
- 6154  WIA_IPS_BRIGHTNESS          (-1000..1000)
- 6155  WIA_IPS_CONTRAST            (-1000..1000)
- 6158  WIA_IPS_PAGE_SIZE           (1=A4, 2=Letter, 3=Custom, ...)
"""
from __future__ import annotations
import json
import os
import re
import subprocess
import sys
import tempfile
import uuid
from datetime import datetime
from pathlib import Path
from typing import Optional

BASE = Path(__file__).parent

# SCAN_TMP_DIR: pliki tymczasowe skanowania. NIE używamy folderu Danaco bo jest w OneDrive,
# który blokuje pliki przy sync (atomic os.replace -> WinError 5 Odmowa dostępu).
# Lokalny folder w %TEMP%/%LOCALAPPDATA% nie jest synchronizowany przez OneDrive.
_SCAN_TMP_DEFAULT = Path(tempfile.gettempdir()) / 'DanacoHub_skaner'
# Pozwól na override przez ENV (przydatne do testów)
_SCAN_TMP_ENV = os.environ.get('DANACO_SCAN_TMP_DIR')
SCAN_TMP_DIR = Path(_SCAN_TMP_ENV) if _SCAN_TMP_ENV else _SCAN_TMP_DEFAULT
try:
    SCAN_TMP_DIR.mkdir(parents=True, exist_ok=True)
except Exception:
    # Fallback do BASE/_skaner_tmp gdy %TEMP% nie jest zapisywalny (rzadkie)
    SCAN_TMP_DIR = BASE / '_skaner_tmp'
    SCAN_TMP_DIR.mkdir(exist_ok=True)

# Detekcja czy jesteśmy na Windowsie z PowerShellem
IS_WINDOWS = sys.platform.startswith('win')
PS_AVAILABLE = False
if IS_WINDOWS:
    try:
        out = subprocess.run(['powershell', '-NoProfile', '-Command', '$PSVersionTable.PSVersion.Major'],
                             capture_output=True, text=True, timeout=5)
        PS_AVAILABLE = out.returncode == 0
    except Exception:
        PS_AVAILABLE = False


# ─── PowerShell skrypty (osadzone) ───────────────────────────────
PS_LIST_DEVICES = r'''
$ErrorActionPreference = 'Stop'
try {
    $wia = New-Object -ComObject WIA.DeviceManager
} catch {
    Write-Output 'ERROR: Brak WIA. System Windows bez Windows Image Acquisition.'
    exit 2
}
$out = @()
foreach ($info in $wia.DeviceInfos) {
    # Type: 1=Scanner, 2=Camera, 3=Video
    if ($info.Type -eq 1) {
        $name = ''; $desc = ''; $manuf = ''; $caps = ''
        try { $name  = $info.Properties.Item('Name').Value } catch {}
        try { $desc  = $info.Properties.Item('Description').Value } catch {}
        try { $manuf = $info.Properties.Item('Manufacturer').Value } catch {}
        # Połącz z urządzeniem żeby wyciągnąć właściwości skanowania
        $duplex = $false; $adf = $false; $flatbed = $false
        try {
            $dev = $info.Connect()
            try {
                $dhs = $dev.Properties.Item('3086').Value  # Document Handling Capabilities
                # bity: 0x01=Feeder, 0x02=Flatbed, 0x10=Duplex
                if ($dhs -band 0x01) { $adf = $true }
                if ($dhs -band 0x02) { $flatbed = $true }
                if ($dhs -band 0x10) { $duplex = $true }
            } catch {}
        } catch {}
        $obj = @{
            DeviceID = $info.DeviceID
            Name = $name
            Description = $desc
            Manufacturer = $manuf
            HasFlatbed = $flatbed
            HasADF = $adf
            HasDuplex = $duplex
        }
        $out += $obj
    }
}
$out | ConvertTo-Json -Depth 3 -Compress
'''

# Format GUIDs (WIA standard)
FORMAT_GUIDS = {
    'bmp':  '{B96B3CAB-0728-11D3-9D7B-0000F81EF32E}',
    'jpg':  '{B96B3CAE-0728-11D3-9D7B-0000F81EF32E}',
    'jpeg': '{B96B3CAE-0728-11D3-9D7B-0000F81EF32E}',
    'png':  '{B96B3CAF-0728-11D3-9D7B-0000F81EF32E}',
    'tiff': '{B96B3CB1-0728-11D3-9D7B-0000F81EF32E}',
    'tif':  '{B96B3CB1-0728-11D3-9D7B-0000F81EF32E}',
}

# Document Handling Select bits
DHS_FEEDER  = 0x001   # WIA_DPS_DOCUMENT_HANDLING_SELECT: FEEDER (ADF)
DHS_FLATBED = 0x002   # WIA_DPS_DOCUMENT_HANDLING_SELECT: FLATBED (szyba)
DHS_DUPLEX  = 0x004   # WIA_DPS_DOCUMENT_HANDLING_SELECT: DUPLEX
                      # (poprzednia wartość 0x010 była błędna — to AUTO_ADVANCE,
                      # nie duplex; przez to skaner skanował tylko jednostronnie
                      # mimo wybrania duplex w UI)

# CUR_INTENT
INTENT_COLOR = 2
INTENT_GRAY  = 4
INTENT_BW    = 6


# Magic bytes do wykrywania formatu
_MAGIC_BYTES = {
    b'\xff\xd8\xff':           'jpg',
    b'\x89PNG\r\n\x1a\n':      'png',
    b'BM':                     'bmp',
    b'II*\x00':                'tiff',
    b'MM\x00*':                'tiff',
    b'GIF87a':                 'gif',
    b'GIF89a':                 'gif',
}


def _detect_format(path) -> str:
    """Wykryj rzeczywisty format pliku po magic bytes (driver może zignorować WIA fmtGuid)."""
    try:
        with open(path, 'rb') as f:
            head = f.read(16)
    except Exception:
        return 'unknown'
    for sig, fmt in _MAGIC_BYTES.items():
        if head.startswith(sig):
            return fmt
    return 'unknown'


def _normalize_scan_files(files: list, requested_fmt: str) -> tuple:
    """Konwertuje pliki do zadeklarowanego formatu jeśli driver zignorował fmtGuid.

    Niektóre sterowniki WIA (zwłaszcza HP MFP) ignorują formatID przekazany do Transfer()
    i zawsze zwracają natywny format (BMP/RAW). Wtedy plik ma rozszerzenie .jpg ale
    zawartość BMP — preview i OCR widzą "szum" bo nie umieją zinterpretować.

    Funkcja:
    1. Sprawdza magic bytes każdego pliku
    2. Jeśli rzeczywisty format ≠ requested → konwertuje przez Pillow zachowując nazwę
    3. Loguje przypadki niespodzianek

    Zwraca (new_files, conversion_log).
    """
    if not files:
        return files, []

    requested = (requested_fmt or 'jpg').lower()
    requested = 'jpg' if requested == 'jpeg' else requested

    try:
        from PIL import Image
    except ImportError:
        return files, [f'Pillow niedostępne — pomijam normalizację formatu']

    converted = []
    log = []

    for fp in files:
        actual = _detect_format(fp)
        if actual == 'unknown':
            log.append(f'{fp}: nierozpoznany format (zachowano)')
            converted.append(fp)
            continue
        if actual == requested:
            converted.append(fp)
            continue
        # Mismatch — konwersja. Pillow trzyma mmap do BMP nawet po with-block,
        # więc wczytujemy bajty do pamięci, dopiero potem otwieramy obraz.
        import os
        import io
        tmp_path = fp + '.converting'
        try:
            with open(fp, 'rb') as fh:
                raw = fh.read()
            # Otwórz z bufora w pamięci — żadnych file handles do source
            src_img = Image.open(io.BytesIO(raw))
            src_img.load()
            if src_img.mode in ('RGBA', 'P', 'LA', 'CMYK'):
                img = src_img.convert('RGB')
            else:
                img = src_img  # L, RGB, 1 — JPEG wspiera natywnie
            # Zapis do tmp
            if requested == 'jpg':
                img.save(tmp_path, 'JPEG', quality=85, optimize=True)
            elif requested == 'png':
                img.save(tmp_path, 'PNG', optimize=True)
            elif requested in ('tif', 'tiff'):
                img.save(tmp_path, 'TIFF', compression='tiff_lzw')
            elif requested == 'bmp':
                img.save(tmp_path, 'BMP')
            else:
                img.save(tmp_path)
            # Zamknij wszystko przed replace
            try:
                src_img.close()
            except Exception:
                pass
            del raw
            # Atomowy replace
            os.replace(tmp_path, fp)
            log.append(f'{fp}: konwersja {actual}->{requested}')
            converted.append(fp)
        except Exception as e:
            try:
                if os.path.exists(tmp_path):
                    os.remove(tmp_path)
            except Exception:
                pass
            log.append(f'{fp}: BŁĄD konwersji {actual}->{requested}: {e}')
            converted.append(fp)  # zachowaj oryginał

    return converted, log


def _build_scan_script(device_id: str, params: dict, out_dir: str) -> str:
    """Buduje PowerShell skrypt do skanowania z parametrami."""
    dpi      = int(params.get('dpi', 300))
    color    = params.get('color', 'color')   # color|gray|bw
    source   = params.get('source', 'flatbed') # flatbed|feeder|duplex
    fmt      = params.get('format', 'jpg').lower()
    pages    = int(params.get('pages', 0))      # 0 = all
    brightness = int(params.get('brightness', 0))   # -1000..1000
    contrast   = int(params.get('contrast', 0))     # -1000..1000

    intent = {'color': INTENT_COLOR, 'gray': INTENT_GRAY, 'bw': INTENT_BW}.get(color, INTENT_COLOR)
    fmt_guid = FORMAT_GUIDS.get(fmt, FORMAT_GUIDS['jpg'])

    if source == 'feeder':
        dhs = DHS_FEEDER
    elif source == 'duplex':
        dhs = DHS_FEEDER | DHS_DUPLEX
    else:
        dhs = DHS_FLATBED

    out_dir_ps = out_dir.replace('\\', '\\\\')

    return f'''
$ErrorActionPreference = 'Stop'
$deviceId = "{device_id}"
$outDir = "{out_dir_ps}"
$dpi = {dpi}
$intent = {intent}
$dhs = {dhs}
$pages = {pages}
$fmtGuid = "{fmt_guid}"
$ext = "{fmt}"
$brightness = {brightness}
$contrast = {contrast}

try {{
    $wia = New-Object -ComObject WIA.DeviceManager
}} catch {{
    Write-Output 'ERROR: Brak WIA'
    exit 2
}}

$device = $null
foreach ($info in $wia.DeviceInfos) {{
    if ($info.DeviceID -eq $deviceId) {{ $device = $info.Connect(); break }}
}}
if ($device -eq $null) {{ Write-Output 'ERROR: Urzadzenie nie znalezione'; exit 3 }}

# Ustaw Document Handling Select
try {{
    $device.Properties.Item("3088").Value = $dhs
}} catch {{}}

# Ustaw liczbę stron (0 = wszystkie z ADF)
try {{
    if ($pages -gt 0) {{ $device.Properties.Item("3096").Value = $pages }}
}} catch {{}}

# Konfiguracja itema (faktyczne ustawienia skanu)
$item = $device.Items.Item(1)

# Helper do ustawiania właściwości
function Set-WiaProp {{
    param($item, $propId, $value)
    try {{
        $item.Properties.Item([string]$propId).Value = $value
    }} catch {{
        # Niektóre właściwości nie są dostępne na wszystkich urządzeniach
    }}
}}

Set-WiaProp $item 6146 $intent      # Current Intent
Set-WiaProp $item 6147 $dpi         # X Resolution
Set-WiaProp $item 6148 $dpi         # Y Resolution

# Wymuś rozmiar strony = Custom (full max area) z marginesem tolerancji.
# BUG NAPRAWIONY: poprzedni kod używał property 6164 (WIA_IPS_AUTO_DESKEW / inne)
# zamiast 6158 (WIA_IPS_PAGE_SIZE). Skutek: ustawienie A4 nigdy nie działało,
# scanner używał domyślnego rozmiaru (często Letter 8.5×11"), a Y_Extent=11.69
# był obcinany do Letter (11") → ~17mm urywało się z dołu lub góry.
#
# Nowe podejście:
#   - PageSize = 3 (Custom) — scanner ma użyć NASZYCH wartości X/Y Extent
#   - Position = 0,0 (lewy górny róg)
#   - X_Extent = 8.5" (~216mm, > A4 width 210mm o 6mm) — margines boczny
#   - Y_Extent = 12.0" (~305mm, > A4 height 297mm o 8mm) — margines pionowy
# Dzięki temu skan obejmuje całą stronę A4 + 6-8mm tolerancji na mechaniczne
# pozycjonowanie w ADF (papier może być wciągnięty z lekkim opóźnieniem).
# Białe marginesy można później przyciąć w post-processingu jeśli przeszkadzają.

Set-WiaProp $item 6149 0            # X Position (lewy górny róg)
Set-WiaProp $item 6150 0            # Y Position

# DIAGNOSTYKA: Odczytaj FIZYCZNE maksimum skanera (właściwości "Optical XExtent/YExtent
# Max" — to sterownik mówi nam "tyle mogę zeskanować"). Używamy tych wartości jeśli są
# dostępne — gwarantuje że scanner nie obetnie obszaru przy odgórnym ustawieniu.
# Property IDs (różne źródła):
#   6160 = WIA_IPS_OPTICAL_XRES (niezwiązane — to optical resolution)
#   3098 = WIA_DPS_HORIZONTAL_BED_SIZE (device-level, w 1/1000 cala)
#   3099 = WIA_DPS_VERTICAL_BED_SIZE
#   3076 = WIA_DPS_HORIZONTAL_SHEET_FEED_SIZE (ADF max)
#   3077 = WIA_DPS_VERTICAL_SHEET_FEED_SIZE
$maxWidthMils = 0
$maxHeightMils = 0
try {{ $maxWidthMils  = [int]$device.Properties.Item("3076").Value }} catch {{}}    # ADF max width
try {{ $maxHeightMils = [int]$device.Properties.Item("3077").Value }} catch {{}}   # ADF max height
if ($maxWidthMils  -le 0) {{ try {{ $maxWidthMils  = [int]$device.Properties.Item("3098").Value }} catch {{}} }}
if ($maxHeightMils -le 0) {{ try {{ $maxHeightMils = [int]$device.Properties.Item("3099").Value }} catch {{}} }}
Write-Host ("DEBUG: scanner reports max area = {{0}} x {{1}} mils (1/1000 cala)" -f $maxWidthMils, $maxHeightMils)

# Wartości docelowe X/Y Extent w pikselach (dla bieżącego DPI):
# - Jeśli scanner zgłosił max bed/ADF size → użyj tej fizycznej maksymalnej (zapewnia full A4)
# - Jeśli nie zgłosił (lub <=0) → fallback do 8.5" × 14.0" (Legal — większy niż A4, działa wszędzie)
if ($maxWidthMils -gt 0 -and $maxHeightMils -gt 0) {{
    # Mils → pixels: (mils / 1000) * DPI
    $widthPx  = [int]([math]::Round($maxWidthMils  / 1000.0 * $dpi))
    $heightPx = [int]([math]::Round($maxHeightMils / 1000.0 * $dpi))
    Write-Host ("DEBUG: using scanner native max area = {{0}} x {{1}} px @ {{2}} DPI" -f $widthPx, $heightPx, $dpi)
}} else {{
    # Fallback: Legal (8.5" × 14") — zawsze obejmuje A4 (8.27" × 11.69") z dużą tolerancją
    $widthPx  = [int]([math]::Round($dpi * 8.5))
    $heightPx = [int]([math]::Round($dpi * 14.0))
    Write-Host ("DEBUG: scanner didn't report max, using Legal fallback = {{0}} x {{1}} px @ {{2}} DPI" -f $widthPx, $heightPx, $dpi)
}}

Set-WiaProp $item 6151 $widthPx     # X Extent
Set-WiaProp $item 6152 $heightPx    # Y Extent
Set-WiaProp $item 6158 3            # WIA_IPS_PAGE_SIZE = 3 (Custom)
Set-WiaProp $item 6164 0            # Wyłącz auto-deskew

# DODATKOWA PRÓBA: jeśli scanner ma Position-min, ustaw Y_Position na ujemną
# (np. -100 mils = -2.5mm). Wiele scannerów ma dead-zone u góry ADF (mechaniczna
# strefa gdzie głowica nie może czytać) — ujemna pozycja "cofa" start skanu.
# Jeśli driver odrzuci wartość ujemną, zignoruje ją.
# Property 6149 = X Position, 6150 = Y Position. W pikselach przy current DPI.
# -100 mils @ 300 DPI = -30 px. Bezpiecznie próbujemy.
$yNeg = -[int]([math]::Round($dpi * 0.1))   # -0.1" = -2.5mm
try {{ $item.Properties.Item("6150").Value = $yNeg }} catch {{
    Write-Host ("DEBUG: scanner odrzucił ujemną Y_Position (oczekiwane)")
    Set-WiaProp $item 6150 0
}}

# DEBUG: zapisz finalne wymiary obszaru skanu PRZED transferem
try {{ $pgs = $item.Properties.Item("6158").Value }} catch {{ $pgs = 'N/A' }}
try {{ $xe  = $item.Properties.Item("6151").Value }} catch {{ $xe  = 'N/A' }}
try {{ $ye  = $item.Properties.Item("6152").Value }} catch {{ $ye  = 'N/A' }}
try {{ $xp  = $item.Properties.Item("6149").Value }} catch {{ $xp  = 'N/A' }}
try {{ $yp  = $item.Properties.Item("6150").Value }} catch {{ $yp  = 'N/A' }}
try {{ $dhsVal = $device.Properties.Item("3088").Value }} catch {{ $dhsVal = 'N/A' }}
Write-Host ("DEBUG: dhs={{0}} (req={{1}}) page_size={{2}} x_extent={{3}} y_extent={{4}} x_pos={{5}} y_pos={{6}}" -f $dhsVal, $dhs, $pgs, $xe, $ye, $xp, $yp)

if ($brightness -ne 0) {{ Set-WiaProp $item 6154 $brightness }}
if ($contrast -ne 0) {{ Set-WiaProp $item 6155 $contrast }}

# Pętla skanowania (dla ADF: wiele stron, dla Flatbed: jedna)
# isFlatbed = nie ma flagi FEEDER (0x001) ustawionej w DHS
$isFlatbed = -not (($dhs -band 0x001) -ne 0)
$savedFiles = @()
$idx = 1
$maxPages = if ($pages -gt 0) {{ $pages }} else {{ 100 }}

while ($idx -le $maxPages) {{
    try {{
        $img = $item.Transfer($fmtGuid)
    }} catch {{
        # Brak więcej stron w ADF lub błąd urządzenia
        if ($idx -eq 1) {{
            Write-Output ('ERROR: Skanowanie nieudane: ' + $_.Exception.Message)
            exit 4
        }}
        break
    }}
    $outPath = Join-Path $outDir ("page_{{0:D3}}.$ext" -f $idx)
    if (Test-Path $outPath) {{ Remove-Item $outPath -Force }}
    $img.SaveFile($outPath)
    $savedFiles += $outPath
    $idx++
    # Dla Flatbed (szyba): tylko jedna strona — przerwij pętlę
    if ($isFlatbed) {{ break }}
    Start-Sleep -Milliseconds 200
}}

# Output: lista zapisanych plików (JSON)
@{{ files = $savedFiles; pages = $savedFiles.Count }} | ConvertTo-Json -Compress
'''


def list_devices() -> dict:
    """Zwraca listę dostępnych skanerów lub błąd."""
    if not IS_WINDOWS:
        return {'success': False, 'error': 'WIA dostępne tylko na Windows', 'devices': []}
    if not PS_AVAILABLE:
        return {'success': False, 'error': 'PowerShell niedostępny', 'devices': []}
    try:
        out = subprocess.run(
            ['powershell', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', PS_LIST_DEVICES],
            capture_output=True, text=True, timeout=15
        )
        text = (out.stdout or '').strip()
        if text.startswith('ERROR'):
            return {'success': False, 'error': text, 'devices': []}
        if not text:
            return {'success': True, 'devices': []}
        try:
            data = json.loads(text)
            if isinstance(data, dict):
                data = [data]
            return {'success': True, 'devices': data}
        except json.JSONDecodeError as e:
            return {'success': False, 'error': f'Parsowanie odpowiedzi WIA: {e} (stdout={text[:200]})', 'devices': []}
    except subprocess.TimeoutExpired:
        return {'success': False, 'error': 'Timeout listy urządzeń (15s)', 'devices': []}
    except Exception as e:
        return {'success': False, 'error': str(e), 'devices': []}


def scan_document(device_id: str, params: dict) -> dict:
    """Skanuje dokument z parametrami. Zwraca {'success', 'files': [paths], 'pages'}.

    params:
        dpi: 100|200|300|400|600
        color: 'color'|'gray'|'bw'
        source: 'flatbed'|'feeder'|'duplex'
        format: 'jpg'|'png'|'tiff'|'bmp'
        pages: int (0 = wszystkie z ADF)
        brightness: -1000..1000
        contrast: -1000..1000
        combine_pdf: bool (jeśli True, wszystkie strony łączone w jeden PDF)
    """
    if not IS_WINDOWS or not PS_AVAILABLE:
        return {'success': False, 'error': 'WIA niedostępne (Windows+PowerShell wymagane)'}

    # Folder tymczasowy na strony jednego skanu
    session_id = 'scan_' + datetime.now().strftime('%Y%m%d_%H%M%S') + '_' + uuid.uuid4().hex[:6]
    session_dir = SCAN_TMP_DIR / session_id
    session_dir.mkdir(exist_ok=True)

    script = _build_scan_script(device_id, params, str(session_dir))
    timeout = int(params.get('timeout', 120))

    try:
        out = subprocess.run(
            ['powershell', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', script],
            capture_output=True, text=True, timeout=timeout
        )
    except subprocess.TimeoutExpired:
        return {'success': False, 'error': f'Timeout skanowania ({timeout}s) — być może urządzenie zajęte'}

    stdout_text = (out.stdout or '').strip()
    stderr_text = (out.stderr or '').strip()

    # ZAPISZ pełny output do pliku debug (żeby user mógł sprawdzić co PS zwrócił)
    try:
        debug_file = session_dir / '_powershell_debug.log'
        debug_file.write_text(
            f'=== STDOUT ({len(stdout_text)} bajtów) ===\n{stdout_text}\n\n'
            f'=== STDERR ({len(stderr_text)} bajtów) ===\n{stderr_text}\n\n'
            f'=== EXIT CODE ===\n{out.returncode}\n\n'
            f'=== SCRIPT ===\n{script}',
            encoding='utf-8'
        )
    except Exception:
        pass

    if stdout_text.startswith('ERROR'):
        return {'success': False, 'error': stdout_text, 'stderr': stderr_text, 'debug_log': str(debug_file)}

    # Parsuj JSON
    try:
        # Z PowerShella może przyjść mieszanka linii — bierz ostatnią linię JSON
        lines = [L for L in stdout_text.split('\n') if L.strip()]
        json_line = next((L for L in reversed(lines) if L.strip().startswith('{')), None)
        if not json_line:
            # Detalowy komunikat: pokaż stderr (jeśli jest) bo to często wiadomość parsera PS
            msg_parts = ['Brak JSON w wyjściu PS']
            if stderr_text:
                msg_parts.append(f'STDERR: {stderr_text[:500]}')
            if stdout_text:
                msg_parts.append(f'STDOUT: {stdout_text[:300]}')
            msg_parts.append(f'EXIT_CODE: {out.returncode}')
            msg_parts.append(f'log: {session_dir}/_powershell_debug.log')
            return {'success': False, 'error': ' | '.join(msg_parts), 'stderr': stderr_text}
        data = json.loads(json_line)
        files = data.get('files', [])
        if isinstance(files, str):
            files = [files]
        if not files:
            return {'success': False, 'error': 'Skan nie wyprodukował plików', 'stderr': stderr_text}

        # POST-PROCESSING: normalizacja formatu (driver HP MFP zwraca BMP gdy żądano JPG)
        requested_fmt = params.get('format', 'jpg').lower()
        files, conv_log = _normalize_scan_files(files, requested_fmt)
        if conv_log:
            try:
                (session_dir / '_format_normalize.log').write_text(
                    '\n'.join(conv_log), encoding='utf-8'
                )
            except Exception:
                pass

        result = {'success': True, 'files': files, 'pages': len(files), 'session_dir': str(session_dir)}
        if conv_log:
            result['format_conversions'] = len([L for L in conv_log if 'konwersja' in L])

        # Opcjonalne łączenie wielu stron w jeden PDF (Pillow)
        if params.get('combine_pdf') and len(files) >= 1:
            try:
                from PIL import Image
                images = []
                for fp in files:
                    img = Image.open(fp)
                    if img.mode in ('RGBA', 'P'):
                        img = img.convert('RGB')
                    images.append(img)
                pdf_path = session_dir / 'scan.pdf'
                if len(images) == 1:
                    images[0].save(str(pdf_path), 'PDF', resolution=int(params.get('dpi', 300)))
                else:
                    images[0].save(str(pdf_path), 'PDF', resolution=int(params.get('dpi', 300)),
                                   save_all=True, append_images=images[1:])
                result['pdf_path'] = str(pdf_path)
            except Exception as e:
                result['pdf_error'] = f'PDF combine: {e}'

        return result
    except Exception as e:
        return {'success': False, 'error': f'Parsing: {e}', 'stdout': stdout_text[:500], 'stderr': stderr_text[:500]}


def _build_dialog_script(out_dir: str) -> str:
    """Buduje PowerShell skrypt dla dialogu Windows ze wstrzykniętą ścieżką.

    Przekazywanie pozycyjnych argumentów po `-Command "<script>"` NIE DZIAŁA — PowerShell
    ignoruje je. Zamiast `param()` wstrzykujemy ścieżkę bezpośrednio jak w _build_scan_script.

    Sekwencja:
    1. ShowSelectDevice — user wybiera skaner z natywnego dialogu Windows
    2. ShowDeviceProperties — opcjonalnie pokazuje GUI parametrów skanu
    3. Pętla Transfer — programowy multi-page scan z ADF (każda strona = osobny plik)
    """
    out_dir_ps = out_dir.replace('\\', '\\\\')
    return f'''
$ErrorActionPreference = 'Stop'
$outDir = "{out_dir_ps}"
$fmtJpg = "{{B96B3CAE-0728-11D3-9D7B-0000F81EF32E}}"

try {{
    $cd = New-Object -ComObject WIA.CommonDialog
}} catch {{
    Write-Output 'ERROR: Brak WIA.CommonDialog'
    exit 2
}}

try {{
    # Dialog Windows: wybór urządzenia (jeśli kilka) + ewentualnie konfiguracja
    $device = $cd.ShowSelectDevice(1, $false, $false)
    if ($device -eq $null) {{ Write-Output 'CANCEL'; exit 0 }}

    # Pokaż natywne właściwości skanu (DPI, kolor, źródło, duplex itd.)
    # $false = nie wymuszaj wyboru itemu — dialog pozwala userowi skonfigurować
    try {{
        $item = $cd.ShowSelectItems($device, 1, 0, $false, [ref]$null)
        if ($item -eq $null -or $item.Count -eq 0) {{ Write-Output 'CANCEL'; exit 0 }}
        $scanItem = $item.Item(1)
    }} catch {{
        # Fallback — bezpośrednie pobranie pierwszego itemu
        $scanItem = $device.Items.Item(1)
    }}

    $ts = Get-Date -Format 'yyyyMMdd_HHmmss'
    $savedFiles = @()
    $idx = 1

    while ($idx -le 100) {{
        try {{
            $img = $scanItem.Transfer($fmtJpg)
        }} catch {{
            # Brak więcej stron w ADF — to oczekiwane zachowanie po ostatniej kartce
            if ($idx -eq 1) {{
                Write-Output ('ERROR: ' + $_.Exception.Message)
                exit 3
            }}
            break
        }}
        if ($img -eq $null) {{ break }}
        $outPath = Join-Path $outDir ("scan_dialog_${{ts}}_{{0:D3}}.jpg" -f $idx)
        if (Test-Path $outPath) {{ Remove-Item $outPath -Force }}
        $img.SaveFile($outPath)
        $savedFiles += $outPath
        $idx++
        Start-Sleep -Milliseconds 200
    }}

    if ($savedFiles.Count -eq 0) {{
        Write-Output 'ERROR: Skan nie wyprodukował plików'
        exit 4
    }}
    @{{ files = $savedFiles; pages = $savedFiles.Count }} | ConvertTo-Json -Compress
}} catch {{
    Write-Output ('ERROR: ' + $_.Exception.Message)
    exit 3
}}
'''


def scan_with_dialog() -> dict:
    """Otwiera natywny dialog Windows do skanowania (fallback gdy WIA programowo nie pasuje)."""
    if not IS_WINDOWS or not PS_AVAILABLE:
        return {'success': False, 'error': 'WIA niedostępne'}
    session_id = 'scan_dialog_' + datetime.now().strftime('%Y%m%d_%H%M%S')
    session_dir = SCAN_TMP_DIR / session_id
    session_dir.mkdir(exist_ok=True)
    script = _build_dialog_script(str(session_dir))
    try:
        out = subprocess.run(
            ['powershell', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', script],
            capture_output=True, text=True, timeout=300  # 5 min na dialog
        )
    except subprocess.TimeoutExpired:
        return {'success': False, 'error': 'Timeout dialogu skanowania (5 min)'}
    text = (out.stdout or '').strip()
    stderr_text = (out.stderr or '').strip()

    # Debug log
    try:
        (session_dir / '_dialog_debug.log').write_text(
            f'=== STDOUT ===\n{text}\n\n=== STDERR ===\n{stderr_text}\n\n'
            f'=== EXIT ===\n{out.returncode}\n\n=== SCRIPT ===\n{script}',
            encoding='utf-8'
        )
    except Exception:
        pass

    if text == 'CANCEL':
        return {'success': False, 'cancelled': True, 'error': 'Anulowano przez użytkownika'}
    if text.startswith('ERROR'):
        return {'success': False, 'error': text, 'stderr': stderr_text}
    try:
        lines = [L for L in text.split('\n') if L.strip()]
        json_line = next((L for L in reversed(lines) if L.strip().startswith('{')), None)
        if not json_line:
            return {'success': False, 'error': f'Brak JSON: {text[:200]}', 'stderr': stderr_text}
        data = json.loads(json_line)
        files = data.get('files', [])
        if isinstance(files, str):
            files = [files]

        # Post-processing: konwersja BMP->JPEG jeśli driver zignorował fmtGuid
        files, conv_log = _normalize_scan_files(files, 'jpg')
        if conv_log:
            try:
                (session_dir / '_format_normalize.log').write_text(
                    '\n'.join(conv_log), encoding='utf-8'
                )
            except Exception:
                pass

        return {'success': True, 'files': files, 'pages': len(files), 'session_dir': str(session_dir)}
    except Exception as e:
        return {'success': False, 'error': f'Parse: {e}', 'stderr': stderr_text}


def cleanup_session(session_dir: str) -> None:
    """Usuwa folder tymczasowy po przeniesieniu plików do repo."""
    try:
        import shutil
        p = Path(session_dir)
        if p.exists() and p.is_dir() and SCAN_TMP_DIR in p.parents or p.parent == SCAN_TMP_DIR:
            shutil.rmtree(p, ignore_errors=True)
    except Exception:
        pass


# ─── STAGING — podgląd i podział skanu na pliki ──────────────────
THUMB_SIZE = (180, 240)  # miniatura


def make_thumbnail(src_path: str, dst_path: str) -> bool:
    """Generuje miniaturę obrazu/strony PDF."""
    try:
        from PIL import Image
        img = Image.open(src_path)
        if img.mode not in ('RGB', 'L'):
            img = img.convert('RGB')
        img.thumbnail(THUMB_SIZE, Image.LANCZOS if hasattr(Image, 'LANCZOS') else 1)
        img.save(dst_path, 'JPEG', quality=70)
        return True
    except Exception:
        return False


def is_blank_page(image_path: str, dark_threshold: float = 0.0002,
                  brightness_max: int = 180) -> bool:
    """Detekcja pustej strony — liczy nie-białe piksele (tekst, znaki) na obrazie.

    Strona uznawana za pustą gdy <0.05% pikseli ma jasność < 180.

    Próg <180 (nie <80) jest konieczny bo skanery eSCL HP MFP zwracają tekst jako
    SZARY (najczarniejsze piksele tekstu mają wartość 100-160, nie 0-50 jak w
    tradycyjnym czarnym tekście). To efekt:
    - JPEG kompresji (anti-aliasing pikseli tekstu)
    - Shading calibration skanera (kompensacja oświetlenia)
    - Thumbnail resize (uśrednienie pixeli tekstu z białym tłem)

    Empirycznie potwierdzone na rzeczywistym skanie 30 stron (HP E87660 eSCL):
    - Puste strony: ratio <180 = 0.00000 (zero pikseli niebiałych)
    - Strony z tekstem: ratio <180 = 0.00046 - 0.02159 (od minimum 0.05%)
    - Threshold 0.0005 (0.05%) daje idealną separację bez fałszywych pozytywów.

    Stosowane w stagingu — wynik to TYLKO SUGESTIA (badge "⚪ pusta"), użytkownik
    decyduje czy odrzucić stronę. Nie kasuje automatycznie.
    """
    try:
        from PIL import Image
        img = Image.open(image_path).convert('L')
        img.thumbnail((400, 600))
        pixels = list(img.getdata())
        if not pixels:
            return False
        dark = sum(1 for p in pixels if p < brightness_max)
        ratio = dark / len(pixels)
        return ratio < dark_threshold
    except Exception:
        return False


def ocr_page_quick(image_path: str, lang: str = 'pol+eng') -> str:
    """Szybki OCR pojedynczej strony — używa pytesseract + auto-ścieżki Tesseract."""
    try:
        import skaner as _sk
        _sk._ensure_pytesseract_configured()
        import pytesseract
        from PIL import Image
        text = pytesseract.image_to_string(Image.open(image_path), lang=lang)
        return (text or '').strip()
    except Exception as e:
        return f'[OCR błąd: {e}]'


def stage_session_info(session_dir: str, detect_blanks: bool = True) -> dict:
    """Zwraca informacje o sesji skanu + generuje brakujące miniatury + auto-detekcja pustych stron."""
    p = Path(session_dir)
    if not p.exists() or not p.is_dir():
        return {'success': False, 'error': 'Sesja nie znaleziona'}
    image_exts = {'.jpg', '.jpeg', '.png', '.bmp', '.tif', '.tiff'}
    pages = []
    for fp in sorted(p.iterdir()):
        if fp.suffix.lower() not in image_exts:
            continue
        if fp.name.startswith('thumb_'):
            continue
        # Wygeneruj miniaturę jeśli brak
        thumb_path = p / ('thumb_' + fp.stem + '.jpg')
        if not thumb_path.exists():
            make_thumbnail(str(fp), str(thumb_path))
        # Detekcja pustej strony (opcjonalna)
        blank = is_blank_page(str(fp)) if detect_blanks else False
        pages.append({
            'n': len(pages) + 1,
            'filename': fp.name,
            'thumb': thumb_path.name if thumb_path.exists() else '',
            'blank_detected': blank,
        })
    return {
        'success': True,
        'session_id': p.name,
        'session_dir': str(p),
        'pages': pages,
        'total_pages': len(pages),
        'blank_pages': [p['n'] for p in pages if p.get('blank_detected')],
    }


def stage_rotate_page(session_id: str, page_filename: str, degrees: int) -> dict:
    """Obróć pojedynczą stronę w sesji stagingu (źródłowy obraz + miniatura)."""
    try:
        from PIL import Image
        session_dir = SCAN_TMP_DIR / session_id
        if not session_dir.exists():
            return {'success': False, 'error': 'Sesja nie znaleziona'}
        src = session_dir / page_filename
        if not src.exists():
            return {'success': False, 'error': 'Strona nie znaleziona'}
        # Obrót oryginału
        img = Image.open(str(src))
        rotated = img.rotate(-degrees, expand=True, fillcolor='white' if img.mode == 'RGB' else 255)
        rotated.save(str(src))
        # Regeneruj miniaturę
        thumb_path = session_dir / ('thumb_' + src.stem + '.jpg')
        make_thumbnail(str(src), str(thumb_path))
        return {'success': True, 'rotated_by': degrees}
    except Exception as e:
        return {'success': False, 'error': str(e)}


def stage_ocr_page(session_id: str, page_filename: str, lang: str = 'pol+eng') -> dict:
    """Szybki OCR pojedynczej strony — do podglądu w stagingu."""
    session_dir = SCAN_TMP_DIR / session_id
    if not session_dir.exists():
        return {'success': False, 'error': 'Sesja nie znaleziona'}
    src = session_dir / page_filename
    if not src.exists():
        return {'success': False, 'error': 'Strona nie znaleziona'}
    text = ocr_page_quick(str(src), lang=lang)
    return {'success': True, 'text': text, 'lang': lang}


def stage_delete_page(session_id: str, page_filename: str) -> dict:
    """Trwale usuwa stronę z sesji stagingu (oryginał + miniatura)."""
    session_dir = SCAN_TMP_DIR / session_id
    if not session_dir.exists():
        return {'success': False, 'error': 'Sesja nie znaleziona'}
    src = session_dir / page_filename
    if not src.exists():
        return {'success': False, 'error': 'Strona nie znaleziona'}
    try:
        thumb_path = session_dir / ('thumb_' + src.stem + '.jpg')
        src.unlink()
        if thumb_path.exists():
            thumb_path.unlink()
        return {'success': True}
    except Exception as e:
        return {'success': False, 'error': str(e)}


def stage_serve_page(session_id: str, page_filename: str, kind: str = 'thumb') -> Optional[Path]:
    """Zwraca ścieżkę do pliku strony (thumb lub full)."""
    session_dir = SCAN_TMP_DIR / session_id
    if not session_dir.exists() or not session_dir.is_dir():
        return None
    target = session_dir / page_filename
    if not target.exists():
        return None
    # Bezpieczeństwo — plik musi być w session_dir
    try:
        target.resolve().relative_to(session_dir.resolve())
    except ValueError:
        return None
    return target


def stage_save_groups(session_id: str, groups: list, save_upload_fn=None,
                     pillow_combine_pdf=True) -> dict:
    """Bierze definicję grup (każda grupa to plik docelowy) i tworzy pliki.

    groups: [
        {
            'nazwa': str,                # nazwa pliku (bez rozszerzenia)
            'format': 'pdf'|'docx'|'jpg'|'png'|'tiff',
            'pages': [1, 2, 3, ...],     # 1-indexed numery stron z sesji
            'notatka': str,
            'sprawa_id': str (opcjonalne),
            'kategoria': str (opcjonalne),
        }, ...
    ]

    save_upload_fn — callback skaner.save_upload (file_name, bytes, mime) -> entry

    Zwraca {'success', 'created': [{upload_id, plik, format, pages, sprawa_id}]}.
    """
    session_dir = SCAN_TMP_DIR / session_id
    if not session_dir.exists():
        return {'success': False, 'error': 'Sesja nie znaleziona'}

    # Znajdź wszystkie strony (sortowane po nazwie)
    image_exts = {'.jpg', '.jpeg', '.png', '.bmp', '.tif', '.tiff'}
    all_pages = []
    for fp in sorted(session_dir.iterdir()):
        if fp.suffix.lower() in image_exts and not fp.name.startswith('thumb_'):
            all_pages.append(fp)

    if not all_pages:
        return {'success': False, 'error': 'Brak stron w sesji'}

    created = []
    for g in groups:
        nazwa = (g.get('nazwa') or 'skan').strip()
        fmt = (g.get('format') or 'pdf').lower()
        page_nums = g.get('pages', [])
        if not page_nums:
            continue
        # Pobierz właściwe pliki stron
        src_files = []
        for pn in page_nums:
            idx = pn - 1
            if 0 <= idx < len(all_pages):
                src_files.append(all_pages[idx])
        if not src_files:
            continue

        # Bezpieczna nazwa pliku
        nazwa_safe = re.sub(r'[^A-Za-z0-9._\- ąćęłńóśźżĄĆĘŁŃÓŚŹŻ]+', '_', nazwa)[:80]

        try:
            data = None
            ext = ''
            if fmt == 'pdf':
                from PIL import Image
                images = []
                for fp in src_files:
                    img = Image.open(str(fp))
                    if img.mode in ('RGBA', 'P'):
                        img = img.convert('RGB')
                    images.append(img)
                import io as _io
                buf = _io.BytesIO()
                if len(images) == 1:
                    images[0].save(buf, 'PDF', resolution=300)
                else:
                    images[0].save(buf, 'PDF', resolution=300, save_all=True, append_images=images[1:])
                data = buf.getvalue()
                ext = '.pdf'
            elif fmt == 'docx':
                # DOCX z OCR-em treści (jeśli pdfplumber/Tesseract dostępne)
                # Najpierw zrób PDF, później osadź obraz/tekst
                from PIL import Image
                import io as _io
                try:
                    from docx_minimal import build_docx
                except Exception:
                    return {'success': False, 'error': 'Brak modułu docx_minimal'}
                blocks = [{'type': 'h1', 'text': nazwa_safe}]
                blocks.append({'type': 'p_right', 'text': f'Skan {len(src_files)} stron · {datetime.now().strftime("%Y-%m-%d %H:%M")}'})
                blocks.append({'type': 'spacer', 'text': ''})
                if g.get('notatka'):
                    blocks.append({'type': 'h2', 'text': 'Notatka operatora'})
                    blocks.append({'type': 'p', 'text': g['notatka']})
                blocks.append({'type': 'h2', 'text': 'Treść skanu'})
                blocks.append({'type': 'p', 'text': f'Skan zawiera {len(src_files)} stron — pliki obrazowe przechowywane oddzielnie. Uruchom OCR po imporcie żeby uzyskać tekst pełny.'})
                data = build_docx(blocks)
                ext = '.docx'
            elif fmt in ('jpg', 'jpeg', 'png', 'tiff', 'tif', 'bmp'):
                if len(src_files) == 1:
                    src = src_files[0]
                    data = src.read_bytes()
                    # Konwersja jeśli rozszerzenie się różni
                    if src.suffix.lower().lstrip('.') != fmt.replace('jpg', 'jpeg').replace('tif', 'tiff'):
                        from PIL import Image
                        import io as _io
                        img = Image.open(str(src))
                        if img.mode in ('RGBA', 'P') and fmt in ('jpg', 'jpeg'):
                            img = img.convert('RGB')
                        buf = _io.BytesIO()
                        out_fmt = {'jpg': 'JPEG', 'jpeg': 'JPEG', 'png': 'PNG', 'tiff': 'TIFF', 'tif': 'TIFF', 'bmp': 'BMP'}[fmt]
                        img.save(buf, out_fmt)
                        data = buf.getvalue()
                    ext = '.' + fmt
                else:
                    # Multi-page TIFF lub seria — bierzemy TIFF z save_all
                    if fmt in ('tiff', 'tif'):
                        from PIL import Image
                        import io as _io
                        imgs = [Image.open(str(fp)) for fp in src_files]
                        buf = _io.BytesIO()
                        imgs[0].save(buf, 'TIFF', save_all=True, append_images=imgs[1:])
                        data = buf.getvalue()
                        ext = '.tiff'
                    else:
                        # JPG/PNG wielostronicowy: zapis jako PDF (rozsądny fallback)
                        from PIL import Image
                        import io as _io
                        images = []
                        for fp in src_files:
                            img = Image.open(str(fp))
                            if img.mode in ('RGBA', 'P'):
                                img = img.convert('RGB')
                            images.append(img)
                        buf = _io.BytesIO()
                        images[0].save(buf, 'PDF', resolution=300, save_all=True, append_images=images[1:])
                        data = buf.getvalue()
                        ext = '.pdf'
            else:
                return {'success': False, 'error': f'Nieznany format: {fmt}'}

            # Zapis do repo skanera
            if not save_upload_fn:
                return {'success': False, 'error': 'Brak save_upload_fn'}
            mime_map = {'.pdf': 'application/pdf', '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
                       '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png',
                       '.tiff': 'image/tiff', '.tif': 'image/tiff', '.bmp': 'image/bmp'}
            entry = save_upload_fn(nazwa_safe + ext, data, mime_map.get(ext, ''))
            created.append({
                'upload_id': entry['id'],
                'oryg_nazwa': entry['oryg_nazwa'],
                'format': fmt,
                'pages_count': len(src_files),
                'pages': page_nums,
                'sprawa_id': g.get('sprawa_id', ''),
                'notatka': g.get('notatka', ''),
                'kategoria': g.get('kategoria', ''),
            })
        except Exception as e:
            return {'success': False, 'error': f'Błąd dla "{nazwa}": {e}', 'created_so_far': created}

    return {'success': True, 'created': created}


# ─── SMOKE TEST ──────────────────────────────────────────────────
if __name__ == '__main__':
    print(f'Windows: {IS_WINDOWS}, PowerShell: {PS_AVAILABLE}')
    print()
    print('=== Lista skanerów ===')
    r = list_devices()
    print(json.dumps(r, indent=2, ensure_ascii=False))
