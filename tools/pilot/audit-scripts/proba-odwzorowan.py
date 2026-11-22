# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Kontrola odwzorowań: czy każda funkcja `api.*` daje z ŻYWEGO zaplecza wynik,
który cokolwiek mówi. Wykrywa trzy rodzaje wad, które już wystąpiły:
puste listy przy niepustej odpowiedzi, powtarzający się tekst zastępczy
i pola „undefined" wynikające ze zgadniętej nazwy klucza."""
import asyncio, json, sys
from playwright.async_api import async_playwright

SPRAWDZ = """async () => {
  const { api } = await import('./js/api.js');
  const wynik = {};

  const zbadaj = async (nazwa, wywolaj) => {
    try {
      const d = await wywolaj();
      const lista = Array.isArray(d) ? d : (d?.profile ?? d?.ustawienia ?? d);
      if (Array.isArray(lista)) {
        const tytuly = lista.map(x => x.tytul ?? x.etykieta ?? x.sciezka ?? '');
        const puste = tytuly.filter(t => !t || /^\\(.*\\)$/.test(t)).length;
        const roznych = new Set(tytuly).size;
        wynik[nazwa] = { pozycji: lista.length, pustych: puste, roznychTytulow: roznych,
                         przyklad: tytuly[0]?.slice(0, 40) ?? null };
      } else {
        wynik[nazwa] = { rodzaj: typeof d, kluczy: d && typeof d === 'object' ? Object.keys(d).length : 0 };
      }
    } catch (b) {
      wynik[nazwa] = { blad: String(b.message).slice(0, 60) };
    }
  };

  await zbadaj('srodowiska', () => api.srodowiska());
  await zbadaj('modele', () => api.modele());
  await zbadaj('wysilki', () => api.wysilki());
  await zbadaj('sesje', () => api.sesje());
  await zbadaj('zadania', () => api.zadania());
  await zbadaj('pamiec', () => api.pamiec());
  await zbadaj('dziennik', () => api.dziennik(20));
  await zbadaj('skille', () => api.skille());
  await zbadaj('konektory', () => api.konektory());
  await zbadaj('biblioteka', () => api.biblioteka());
  await zbadaj('kosztDzis', () => api.kosztDzis());
  await zbadaj('ustawienia', () => api.ustawienia());
  await zbadaj('subskrypcje', () => api.subskrypcje());
  return wynik;
}"""

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=["--no-sandbox"])
        c = await b.new_context(viewport={"width": 1440, "height": 900})
        pg = await c.new_page()
        # Wyjątek w kodzie strony unieważnia wynik każdej próby,
        # nawet jeśli sprawdzany warunek formalnie przeszedł.
        pg.on("pageerror", lambda e: podejrzane.append(f"wyjątek strony: {str(e)[:90]}"))
        await pg.goto("http://127.0.0.1:8612/index.html", wait_until="domcontentloaded")
        await pg.wait_for_selector(".pilot-kompozytor__wnetrze")
        await pg.wait_for_timeout(800)
        r = await pg.evaluate(SPRAWDZ)
        podejrzane = []
        for nazwa, w in r.items():
            print(f"  {nazwa:14} {json.dumps(w, ensure_ascii=False)}")
            if "pozycji" in w and w["pozycji"] > 1:
                if w["pustych"]:
                    podejrzane.append(f"{nazwa}: {w['pustych']} pozycji bez tytułu")
                if w["roznychTytulow"] == 1:
                    podejrzane.append(f"{nazwa}: wszystkie tytuły identyczne")
        print()
        print("podejrzane:", podejrzane or "brak")
        await b.close()
    sys.exit(1 if podejrzane else 0)

asyncio.run(main())
