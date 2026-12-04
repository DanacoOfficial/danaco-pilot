// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
// Prosty statyczny serwer HTTP dla podglądu www/ w przeglądarce (tylko DEV).
// Natywne wtyczki Capacitor są wtedy nieaktywne — działają fallbacki webowe
// (Web Speech API, Notification API). Bez zależności zewnętrznych.
//
//   npm run build:web && npm run serve   →  http://localhost:5178
import http from 'node:http';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const katalog = path.resolve(__dirname, '..', 'www');
const port = Number(process.env.PORT || 5178);

const TYPY = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.map': 'application/json; charset=utf-8'
};

const serwer = http.createServer(async (req, res) => {
  try {
    const url = decodeURIComponent((req.url || '/').split('?')[0]);
    let rel = url === '/' ? '/index.html' : url;
    const cel = path.normalize(path.join(katalog, rel));
    if (!cel.startsWith(katalog)) {
      res.writeHead(403).end('Zabronione');
      return;
    }
    const dane = await fs.readFile(cel);
    res.writeHead(200, { 'Content-Type': TYPY[path.extname(cel)] || 'application/octet-stream' });
    res.end(dane);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Nie znaleziono. Czy uruchomiono `npm run build:web`?');
  }
});

serwer.listen(port, () => {
  console.log(`[dev] podgląd www/ → http://localhost:${port}`);
});
