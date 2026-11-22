#!/usr/bin/env python3
# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Dokument Markdown do czytania w przeglądarce — jeden plik, bez zależności.

Barwy i skale te same co w aplikacji (kanon --dn-*), z obsługą motywu
systemowego. Wynik jest samodzielny: nie sięga po żaden zasób z sieci,
więc otwiera się także bez połączenia i da się przesłać jako załącznik.

Użycie:  python3 narzedzia/sprawozdanie-do-html.py <plik.md> [tytuł] [podtytuł]
"""
import sys
from pathlib import Path

import markdown

STYL = """
:root{
  --tlo:#F7F8FA; --panel:#FFFFFF; --tekst:#12161F; --tekst-2:#4C566B;
  --tekst-3:#555F72; --obrys:#E2E6EE; --obrys-2:#EEF1F6;
  --akcent:#C9A24B; --akcent-tekst:#735B26;
  --miara:53ch;
}
@media (prefers-color-scheme: dark){
  :root{
    --tlo:#0B1120; --panel:#16223C; --tekst:#E8EDF7; --tekst-2:#9AA6BF;
    --tekst-3:#8292AB; --obrys:#26395C; --obrys-2:#1E2E4E;
    --akcent:#D9B968; --akcent-tekst:#E6C67A;
  }
}
*{box-sizing:border-box}
body{
  margin:0;padding:48px 24px 96px;background:var(--tlo);color:var(--tekst);
  font:400 16px/1.65 'Inter','Segoe UI',system-ui,sans-serif;
}
main{max-width:920px;margin:0 auto}
h1{font:500 40px/1.15 'Cormorant Garamond',Georgia,serif;margin:0 0 8px;letter-spacing:.4px}
h2{
  font:600 13px/1.3 'Inter',system-ui;text-transform:uppercase;letter-spacing:.14em;
  color:var(--akcent-tekst);margin:56px 0 14px;padding-bottom:10px;
  border-bottom:1px solid var(--obrys);
}
h3{font:600 21px/1.3 'Inter',system-ui;margin:34px 0 10px;color:var(--tekst)}
p,li{max-width:var(--miara)}
p{margin:0 0 14px;color:var(--tekst-2)}
li{margin:0 0 7px;color:var(--tekst-2)}
strong{color:var(--tekst);font-weight:600}
code{
  font:400 13.5px 'JetBrains Mono',Consolas,monospace;
  background:var(--obrys-2);color:var(--tekst);padding:1px 6px;border-radius:4px;
}
pre{
  background:var(--panel);border:1px solid var(--obrys);border-radius:10px;
  padding:16px 20px;overflow-x:auto;margin:0 0 20px;
}
pre code{background:none;padding:0;font-size:13px;line-height:1.6}
table{
  border-collapse:collapse;width:100%;margin:0 0 24px;font-size:14.5px;
  background:var(--panel);border:1px solid var(--obrys);border-radius:10px;overflow:hidden;
}
th{
  text-align:left;font:600 11.5px 'Inter',system-ui;text-transform:uppercase;
  letter-spacing:.09em;color:var(--tekst-3);padding:12px 14px;
  border-bottom:1px solid var(--obrys);
}
td{padding:11px 14px;border-bottom:1px solid var(--obrys-2);color:var(--tekst-2);vertical-align:top}
td:first-child{color:var(--tekst)}
tr:last-child td{border-bottom:none}
hr{border:none;border-top:1px solid var(--obrys);margin:44px 0}
blockquote{margin:0 0 18px;padding:2px 0 2px 18px;border-left:3px solid var(--akcent);color:var(--tekst-2)}
.metryka{
  font:400 13px 'Inter',system-ui;color:var(--tekst-3);
  margin:0 0 40px;padding-bottom:22px;border-bottom:1px solid var(--obrys);
}
"""


def main() -> int:
    if len(sys.argv) < 2:
        print(__doc__)
        return 2
    zrodlo = Path(sys.argv[1]).resolve()
    cel = zrodlo.with_suffix('.html')
    tytul = sys.argv[2] if len(sys.argv) > 2 else zrodlo.stem
    podtytul = sys.argv[3] if len(sys.argv) > 3 else ''

    tresc = markdown.markdown(
        zrodlo.read_text(encoding='utf-8'),
        extensions=['tables', 'fenced_code', 'sane_lists', 'attr_list'],
    )
    metryka = ('<p class="metryka">'
               + (podtytul + ' · ' if podtytul else '')
               + 'źródło: <code>' + zrodlo.name + '</code></p>')
    tresc = tresc.replace('</h1>', '</h1>\n' + metryka, 1)

    cel.write_text(
        '<!doctype html>\n<html lang="pl">\n<head>\n<meta charset="utf-8">\n'
        '<meta name="viewport" content="width=device-width,initial-scale=1">\n'
        f'<title>{tytul}</title>\n'
        f'<style>{STYL}</style>\n</head>\n<body>\n<main>\n{tresc}\n</main>\n</body>\n</html>\n',
        encoding='utf-8')
    print(f'{cel.name}: {cel.stat().st_size / 1024:.0f} KiB')
    return 0


if __name__ == '__main__':
    sys.exit(main())
