#!/usr/bin/env python3
# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""DANACO Hub — Skanowanie przez eSCL/AirScan (REST API HP MFP).

Alternatywa dla WIA — daje wyniki IDENTYCZNE z HP Smart, bo używa tego samego
protokołu (eSCL/Mopria PWG 5100.17). Naprawa fundamentalna: WIA driver HP MFP
ignorował shading calibration i intent, zwracając szum sensora zamiast tekstu.
eSCL używa wbudowanego pipeline'u naświetlania skanera identycznie jak fabryczne HP Smart.

Endpointy eSCL:
- GET  /eSCL/ScannerCapabilities — możliwości urządzenia
- GET  /eSCL/ScannerStatus      — stan (Idle/Processing, AdfLoaded/Empty)
- POST /eSCL/ScanJobs           — utwórz nowy job (XML body) → 201 + Location
- GET  <jobUrl>/NextDocument    — pobierz strony (PDF lub JPEG); 404/410 = koniec
- DELETE <jobUrl>               — anuluj job

Format wynikowy zgodny z skaner_device.scan_document — można podmienić w pipeline:
    {'success': True, 'files': [path,...], 'pages': N, 'session_dir': str, 'backend': 'escl'}
"""
import os
import re
import zlib
import time
import uuid
import tempfile
import urllib.request
import urllib.error
from datetime import datetime
from pathlib import Path


# Lokalizacja sesji skanu — ta sama co skaner_device.py (poza OneDrive)
_TMP_OVERRIDE = os.environ.get('DANACO_SCAN_TMP_DIR')
SCAN_TMP_DIR = (
    Path(_TMP_OVERRIDE) if _TMP_OVERRIDE
    else Path(tempfile.gettempdir()) / 'DanacoHub_skaner'
)
try:
    SCAN_TMP_DIR.mkdir(parents=True, exist_ok=True)
except Exception:
    pass


# ============================================================================
# Discovery / status
# ============================================================================

def escl_check(ip: str, timeout: int = 5) -> dict:
    """Sprawdź czy eSCL działa pod danym IP. Zwróć model/uuid/capabilities."""
    try:
        url = f'http://{ip}/eSCL/ScannerCapabilities'
        resp = urllib.request.urlopen(url, timeout=timeout)
        xml = resp.read().decode('utf-8', errors='replace')

        model = re.search(r'<pwg:MakeAndModel>(.+?)</pwg:MakeAndModel>', xml)
        serial = re.search(r'<pwg:SerialNumber>(.+?)</pwg:SerialNumber>', xml)
        ver = re.search(r'<pwg:Version>(.+?)</pwg:Version>', xml)
        uuid_m = re.search(r'<scan:UUID>(.+?)</scan:UUID>', xml)

        has_adf_simplex = '<scan:AdfSimplexInputCaps>' in xml
        has_adf_duplex = '<scan:AdfDuplexInputCaps>' in xml
        has_platen = '<scan:PlatenInputCaps>' in xml

        # Wyciągnij obsługiwane formaty
        formats = list(set(re.findall(r'<scan:DocumentFormatExt>(.+?)</scan:DocumentFormatExt>', xml)))
        color_modes = list(set(re.findall(r'<scan:ColorMode>(.+?)</scan:ColorMode>', xml)))
        resolutions = sorted(set(int(r) for r in re.findall(r'<scan:XResolution>(\d+)</scan:XResolution>', xml)))

        return {
            'success': True,
            'ip': ip,
            'model': model.group(1) if model else '?',
            'serial': serial.group(1) if serial else '?',
            'uuid': uuid_m.group(1) if uuid_m else '',
            'escl_version': ver.group(1) if ver else '?',
            'has_platen': has_platen,
            'has_adf': has_adf_simplex or has_adf_duplex,
            'has_duplex': has_adf_duplex,
            'supported_formats': formats,
            'supported_colors': color_modes,
            'supported_dpi': resolutions,
        }
    except urllib.error.HTTPError as e:
        return {'success': False, 'ip': ip, 'error': f'HTTP {e.code}: {e.reason}'}
    except urllib.error.URLError as e:
        return {'success': False, 'ip': ip, 'error': f'Brak połączenia: {e.reason}'}
    except Exception as e:
        return {'success': False, 'ip': ip, 'error': str(e)}


def escl_status(ip: str, timeout: int = 5) -> dict:
    """Stan skanera: Idle/Processing + AdfLoaded/Empty."""
    try:
        url = f'http://{ip}/eSCL/ScannerStatus'
        resp = urllib.request.urlopen(url, timeout=timeout)
        xml = resp.read().decode('utf-8', errors='replace')
        state = re.search(r'<pwg:State>(.+?)</pwg:State>', xml)
        adf = re.search(r'<scan:AdfState>(.+?)</scan:AdfState>', xml)
        jobs = re.findall(r'<scan:JobInfo>.*?<pwg:JobUri>(.+?)</pwg:JobUri>.*?<pwg:JobState>(.+?)</pwg:JobState>',
                          xml, re.DOTALL)
        return {
            'success': True,
            'state': state.group(1) if state else '?',
            'adf_state': adf.group(1) if adf else '?',
            'active_jobs': [{'uri': j[0], 'state': j[1]} for j in jobs],
        }
    except Exception as e:
        return {'success': False, 'error': str(e)}


# ============================================================================
# Scan
# ============================================================================

def _build_scan_settings(params: dict) -> str:
    """Buduj XML ScanSettings dla eSCL.

    Używamy A4 PORTRAIT (2480 × 3508 px @ 300 DPI) — taki sam rozmiar jak HP Smart.
    NIE próbujemy auto-detect przez max sensor area, bo HP MFP z ADF crashuje gdy
    Height > fizyczna długość papieru (ADF przewija papier długością równą podanej
    wysokości → 88 cm dla A4 daje błąd mechaniczny i wymaga restartu sprzętu).

    Orientację (portrait vs landscape) rozwiązujemy POST-SCAN przez Tesseract OSD —
    auto-rotate każdej strony na podstawie analizy tekstu.

    Opcjonalnie user może zmienić papier przez `paper_format`:
        'a4_portrait' (default), 'a4_landscape', 'letter', 'legal'
    """
    dpi = int(params.get('dpi', 300))
    color = (params.get('color') or 'gray').lower()  # gray|color|bw
    source = (params.get('source') or 'duplex').lower()  # flatbed|feeder|duplex
    content_type = params.get('content_type') or 'Text'  # Text|Photo|TextAndPhoto
    paper = (params.get('paper_format') or 'a4_portrait').lower()

    color_mode = {
        'color': 'RGB24',
        'gray': 'Grayscale8',
        'grayscale': 'Grayscale8',
        'bw': 'BlackAndWhite1',
    }.get(color, 'Grayscale8')

    if source == 'flatbed':
        input_source, duplex = 'Platen', 'false'
    elif source == 'feeder':
        input_source, duplex = 'Feeder', 'false'
    else:  # duplex (default)
        input_source, duplex = 'Feeder', 'true'

    # Wymiary papieru @ DPI (cale × DPI)
    PAPER_SIZES = {
        'a4_portrait':  (8.27, 11.69),
        'a4_landscape': (11.69, 8.27),
        'letter':       (8.5, 11.0),
        'legal':        (8.5, 14.0),
    }
    w_in, h_in = PAPER_SIZES.get(paper, PAPER_SIZES['a4_portrait'])
    width_px = int(round(dpi * w_in))
    height_px = int(round(dpi * h_in))

    return f'''<?xml version="1.0" encoding="UTF-8"?>
<scan:ScanSettings xmlns:pwg="http://www.pwg.org/schemas/2010/12/sm" xmlns:scan="http://schemas.hp.com/imaging/escl/2011/05/03">
<pwg:Version>2.9</pwg:Version>
<pwg:ScanRegions>
<pwg:ScanRegion>
<pwg:Height>{height_px}</pwg:Height>
<pwg:Width>{width_px}</pwg:Width>
<pwg:XOffset>0</pwg:XOffset>
<pwg:YOffset>0</pwg:YOffset>
</pwg:ScanRegion>
</pwg:ScanRegions>
<pwg:InputSource>{input_source}</pwg:InputSource>
<scan:Duplex>{duplex}</scan:Duplex>
<scan:ColorMode>{color_mode}</scan:ColorMode>
<scan:DocumentFormatExt>application/pdf</scan:DocumentFormatExt>
<scan:XResolution>{dpi}</scan:XResolution>
<scan:YResolution>{dpi}</scan:YResolution>
<scan:ContentType>{content_type}</scan:ContentType>
</scan:ScanSettings>'''


def _get_scanner_max_dimensions(ip: str, source: str) -> tuple:
    """Pobierz MaxWidth/MaxHeight z capabilities dla danego źródła (ADF vs Platen)."""
    try:
        url = f'http://{ip}/eSCL/ScannerCapabilities'
        resp = urllib.request.urlopen(url, timeout=5)
        xml = resp.read().decode('utf-8', errors='replace')
        # Wybierz odpowiednią sekcję
        if source in ('feeder', 'duplex'):
            section_re = re.compile(
                r'<scan:AdfDuplexInputCaps>(.+?)</scan:AdfDuplexInputCaps>' if source == 'duplex'
                else r'<scan:AdfSimplexInputCaps>(.+?)</scan:AdfSimplexInputCaps>',
                re.DOTALL
            )
        else:
            section_re = re.compile(r'<scan:PlatenInputCaps>(.+?)</scan:PlatenInputCaps>', re.DOTALL)
        m = section_re.search(xml)
        section = m.group(1) if m else xml
        max_w = re.search(r'<scan:MaxWidth>(\d+)</scan:MaxWidth>', section)
        max_h = re.search(r'<scan:MaxHeight>(\d+)</scan:MaxHeight>', section)
        if max_w and max_h:
            return (int(max_w.group(1)), int(max_h.group(1)))
    except Exception:
        pass
    return (None, None)


def escl_scan(ip: str, params: dict) -> dict:
    """Wykonaj skan eSCL. Zwróć strukturę zgodną z skaner_device.scan_document.

    params:
        dpi: 100|200|300|400|600 (default 300)
        color: 'color'|'gray'|'bw' (default 'gray')
        source: 'flatbed'|'feeder'|'duplex' (default 'duplex')
        content_type: 'Text'|'Photo'|'TextAndPhoto' (default 'Text')
        timeout: int sekund per dokument (default 180)
    """
    base = f'http://{ip}'

    # Sesja
    session_id = 'escl_' + datetime.now().strftime('%Y%m%d_%H%M%S') + '_' + uuid.uuid4().hex[:6]
    session_dir = SCAN_TMP_DIR / session_id
    session_dir.mkdir(parents=True, exist_ok=True)

    # NIE używaj max dimensions! 3510×10620 (88 cm długość) dla ADF z A4 (29.7 cm)
    # powoduje że skaner próbuje skanować dużo dłuższy obszar niż papier — efekt:
    # firmware crash, zacięcie ADF, konieczność restartu sprzętu.
    # Używamy A4 portrait — to co działa w HP Smart.
    # Auto-rotate przez Tesseract OSD na poziomie post-processing rozwiąże orientację.
    settings = _build_scan_settings(params)
    try:
        (session_dir / '_request.xml').write_text(settings, encoding='utf-8')
    except Exception:
        pass

    # KROK 1: POST /eSCL/ScanJobs
    req = urllib.request.Request(
        f'{base}/eSCL/ScanJobs',
        data=settings.encode('utf-8'),
        headers={'Content-Type': 'text/xml'},
        method='POST'
    )
    try:
        resp = urllib.request.urlopen(req, timeout=30)
    except urllib.error.HTTPError as e:
        body = e.read()[:500].decode('utf-8', errors='replace') if e.fp else ''
        return {'success': False,
                'error': f'POST ScanJobs HTTP {e.code}: {e.reason}',
                'response_body': body,
                'session_dir': str(session_dir)}
    except urllib.error.URLError as e:
        return {'success': False, 'error': f'Brak połączenia z {ip}: {e.reason}',
                'session_dir': str(session_dir)}
    except Exception as e:
        return {'success': False, 'error': f'POST ScanJobs: {e}', 'session_dir': str(session_dir)}

    if resp.status != 201:
        return {'success': False, 'error': f'POST ScanJobs status {resp.status} (oczekiwano 201)',
                'session_dir': str(session_dir)}

    job_url = resp.headers.get('Location', '')
    if not job_url:
        return {'success': False, 'error': 'Brak Location header w odpowiedzi POST',
                'session_dir': str(session_dir)}
    if not job_url.startswith('http'):
        job_url = base + job_url

    # Zapisz job URL
    try:
        (session_dir / '_job_url.txt').write_text(job_url, encoding='utf-8')
    except Exception:
        pass

    # KROK 2: Pobierz NextDocument w pętli (retry na 503 = skaner się rozgrzewa)
    # WAŻNE: try/finally gwarantuje DELETE jobu przy każdym wyjściu z funkcji —
    # bez tego stuck job blokuje skaner i wymaga restartu sprzętu.
    next_url = f'{job_url}/NextDocument'
    received = []
    timeout_per_doc = int(params.get('timeout', 180))
    max_documents = 50  # zabezpieczenie przed infinite loop
    log_lines = []
    job_completed_cleanly = False  # czy ostatni GET zwrócił 404/410 (= naturalny koniec)
    error_to_return = None

    try:
        for doc_index in range(1, max_documents + 1):
            data = None
            retry = 0
            max_retry = 30  # 30 × ~3s = ~90s na pierwszy dokument (rozgrzewka)
            while retry < max_retry:
                try:
                    r = urllib.request.urlopen(next_url, timeout=timeout_per_doc)
                    data = r.read()
                    break
                except urllib.error.HTTPError as e:
                    if e.code in (404, 410):
                        # Koniec dokumentu — to oczekiwane (job sam zostaje completed)
                        log_lines.append(f'doc{doc_index}: HTTP {e.code} = koniec')
                        data = None
                        job_completed_cleanly = True
                        break
                    if e.code == 503:
                        retry += 1
                        wait = min(2 + retry // 3, 5)
                        log_lines.append(f'doc{doc_index}: 503 retry {retry}/{max_retry}, sleep {wait}s')
                        time.sleep(wait)
                        continue
                    # Inny HTTP error — przerwij
                    error_to_return = f'GET NextDocument HTTP {e.code}: {e.reason}'
                    break
                except Exception as e:
                    error_to_return = f'GET NextDocument: {e}'
                    break

            if error_to_return:
                break
            if data is None:
                break  # koniec
            if not data:
                log_lines.append(f'doc{doc_index}: pusty body, sleep 1s')
                time.sleep(1)
                continue
            log_lines.append(f'doc{doc_index}: pobrano {len(data):,}B')
            received.append(data)
    finally:
        # ZAWSZE wykonaj cleanup jobu jeśli nie zakończył się czysto (404/410).
        # Bez DELETE skaner trzyma blokadę → kolejne skany dostają 503 → restart sprzętu.
        if not job_completed_cleanly:
            try:
                req_del = urllib.request.Request(job_url, method='DELETE')
                urllib.request.urlopen(req_del, timeout=5)
                log_lines.append(f'cleanup: DELETE {job_url} OK')
            except Exception as e:
                log_lines.append(f'cleanup: DELETE {job_url} FAIL {e}')
        _save_log(session_dir, log_lines)

    if error_to_return:
        return {'success': False, 'error': error_to_return, 'session_dir': str(session_dir)}

    if not received:
        return {'success': False, 'error': 'Nie otrzymano żadnego dokumentu',
                'session_dir': str(session_dir)}

    # KROK 3: Wyciągnij JPEG-i z PDF (HP eSCL koduje jako FlateDecode+DCTDecode)
    all_jpegs = []
    raw_count_pdf = 0
    raw_count_jpg = 0
    raw_count_other = 0

    for data in received:
        if data[:4] == b'%PDF':
            raw_count_pdf += 1
            jpegs = _pdf_extract_jpegs(data)
            all_jpegs.extend(jpegs)
        elif data[:3] == b'\xff\xd8\xff':
            raw_count_jpg += 1
            all_jpegs.append(data)
        else:
            raw_count_other += 1
            # Zapisz raw bin na wszelki wypadek
            (session_dir / f'_raw_{len(all_jpegs)+1:03d}.bin').write_bytes(data)

    if not all_jpegs:
        return {'success': False,
                'error': f'Brak wyciągnięcia JPEG (otrzymano PDF×{raw_count_pdf} JPG×{raw_count_jpg} other×{raw_count_other})',
                'session_dir': str(session_dir)}

    # KROK 4: Zapisz JPEG-i jako page_NNN.jpg
    saved_files = []
    for i, jpeg in enumerate(all_jpegs, start=1):
        out_path = session_dir / f'page_{i:03d}.jpg'
        out_path.write_bytes(jpeg)
        saved_files.append(str(out_path))

    # KROK 5a: Auto-crop pustego tła. HP MFP ADF zwraca obraz pełnej długości sensora
    # (17.2 cala = 5160 px) niezależnie od ScanRegion. Kartka A4 (11.69 cala) zajmuje
    # tylko ~68% obrazu, reszta to puste tło sensora. Crop'ujemy do obszaru treści.
    crop_count = 0
    if params.get('auto_crop', True):
        crop_count, crop_log = _auto_crop_pages(saved_files)
        try:
            (session_dir / '_crop_log.txt').write_text(
                '\n'.join(crop_log), encoding='utf-8'
            )
        except Exception:
            pass

    # KROK 5b: Auto-rotate via Tesseract OSD (90°/180°/270°) jeśli włączone
    rotate_count = 0
    if params.get('auto_rotate', True):
        rotate_count, rotate_log = _auto_rotate_pages(saved_files)
        try:
            (session_dir / '_rotate_log.txt').write_text(
                '\n'.join(rotate_log), encoding='utf-8'
            )
        except Exception:
            pass

    return {
        'success': True,
        'files': saved_files,
        'pages': len(saved_files),
        'session_dir': str(session_dir),
        'backend': 'escl',
        'received_pdfs': raw_count_pdf,
        'received_jpgs': raw_count_jpg,
        'rotated_pages': rotate_count,
    }


def _auto_crop_pages(jpeg_paths: list) -> tuple:
    """Auto-crop pustego tła wokół treści dokumentu.

    HP MFP ADF zwraca obraz pełnej długości sensora (17.2" = 5160 px @ 300 DPI)
    niezależnie od ScanRegion. Kartka A4 (11.69") zajmuje tylko 68% obrazu — reszta
    to białe tło. Bez crop'u dokument jest "wyśrodkowany" w landscape obrazie i
    podgląd HTML wyświetla go jako za-szeroki/za-długi.

    Algorytm: threshold <220 (ciemniejsze niż lekko-szare tło) → getbbox()
    → crop z marginesem 50 px (bezpieczeństwo żeby nie obciąć drobnych elementów).
    """
    log = []
    try:
        from PIL import Image
    except ImportError:
        return 0, ['Pillow niedostepne']

    cropped_count = 0
    MARGIN = 50  # px bezpieczny margines wokół bbox

    for fp in jpeg_paths:
        tmp = fp + '.crop'
        try:
            import io as _io
            # Wczytaj cale bajty do pamieci — Pillow trzyma mmap do source nawet po
            # close(), co powoduje WinError 5 przy os.replace. BytesIO eliminuje handle.
            with open(fp, 'rb') as f:
                raw = f.read()
            src_img = Image.open(_io.BytesIO(raw))
            src_img.load()
            original_size = src_img.size

            # Threshold mask — gdzie są piksele ciemniejsze niż lekko-szare tło (220)
            gray = src_img.convert('L')
            mask = gray.point(lambda p: 255 if p < 220 else 0)
            bbox = mask.getbbox()

            if not bbox:
                # Cała strona jest "biała" — nie cropuj (zachowaj jako pustą)
                log.append(f'{Path(fp).name}: pusty content, bez crop')
                try:
                    src_img.close()
                except Exception:
                    pass
                del raw
                continue

            # Dodaj margines
            left, top, right, bottom = bbox
            left = max(0, left - MARGIN)
            top = max(0, top - MARGIN)
            right = min(src_img.width, right + MARGIN)
            bottom = min(src_img.height, bottom + MARGIN)
            new_bbox = (left, top, right, bottom)

            # Tylko crop jeśli rzeczywiście usuniemy ≥5% obrazu
            old_w, old_h = original_size
            new_w, new_h = right - left, bottom - top
            reduction = 1 - (new_w * new_h) / (old_w * old_h)
            if reduction < 0.05:
                log.append(f'{Path(fp).name}: bbox blisko pelnego obrazu ({reduction*100:.1f}% redukcja) — bez crop')
                try:
                    src_img.close()
                except Exception:
                    pass
                del raw
                continue

            cropped = src_img.crop(new_bbox)
            # Save do tmp
            cropped.save(tmp, 'JPEG', quality=88, optimize=True)
            # Zamknij wszystko przed replace
            try:
                src_img.close()
            except Exception:
                pass
            del raw
            os.replace(tmp, fp)
            cropped_count += 1
            log.append(
                f'{Path(fp).name}: {old_w}x{old_h} -> {new_w}x{new_h} '
                f'({reduction*100:.0f}% mniejszy)'
            )
        except Exception as e:
            try:
                if os.path.exists(tmp):
                    os.remove(tmp)
            except Exception:
                pass
            log.append(f'{Path(fp).name}: blad crop: {e}')

    return cropped_count, log


def _auto_rotate_pages(jpeg_paths: list) -> tuple:
    """Auto-detekcja orientacji każdej strony przez Tesseract OSD + obrót.

    Tesseract OSD (`--psm 0`) zwraca "Rotate: <degrees>" — kąt o który należy
    obrócić obraz żeby tekst był pionowo. Wartości: 0, 90, 180, 270.

    Wymaga zainstalowanego Tesseract — jeśli brak, pomija auto-rotate i zwraca 0.
    """
    import subprocess
    import shutil

    log = []
    # Spróbuj find_tesseract_exe z modułu skaner (zawiera fallback do typowych lokalizacji
    # Windows, bo Tesseract instalowany przez instalator HP/standalone często NIE jest w PATH)
    tess = None
    try:
        import skaner as _sk
        if hasattr(_sk, 'find_tesseract_exe'):
            tess = _sk.find_tesseract_exe()
    except Exception:
        pass
    if not tess:
        tess = shutil.which('tesseract')
    if not tess:
        # Awaryjnie sprawdź typowe lokalizacje Windows
        for p in [
            r'C:\Program Files\Tesseract-OCR\tesseract.exe',
            r'C:\Program Files (x86)\Tesseract-OCR\tesseract.exe',
        ]:
            if os.path.exists(p):
                tess = p
                break
    if not tess:
        log.append('Tesseract niedostępny — pomijam auto-rotate')
        return 0, log

    try:
        from PIL import Image
    except ImportError:
        log.append('Pillow niedostępne — pomijam auto-rotate')
        return 0, log

    rotated_count = 0
    for fp in jpeg_paths:
        try:
            # OSD na obrazie
            out = subprocess.run(
                [tess, fp, '-', '--psm', '0', '-l', 'osd'],
                capture_output=True, text=True, timeout=20,
                encoding='utf-8', errors='replace'
            )
            combined = (out.stdout or '') + '\n' + (out.stderr or '')
            m = re.search(r'Rotate:\s*(\d+)', combined)
            if not m:
                log.append(f'{Path(fp).name}: brak Rotate w OSD output')
                continue
            rotate_deg = int(m.group(1))
            if rotate_deg == 0:
                log.append(f'{Path(fp).name}: orientacja OK (0°)')
                continue

            # Obróć obraz przez Pillow
            import io as _io
            with open(fp, 'rb') as f:
                raw = f.read()
            img = Image.open(_io.BytesIO(raw))
            img.load()
            # Tesseract: "Rotate: 90" znaczy że obraz trzeba obrócić o -90° (CCW)
            # aby tekst stał pionowo. PIL.Image.rotate domyślnie obraca CCW dla
            # dodatnich wartości, więc rotujemy o (-rotate_deg) z expand=True.
            rotated = img.rotate(-rotate_deg, expand=True, resample=Image.BICUBIC)
            # Atomowy replace
            tmp = fp + '.rot'
            rotated.save(tmp, 'JPEG', quality=88, optimize=True)
            os.replace(tmp, fp)
            rotated_count += 1
            log.append(f'{Path(fp).name}: obrocono o {rotate_deg}°')
        except subprocess.TimeoutExpired:
            log.append(f'{Path(fp).name}: timeout OSD (20s)')
        except Exception as e:
            log.append(f'{Path(fp).name}: blad rotate: {e}')

    return rotated_count, log


def _save_log(session_dir: Path, lines: list):
    """Zapisz log etapów skanu."""
    try:
        (session_dir / '_escl_log.txt').write_text('\n'.join(lines), encoding='utf-8')
    except Exception:
        pass


# ============================================================================
# PDF parsing — wyciąganie JPEG-i
# ============================================================================

def _pdf_extract_jpegs(pdf_bytes: bytes) -> list:
    """Wyciągnij wszystkie JPEG-i z PDF.

    HP eSCL koduje obrazy jako Filter [/FlateDecode /DCTDecode]:
    surowe bajty strumienia = zlib(jpeg_bytes). Trzeba zdekompresować zlib.

    Inne implementacje mogą używać samego /DCTDecode (czysty JPEG) — wtedy
    bajty strumienia to bezpośrednio JPEG.
    """
    out = []

    # Pattern 1: FlateDecode + DCTDecode (HP style)
    pattern_fd = re.compile(
        rb'/Type\s*/XObject\s*/Subtype\s*/Image[^>]*?'
        rb'/Length\s+(\d+)[^>]*?'
        rb'/Filter\s*\[\s*/FlateDecode\s*/DCTDecode\s*\][^>]*?'
        rb'>>\s*stream[\r\n]+',
        re.DOTALL
    )
    for m in pattern_fd.finditer(pdf_bytes):
        length = int(m.group(1))
        raw = pdf_bytes[m.end():m.end() + length]
        try:
            jpeg = zlib.decompress(raw)
            if jpeg[:3] == b'\xff\xd8\xff':
                out.append(jpeg)
        except zlib.error:
            pass

    if out:
        return out

    # Pattern 2: bezpośrednio DCTDecode (bez Flate wrapper)
    pattern_dct = re.compile(
        rb'/Type\s*/XObject\s*/Subtype\s*/Image[^>]*?'
        rb'/Length\s+(\d+)[^>]*?'
        rb'/Filter\s*/DCTDecode[^>]*?'
        rb'>>\s*stream[\r\n]+',
        re.DOTALL
    )
    for m in pattern_dct.finditer(pdf_bytes):
        length = int(m.group(1))
        jpeg = pdf_bytes[m.end():m.end() + length]
        if jpeg[:3] == b'\xff\xd8\xff':
            out.append(jpeg)

    return out


def escl_cancel_job(ip: str, job_url: str, timeout: int = 5) -> bool:
    """Anuluj aktywny job eSCL (np. po timeoucie lub błędzie)."""
    try:
        if not job_url.startswith('http'):
            job_url = f'http://{ip}' + job_url
        req = urllib.request.Request(job_url, method='DELETE')
        urllib.request.urlopen(req, timeout=timeout)
        return True
    except Exception:
        return False


# ============================================================================
# Self-test
# ============================================================================

if __name__ == '__main__':
    import sys
    sys.stdout.reconfigure(encoding='utf-8')
    ip = sys.argv[1] if len(sys.argv) > 1 else '169.254.73.95'
    print(f'=== Check {ip} ===')
    info = escl_check(ip)
    for k, v in info.items():
        print(f'  {k}: {v}')
    if info.get('success'):
        print(f'\n=== Status ===')
        st = escl_status(ip)
        for k, v in st.items():
            print(f'  {k}: {v}')
