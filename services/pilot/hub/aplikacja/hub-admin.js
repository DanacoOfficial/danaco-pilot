// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* ══════════════════════════════════════════════════════════════════════
   DANACO HUB — hub-admin.js — ETAP 8: panel administracyjny
   ----------------------------------------------------------------------
   Blok „Administracja Danaco" doklejany ADDYTYWNIE na dole sekcji
   #ustawienia (statyczny HTML — nie przebudowujemy istniejących kart).
   Cztery karty:
     1. Instrukcje systemowe  — edytor plików konfiguracja/*.txt
                                (GET/POST /api/admin/instrukcje[/<nazwa>])
     2. Parametry agentowe    — konfiguracja/agenty.json
                                (GET/POST /api/admin/parametry) — STORED-ONLY:
                                wpięcie w kanały czatu/obserwatora nastąpi
                                w przebiegu integracyjnym
     3. Pamięć modeli         — lista wpisów pamięci (system / per sprawa,
                                reuse endpointów Etapu 7) + przeniesienie
                                do kosza (POST /api/admin/pamiec/usun)
     4. Dziennik zapisów      — pamiec/dziennik.jsonl, ostatnie 100
                                (GET /api/admin/dziennik)
   Wszystkie źródła danych tworzy równolegle inny moduł — panel toleruje
   ich nieistnienie (puste stany). Styl: tokeny Platinum.
   ══════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  const API = window.__DANACO_API_BASE__ || location.origin;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const toast = (msg, typ) => { try { if (window.toast) return window.toast(msg, typ || 'ok'); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-admin.js:25'); } console.debug('[admin]', msg); };

  /* ─── pomocnicze ─── */
  function wzgledny(iso, epoch) {
    let t = null;
    if (typeof epoch === 'number' && epoch > 0) t = epoch * 1000;
    else if (iso) { const d = new Date(iso); if (!isNaN(d)) t = d.getTime(); }
    if (t == null) return '—';
    const ms = Date.now() - t; if (ms < 60000) return 'przed chwilą';
    const min = Math.floor(ms / 60000); if (min < 60) return min + ' min temu';
    const h = Math.floor(min / 60); if (h < 24) return h + ' godz. temu';
    const d = Math.floor(h / 24); return d === 1 ? 'wczoraj' : d + ' dni temu';
  }
  function fmtCzas(iso) {
    if (!iso) return '—';
    try { const d = new Date(iso); if (isNaN(d)) return iso; return d.toLocaleDateString('pl-PL') + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); } catch (e) { return iso; }
  }
  function fmtB(n) { n = Number(n) || 0; return n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(1) + ' KB' : (n / 1048576).toFixed(1) + ' MB'; }
  async function getJSON(url) { try { const r = await fetch(API + url, { cache: 'no-store' }); if (r.ok) return await r.json(); return { __blad: (await r.json().catch(() => ({}))).error || ('HTTP ' + r.status) }; } catch (e) { return { __blad: String(e && e.message || e) }; } }
  async function postJSON(url, body) {
    try {
      const r = await fetch(API + url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) return { __blad: d.error || ('HTTP ' + r.status) };
      return d;
    } catch (e) { return { __blad: String(e && e.message || e) }; }
  }
  function foldery() {
    try { return Object.keys(window.__VAULT_BY_FOLDER || {}).sort((a, b) => a.localeCompare(b, 'pl')); } catch (e) { return []; }
  }

  /* ─── style (tokeny Platinum) ─── */
  function injectStyles() {
    if (document.getElementById('danaco-admin-css')) return;
    const s = document.createElement('style'); s.id = 'danaco-admin-css';
    s.textContent = `
      #danaco-admin-root{margin-top:34px}
      #danaco-admin-root .adm-sep{height:1px;background:var(--border,#E5E1D8);margin:0 0 26px}
      #danaco-admin-root .adm-head{margin-bottom:18px}
      #danaco-admin-root .adm-tytul{font:600 var(--dn-fs-2xl)/1.2 var(--ff-s,'Cormorant Garamond',serif);color:var(--text,#12161F);margin:4px 0 6px}
      #danaco-admin-root .adm-opis{font:400 var(--dn-fs-base)/1.6 var(--ff,Inter,system-ui);color:var(--text-3);max-width:var(--dn-miara);margin:0}
      #danaco-admin-root .adm-grid{display:grid;grid-template-columns:1fr 1fr;gap:20px;align-items:start}
      @media (max-width:1100px){#danaco-admin-root .adm-grid{grid-template-columns:1fr}}
      #danaco-admin-root .adm-span2{grid-column:1/-1}
      #danaco-admin-root .card-label{font:600 var(--dn-fs-xs)/1 var(--ff,Inter,system-ui);letter-spacing:.1em;text-transform:uppercase;color:var(--gold-dark,#8A7A58);margin-bottom:14px}
      #danaco-admin-root textarea.adm-mono{width:100%;min-height:260px;resize:vertical;font:400 var(--dn-fs-sm)/1.55 var(--ff-m,'JetBrains Mono',monospace);color:var(--text);background:var(--card,#FFFFFF);border:1px solid var(--border,#E5E1D8);border-radius:var(--r-s,8px);padding:12px 14px;box-sizing:border-box}
      #danaco-admin-root textarea.adm-mono:focus{outline:none;border-color:var(--gold,#B5A17C)}
      #danaco-admin-root .adm-nota{font:400 var(--dn-fs-sm)/1.5 var(--ff,Inter,system-ui);color:var(--text-3);background:color-mix(in srgb, var(--gold,#B5A17C) 8%, transparent);border:1px solid color-mix(in srgb, var(--gold,#B5A17C) 30%, transparent);border-radius:var(--r-s,8px);padding:9px 12px;margin:12px 0 0}
      #danaco-admin-root .adm-meta{font:400 var(--dn-fs-sm)/1.4 var(--ff,Inter,system-ui);color:var(--text-4);margin-top:6px;display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap}
      #danaco-admin-root table.adm-tab{width:100%;border-collapse:collapse;font:400 var(--dn-fs-sm)/1.45 var(--ff,Inter,system-ui);color:var(--text-2)}
      #danaco-admin-root table.adm-tab th{font:600 var(--dn-fs-xs)/1 var(--ff,Inter,system-ui);letter-spacing:.08em;text-transform:uppercase;color:var(--text-4);text-align:left;padding:8px 10px;border-bottom:1px solid var(--border,#E5E1D8);white-space:nowrap}
      #danaco-admin-root table.adm-tab td{padding:8px 10px;border-bottom:1px solid var(--border,#E5E1D8);vertical-align:top}
      #danaco-admin-root table.adm-tab tr:last-child td{border-bottom:0}
      #danaco-admin-root .adm-mono-c{font-family:var(--ff-m,'JetBrains Mono',monospace);font-size:var(--dn-fs-sm)}
      #danaco-admin-root .adm-pusty{padding:20px 6px;color:var(--text-3);font:400 var(--dn-fs-base)/1.5 var(--ff,Inter,system-ui);text-align:center}
      #danaco-admin-root .adm-kosz-btn{font:500 var(--dn-fs-sm)/1 var(--ff,Inter,system-ui);color:var(--gold-dark,#8A7A58);background:none;border:1px solid var(--border,#E5E1D8);border-radius:var(--r-s,8px);padding:6px 10px;cursor:pointer;white-space:nowrap}
      #danaco-admin-root .adm-kosz-btn:hover{border-color:var(--gold,#B5A17C);color:var(--forest,#0C1F14)}
      #danaco-admin-root .adm-scroll{max-height:420px;overflow:auto}
      #danaco-admin-root .adm-chip{display:inline-block;font:600 var(--dn-fs-xs)/1 var(--ff,Inter,system-ui);letter-spacing:.05em;color:var(--gold-dark,#8A7A58);border:1px solid color-mix(in srgb, var(--gold,#B5A17C) 45%, transparent);border-radius:var(--dn-r-pill);padding:4px 9px;text-transform:uppercase}
    `;
    document.head.appendChild(s);
  }

  /* ─── szkielet panelu ─── */
  function buildPanel() {
    const ust = document.getElementById('ustawienia');
    if (!ust || document.getElementById('danaco-admin-root')) return !!document.getElementById('danaco-admin-root');
    injectStyles();
    const root = document.createElement('div');
    root.id = 'danaco-admin-root';
    root.innerHTML = `
      <div class="adm-sep"></div>
      <div class="adm-head">
        <div class="section-label">Ustawienia / Administracja Danaco</div>
        <h2 class="adm-tytul">Administracja Danaco</h2>
        <p class="adm-opis">Instrukcje systemowe modeli, parametry agentowe, zarządzanie pamięcią modeli i dziennik zapisów.
        Źródła danych (katalog pamięci, pliki instrukcji) mogą jeszcze nie istnieć — panel pokazuje wtedy puste stany.</p>
      </div>
      <div class="adm-grid">

        <!-- 1. INSTRUKCJE SYSTEMOWE -->
        <div class="card"><div class="card-body" style="padding:22px 26px">
          <div class="card-label">1 · Instrukcje systemowe (konfiguracja/*.txt)</div>
          <div class="field"><label class="fld-label">Plik instrukcji</label>
            <select id="adm-ins-select" class="fld-select"></select></div>
          <textarea id="adm-ins-tresc" class="adm-mono" spellcheck="false" placeholder="Treść instrukcji…"></textarea>
          <div class="adm-meta"><span id="adm-ins-meta">—</span><span id="adm-ins-licznik">0 znaków</span></div>
          <div class="row" style="gap:8px;margin-top:12px">
            <button class="btn gold sm" id="adm-ins-zapisz">Zapisz instrukcję</button>
            <button class="btn ghost sm" id="adm-ins-odswiez">↻ Odśwież</button>
          </div>
          <div class="adm-nota">Przed każdym zapisem serwer odkłada kopię do <code>_backups/konfiguracja-&lt;nazwa&gt;.&lt;znacznik czasu&gt;</code>.
          Zmiany działają <strong>od następnej wiadomości / następnego zlecenia — bez restartu</strong>.</div>
        </div></div>

        <!-- 2. PARAMETRY AGENTOWE -->
        <div class="card"><div class="card-body" style="padding:22px 26px">
          <div class="card-label">2 · Parametry agentowe (konfiguracja/agenty.json)</div>
          <div class="field"><label class="fld-label">Czat — model domyślny</label>
            <select id="adm-par-czat-model" class="fld-select"></select></div>
          <div class="field"><label class="fld-label">Czat — limit czasu (s)</label>
            <input id="adm-par-czat-limit" class="fld-input" type="number" min="10" max="7200" step="10"></div>
          <div class="field"><label class="fld-label">Czat — domyślny tryb pamięci</label>
            <select id="adm-par-czat-tryb" class="fld-select">
              <option value="sesja">sesja</option><option value="system">system</option>
              <option value="sprawa">sprawa</option><option value="incognito">incognito</option>
            </select></div>
          <div class="field"><label class="fld-label">Obserwator — model</label>
            <select id="adm-par-obs-model" class="fld-select"></select></div>
          <div class="field"><label class="fld-label">Obserwator — limit czasu (s)</label>
            <input id="adm-par-obs-limit" class="fld-input" type="number" min="10" max="86400" step="60"></div>
          <div class="row" style="gap:8px;margin-top:4px">
            <button class="btn gold sm" id="adm-par-zapisz">Zapisz parametry</button>
            <button class="btn ghost sm" id="adm-par-odswiez">↻ Odśwież</button>
          </div>
          <div class="adm-nota"><span class="adm-chip">stored-only</span>&nbsp; Konfiguracja jest <strong>zapisywana na serwerze</strong>;
          wpięcie w kanały czatu i obserwatora nastąpi <strong>w przebiegu integracyjnym</strong> — do tego czasu wartości nie zmieniają zachowania agentów.</div>
        </div></div>

        <!-- 3. PAMIĘĆ MODELI -->
        <div class="card adm-span2"><div class="card-body" style="padding:22px 26px">
          <div class="card-label">3 · Pamięć modeli — zarządzanie wpisami</div>
          <div class="row" style="gap:10px;align-items:flex-end;flex-wrap:wrap;margin-bottom:12px">
            <div class="field" style="margin:0;min-width:320px;flex:1"><label class="fld-label">Zakres pamięci</label>
              <select id="adm-pam-zakres" class="fld-select"></select></div>
            <button class="btn ghost sm" id="adm-pam-odswiez" style="margin-bottom:2px">↻ Odśwież</button>
          </div>
          <div class="adm-scroll"><table class="adm-tab"><thead>
            <tr><th>Plik</th><th>Tytuł</th><th>Zmieniono</th><th>Rozmiar</th><th><span class="wizualnie-ukryty">Działania</span></th></tr>
          </thead><tbody id="adm-pam-tbody"><tr><td colspan="5"><div class="adm-pusty">Ładowanie…</div></td></tr></tbody></table></div>
          <div class="adm-nota">Plik pamięci <strong>nie jest kasowany</strong> — trafia do <code>pamiec/_kosz/&lt;znacznik czasu&gt;-&lt;plik&gt;</code>, skąd można go ręcznie przywrócić.</div>
        </div></div>

        <!-- 4. DZIENNIK ZAPISÓW MODELU -->
        <div class="card adm-span2"><div class="card-body" style="padding:22px 26px">
          <div class="card-label">4 · Dziennik zapisów modelu (pamiec/dziennik.jsonl — ostatnie 100)</div>
          <div class="adm-scroll"><table class="adm-tab"><thead>
            <tr><th>Czas</th><th>Tryb pamięci</th><th>Sprawa</th><th>Model</th><th>Koszt USD</th><th>Tury</th><th>Zmienione pliki</th></tr>
          </thead><tbody id="adm-dz-tbody"><tr><td colspan="7"><div class="adm-pusty">Ładowanie…</div></td></tr></tbody></table></div>
          <div class="row" style="margin-top:10px"><button class="btn ghost sm" id="adm-dz-odswiez">↻ Odśwież dziennik</button></div>
        </div></div>

        <!-- 5. DZIENNIK USTEREK -->
        <div class="card adm-span2"><div class="card-body" style="padding:22px 26px">
          <div class="card-label">5 · Dziennik usterek tej karty przeglądarki</div>
          <p class="adm-opis">Bloki obsługi wyjątków oddają tu awarie, które wcześniej ginęły
          bez śladu. Wpisy żyją w pamięci karty — odświeżenie strony zaczyna wykaz od nowa.
          Waga „nieobsłużona" oznacza wyjątek poza obsługą albo odrzuconą obietnicę.</p>
          <div class="adm-scroll"><table class="adm-tab"><thead>
            <tr><th>Czas</th><th>Waga</th><th>Miejsce</th><th>Rodzaj</th><th>Treść</th></tr>
          </thead><tbody id="adm-ust-tbody"><tr><td colspan="5"><div class="adm-pusty">—</div></td></tr></tbody></table></div>
          <div class="row" style="margin-top:10px"><button class="btn ghost sm" id="adm-ust-odswiez">↻ Odśwież wykaz</button></div>
        </div></div>

      </div>`;
    ust.appendChild(root);
    wire();
    return true;
  }

  /* ─── 1. instrukcje ─── */
  let _instrukcje = [];
  function insWybrana() { const sel = document.getElementById('adm-ins-select'); return _instrukcje.find(p => p.nazwa === (sel && sel.value)) || null; }
  function insPokaz() {
    const p = insWybrana(); const ta = document.getElementById('adm-ins-tresc'); const meta = document.getElementById('adm-ins-meta');
    if (!ta) return;
    ta.value = p ? (p.tresc || '') : '';
    if (meta) meta.textContent = !p ? '—' : (p.istnieje ? `${p.plik} · ${fmtB(p.rozmiar)} · zmieniono ${wzgledny(p.mtime_iso, p.mtime)}` : `${p.plik} — plik jeszcze nie istnieje (utworzy go pierwszy zapis)`);
    insLicznik();
  }
  function insLicznik() { const ta = document.getElementById('adm-ins-tresc'); const l = document.getElementById('adm-ins-licznik'); if (ta && l) l.textContent = ta.value.length.toLocaleString('pl-PL') + ' znaków'; }
  async function loadInstrukcje(zachowajWybor) {
    const sel = document.getElementById('adm-ins-select'); if (!sel) return;
    const poprzedni = zachowajWybor ? sel.value : '';
    const d = await getJSON('/api/admin/instrukcje');
    _instrukcje = (d && d.pliki) || [];
    sel.innerHTML = _instrukcje.map(p => `<option value="${esc(p.nazwa)}">${esc(p.plik)}${p.istnieje ? '' : ' (brak — nowy)'}</option>`).join('');
    if (poprzedni && _instrukcje.some(p => p.nazwa === poprzedni)) sel.value = poprzedni;
    if (d && d.__blad) { const meta = document.getElementById('adm-ins-meta'); if (meta) meta.textContent = 'Błąd odczytu: ' + d.__blad; return; }
    insPokaz();
  }
  async function insZapisz() {
    const p = insWybrana(); const ta = document.getElementById('adm-ins-tresc');
    if (!p || !ta) return;
    if (!confirm(`Zapisać plik ${p.plik}?\n\nIstniejąca wersja zostanie odłożona do _backups.\nZmiany działają od następnej wiadomości/zlecenia — bez restartu.`)) return;
    const btn = document.getElementById('adm-ins-zapisz'); if (btn) { btn.disabled = true; btn.textContent = 'Zapisywanie…'; }
    const w = await postJSON('/api/admin/instrukcje/' + encodeURIComponent(p.nazwa), { tresc: ta.value });
    if (btn) { btn.disabled = false; btn.textContent = 'Zapisz instrukcję'; }
    if (w.__blad) { toast('Błąd zapisu: ' + w.__blad, 'warn'); return; }
    toast(`Zapisano ${w.plik}${w.kopia ? ' (kopia: ' + w.kopia + ')' : ''}`, 'ok');
    loadInstrukcje(true);
  }

  /* ─── 2. parametry ─── */
  function parModelSelect(id, modele, wart) {
    const sel = document.getElementById(id); if (!sel) return;
    sel.innerHTML = modele.map(m => `<option value="${esc(m)}">${m === '' ? '— nie ustawiono (domyślny kanału)' : esc(m)}</option>`).join('');
    sel.value = modele.includes(wart) ? wart : '';
  }
  async function loadParametry() {
    const d = await getJSON('/api/admin/parametry');
    if (d.__blad) { toast('Parametry: ' + d.__blad, 'warn'); return; }
    const par = d.parametry || {}; const czat = par.czat || {}; const obs = par.obserwator || {};
    const modele = d.modele_dozwolone || ['', 'domyslny', 'haiku', 'sonnet', 'opus', 'fable'];
    parModelSelect('adm-par-czat-model', modele, czat.model_domyslny || '');
    parModelSelect('adm-par-obs-model', modele, obs.model || '');
    const cl = document.getElementById('adm-par-czat-limit'); if (cl) cl.value = czat.limit_czasu_s != null ? czat.limit_czasu_s : 300;
    const ol = document.getElementById('adm-par-obs-limit'); if (ol) ol.value = obs.limit_czasu_s != null ? obs.limit_czasu_s : 1800;
    const tr = document.getElementById('adm-par-czat-tryb'); if (tr) tr.value = czat.domyslny_tryb_pamieci || 'sesja';
  }
  async function parZapisz() {
    const val = id => { const e = document.getElementById(id); return e ? e.value : ''; };
    const body = {
      czat: { model_domyslny: val('adm-par-czat-model'), limit_czasu_s: parseInt(val('adm-par-czat-limit'), 10), domyslny_tryb_pamieci: val('adm-par-czat-tryb') },
      obserwator: { model: val('adm-par-obs-model'), limit_czasu_s: parseInt(val('adm-par-obs-limit'), 10) },
    };
    if (!confirm('Zapisać parametry agentowe do konfiguracja/agenty.json?\n\nUwaga: konfiguracja jest na razie tylko zapisywana — wpięcie w kanały czatu/obserwatora nastąpi w przebiegu integracyjnym.')) return;
    const w = await postJSON('/api/admin/parametry', body);
    if (w.__blad) { toast('Błąd zapisu parametrów: ' + w.__blad, 'warn'); return; }
    toast('Parametry agentowe zapisane (stored-only)', 'ok');
    loadParametry();
  }

  /* ─── 3. pamięć modeli ─── */
  function pamZakresOpcje() {
    const sel = document.getElementById('adm-pam-zakres'); if (!sel) return;
    const poprzedni = sel.value;
    const opts = ['<option value="">Pamięć systemowa (pamiec/system)</option>']
      .concat(foldery().map(f => `<option value="${esc(f)}">Sprawa: ${esc(f)}</option>`));
    sel.innerHTML = opts.join('');
    if (poprzedni && [...sel.options].some(o => o.value === poprzedni)) sel.value = poprzedni;
  }
  async function loadPamiec() {
    pamZakresOpcje();
    const sel = document.getElementById('adm-pam-zakres'); const tb = document.getElementById('adm-pam-tbody');
    if (!sel || !tb) return;
    const folder = sel.value;
    const d = await getJSON(folder ? '/api/pamiec/sprawa/' + encodeURIComponent(folder) : '/api/pamiec/system');
    if (d.__blad) { tb.innerHTML = `<tr><td colspan="5"><div class="adm-pusty">Błąd odczytu: ${esc(d.__blad)}</div></td></tr>`; return; }
    const wpisy = d.wpisy || [];
    if (!wpisy.length) {
      tb.innerHTML = `<tr><td colspan="5"><div class="adm-pusty">${folder ? 'Pamięć sprawy pusta — modele nie zapisały jeszcze żadnych faktów' : 'Pamięć systemowa pusta — modele nie zapisały jeszcze żadnych faktów'}</div></td></tr>`;
      return;
    }
    tb.innerHTML = wpisy.map(w => `<tr>
      <td class="adm-mono-c">${esc(w.plik)}</td>
      <td title="${esc(w.zajawka)}">${esc(w.tytul)}</td>
      <td>${esc(wzgledny(w.mtime_iso, w.mtime))}</td>
      <td>${esc(fmtB(w.rozmiar))}</td>
      <td style="text-align:right"><button class="adm-kosz-btn" data-plik="${esc(w.plik)}">przenieś do kosza</button></td>
    </tr>`).join('');
    tb.querySelectorAll('.adm-kosz-btn').forEach(b => b.addEventListener('click', async () => {
      const plik = b.getAttribute('data-plik');
      if (!confirm(`Przenieść wpis pamięci „${plik}" do kosza?\n\nPlik NIE zostanie skasowany — trafi do pamiec/_kosz/ i można go ręcznie przywrócić.`)) return;
      b.disabled = true;
      const w = await postJSON('/api/admin/pamiec/usun', folder ? { zakres: 'sprawa', folder: folder, plik: plik } : { zakres: 'system', plik: plik });
      if (w.__blad) { b.disabled = false; toast('Błąd: ' + w.__blad, 'warn'); return; }
      toast('Przeniesiono do kosza: ' + w.kosz, 'ok');
      loadPamiec();
    }));
  }

  /* ─── 4. dziennik ─── */
  async function loadDziennik() {
    const tb = document.getElementById('adm-dz-tbody'); if (!tb) return;
    const d = await getJSON('/api/admin/dziennik');
    if (d.__blad) { tb.innerHTML = `<tr><td colspan="7"><div class="adm-pusty">Błąd odczytu: ${esc(d.__blad)}</div></td></tr>`; return; }
    const wpisy = d.wpisy || [];
    if (!wpisy.length) {
      tb.innerHTML = '<tr><td colspan="7"><div class="adm-pusty">Dziennik zapisów pusty — modele nie zapisały jeszcze żadnych interakcji</div></td></tr>';
      return;
    }
    tb.innerHTML = wpisy.map(w => {
      const pliki = Array.isArray(w.pliki_pamieci_zmienione) ? w.pliki_pamieci_zmienione : [];
      const koszt = (typeof w.koszt_usd === 'number') ? w.koszt_usd.toFixed(4) : (w.koszt_usd || '—');
      return `<tr>
        <td title="${esc(w.czas || '')}">${esc(fmtCzas(w.czas))}</td>
        <td>${esc(w.tryb || '—')}</td>
        <td class="adm-mono-c">${esc(w.sprawa || '—')}</td>
        <td>${esc(w.model || '—')}</td>
        <td class="adm-mono-c">${esc(koszt)}</td>
        <td>${esc(w.tury != null ? w.tury : '—')}</td>
        <td title="${esc(pliki.join('\n'))}">${pliki.length ? pliki.length + ' — ' + esc(pliki.map(p => String(p).split('/').pop()).join(', ')) : '—'}</td>
      </tr>`;
    }).join('');
  }

  /* ─── okablowanie + ładowanie ─── */
  function wire() {
    const on = (id, ev, fn) => { const e = document.getElementById(id); if (e) e.addEventListener(ev, fn); };
    on('adm-ins-select', 'change', insPokaz);
    on('adm-ins-tresc', 'input', insLicznik);
    on('adm-ins-zapisz', 'click', insZapisz);
    on('adm-ins-odswiez', 'click', () => loadInstrukcje(true));
    on('adm-par-zapisz', 'click', parZapisz);
    on('adm-par-odswiez', 'click', loadParametry);
    on('adm-pam-zakres', 'change', loadPamiec);
    on('adm-pam-odswiez', 'click', loadPamiec);
    on('adm-dz-odswiez', 'click', loadDziennik);
    on('adm-ust-odswiez', 'click', pokazUsterki);
  }

  /* Dziennik usterek — czyta pamięć karty, nie serwer. */
  function pokazUsterki() {
    const cialo = document.getElementById('adm-ust-tbody');
    if (!cialo) return;
    const wpisy = (typeof window.__danacoUsterki === 'function')
      ? window.__danacoUsterki(60).slice().reverse() : [];
    if (!wpisy.length) {
      cialo.innerHTML = '<tr><td colspan="5"><div class="adm-pusty">'
        + 'Od załadowania strony nie zapisano żadnej usterki.</div></td></tr>';
      return;
    }
    cialo.textContent = '';
    wpisy.forEach(function (w) {
      const tr = document.createElement('tr');
      const czas = window.__danacoData
        ? window.__danacoData.sformatujGodzine(w.czas)
        : String(w.czas || '').slice(11, 19);
      [czas, w.waga, w.miejsce, w.rodzaj, w.tresc]
        .forEach(function (wartosc, i) {
          const td = document.createElement('td');
          const tekst = String(wartosc == null ? '' : wartosc).replace(/\s+/g, ' ');
          // Treść wyjątku bywa całą odpowiedzią serwera. Ograniczenie idzie
          // po znakach, nie przez max-width: komórka tabeli o zsuniętych
          // obramowaniach i tak tej własności nie honoruje. Całość w podpowiedzi.
          const LIMIT = 60;
          td.textContent = tekst.length > LIMIT ? tekst.slice(0, LIMIT) + '…' : tekst;
          if (tekst.length > LIMIT) td.title = tekst;
          if (i === 1 && w.waga === 'nieobsluzona') td.style.color = 'var(--red)';
          tr.appendChild(td);
        });
      cialo.appendChild(tr);
    });
  }
  function loadAll() { loadInstrukcje(true); loadParametry(); loadPamiec(); loadDziennik(); }

  function boot() {
    // Montaż w statycznej sekcji #ustawienia (z ponawianiem — sekcja jest w HTML,
    // ale czekamy na gotowość DOM i ewentualne przebudowy innych modułów).
    let proby = 0;
    (function tryMount() {
      if (buildPanel()) { loadAll(); return; }
      if (++proby < 40) setTimeout(tryMount, 300);
    })();
    // Odświeżenie danych przy każdym wejściu w zakładkę Ustawienia (addytywny hook).
    (function hook() {
      if (typeof window.goTab !== 'function') { setTimeout(hook, 300); return; }
      if (window.goTab.__adminHooked) return;
      const _g = window.goTab;
      window.goTab = function (t) {
        const r = _g.apply(this, arguments);
        try { if (t === 'ustawienia') { buildPanel(); loadAll(); pokazUsterki(); } } catch (e) { console.warn('[admin]', e); }
        return r;
      };
      window.goTab.__adminHooked = true;
    })();
    console.debug('[DANACO Administracja · ETAP 8] gotowy');
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
