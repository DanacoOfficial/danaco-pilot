# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
import asyncio, sys
from playwright.async_api import async_playwright

KONTRAST = """() => {
  const na = (kolor) => {
    const m = kolor.match(/\\d+/g) || [0,0,0];
    const [r,g,b] = m.slice(0,3).map(Number).map(v => {
      const s = v/255; return s <= 0.03928 ? s/12.92 : ((s+0.055)/1.055) ** 2.4; });
    return 0.2126*r + 0.7152*g + 0.0722*b;
  };
  const tlo = (e) => { let x = e;
    while (x) { const t = getComputedStyle(x).backgroundColor;
      if (t !== 'rgba(0, 0, 0, 0)' && t !== 'transparent') return t; x = x.parentElement; }
    return 'rgb(255,255,255)'; };
  const slabe = [];
  document.querySelectorAll('*').forEach(e => {
    if (!e.getClientRects().length) return;
    if (![...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) return;
    const cs = getComputedStyle(e);
    const l1 = na(cs.color), l2 = na(tlo(e));
    const k = (Math.max(l1,l2) + 0.05) / (Math.min(l1,l2) + 0.05);
    const duzy = parseFloat(cs.fontSize) >= 18.66 || (parseFloat(cs.fontSize) >= 14 && +cs.fontWeight >= 600);
    if (k < (duzy ? 3 : 4.5)) slabe.push({tekst: e.textContent.trim().slice(0,26),
                                          kontrast: Math.round(k*10)/10, rozmiar: cs.fontSize});
  });
  return slabe.slice(0, 8);
}"""

async def main():
    bledy = []
    async with async_playwright() as p:
        b = await p.chromium.launch(args=["--no-sandbox"])
        for motyw in ("light", "dark"):
            c = await b.new_context(viewport={"width": 1440, "height": 900}, color_scheme=motyw)
            c.set_default_timeout(5000)
            pg = await c.new_page()
            pg.on("pageerror", lambda e: bledy.append(str(e)[:100]))
            await pg.goto("http://127.0.0.1:8612/index.html", wait_until="domcontentloaded")
            await pg.wait_for_timeout(700)
            slabe = await pg.evaluate(KONTRAST)
            tlo = await pg.evaluate("() => getComputedStyle(document.body).backgroundColor")
            print(f"── motyw {motyw}: tło {tlo}, słaby kontrast: {len(slabe)}")
            for x in slabe: print("     ", x)
            if slabe: bledy.append(f"kontrast w motywie {motyw}")
            await pg.screenshot(path=f"/tmp/motyw-{motyw}.png")
            await c.close()

        # klawiatura: przejście Tabem przez cały kompozytor
        c = await b.new_context(viewport={"width": 1440, "height": 900})
        pg = await c.new_page()
        await pg.goto("http://127.0.0.1:8612/index.html", wait_until="domcontentloaded")
        await pg.wait_for_timeout(650)
        kolejnosc = []
        for _ in range(22):
            await pg.keyboard.press("Tab")
            el = await pg.evaluate("""() => { const a = document.activeElement;
              if (!a || a === document.body) return null;
              return (a.getAttribute('aria-label') || a.textContent.trim()
                      || a.placeholder || a.tagName).slice(0, 34); }""")
            if el: kolejnosc.append(el)
        print("── kolejność Tab:", kolejnosc)
        bezOgniska = await pg.evaluate("""() => {
          const b = [...document.querySelectorAll('button, [role=button], textarea, a')]
                     .filter(e => e.getClientRects().length);
          return b.filter(e => e.tabIndex < 0).map(e => e.className.toString().slice(0,24));
        }""")
        print("   niedostępne z klawiatury:", bezOgniska or "brak")
        if bezOgniska: bledy.append("kontrolki poza kolejnością Tab")
        await b.close()

    print("\n" + ("KONTROLA NIEUDANA" if bledy else "KONTROLA UDANA"))
    for x in bledy: print("   →", x)
    sys.exit(1 if bledy else 0)

asyncio.run(main())
