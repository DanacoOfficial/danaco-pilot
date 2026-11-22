# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Ten sam pomiar, którym oceniono poprzednią wersję modułu — na własnym tekście."""
import asyncio, json
from playwright.async_api import async_playwright

BADANIE = """() => {
  const widoczne = (s) => [...document.querySelectorAll(s)].filter(e => e.getClientRects().length);

  // 1. Instrukcje: zdania dłuższe niż 60 znaków w interfejsie.
  const instrukcje = widoczne('p, div, span, small, summary')
    .filter(e => [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim().length > 60))
    .map(e => ({dlug: e.textContent.trim().length, tekst: e.textContent.trim().slice(0, 70)}))
    .sort((a, b) => b.dlug - a.dlug);

  // 2. Żargon i obcojęzyczne resztki w widocznym tekście.
  const ZARGON = ['chip', 'wysiłek', 'katalog roboczy', 'endpoint', 'token', 'payload',
                  'fetch', 'error', 'failed', 'timeout', 'null', 'undefined', 'JSON',
                  'base64', 'API', 'RW', 'SSH', 'powloka', 'serwery_ssh'];
  const tekst = document.body.innerText;
  const zargon = ZARGON.filter(z => new RegExp(`\\\\b${z}\\\\b`, 'i').test(tekst));

  // 3. Przyciski bez widocznej etykiety.
  const bezEtykiety = widoczne('button, [role=button]')
    .filter(e => !e.textContent.trim())
    .map(e => (e.getAttribute('aria-label') || 'BRAK OPISU').slice(0, 32));

  // 4. Warianty nazwy produktu.
  const N = ['Danaco Pilot', 'Pilot', 'DANACO', 'Danaco Pilota'];
  const nazwa = N.map(n => [n, (tekst.match(new RegExp(n, 'g')) || []).length]);

  return {instrukcje: instrukcje.slice(0, 5), zargon, bezEtykiety, nazwa,
          kontrolek: widoczne('button, [role=button], input, select, textarea, .dp-znacznik').length};
}"""

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=["--no-sandbox"])
        c = await b.new_context(viewport={"width": 1440, "height": 900})
        pg = await c.new_page()
        await pg.goto("http://127.0.0.1:8612/index.html", wait_until="domcontentloaded")
        await pg.wait_for_selector(".pilot-kompozytor__wnetrze")
        await pg.wait_for_timeout(1200)
        r = await pg.evaluate(BADANIE)
        print(json.dumps(r, ensure_ascii=False, indent=1))
        await b.close()

asyncio.run(main())
