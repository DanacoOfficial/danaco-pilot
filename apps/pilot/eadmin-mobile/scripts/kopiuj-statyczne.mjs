// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
// Kopiuje statyczne zasoby (HTML/CSS/SVG/PNG...) z src/ do www/,
// pomijając pliki *.ts (te kompiluje `tsc`). Bez zależności zewnętrznych.
//
// Użycie:
//   node scripts/kopiuj-statyczne.mjs          — kopiuje src -> www
//   node scripts/kopiuj-statyczne.mjs --clean  — czyści katalog www
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const korzen = path.resolve(__dirname, '..');
const zrodlo = path.join(korzen, 'src');
const cel = path.join(korzen, 'www');

const POMIN_ROZSZERZENIA = new Set(['.ts']);

async function czysc() {
  await fs.rm(cel, { recursive: true, force: true });
  console.log('[kopiuj] wyczyszczono', path.relative(korzen, cel));
}

async function kopiujKatalog(src, dst) {
  await fs.mkdir(dst, { recursive: true });
  const wpisy = await fs.readdir(src, { withFileTypes: true });
  let liczba = 0;
  for (const wpis of wpisy) {
    const sciezkaSrc = path.join(src, wpis.name);
    const sciezkaDst = path.join(dst, wpis.name);
    if (wpis.isDirectory()) {
      liczba += await kopiujKatalog(sciezkaSrc, sciezkaDst);
    } else if (wpis.name.includes('.bak-')) {
      // pomiń kopie zapasowe redagowanych plików (dowolna fala, np. .bak-falaC, .bak-z5-apk)
    } else if (!POMIN_ROZSZERZENIA.has(path.extname(wpis.name))) {
      await fs.copyFile(sciezkaSrc, sciezkaDst);
      liczba += 1;
    }
  }
  return liczba;
}

async function main() {
  if (process.argv.includes('--clean')) {
    await czysc();
    return;
  }
  const n = await kopiujKatalog(zrodlo, cel);
  console.log(`[kopiuj] skopiowano ${n} plików statycznych do`, path.relative(korzen, cel));
}

main().catch((e) => {
  console.error('[kopiuj] BŁĄD:', e);
  process.exit(1);
});
