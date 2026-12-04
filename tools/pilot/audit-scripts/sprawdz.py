# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Brama jakości interfejsu Danaco Pilota.

Sprawdza warunki, które MUSZĄ być prawdziwe po każdej zmianie — zamiast
oglądania zrzutu i szukania wady na oko. Kod wyjścia 1, gdy choć jeden
warunek nie jest spełniony, więc nadaje się do wpięcia w pre-commit i CI.

Uruchomienie:  python3 sprawdz.py [adres]
"""
import asyncio, sys
from playwright.async_api import async_playwright

ADRES = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8611/index.html"
SZEROKOSCI = [(390, 840), (768, 1024), (1024, 800), (1440, 900)]

BADANIE = r"""() => {
  const pr = e => e.getBoundingClientRect();
  const widoczne = s => [...document.querySelectorAll(s)].filter(e => e.getClientRects().length);
  const zachodzi = (a, b) => !(a.right <= b.left || a.left >= b.right ||
                               a.bottom <= b.top || a.top >= b.bottom);

  // 1. Strona nie przewija się w poziomie.
  const przepelnienie = document.documentElement.scrollWidth - document.documentElement.clientWidth;

  // 2. Obszary powłoki nie zachodzą na siebie.
  const obszary = ['.pilot-pasek', '.pilot-karty', '.pilot-obszar']
    .map(s => document.querySelector(s)).filter(Boolean);
  const zachodzenia = [];
  for (let i = 0; i < obszary.length; i++)
    for (let j = i + 1; j < obszary.length; j++)
      if (zachodzi(pr(obszary[i]), pr(obszary[j])))
        zachodzenia.push(obszary[i].className + ' × ' + obszary[j].className);

  // 3. Nic nie wychodzi poza pasek o stałej wysokości.
  const pasek = document.querySelector('.pilot-pasek');
  const pozaPaskiem = pasek ? [...pasek.children]
    .filter(e => e.getClientRects().length && pr(e).bottom > pr(pasek).bottom + 1)
    .map(e => e.className.toString().slice(0, 30)) : [];

  // 4. Każda kontrolka bez widocznego tekstu ma opis dostępności.
  const bezOpisu = widoczne('button, [role=button]')
    .filter(e => !e.textContent.trim() &&
                 !e.getAttribute('aria-label') && !e.getAttribute('title'))
    .map(e => e.className.toString().slice(0, 30));

  // 5. Kontrolka bez treści i bez tła byłaby niewidoczna.
  const niewidoczne = widoczne('button, [role=button]').filter(e => {
    const cs = getComputedStyle(e);
    const pusty = !e.textContent.trim() && !e.querySelector('img, svg');
    const przezroczysty = cs.backgroundColor === 'rgba(0, 0, 0, 0)' &&
      (parseFloat(cs.borderTopWidth) === 0 || cs.borderTopColor === 'rgba(0, 0, 0, 0)');
    return pusty && przezroczysty;
  }).map(e => e.className.toString().slice(0, 30));

  // 6. Cele klikalne mają co najmniej 24 px w obu wymiarach.
  const zaMale = widoczne('button, [role=button], select, input, textarea, a')
    .filter(e => { const b = pr(e); return b.height < 24 || b.width < 24; })
    .map(e => `${e.className.toString().slice(0, 24)} ${Math.round(pr(e).width)}×${Math.round(pr(e).height)}`);

  // 7. Moduł nie definiuje własnych komponentów — wygląd pochodzi z systemu.
  const wlasneKlasy = new Set();
  document.querySelectorAll('*').forEach(e => e.classList.forEach(k => {
    if (!k.startsWith('dp-') && !k.startsWith('pilot-') && !k.startsWith('jest-')) wlasneKlasy.add(k);
  }));

  // 8. Kompozytory obu kolumn stoją na wspólnej linii dolnej.
  const karty = widoczne('.pilot-kompozytor__wnetrze').map(pr);
  const obokSiebie = karty.length === 2 && Math.abs(karty[0].top - karty[1].top) < 400
                     && karty[0].left !== karty[1].left;
  const rozjazdKompozytorow = obokSiebie
    ? Math.round(Math.abs(karty[0].bottom - karty[1].bottom)) : 0;

  // 9. Nic nie jest przycięte dolną krawędzią okna.
  const wys = document.documentElement.clientHeight;
  const przyciete = widoczne('.dp-karta, .dp-pole, .dp-przycisk, .dp-pusty-stan')
    .filter(e => pr(e).bottom > wys + 1)
    .map(e => e.className.toString().slice(0, 30));

  // 10. Pusty stan jest tak samo umieszczony w obu kolumnach.
  /* Porównujemy TYLKO kolumny z kompozytorem i każdy pusty stan z JEGO kolumną.
     Wcześniejsza wersja brała dwa pierwsze puste stany na stronie i przy
     otwartych Tablicach zestawiała kolumnę rozmowy z panelem Tablic — czyli
     zgłaszała rozjazd między rzeczami, które nie mają być równe. */
  const kolumnyZKompozytorem = [...document.querySelectorAll('.pilot-kolumna')]
    .filter(k => k.getClientRects().length && k.querySelector('.pilot-kompozytor__wnetrze'));
  const przerwy = kolumnyZKompozytorem.map(k => {
    const p = k.querySelector('.dp-pusty-stan');
    const c = k.querySelector('.pilot-kompozytor__wnetrze');
    return (p && c) ? Math.round(pr(c).top - pr(p).bottom) : null;
  }).filter(x => x !== null);
  /* Ma sens tylko dla kolumn stojących OBOK SIEBIE. Gdy idą jedna pod drugą
     (poniżej 900 px), każda ma własną wysokość i porównywanie odstępów
     niczego nie mówi — tak samo jak przy regule wspólnej linii kompozytorów. */
  const koleObok = kolumnyZKompozytorem.length > 1
    && new Set(kolumnyZKompozytorem.map(k => Math.round(pr(k).left))).size > 1;
  const rozjazdPustych = (!koleObok || przerwy.length < 2)
    ? 0 : Math.max(...przerwy) - Math.min(...przerwy);

  // 11. Kolumna bez kompozytora trzyma treść przy górnej krawędzi.
  //     Odwrotna kolejność śladów siatki spycha ją na dół, a w liczbach
  //     przepełnienia i zachodzenia tego nie widać.
  const bezKompozytora = [...document.querySelectorAll('.pilot-kolumna')]
    .filter(k => k.getClientRects().length && !k.querySelector('.pilot-kompozytor'));
  const zepchnieta = bezKompozytora.filter(k => {
    const naglowek = k.querySelector('.dp-pasek');
    const tresc = k.querySelector('.pilot-strumien');
    if (!naglowek || !tresc) return false;
    return pr(tresc).top - pr(naglowek).bottom > 40;
  }).map(k => k.id || k.className.toString().slice(0, 24));

  // 12. Kontrolka nie używa znaku tekstowego zamiast ikony z zestawu.
  //     Znak jak „×", „▾", „↓", „⋯" ma inny krój i grubość niż ikony SVG
  //     i odstaje przy każdym rozmiarze. W tej przebudowie pomyłka wystąpiła
  //     trzykrotnie, więc jest pilnowana regułą, a nie obietnicą.
  const ZNAKI_ZASTEPCZE = /^[×✕✖▾▴▼▲↓↑←→⋯…‹›«»✓✔✗+\-]{1,2}$/u;
  const znakiZamiastIkon = widoczne('button, [role=button]')
    .filter(e => !e.querySelector('svg, img'))
    .filter(e => ZNAKI_ZASTEPCZE.test(e.textContent.trim()))
    .map(e => `${e.textContent.trim()} (${(e.getAttribute('aria-label') || e.className).slice(0, 26)})`);

  // 13. Rzecz unosząca się nad treścią ma własną powierzchnię.
  //     Menu, dymek i okno bez tła zlewają się z zawartością pod spodem —
  //     tak wyglądało menu zbudowane na komponencie podpowiedzi.
  const unoszace = widoczne('[role="menu"], .dp-modal, .pilot-menu');
  const bezPowierzchni = unoszace.filter(e => {
    const cs = getComputedStyle(e);
    const tlo = cs.backgroundColor;
    return tlo === 'rgba(0, 0, 0, 0)' || tlo === 'transparent';
  }).map(e => (e.className.toString() || e.tagName).slice(0, 28));

  // 14. Stopka kompozytora jest JEDNYM rzędem.
  //     `dp-zbitka` zawija się w standardzie i już dwa razy rozłożyła rząd
  //     na dwa wiersze (raz w pasku, raz w narzędziach kompozytora).
  const stopki = widoczne('.pilot-kompozytor__wnetrze > .dp-zbitka:last-of-type');
  const rozbiteStopki = stopki.filter(st => {
    const gory = [...st.querySelectorAll('.dp-przycisk')]
      .filter(e => e.getClientRects().length)
      .map(e => Math.round(pr(e).top));
    return gory.length > 1 && (Math.max(...gory) - Math.min(...gory)) > 4;
  }).map(st => `stopka rozbita na ${new Set([...st.querySelectorAll('.dp-przycisk')]
      .filter(e => e.getClientRects().length).map(e => Math.round(pr(e).top))).size} wiersze`);

  // 15. Kolumna z kompozytorem musi go POMIEŚCIĆ, nie tylko go zawierać.
  //     Przy trzech kolumnach w oknie 768 px wychodziło po 208 px: chipy
  //     ucięte, narzędzia poza widokiem, pole za wąskie na zdanie — a przepełnienie
  //     i zachodzenie wynosiły zero, więc wszystkie warunki przechodziły.
  //     Miarą jest suma szerokości narzędzi i działań w stopce plus zapas na pole.
  const zaWaskie = kolumnyZKompozytorem.map(k => {
    const st = k.querySelector('.pilot-kompozytor__wnetrze > .dp-zbitka:last-of-type');
    if (!st) return null;
    const potrzeba = [...st.querySelectorAll('.dp-przycisk')]
      .filter(e => e.getClientRects().length)
      .reduce((suma, e) => suma + pr(e).width, 0) + 48;   // zapas na odstępy
    const ma = pr(k).width;
    return ma < potrzeba ? `${k.id || 'kolumna'}: ${Math.round(ma)} px przy potrzebnych ${Math.round(potrzeba)}` : null;
  }).filter(Boolean);

  // 16. Treść wypowiedzi nie wychodzi poza swoją kolumnę.
  //     Adresy, ścieżki i długie identyfikatory nie mają gdzie się złamać;
  //     bez wymuszenia uciekały poza krawędź i były NIECZYTELNE, a strona
  //     nawet się nie przewijała, więc żaden inny warunek tego nie widział.
  const wychodzacaTresc = [];
  document.querySelectorAll('[data-autor]').forEach(w => {
    if (!w.getClientRects().length) return;
    const granica = pr(w).right;
    w.querySelectorAll('*').forEach(e => {
      if (e.getClientRects().length && pr(e).right > granica + 1) {
        wychodzacaTresc.push((e.className.toString() || e.tagName).slice(0, 26));
      }
    });
  });

  // 17. Rozmiary pisma tylko ze skali żetonów.
  /* Do skali żetonów dochodzi rozmiar ustawiony przez Operatora
     (`rozmiar_czcionki` z zaplecza). To jego decyzja, nie odstępstwo — reguła
     bez tego zgłaszałaby fałszywy alarm przy każdej niestandardowej wartości. */
  const zOperatora = getComputedStyle(document.documentElement)
    .getPropertyValue('--pilot-fs-rozmowa').trim();
  const SKALA = ['11px','12px','13px','15px','17px','20px','24px','30px','36px']
    .concat(zOperatora ? [zOperatora] : []);
  const pozaSkala = [...new Set(widoczne('*')
    .filter(e => [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()))
    .map(e => getComputedStyle(e).fontSize)
    .filter(f => !SKALA.includes(f)))];

  return {przepelnienie, zachodzenia, pozaPaskiem, bezOpisu, niewidoczne,
          zaMale, wlasneKlasy: [...wlasneKlasy], pozaSkala, rozjazdKompozytorow,
          przyciete, rozjazdPustych, zepchnieta, znakiZamiastIkon,
          bezPowierzchni, rozbiteStopki, zaWaskie, wychodzacaTresc};
}"""

WARUNKI = [
    ("strona nie przewija się w poziomie",  lambda w: w["przepelnienie"] <= 0),
    ("obszary powłoki nie zachodzą na siebie", lambda w: not w["zachodzenia"]),
    ("nic nie wychodzi poza pasek",         lambda w: not w["pozaPaskiem"]),
    ("każda kontrolka ma opis",             lambda w: not w["bezOpisu"]),
    ("żadna kontrolka nie jest niewidoczna", lambda w: not w["niewidoczne"]),
    ("cele klikalne co najmniej 24 px",     lambda w: not w["zaMale"]),
    ("brak własnych klas poza dp-/pilot-",  lambda w: not w["wlasneKlasy"]),
    ("rozmiary pisma tylko ze skali",       lambda w: not w["pozaSkala"]),
    ("kompozytory na wspólnej linii",       lambda w: w["rozjazdKompozytorow"] <= 1),
    ("nic nie jest przycięte dołem okna",   lambda w: not w["przyciete"]),
    ("pusty stan tak samo w obu kolumnach", lambda w: w["rozjazdPustych"] <= 2),
    ("treść panelu przy górnej krawędzi",   lambda w: not w["zepchnieta"]),
    ("ikony z zestawu, nie znaki tekstowe",  lambda w: not w["znakiZamiastIkon"]),
    ("menu i okna mają własne tło",         lambda w: not w["bezPowierzchni"]),
    ("stopka kompozytora w jednym rzędzie", lambda w: not w["rozbiteStopki"]),
    ("kolumna mieści kompozytor",           lambda w: not w["zaWaskie"]),
    ("treść mieści się w wypowiedzi",       lambda w: not w["wychodzacaTresc"]),
]

async def main():
    bledy = 0
    async with async_playwright() as p:
        b = await p.chromium.launch(args=["--no-sandbox"])
        for w, h in SZEROKOSCI:
            c = await b.new_context(viewport={"width": w, "height": h})
            # Kontrola ma być szybka: nieudany klik nie może czekać 30 s.
            c.set_default_timeout(4000)
            pg = await c.new_page()
            usterki = []
            pg.on("pageerror", lambda e: usterki.append(str(e)[:90]))
            await pg.goto(ADRES, wait_until="domcontentloaded")
            await pg.wait_for_selector(".pilot-kompozytor__wnetrze", timeout=6000)
            await pg.wait_for_timeout(250)

            # Warunki dotyczące dwóch kolumn nie mają szans zadziałać przy
            # jednej karcie, więc brama sama doprowadza stronę do tego stanu.
            # Reguła, która nigdy się nie wykonuje, daje złudzenie kontroli.
            try:
                await pg.click("#pilot-nowa-karta"); await pg.wait_for_timeout(120)
                await pg.click("#pilot-duo"); await pg.wait_for_timeout(200)
                await pg.click(".pilot-menu .dp-przycisk"); await pg.wait_for_timeout(300)
                await pg.click("#pilot-tablice-przelacz"); await pg.wait_for_timeout(400)
                # Menu musi być OTWARTE, inaczej reguła o jego tle nigdy nie
                # zadziała — ten sam błąd, co przy regułach dwóch kolumn.
                await pg.click(".pilot-kompozytor__wnetrze .dp-znacznik")
                await pg.wait_for_timeout(400)
            except Exception as e:
                print(f"  UWAGA  nie udało się otworzyć drugiego czatu: {e}")

            wynik = await pg.evaluate(BADANIE)
            print(f"\n── {w}×{h} (dwie kolumny) " + "─" * 26)
            for nazwa, test in WARUNKI:
                ok = test(wynik)
                print(f"  {'OK  ' if ok else 'BŁĄD'}  {nazwa}")
                if not ok:
                    bledy += 1
                    klucz = {
                        "strona nie przewija się w poziomie": "przepelnienie",
                        "obszary powłoki nie zachodzą na siebie": "zachodzenia",
                        "nic nie wychodzi poza pasek": "pozaPaskiem",
                        "każda kontrolka ma opis": "bezOpisu",
                        "żadna kontrolka nie jest niewidoczna": "niewidoczne",
                        "cele klikalne co najmniej 24 px": "zaMale",
                        "brak własnych klas poza dp-/pilot-": "wlasneKlasy",
                        "rozmiary pisma tylko ze skali": "pozaSkala",
                        "kompozytory na wspólnej linii": "rozjazdKompozytorow",
                        "nic nie jest przycięte dołem okna": "przyciete",
                        "pusty stan tak samo w obu kolumnach": "rozjazdPustych",
                        "treść panelu przy górnej krawędzi": "zepchnieta",
                        "ikony z zestawu, nie znaki tekstowe": "znakiZamiastIkon",
                        "menu i okna mają własne tło": "bezPowierzchni",
                        "stopka kompozytora w jednym rzędzie": "rozbiteStopki",
                        "kolumna mieści kompozytor": "zaWaskie",
                        "treść mieści się w wypowiedzi": "wychodzacaTresc",
                    }[nazwa]
                    print(f"          → {wynik[klucz]}")
            if usterki:
                bledy += 1
                print(f"  BŁĄD  brak wyjątków w konsoli\n          → {usterki}")
            await c.close()
        await b.close()
    print(f"\n{'BRAMA ZAMKNIĘTA' if bledy else 'BRAMA OTWARTA'} — naruszeń: {bledy}")
    sys.exit(1 if bledy else 0)


if __name__ == '__main__':
    asyncio.run(main())
