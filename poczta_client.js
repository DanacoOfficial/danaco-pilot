/* ═══════════════════════════════════════════════════════════════
   DANACO Poczta — pełen klient (Outlook-like, 4 fazy A+B+C+D)
   ─────────────────────────────────────────────────────────────── */
(function(){
'use strict';

const API = location.origin;
const STATE = {
  konta: [], selectedAcct: null,
  folders: [], selectedFolder: 'INBOX',
  messages: [], allMessages: [],   // allMessages = pre-filter, messages = post-filter
  selectedUid: null, openMsg: null,
  searchQ: '', activeFilter: 'all', // unread/flagged/attachments
  page: 0, pageSize: 50, total: 0,
  picked: new Set(),                // multi-select UIDs
  prefs: null,
  rules: [],
  composeAtts: [],
};

// ═══ Helpers ═══════════════════════════════════════════════════
function esc(s){return String(s==null?'':s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]))}
function toast(msg, kind){
  const t = document.createElement('div'); t.className = 'toast ' + (kind||''); t.textContent = msg;
  document.getElementById('toasts').appendChild(t);
  setTimeout(()=>t.remove(), 4000);
}
async function api(method, path, body){
  const opts = {method, headers:{'Content-Type':'application/json'}};
  if(body !== undefined) opts.body = JSON.stringify(body);
  const r = await fetch(API + path, opts);
  if(!r.ok){
    const txt = await r.text().catch(()=>'');
    throw new Error('HTTP ' + r.status + ': ' + txt.slice(0,200));
  }
  return r.json();
}
function fmtDate(iso){
  if(!iso) return '';
  try{
    const d = new Date(iso), now = new Date();
    const sameDay = d.toDateString() === now.toDateString();
    const sameYear = d.getFullYear() === now.getFullYear();
    if(sameDay) return d.toLocaleTimeString('pl-PL', {hour:'2-digit',minute:'2-digit'});
    if(sameYear) return d.toLocaleDateString('pl-PL', {day:'numeric',month:'short'});
    return d.toLocaleDateString('pl-PL', {day:'numeric',month:'short',year:'numeric'});
  }catch(e){return ''}
}
function fmtSize(b){if(!b) return '';if(b<1024) return b+' B';if(b<1024*1024) return (b/1024).toFixed(1)+' KB';return (b/1024/1024).toFixed(1)+' MB'}
function extractEmail(h){const m=(h||'').match(/<([^>]+)>/);return m?m[1]:(h||'').trim()}
function extractName(h){if(!h) return '';const m=h.match(/^"?([^"<]+)"?\s*<[^>]+>$/);if(m) return m[1].trim().replace(/^"|"$/g,'');return h.trim()}

// ═══ IKONY SVG (line-style, zgodne z DanacoHub — Feather/Lucide) ═══
// Jednolity stroke, dziedziczy kolor z currentColor (szary → gold na hover/active)
const SVG = {
  // Foldery pocztowe
  inbox:   '<svg viewBox="0 0 24 24"><path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/></svg>',
  sent:    '<svg viewBox="0 0 24 24"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>',
  drafts:  '<svg viewBox="0 0 24 24"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.12 2.12 0 0 1 3 3L12 15l-4 1 1-4z"/></svg>',
  archive: '<svg viewBox="0 0 24 24"><polyline points="21 8 21 21 3 21 3 8"/><rect x="1" y="3" width="22" height="5"/><line x1="10" y1="12" x2="14" y2="12"/></svg>',
  spam:    '<svg viewBox="0 0 24 24"><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>',
  trash:   '<svg viewBox="0 0 24 24"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg>',
  custom:  '<svg viewBox="0 0 24 24"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>',
  // Konto / poczta
  mail:    '<svg viewBox="0 0 24 24"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/></svg>',
  // Edycja
  edit:    '<svg viewBox="0 0 24 24"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.12 2.12 0 0 1 3 3L12 15l-4 1 1-4z"/></svg>',
};
function folderSvg(kind){ return SVG[kind] || SVG.custom; }

// ═══ KONTA ═════════════════════════════════════════════════════
async function loadKonta(){
  try{
    const r = await api('GET', '/api/poczta/accounts');
    STATE.konta = r.accounts || [];
    renderKonta();
    if(STATE.konta.length && !STATE.selectedAcct){
      await selectAcct(STATE.konta[0].id);
    } else if(!STATE.konta.length){
      toast('Brak skonfigurowanych kont — kliknij „Konta" w panelu bocznym', 'warn');
      updateHeaderStatus('none');
    }
  }catch(e){toast('Błąd: ' + e.message, 'err'); updateHeaderStatus('err')}
}

function renderKonta(){
  const host = document.getElementById('acct-list');
  if(!STATE.konta.length){host.innerHTML = '<div class="muted-pad">Brak kont</div>';return}
  host.innerHTML = STATE.konta.map(k=>`
    <div class="acct-row ${k.id===STATE.selectedAcct?'active':''}" data-id="${esc(k.id)}">
      <span class="acct-ic">${SVG.mail}</span>
      <div class="acct-mail"><strong>${esc(k.nazwa||k.email)}</strong><span class="acct-email">${esc(k.email)}</span></div>
      <button class="acct-act" onclick="event.stopPropagation();window.__poczta.editAcct('${esc(k.id)}')" title="Edytuj konto">${SVG.edit}</button>
    </div>
  `).join('');
  host.querySelectorAll('.acct-row').forEach(el=>el.addEventListener('click', ()=>selectAcct(el.dataset.id)));
}

async function selectAcct(id){
  STATE.selectedAcct = id;
  STATE.selectedFolder = 'INBOX'; STATE.selectedUid = null; STATE.page = 0; STATE.picked.clear();
  renderKonta();
  await loadPrefs();
  // Auto-twórz brakujące standardowe foldery (Sent, Drafts, Trash, Spam, Archive)
  // — jednorazowo przy pierwszym wejściu, potem już cache'owane (poniżej)
  const ensuredKey = '__poczta_ensured_' + id;
  if(!sessionStorage.getItem(ensuredKey)){
    try{
      const r = await api('POST', '/api/poczta/folder/ensure-standard', {acct: id});
      if(r.created && r.created.length){
        const names = r.created.map(c=>c.name).join(', ');
        toast(`✓ Utworzono brakujące foldery: ${names}`, 'ok');
      }
      sessionStorage.setItem(ensuredKey, 'done');
    }catch(e){console.warn('[poczta] ensure-standard fail:', e)}
  }
  await loadFolders();
  await loadMessages();
  renderPreview();
  updateHeaderStatus('ok');
}

function updateHeaderStatus(state){
  const dot = document.getElementById('h-status-dot');
  const txt = document.getElementById('h-status-text');
  if(!dot || !txt) return;
  dot.classList.remove('ok','err');
  if(state === 'ok'){
    dot.classList.add('ok');
    const acct = STATE.konta.find(k=>k.id===STATE.selectedAcct);
    txt.textContent = acct ? (acct.email || 'Połączono') : 'Połączono';
  } else if(state === 'err'){
    dot.classList.add('err');
    txt.textContent = 'Błąd połączenia';
  } else {
    txt.textContent = 'Brak konta';
  }
}

async function loadPrefs(){
  try{
    const r = await api('GET', '/api/poczta/prefs?acct=' + encodeURIComponent(STATE.selectedAcct||''));
    STATE.prefs = r.prefs || {};
    // Apply prefs
    if(STATE.prefs.sort) document.getElementById('ml-sort').value = STATE.prefs.sort;
    if(STATE.prefs.column_widths){
      const cw = STATE.prefs.column_widths;
      // Sidebar ma stałą szerokość w nowym layoucie (jak HUB) — nie nadpisujemy.
      if(cw.maillist) document.getElementById('maillist').style.width = cw.maillist + 'px';
    }
    if(STATE.prefs.page_size) STATE.pageSize = STATE.prefs.page_size;
  }catch(e){}
}

async function savePrefs(patch){
  STATE.prefs = Object.assign({}, STATE.prefs||{}, patch);
  try{ await api('POST', '/api/poczta/prefs', {acct: STATE.selectedAcct, prefs: STATE.prefs}); }
  catch(e){console.warn('savePrefs', e)}
}

// ═══ FOLDERY ═══════════════════════════════════════════════════
async function loadFolders(){
  if(!STATE.selectedAcct) return;
  const host = document.getElementById('folder-list');
  host.innerHTML = '<div class="muted-pad" style="color:#aa8748;font-style:italic">Ładuję foldery…</div>';
  try{
    const r = await api('GET', '/api/poczta/folders?acct=' + encodeURIComponent(STATE.selectedAcct));
    STATE.folders = r.folders || [];
    renderFolders();
  }catch(e){host.innerHTML = '<div class="muted-pad" style="color:#a04040">Błąd: ' + esc(e.message) + '</div>'}
}

function renderFolders(){
  const host = document.getElementById('folder-list');
  if(!STATE.folders.length){host.innerHTML='<div class="muted-pad">Brak folderów</div>';return}
  host.innerHTML = STATE.folders.map(f=>{
    const unread = f.unread || 0;
    const total = f.total || 0;
    // Pokaż licznik nieprzeczytanych dla INBOX/Spam, total dla innych
    let cntDisplay = '';
    if(unread > 0){
      cntDisplay = `<span class="cnt alert" title="${unread} nieprzeczytanych z ${total} łącznie">${unread}</span>`;
    } else if(total > 0 && (f.kind === 'drafts' || f.kind === 'sent')){
      // Dla Drafts/Sent pokaż total liczbowo (nie unread)
      cntDisplay = `<span class="cnt" title="${total} wiadomości">${total}</span>`;
    }
    return `
    <div class="folder-row ${f.name===STATE.selectedFolder?'active':''}" data-name="${esc(f.name)}" data-kind="${esc(f.kind)}" title="${esc(f.raw_name||f.name)}">
      <span class="ic">${folderSvg(f.kind)}</span>
      <span class="name">${esc(f.display_name||f.name)}</span>
      ${cntDisplay}
    </div>
  `}).join('');
  host.querySelectorAll('.folder-row').forEach(el=>{
    el.addEventListener('click', ()=>selectFolder(el.dataset.name));
    el.addEventListener('contextmenu', (e)=>{
      e.preventDefault();
      showFolderCtxMenu(e.clientX, e.clientY, el.dataset.name, el.dataset.kind);
    });
    // Drop target dla drag-mail-to-folder
    el.addEventListener('dragover', (e)=>{ e.preventDefault(); el.classList.add('dragover'); });
    el.addEventListener('dragleave', ()=>el.classList.remove('dragover'));
    el.addEventListener('drop', async (e)=>{
      e.preventDefault(); el.classList.remove('dragover');
      const uid = e.dataTransfer.getData('text/mail-uid');
      if(!uid) return;
      try{
        await api('POST', '/api/poczta/move', {
          acct: STATE.selectedAcct, src: STATE.selectedFolder, dest: el.dataset.name, uid: uid,
        });
        toast('✓ Przeniesiono do ' + (STATE.folders.find(f=>f.name===el.dataset.name)?.display_name||el.dataset.name), 'ok');
        if(STATE.selectedUid === uid){ STATE.selectedUid = null; renderPreview(); }
        await loadMessages();
      }catch(err){toast('Błąd: '+err.message, 'err')}
    });
  });
}

async function selectFolder(name){
  STATE.selectedFolder = name; STATE.selectedUid = null; STATE.page = 0; STATE.picked.clear();
  renderFolders();
  await loadMessages();
  renderPreview();
}

function showFolderCtxMenu(x, y, name, kind){
  const m = document.getElementById('ctx-menu');
  const isSystem = kind && kind !== 'custom';
  m.innerHTML = `
    <div class="ctx-item" data-act="open">Otwórz</div>
    <div class="ctx-item" data-act="empty">Opróżnij folder</div>
    <div class="ctx-sep"></div>
    <div class="ctx-item ${isSystem?'disabled':''}" data-act="rename" ${isSystem?'style="opacity:0.4;cursor:not-allowed"':''}>✎ Zmień nazwę</div>
    <div class="ctx-item danger ${isSystem?'disabled':''}" data-act="delete" ${isSystem?'style="opacity:0.4;cursor:not-allowed"':''}>Usuń folder</div>
    <div class="ctx-sep"></div>
    <div class="ctx-item" data-act="export">Eksportuj .mbox</div>
  `;
  m.style.left = x + 'px'; m.style.top = y + 'px'; m.style.display = 'block';
  const close = ()=>{m.style.display='none';document.removeEventListener('click',close);};
  m.querySelectorAll('[data-act]').forEach(el=>el.addEventListener('click', async (e)=>{
    e.stopPropagation();
    const a = el.dataset.act;
    if(isSystem && (a==='rename'||a==='delete')){close();return}
    close();
    if(a==='open'){selectFolder(name);return}
    if(a==='empty'){
      if(!confirm(`Opróżnić folder "${name}"? Trwale usunie wszystkie wiadomości.`)) return;
      try{
        const r = await api('POST', '/api/poczta/folder/empty', {acct: STATE.selectedAcct, folder: name});
        if(r.ok){toast(`✓ Opróżniono (${r.deleted||0} wiadomości)`, 'ok'); await loadMessages(); await loadFolders()}
        else toast('Błąd: ' + (r.error||'?'), 'err');
      }catch(err){toast('Błąd: '+err.message, 'err')}
    }
    if(a==='rename'){
      const nname = prompt('Nowa nazwa folderu:', name);
      if(!nname || nname===name) return;
      try{
        const r = await api('POST', '/api/poczta/folder/rename', {acct: STATE.selectedAcct, old_name: name, new_name: nname});
        if(r.ok){toast('✓ Nazwa zmieniona', 'ok'); await loadFolders(); if(STATE.selectedFolder===name) STATE.selectedFolder=nname}
        else toast('Błąd: ' + (r.error||'?'), 'err');
      }catch(err){toast('Błąd: '+err.message, 'err')}
    }
    if(a==='delete'){
      if(!confirm(`Usunąć folder "${name}"? Wszystkie wiadomości w nim zostaną też usunięte!`)) return;
      try{
        const r = await api('DELETE', '/api/poczta/folder?acct='+encodeURIComponent(STATE.selectedAcct)+'&name='+encodeURIComponent(name));
        if(r.ok){toast('✓ Folder usunięty', 'ok'); await loadFolders(); if(STATE.selectedFolder===name) STATE.selectedFolder='INBOX'; await loadMessages()}
        else toast('Błąd: ' + (r.error||'?'), 'err');
      }catch(err){toast('Błąd: '+err.message, 'err')}
    }
    if(a==='export'){
      window.open('/api/poczta/export?acct='+encodeURIComponent(STATE.selectedAcct)+'&folder='+encodeURIComponent(name), '_blank');
      toast('Eksport .mbox rozpoczęty…', 'ok');
    }
  }));
  setTimeout(()=>document.addEventListener('click', close), 50);
}

async function createFolderDialog(){
  if(!STATE.selectedAcct){toast('Wybierz konto', 'warn');return}
  const name = prompt('Nazwa nowego folderu:');
  if(!name) return;
  try{
    const r = await api('POST', '/api/poczta/folder/create', {acct: STATE.selectedAcct, name: name});
    if(r.ok){toast('✓ Folder utworzony', 'ok'); await loadFolders()}
    else toast('Błąd: ' + (r.error||'?'), 'err');
  }catch(e){toast('Błąd: '+e.message, 'err')}
}

// ═══ LISTA MAILI ═══════════════════════════════════════════════
async function loadMessages(){
  if(!STATE.selectedAcct) return;
  const host = document.getElementById('ml-items');
  document.getElementById('ml-title').textContent = STATE.folders.find(f=>f.name===STATE.selectedFolder)?.display_name || STATE.selectedFolder;
  host.innerHTML = '<div class="mail-list-loading">Ładuję wiadomości…</div>';
  try{
    const params = new URLSearchParams({
      acct: STATE.selectedAcct, folder: STATE.selectedFolder,
      limit: STATE.pageSize, offset: STATE.page * STATE.pageSize,
    });
    if(STATE.searchQ) params.set('search', STATE.searchQ);
    const r = await api('GET', '/api/poczta/messages?' + params);
    STATE.allMessages = r.messages || []; STATE.total = r.total || 0;
    // Pobierz świeży pin + snooze + tagi (zrównoleglone)
    try{
      const [pin, snooze, tagi] = await Promise.all([
        api('GET', '/api/poczta/pin'),
        api('GET', '/api/poczta/snooze?acct=' + encodeURIComponent(STATE.selectedAcct) + '&folder=' + encodeURIComponent(STATE.selectedFolder)),
        api('GET', '/api/poczta/tagi'),
      ]);
      STATE.pin = pin || {};
      STATE.snoozeMap[`${STATE.selectedAcct}:${STATE.selectedFolder}`] = snooze.snoozed || {};
      STATE.tagi = tagi || {definicje:[], przypisania:{}};
    }catch(e){console.warn('[loadMessages] meta load fail', e)}
    applyFilterAndSort();
  }catch(e){host.innerHTML = '<div class="mail-list-empty"><div class="ic">⚠</div><div>Błąd: ' + esc(e.message) + '</div></div>'}
}

function applyFilterAndSort(){
  let arr = STATE.allMessages.slice();
  // Filter
  if(STATE.activeFilter === 'unread') arr = arr.filter(m=>!m.seen);
  else if(STATE.activeFilter === 'flagged') arr = arr.filter(m=>m.flagged);
  else if(STATE.activeFilter === 'attachments') arr = arr.filter(m=>m.has_attachments);
  // Sort
  const sortOpt = document.getElementById('ml-sort')?.value || 'date_desc';
  const sign = sortOpt.endsWith('_asc') ? 1 : -1;
  const keyFn = sortOpt.startsWith('date') ? (m=>m.date||'')
              : sortOpt.startsWith('from') ? (m=>(m.from||'').toLowerCase())
              : sortOpt.startsWith('subject') ? (m=>(m.subject||'').toLowerCase())
              : sortOpt.startsWith('size') ? (m=>m.size||0)
              : (m=>m.date||'');
  arr.sort((a,b)=>{
    const A = keyFn(a), B = keyFn(b);
    if(A<B) return -1*sign;
    if(A>B) return 1*sign;
    return 0;
  });
  STATE.messages = arr;
  renderMessages();
}

function renderMessages(){
  const host = document.getElementById('ml-items');
  document.getElementById('ml-count')?.remove();
  if(!STATE.messages.length){
    host.innerHTML = '<div class="mail-list-empty"><div class="ic"></div><div>Folder jest pusty</div></div>';
    document.getElementById('ml-pagination').innerHTML = '';
    updateBulkBar();
    return;
  }
  // Snooze: ukryj uśpione UIDs (dla bieżącego folderu)
  const snoozedMap = STATE.snoozeMap[`${STATE.selectedAcct}:${STATE.selectedFolder}`] || {};
  const pinList = (STATE.pin && STATE.pin[`${STATE.selectedAcct}:${STATE.selectedFolder}`]) || [];
  const tagPrz = (STATE.tagi && STATE.tagi.przypisania) || {};
  const tagDef = (STATE.tagi && STATE.tagi.definicje) || [];
  function tagsFor(uid){
    const ids = tagPrz[`${STATE.selectedAcct}:${STATE.selectedFolder}:${uid}`] || [];
    return ids.map(id=>tagDef.find(t=>t.id===id)).filter(Boolean);
  }
  // Sortuj: przypięte pierwsze
  const sorted = [...STATE.messages].sort((a,b)=>{
    const ap = pinList.includes(String(a.uid)) ? 1 : 0;
    const bp = pinList.includes(String(b.uid)) ? 1 : 0;
    return bp - ap;
  });
  host.innerHTML = sorted.filter(m=>!snoozedMap[m.uid]).map(m=>{
    const name = extractName(m.from) || '(nieznany)';
    const attIc = m.has_attachments ? '<span class="mail-icon" title="Załączniki"></span>' : '';
    const flagIc = m.flagged ? '<span class="mail-icon" title="Oflagowane"></span>' : '';
    const pinIc = pinList.includes(String(m.uid)) ? '<span class="mail-pin-ic" title="Przypięte"></span>' : '';
    const picked = STATE.picked.has(m.uid);
    const myTags = tagsFor(String(m.uid));
    const tagsHtml = myTags.map(t=>`<span class="tag-chip" style="background:${esc(t.kolor)}">${esc(t.nazwa)}</span>`).join('');
    // Tryb unified — pokaż z jakiego konta pochodzi mail + zapamiętaj acct/folder
    const acctTag = (STATE.unified && m.acct_email)
      ? `<span class="mail-acct-tag" title="${esc(m.acct_email)}">${esc((m.acct_nazwa||m.acct_email).split('@')[0].substring(0,14))}</span>` : '';
    const dataAcct = m.acct_id ? ` data-acct="${esc(m.acct_id)}"` : '';
    const dataFolder = m.folder ? ` data-folder="${esc(m.folder)}"` : '';
    return `
      <div class="mail-item ${m.uid===STATE.selectedUid?'active':''} ${!m.seen?'unread':''} ${picked?'picked':''}" data-uid="${esc(m.uid)}"${dataAcct}${dataFolder} draggable="true">
        <input type="checkbox" class="pick-cb" ${picked?'checked':''} onclick="event.stopPropagation();window.__poczta.togglePick('${esc(m.uid)}', this.checked)">
        <div class="mail-item-line1">
          <span class="mail-from">${pinIc}${esc(name)}</span>
          <span class="mail-date">${esc(fmtDate(m.date))}</span>
        </div>
        <div class="mail-subject">${acctTag}${esc(m.subject)}${attIc}${flagIc}</div>
        ${tagsHtml ? `<div class="mail-tags">${tagsHtml}</div>` : ''}
      </div>
    `;
  }).join('');
  host.querySelectorAll('.mail-item').forEach(el=>{
    el.addEventListener('click', ()=>openMessage(el.dataset.uid, el.dataset.acct, el.dataset.folder));
    el.addEventListener('dragstart', (e)=>{
      e.dataTransfer.setData('text/mail-uid', el.dataset.uid);
      e.dataTransfer.effectAllowed = 'move';
    });
  });
  // Pagination
  const totalPages = Math.ceil(STATE.total / STATE.pageSize);
  const pag = document.getElementById('ml-pagination');
  pag.innerHTML = totalPages > 1 ? `
    <button class="btn ghost sm" ${STATE.page===0?'disabled':''} onclick="window.__poczta.prevPage()">← Pop.</button>
    <span style="margin:0 8px">Str. ${STATE.page+1}/${totalPages}</span>
    <button class="btn ghost sm" ${STATE.page>=totalPages-1?'disabled':''} onclick="window.__poczta.nextPage()">Nast. →</button>
    <span style="margin-left:auto;font-size:11px;color:#888">${STATE.messages.length}/${STATE.total} (po filtrze)</span>
  ` : `<span style="font-size:11px;color:#888">${STATE.messages.length} ${STATE.messages.length===1?'wiadomość':'wiadomości'}</span>`;
  updateBulkBar();
}

function togglePick(uid, checked){
  if(checked) STATE.picked.add(uid); else STATE.picked.delete(uid);
  document.querySelector(`.mail-item[data-uid="${uid}"]`)?.classList.toggle('picked', checked);
  updateBulkBar();
}

function updateBulkBar(){
  const bar = document.getElementById('bulk-bar');
  if(STATE.picked.size > 0){
    bar.style.display = 'flex';
    document.getElementById('bulk-count').textContent = STATE.picked.size + ' zaznaczonych';
  } else {
    bar.style.display = 'none';
  }
}

async function bulkAction(action){
  if(!STATE.picked.size) return;
  // 'move' uses proper folder picker (not prompt)
  if(action === 'move'){
    bulkMoveDialog();
    return;
  }
  if(action === 'trash' && !confirm(`Przenieść ${STATE.picked.size} wiadomości do kosza?`)) return;
  if(action === 'spam' && !confirm(`Oznaczyć ${STATE.picked.size} jako SPAM?`)) return;
  try{
    toast('Przetwarzam ' + STATE.picked.size + '…', 'ok');
    const r = await api('POST', '/api/poczta/bulk', {
      acct: STATE.selectedAcct, folder: STATE.selectedFolder,
      uids: Array.from(STATE.picked), action: action,
    });
    toast(`✓ ${r.ok||0} OK, ${r.fail||0} błędów`, r.fail ? 'warn' : 'ok');
    STATE.picked.clear();
    await loadMessages();
  }catch(e){toast('Błąd: '+e.message, 'err')}
}

function bulkMoveDialog(){
  const opts = STATE.folders.filter(f=>f.name!==STATE.selectedFolder)
    .map(f=>`<option value="${esc(f.name)}">${esc(f.display_name||f.name)}</option>`).join('');
  const html = `
    <div class="modal-back" onclick="if(event.target===this)window.__poczta.closeModal()">
      <div class="modal" style="max-width:480px">
        <div class="modal-h"><h3>Przenieś ${STATE.picked.size} wiadomości</h3><button class="modal-x" onclick="window.__poczta.closeModal()">✕</button></div>
        <div class="modal-body">
          <div class="fld"><label class="fld-lbl">Folder docelowy</label><select id="bulk-mv-target" class="fld-input">${opts}</select></div>
        </div>
        <div class="modal-foot">
          <button class="btn ghost" onclick="window.__poczta.closeModal()">Anuluj</button>
          <button class="btn gold" onclick="window.__poczta.doBulkMove()">Przenieś ${STATE.picked.size}</button>
        </div>
      </div>
    </div>`;
  document.getElementById('modals').innerHTML = html;
}
async function doBulkMove(){
  const target = document.getElementById('bulk-mv-target').value;
  if(!target) return;
  try{
    toast('Przenoszę…', 'ok');
    const r = await api('POST', '/api/poczta/bulk', {
      acct: STATE.selectedAcct, folder: STATE.selectedFolder,
      uids: Array.from(STATE.picked), action: 'move', target: target,
    });
    toast(`✓ Przeniesiono ${r.ok||0} wiadomości`, 'ok');
    STATE.picked.clear();
    closeModal();
    await loadMessages();
  }catch(e){toast('Błąd: '+e.message, 'err')}
}

// ═══ PODGLĄD MAILA ═════════════════════════════════════════════
// acctO / folderO — override (tryb unified: każdy mail ma swoje konto/folder)
async function openMessage(uid, acctO, folderO){
  STATE.selectedUid = uid;
  const acct = acctO || STATE.selectedAcct;
  const folder = folderO || STATE.selectedFolder;
  renderMessages();
  const host = document.getElementById('preview');
  host.innerHTML = '<div class="mail-list-loading">Ładuję…</div>';
  try{
    const r = await api('GET', '/api/poczta/message?acct='+encodeURIComponent(acct)+
      '&folder='+encodeURIComponent(folder)+'&uid='+encodeURIComponent(uid));
    if(r.error) throw new Error(r.error);
    // Zapamiętaj kontekst pochodzenia (potrzebne dla eksportu PDF / odpowiedzi w unified)
    r.acct_id = acct; r.folder = folder;
    renderPreviewMsg(r);
    const m = STATE.allMessages.find(x=>x.uid===uid); if(m){m.seen = true; renderMessages()}
    if(typeof updateRibbonState === 'function') updateRibbonState();
  }catch(e){host.innerHTML = '<div class="preview-empty"><div class="ic">⚠</div><div class="txt">' + esc(e.message) + '</div></div>'}
}

function renderPreviewMsg(m){
  const host = document.getElementById('preview');
  const dateStr = m.date ? new Date(m.date).toLocaleString('pl-PL') : '';
  const _pAcct = m.acct_id || STATE.selectedAcct;
  const _pFolder = m.folder || STATE.selectedFolder;
  const atts = (m.attachments||[]).map(a=>`
    <a class="att" href="/api/poczta/attachment?acct=${encodeURIComponent(_pAcct)}&folder=${encodeURIComponent(_pFolder)}&uid=${encodeURIComponent(m.uid)}&index=${a.index}" target="_blank" download="${esc(a.filename)}">
      <span class="att-ic"></span><span class="att-name" title="${esc(a.filename)}">${esc(a.filename)}</span><span class="att-size">${esc(fmtSize(a.size))}</span>
    </a>
  `).join('');
  const bodyContent = m.body_html
    ? m.body_html
    : '<pre style="white-space:pre-wrap;font:13px/1.55 system-ui;margin:0;padding:22px">' + esc(m.body_text||'(pusta wiadomość)') + '</pre>';
  // Toolbar buttons z preferencji (lub default)
  const toolbarPrefs = (STATE.prefs?.toolbar_buttons) || [
    {id:'reply', visible:true, label:'Odpowiedz', icon:'↩'},
    {id:'reply_all', visible:true, label:'Odp. wszystkim', icon:'↩↩'},
    {id:'forward', visible:true, label:'Prześlij', icon:'→'},
    {id:'flag', visible:true, label:m.flagged?'Odflaguj':'Oflaguj', icon: m.flagged?'☆':''},
    {id:'mark_unread', visible:true, label:'Nieprz.', icon:''},
    {id:'archive', visible:true, label:'Archiwum', icon:''},
    {id:'spam', visible:true, label:'SPAM', icon:'⚠'},
    {id:'move', visible:true, label:'Przenieś', icon:''},
    {id:'delete', visible:true, label:'Kosz', icon:''},
  ];
  const toolHandlers = {
    reply: "window.__poczta.replyMsg(false)",
    reply_all: "window.__poczta.replyMsg(true)",
    forward: "window.__poczta.forwardMsg()",
    flag: "window.__poczta.toggleFlag()",
    mark_unread: "window.__poczta.markUnread()",
    archive: "window.__poczta.actionMsg('archive')",
    spam: "window.__poczta.actionMsg('spam')",
    move: "window.__poczta.moveDialog()",
    delete: "window.__poczta.actionMsg('trash')",
  };
  const toolbarHtml = toolbarPrefs.filter(t=>t.visible).map(t=>
    `<button class="btn ${t.id==='delete'?'danger':'ghost'} sm" onclick="${toolHandlers[t.id]||''}">${t.icon} ${esc(t.label)}</button>`
  ).join('');
  // Pin state
  const pinList = (STATE.pin && STATE.pin[`${STATE.selectedAcct}:${STATE.selectedFolder}`]) || [];
  const isPinned = pinList.includes(String(m.uid));
  // Tagi
  const tagPrz = (STATE.tagi && STATE.tagi.przypisania) || {};
  const tagDef = (STATE.tagi && STATE.tagi.definicje) || [];
  const myTagIds = tagPrz[`${STATE.selectedAcct}:${STATE.selectedFolder}:${m.uid}`] || [];
  const myTags = myTagIds.map(id=>tagDef.find(t=>t.id===id)).filter(Boolean);
  const tagsHtml = myTags.map(t=>`<span class="tag-chip" style="background:${esc(t.kolor)}">${esc(t.nazwa)} <span class="tag-x" onclick="window.__poczta.untagMsg('${esc(m.uid)}','${esc(t.id)}')">×</span></span>`).join('');
  // Email-link-sprawa
  const senderEmail = extractEmail(m.from);
  const isBlocked = (STATE.blocklist||[]).some(b=>b.email === (senderEmail||'').toLowerCase());
  // Priorytet
  let priorityBadge = '';
  // (X-Priority header — można dodać przy fetch_message gdyby był ważny)
  host.innerHTML = `
    <div class="preview-head">
      <div class="preview-subject">${esc(m.subject || '(brak tematu)')}${priorityBadge}</div>
      <dl class="preview-meta">
        <dt>Od</dt><dd>${esc(m.from)} ${isBlocked?'<span style="color:#c00;font-weight:600">zablokowany</span>':''}</dd>
        <dt>Do</dt><dd>${esc(m.to)}</dd>
        ${m.cc?`<dt>DW</dt><dd>${esc(m.cc)}</dd>`:''}
        <dt>Data</dt><dd>${esc(dateStr)}</dd>
      </dl>
      ${tagsHtml ? `<div class="preview-tags">${tagsHtml} <button class="btn ghost xs" onclick="window.__poczta.tagPicker('${esc(m.uid)}')">+ tag</button></div>` : `<div class="preview-tags"><button class="btn ghost xs" onclick="window.__poczta.tagPicker('${esc(m.uid)}')">+ tag</button></div>`}
    </div>
    <!-- Tylko akcje kontekstowe per-wiadomość (standardowe operacje są w ribbonie u góry) -->
    <div class="preview-actions">
      <button class="btn ${isPinned?'gold':'ghost'} sm" onclick="window.__poczta.togglePinMsg('${esc(m.uid)}')">${isPinned?'Odepnij':'Przypnij'}</button>
      <button class="btn ghost sm" onclick="window.__poczta.snoozeMsg('${esc(m.uid)}')">Uśpij</button>
      <button class="btn ghost sm" onclick="window.__poczta.muteThr('${esc(m.subject||'')}')">Wycisz wątek</button>
      ${isBlocked
        ? `<button class="btn ghost sm" onclick="window.__poczta.unblockSnd('${esc(senderEmail)}')">✓ Odblokuj</button>`
        : `<button class="btn ghost sm" onclick="window.__poczta.blockSnd('${esc(senderEmail)}')">Blokuj</button>`}
      <button class="btn ghost sm" onclick="window.__poczta.linkToSprawa('${esc(m.uid)}', \`${esc(m.subject||'').replace(/`/g,'')}\`, \`${esc((m.body_text||'').substring(0,500)).replace(/`/g,'')}\`)">Do sprawy…</button>
      <button class="btn ghost sm" onclick="window.__poczta.saveContactFromMsg('${esc(senderEmail)}', \`${esc(extractName(m.from)).replace(/`/g,'')}\`)">Dodaj kontakt</button>
    </div>
    <div class="ai-bar">
      <strong style="font-size:11px;color:#1a4d2e;align-self:center">AI:</strong>
      <button onclick="window.__poczta.aiReplyGen()">Wygeneruj odpowiedź</button>
      <button onclick="window.__poczta.aiSummary()">Streszczenie wątku</button>
      <button onclick="window.__poczta.aiTranslate()">Tłumacz na PL</button>
      <button onclick="window.__poczta.aiUrgency()">Pilność / sentyment</button>
      <button onclick="window.__poczta.aiFolderSuggest()">Zasugeruj folder</button>
    </div>
    <div class="preview-body">
      <iframe id="msg-frame" sandbox="allow-same-origin"></iframe>
    </div>
    ${atts ? `<div class="preview-attachments">
      <div class="preview-attachments-h">Załączniki (${m.attachments.length})</div>
      <div class="att-list">${atts}</div>
    </div>` : ''}
  `;
  setTimeout(()=>{
    const fr = document.getElementById('msg-frame');
    if(!fr) return;
    const doc = fr.contentDocument || fr.contentWindow.document;
    doc.open();
    doc.write(`<!doctype html><html><head><meta charset="utf-8"><base target="_blank"><style>
      body{margin:0;padding:22px;font:14px/1.55 system-ui,Segoe UI,sans-serif;color:#1a1a1a}
      img{max-width:100%;height:auto}
      a{color:#0c1f14}
      blockquote{border-left:3px solid #d6d0c4;padding-left:12px;margin-left:0;color:#666}
      pre{white-space:pre-wrap;font:13px/1.5 monospace;background:#f4f4f1;padding:10px;border-radius:6px}
    </style></head><body>${bodyContent}</body></html>`);
    doc.close();
    setTimeout(()=>{try{fr.style.height = (doc.body.scrollHeight + 30) + 'px'}catch(e){}}, 200);
  }, 50);
  STATE.openMsg = m;
}

function renderPreview(){
  const host = document.getElementById('preview');
  if(!STATE.selectedUid){
    host.innerHTML = '<div class="preview-empty"><div class="ic"></div><div class="txt">Wybierz wiadomość z listy</div></div>';
    STATE.openMsg = null;
    if(typeof updateRibbonState === 'function') updateRibbonState();
  }
}

// ═══ AKCJE NA POJEDYNCZEJ WIADOMOŚCI ══════════════════════════
async function actionMsg(action){
  const m = STATE.openMsg; if(!m) return;
  const actionLabels = {trash: 'Przenieść do kosza?', spam: 'Oznaczyć jako SPAM?', archive: 'Archiwizować?'};
  if(actionLabels[action] && !confirm(actionLabels[action])) return;
  try{
    const r = await api('POST', '/api/poczta/action', {acct: STATE.selectedAcct, folder: STATE.selectedFolder, uid: m.uid, action: action});
    if(r.ok){
      const where = r.moved_to ? ` → „${r.moved_to}"` : '';
      const labels = {trash: 'Przeniesiono do kosza', spam: '⚠ Oznaczono jako SPAM', archive: 'Zarchiwizowano'};
      toast((labels[action]||'✓ Wykonano') + where, 'ok');
      STATE.selectedUid=null; renderPreview();
      await loadFolders();  // odśwież liczniki folderów
      await loadMessages();
    } else toast('Błąd: ' + (r.error||'?'), 'err');
  }catch(e){toast('Błąd: '+e.message, 'err')}
}
async function toggleFlag(){
  const m = STATE.openMsg; if(!m) return;
  await api('POST', '/api/poczta/flag', {acct: STATE.selectedAcct, folder: STATE.selectedFolder, uid: m.uid, flag: '\\Flagged', value: !m.flagged});
  await loadMessages(); await openMessage(m.uid);
}
async function markUnread(){
  const m = STATE.openMsg; if(!m) return;
  await api('POST', '/api/poczta/flag', {acct: STATE.selectedAcct, folder: STATE.selectedFolder, uid: m.uid, flag: '\\Seen', value: false});
  toast('✓ Oznaczono jako nieprzeczytane', 'ok');
  STATE.selectedUid=null; renderPreview(); await loadMessages();
}
function moveDialog(){
  const m = STATE.openMsg; if(!m) return;
  const opts = STATE.folders.filter(f=>f.name!==STATE.selectedFolder)
    .map(f=>`<option value="${esc(f.name)}">${esc(f.display_name||f.name)}</option>`).join('');
  const html = `
    <div class="modal-back" onclick="if(event.target===this)window.__poczta.closeModal()">
      <div class="modal" style="max-width:420px">
        <div class="modal-h"><h3>Przenieś</h3><button class="modal-x" onclick="window.__poczta.closeModal()">✕</button></div>
        <div class="modal-body">
          <div class="fld"><label class="fld-lbl">Folder docelowy</label><select id="mv-target" class="fld-input">${opts}</select></div>
        </div>
        <div class="modal-foot"><button class="btn ghost" onclick="window.__poczta.closeModal()">Anuluj</button><button class="btn gold" onclick="window.__poczta.doMove()">Przenieś</button></div>
      </div>
    </div>`;
  document.getElementById('modals').innerHTML = html;
}
async function doMove(){
  const target = document.getElementById('mv-target').value; if(!target) return;
  const m = STATE.openMsg;
  try{
    await api('POST', '/api/poczta/move', {acct: STATE.selectedAcct, src: STATE.selectedFolder, dest: target, uid: m.uid});
    toast('✓ Przeniesiono', 'ok'); closeModal();
    STATE.selectedUid=null; renderPreview(); await loadMessages();
  }catch(e){toast('Błąd: '+e.message, 'err')}
}

// ═══ COMPOSE — Rich Text Editor ════════════════════════════════
function openCompose(opts){
  opts = opts || {};
  const m = STATE.openMsg || {};
  const acct = STATE.konta.find(k=>k.id===STATE.selectedAcct) || {};
  const prefs = STATE.prefs || {};
  const quotePos = prefs.reply_quote_position || 'above';
  let to = opts.to || '', cc = '', subject = opts.subject || '', bodyHtml = opts.body_html || '', inReplyTo = '', references = '';
  if(opts.reply){
    to = extractEmail(m.from);
    subject = (m.subject||'').replace(/^(Re|Odp):\s*/i, ''); subject = 'Re: ' + subject;
    inReplyTo = m.message_id || '';
    references = (m.references ? m.references + ' ' : '') + '<' + (m.message_id||'') + '>';
    const dateStr = m.date ? new Date(m.date).toLocaleString('pl-PL') : '';
    const quote = `<blockquote style="border-left:3px solid #d6d0c4;padding-left:12px;margin-left:0;color:#666"><p style="color:#888;font-size:12px">Dnia ${dateStr}, ${esc(m.from)} napisał(a):</p>${m.body_html||esc(m.body_text||'').replace(/\n/g,'<br>')}</blockquote>`;
    bodyHtml = quotePos === 'above' ? `<p></p>${quote}` : `${quote}<p></p>`;
    if(opts.replyAll){
      const ccList = [];
      if(m.to) ccList.push(m.to); if(m.cc) ccList.push(m.cc);
      cc = ccList.join(', ').split(',').map(s=>s.trim()).filter(e=>e && extractEmail(e)!==acct.email).join(', ');
    }
  } else if(opts.forward){
    subject = 'Fwd: ' + (m.subject||'').replace(/^Fwd:\s*/i, '');
    const dateStr = m.date ? new Date(m.date).toLocaleString('pl-PL') : '';
    const quote = `<p style="color:#888;font-size:12px">— — — Wiadomość przekazana — — —<br>Od: ${esc(m.from)}<br>Data: ${dateStr}<br>Do: ${esc(m.to)}<br>Temat: ${esc(m.subject)}</p>${m.body_html||esc(m.body_text||'').replace(/\n/g,'<br>')}`;
    bodyHtml = `<p></p>${quote}`;
  }
  // Templates
  const templates = (prefs.templates || []).map((t,i)=>`<option value="${i}">${esc(t.name||'Bez nazwy')}</option>`).join('');
  const html = `
    <div class="modal-back" onclick="if(event.target===this)window.__poczta.closeModal()">
      <div class="modal modal-xl">
        <div class="modal-h">
          <h3>${opts.reply?'Odpowiedz':opts.forward?'Prześlij dalej':'Nowa wiadomość'}</h3>
          <button class="modal-x" onclick="window.__poczta.closeModal()">✕</button>
        </div>
        <div class="modal-body" style="padding:14px 22px">
          <div style="display:flex;align-items:center;gap:10px;padding:6px 0;border-bottom:1px solid #f0ede4;font-size:13px">
            <div style="font-size:12px;color:#888;width:60px;font-weight:600">Od:</div>
            <div style="flex:1">${esc(acct.from_name||'')} &lt;${esc(acct.email||'')}&gt;</div>
            ${templates ? `<select id="cm-template" style="font-size:12px;padding:3px 8px"><option value="">-- Wstaw szablon --</option>${templates}</select>` : ''}
            <select id="cm-priority" style="font-size:12px;padding:3px 8px">
              <option value="3">Priorytet: normalny</option>
              <option value="1">Wysoki</option>
              <option value="5">Niski</option>
            </select>
          </div>
          <div class="compose-fields">
            <div class="compose-fld"><div class="compose-fld-lbl">Do:</div><input type="text" id="cm-to" value="${esc(to)}" placeholder="adresat@example.com"></div>
            <div class="compose-fld"><div class="compose-fld-lbl">DW:</div><input type="text" id="cm-cc" value="${esc(cc)}" placeholder="opcjonalnie"></div>
            <div class="compose-fld"><div class="compose-fld-lbl">UDW:</div><input type="text" id="cm-bcc" placeholder="opcjonalnie"></div>
            <div class="compose-fld"><div class="compose-fld-lbl">Temat:</div><input type="text" id="cm-subject" value="${esc(subject)}"></div>
          </div>
          <div class="compose-tools" id="cm-tools">
            <button class="compose-tool" data-cmd="bold" title="Pogrubienie (Ctrl+B)"><b>B</b></button>
            <button class="compose-tool" data-cmd="italic" title="Kursywa (Ctrl+I)"><i>I</i></button>
            <button class="compose-tool" data-cmd="underline" title="Podkreślenie (Ctrl+U)"><u>U</u></button>
            <button class="compose-tool" data-cmd="strikeThrough" title="Przekreślenie"><s>S</s></button>
            <div class="compose-tool-sep"></div>
            <select onchange="document.execCommand('fontName',false,this.value);document.getElementById('cm-body').focus()" title="Czcionka">
              <option value="Inter, system-ui">Inter</option>
              <option value="Georgia">Georgia</option>
              <option value="Cormorant Garamond">Cormorant</option>
              <option value="Times New Roman">Times</option>
              <option value="Arial">Arial</option>
              <option value="Verdana">Verdana</option>
              <option value="Courier New">Courier</option>
              <option value="JetBrains Mono">Mono</option>
            </select>
            <select onchange="document.execCommand('fontSize',false,this.value);document.getElementById('cm-body').focus()" title="Rozmiar">
              <option value="2">10px</option>
              <option value="3" selected>14px</option>
              <option value="4">16px</option>
              <option value="5">18px</option>
              <option value="6">24px</option>
              <option value="7">36px</option>
            </select>
            <input type="color" onchange="document.execCommand('foreColor',false,this.value);document.getElementById('cm-body').focus()" title="Kolor tekstu" value="#1a1a1a" style="width:28px;height:24px;border:1px solid #d6d0c4;border-radius:3px;padding:0;cursor:pointer">
            <input type="color" onchange="document.execCommand('hiliteColor',false,this.value);document.getElementById('cm-body').focus()" title="Kolor tła" value="#ffff00" style="width:28px;height:24px;border:1px solid #d6d0c4;border-radius:3px;padding:0;cursor:pointer">
            <div class="compose-tool-sep"></div>
            <button class="compose-tool" data-cmd="insertUnorderedList" title="Lista punktowana">• ≡</button>
            <button class="compose-tool" data-cmd="insertOrderedList" title="Lista numerowana">1.</button>
            <button class="compose-tool" data-cmd="formatBlock:blockquote" title="Cytat">❝</button>
            <div class="compose-tool-sep"></div>
            <button class="compose-tool" data-cmd="justifyLeft" title="Wyrównaj do lewej">⇤</button>
            <button class="compose-tool" data-cmd="justifyCenter" title="Wyśrodkuj">═</button>
            <button class="compose-tool" data-cmd="justifyRight" title="Wyrównaj do prawej">⇥</button>
            <div class="compose-tool-sep"></div>
            <button class="compose-tool" onclick="window.__poczta.insertLink()" title="Wstaw link"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg></button>
            <button class="compose-tool" data-cmd="removeFormat" title="Usuń formatowanie">⌫</button>
            <div class="compose-tool-sep"></div>
            <button class="compose-tool" onclick="window.__poczta.openSnippetMenu(event)" title="Wstaw snippet">Snippety</button>
          </div>
          <div class="compose-body" id="cm-body" contenteditable="true" placeholder="Treść wiadomości… (wpisz /skrot aby wstawić snippet)">${bodyHtml}</div>
          <div id="cm-attachments" class="compose-attachments"></div>
          <input type="file" id="cm-file" style="display:none" multiple>
          <div style="margin-top:10px;display:flex;gap:8px;align-items:center;flex-wrap:wrap">
            <button class="btn ghost sm" onclick="document.getElementById('cm-file').click()">Załącz plik</button>
            <button class="btn ghost sm" onclick="window.__poczta.attachFromSprawa()">Z akt sprawy…</button>
            <button class="btn ghost sm" onclick="window.__poczta.openIcsModal()" title="Dodaj zaproszenie kalendarzowe">Zaproszenie</button>
            <label style="font-size:12px;color:#666;display:inline-flex;align-items:center;gap:6px">stopka:
              <select id="cm-sigsel" style="font-size:12px;padding:3px 8px"></select>
            </label>
            <label style="font-size:12px;color:#666;display:inline-flex;align-items:center;gap:6px"><input type="checkbox" id="cm-read-receipt"> potwierdzenie odbioru</label>
            <button class="btn ghost sm" onclick="window.__poczta.saveDraft()">Wersja robocza</button>
          </div>
        </div>
        <div class="modal-foot">
          <button class="btn ghost" onclick="window.__poczta.closeModal()">Anuluj</button>
          <button class="btn ghost" onclick="window.__poczta.openScheduleSendModal('${esc(inReplyTo)}', ${JSON.stringify(references)})">Wyślij później</button>
          <button class="btn gold" onclick='window.__poczta.sendCompose("${esc(inReplyTo)}", ${JSON.stringify(references)})'>Wyślij</button>
        </div>
      </div>
    </div>`;
  document.getElementById('modals').innerHTML = html;
  // Bind rich text tools
  document.querySelectorAll('.compose-tool[data-cmd]').forEach(btn=>{
    btn.addEventListener('click', (e)=>{
      e.preventDefault();
      const cmd = btn.dataset.cmd;
      if(cmd.startsWith('formatBlock:')){
        document.execCommand('formatBlock', false, cmd.split(':')[1]);
      } else {
        document.execCommand(cmd, false, null);
      }
      document.getElementById('cm-body').focus();
    });
  });
  // Template insert
  const tplSel = document.getElementById('cm-template');
  if(tplSel) tplSel.addEventListener('change', ()=>{
    const idx = parseInt(tplSel.value); if(isNaN(idx)) return;
    const tpl = (prefs.templates||[])[idx]; if(!tpl) return;
    if(tpl.subject && !document.getElementById('cm-subject').value){
      document.getElementById('cm-subject').value = tpl.subject;
    }
    const body = document.getElementById('cm-body');
    body.innerHTML = tpl.body + body.innerHTML;
    tplSel.value = '';
  });
  // Załączniki
  document.getElementById('cm-file').addEventListener('change', async (e)=>{
    const files = Array.from(e.target.files||[]); if(!files.length) return;
    STATE.composeAtts = STATE.composeAtts || [];
    for(const f of files){
      const arr = await f.arrayBuffer();
      const bytes = new Uint8Array(arr); let bin = '';
      for(let i=0;i<bytes.length;i++) bin += String.fromCharCode(bytes[i]);
      STATE.composeAtts.push({filename: f.name, content_type: f.type||'application/octet-stream', size: f.size, bytes: btoa(bin)});
    }
    renderComposeAtts();
  });
  // Populate signatures dropdown
  populateSigSelect();
  // Bind autocomplete for to/cc/bcc
  ['cm-to','cm-cc','cm-bcc'].forEach(id=>{
    const inp = document.getElementById(id); if(!inp) return;
    bindAddressAutocomplete(inp);
  });
  // Snippet shortcut detection (/skrot Enter)
  bindSnippetShortcut();
}

async function populateSigSelect(){
  const sel = document.getElementById('cm-sigsel'); if(!sel) return;
  try{
    // Zawsze pobierz świeże stopki (mogły się zmienić)
    const r = await api('GET', '/api/poczta/signatures?acct=' + encodeURIComponent(STATE.selectedAcct));
    STATE.signatures = r.signatures || [];
    const opts = ['<option value="__none__">— brak stopki —</option>']
      .concat(STATE.signatures.map(s=>`<option value="${esc(s.id)}" ${s.id==='default'?'selected':''}>${esc(s.nazwa)}</option>`));
    sel.innerHTML = opts.join('');
  }catch(e){
    sel.innerHTML = '<option value="default">Domyślna</option><option value="__none__">— brak —</option>';
  }
  // Wstaw domyślną stopkę do edytora od razu (widoczna jak w Outlooku)
  insertSigIntoBody(sel.value || 'default');
  // Zmiana stopki w dropdown → podmień w edytorze
  sel.addEventListener('change', ()=>insertSigIntoBody(sel.value));
}

// Wstawia/podmienia stopkę w edytorze (marker data-danaco-sig)
function insertSigIntoBody(sigId){
  const body = document.getElementById('cm-body'); if(!body) return;
  // Usuń poprzednią stopkę (jeśli była)
  const old = body.querySelector('[data-danaco-sig]');
  if(old) old.remove();
  if(sigId === '__none__') return;
  const sig = (STATE.signatures||[]).find(s=>s.id===sigId)
            || (STATE.signatures||[]).find(s=>s.id==='default');
  if(!sig || !sig.html) return;
  // Kontener stopki z markerem (oddzielony od treści)
  const wrap = document.createElement('div');
  wrap.setAttribute('data-danaco-sig', sigId);
  wrap.innerHTML = '<br>' + sig.html;
  body.appendChild(wrap);
}

function bindAddressAutocomplete(input){
  let timer = null, idx = 0, list = [];
  const dd = document.createElement('div'); dd.className = 'addr-autocomplete'; dd.style.display = 'none';
  document.body.appendChild(dd);
  function place(){
    const r = input.getBoundingClientRect();
    dd.style.top = (window.scrollY + r.bottom + 2) + 'px';
    dd.style.left = (window.scrollX + r.left) + 'px';
    dd.style.minWidth = r.width + 'px';
  }
  function render(){
    if(!list.length){dd.style.display='none';return}
    dd.innerHTML = list.map((s,i)=>`<div class="addr-sug ${i===idx?'active':''}" data-i="${i}">${esc(s.display)}<span class="addr-sug-mail">${esc(s.email)}</span></div>`).join('');
    dd.style.display = 'block'; place();
    dd.querySelectorAll('.addr-sug').forEach(el=>{
      el.addEventListener('mousedown', (e)=>{e.preventDefault(); chooseSug(parseInt(el.dataset.i))});
    });
  }
  function chooseSug(i){
    const sug = list[i]; if(!sug) return;
    const cur = input.value;
    const lastComma = cur.lastIndexOf(',');
    const head = lastComma>=0 ? cur.substring(0,lastComma+1) + ' ' : '';
    input.value = head + sug.email + ', ';
    dd.style.display = 'none'; input.focus();
  }
  input.addEventListener('input', ()=>{
    const cur = input.value;
    const lastComma = cur.lastIndexOf(',');
    const partial = (lastComma>=0 ? cur.substring(lastComma+1) : cur).trim();
    if(partial.length < 2){dd.style.display='none'; return}
    clearTimeout(timer);
    timer = setTimeout(async ()=>{
      try{
        const r = await api('GET', '/api/poczta/kontakty/autocomplete?q=' + encodeURIComponent(partial));
        list = r.wyniki || []; idx = 0; render();
      }catch(e){}
    }, 180);
  });
  input.addEventListener('keydown', (e)=>{
    if(dd.style.display === 'none') return;
    if(e.key === 'ArrowDown'){e.preventDefault(); idx=Math.min(list.length-1, idx+1); render()}
    else if(e.key === 'ArrowUp'){e.preventDefault(); idx=Math.max(0, idx-1); render()}
    else if(e.key === 'Enter' || e.key === 'Tab'){e.preventDefault(); chooseSug(idx)}
    else if(e.key === 'Escape'){dd.style.display='none'}
  });
  input.addEventListener('blur', ()=>setTimeout(()=>{dd.style.display='none'}, 120));
}

function bindSnippetShortcut(){
  const body = document.getElementById('cm-body'); if(!body) return;
  body.addEventListener('keydown', (e)=>{
    // Detekcja /skrot SPACE lub TAB
    if(e.key === ' ' || e.key === 'Tab'){
      const sel = window.getSelection();
      if(!sel || !sel.focusNode) return;
      const text = sel.focusNode.textContent || '';
      const offset = sel.focusOffset;
      const before = text.substring(0, offset);
      const m = before.match(/(\/\S+)$/);
      if(m){
        const skrot = m[1];
        const snip = (STATE.snippety||[]).find(s=>s.skrot.toLowerCase() === skrot.toLowerCase());
        if(snip){
          e.preventDefault();
          // Replace /skrot with snippet content
          const range = sel.getRangeAt(0);
          const newRange = document.createRange();
          newRange.setStart(sel.focusNode, offset - skrot.length);
          newRange.setEnd(sel.focusNode, offset);
          newRange.deleteContents();
          // Insert HTML
          const tmp = document.createElement('div');
          tmp.innerHTML = snip.tresc;
          const frag = document.createDocumentFragment();
          while(tmp.firstChild) frag.appendChild(tmp.firstChild);
          newRange.insertNode(frag);
          // Collapse selection to end
          sel.removeAllRanges();
          const after = document.createRange();
          after.setStart(body, body.childNodes.length);
          after.collapse(true);
          sel.addRange(after);
        }
      }
    }
  });
}

function openSnippetMenu(ev){
  ev && ev.preventDefault();
  if(!STATE.snippety || !STATE.snippety.length){
    toast('Brak snippetów — dodaj w Snippety', 'warn');
    return;
  }
  // Dropdown menu
  let menu = document.getElementById('snip-menu');
  if(menu) menu.remove();
  menu = document.createElement('div');
  menu.id = 'snip-menu';
  menu.className = 'addr-autocomplete';
  menu.style.maxHeight = '320px';
  const KAT = {powitanie:'', zakonczenie:'', klauzula:'', inne:'·'};
  menu.innerHTML = STATE.snippety.map(s=>`
    <div class="addr-sug" data-id="${esc(s.id)}">
      ${KAT[s.kategoria]||'·'} <strong>${esc(s.tytul)}</strong> <code style="color:#aa8748">${esc(s.skrot)}</code>
      <span class="addr-sug-mail">${esc((s.tresc||'').substring(0,80))}…</span>
    </div>
  `).join('');
  const tgt = ev.currentTarget || ev.target;
  const r = tgt.getBoundingClientRect();
  menu.style.top = (window.scrollY + r.bottom + 4) + 'px';
  menu.style.left = (window.scrollX + r.left) + 'px';
  document.body.appendChild(menu);
  menu.querySelectorAll('.addr-sug').forEach(el=>{
    el.addEventListener('mousedown', (e)=>{
      e.preventDefault();
      const id = el.dataset.id;
      const snip = STATE.snippety.find(s=>s.id===id);
      if(!snip) return;
      const body = document.getElementById('cm-body');
      body.focus();
      document.execCommand('insertHTML', false, snip.tresc);
      menu.remove();
    });
  });
  setTimeout(()=>{
    const close = (e)=>{
      if(!menu.contains(e.target)){menu.remove(); document.removeEventListener('click', close)}
    };
    document.addEventListener('click', close);
  }, 50);
}

function openScheduleSendModal(inReplyTo, references){
  const host = document.getElementById('modals');
  // Save current compose state so we can restore after
  const composeState = collectComposeData();
  const tomorrow = new Date(); tomorrow.setDate(tomorrow.getDate()+1); tomorrow.setHours(8,0,0,0);
  host.insertAdjacentHTML('beforeend', `
    <div class="modal-bg" id="sched-bg" onclick="if(event.target.id==='sched-bg')window.__poczta.closeSchedule()">
      <div class="modal modal-md" onclick="event.stopPropagation()">
        <div class="modal-head">
          <h3>Zaplanuj wysyłkę</h3>
          <button class="close-x" onclick="window.__poczta.closeSchedule()">×</button>
        </div>
        <div class="modal-body">
          <label>Wyślij o:</label>
          <input type="datetime-local" id="sched-when" value="${tomorrow.toISOString().slice(0,16)}">
          <p class="muted" style="margin-top:8px">Wiadomość zostanie wysłana automatycznie w wybranym czasie. Możesz ją anulować w sekcji „Zaplanowane".</p>
          <div style="display:flex;gap:6px;margin-top:10px;flex-wrap:wrap">
            <button class="btn ghost sm" onclick="window.__poczta.schedQuick(60)">+1 godz.</button>
            <button class="btn ghost sm" onclick="window.__poczta.schedQuick(180)">+3 godz.</button>
            <button class="btn ghost sm" onclick="window.__poczta.schedQuick(1440)">Jutro 8:00</button>
            <button class="btn ghost sm" onclick="window.__poczta.schedQuick(10080)">Za tydzień</button>
          </div>
        </div>
        <div class="modal-foot">
          <button class="btn ghost" onclick="window.__poczta.closeSchedule()">Anuluj</button>
          <button class="btn primary" onclick='window.__poczta.doScheduleSend("${esc(inReplyTo||"")}", ${JSON.stringify(references||"")})'>Zaplanuj</button>
        </div>
      </div>
    </div>`);
}
function closeSchedule(){const e=document.getElementById('sched-bg');if(e)e.remove()}
function schedQuick(minutes){
  const d = new Date(Date.now() + minutes*60*1000);
  if(minutes === 1440){
    d.setDate(d.getDate()-0);
    d.setHours(8,0,0,0);
    // already +1d via initial value, recompute
    const t = new Date(); t.setDate(t.getDate()+1); t.setHours(8,0,0,0);
    document.getElementById('sched-when').value = t.toISOString().slice(0,16);
    return;
  }
  document.getElementById('sched-when').value = d.toISOString().slice(0,16);
}

function collectComposeData(){
  const to = (document.getElementById('cm-to')?.value || '').split(',').map(s=>s.trim()).filter(Boolean);
  const cc = (document.getElementById('cm-cc')?.value || '').split(',').map(s=>s.trim()).filter(Boolean);
  const bcc = (document.getElementById('cm-bcc')?.value || '').split(',').map(s=>s.trim()).filter(Boolean);
  const subject = (document.getElementById('cm-subject')?.value || '').trim();
  const bodyHtml = document.getElementById('cm-body')?.innerHTML || '';
  const bodyText = document.getElementById('cm-body')?.innerText || '';
  const priority = document.getElementById('cm-priority')?.value || '3';
  const sigId = document.getElementById('cm-sigsel')?.value || 'default';
  const readReceipt = !!document.getElementById('cm-read-receipt')?.checked;
  return {to, cc, bcc, subject, body_html: bodyHtml, body_text: bodyText, priority, signature_id: sigId, read_receipt: readReceipt};
}

async function doScheduleSend(inReplyTo, references){
  const when = document.getElementById('sched-when')?.value;
  if(!when){toast('Wybierz datę i czas','warn');return}
  // Convert local datetime to ISO with offset
  const d = new Date(when);
  if(isNaN(d.getTime())){toast('Nieprawidłowa data','warn');return}
  if(d.getTime() < Date.now() + 30*1000){toast('Czas musi być w przyszłości (>30s)','warn');return}
  const dane = collectComposeData();
  if(!dane.to.length){toast('Podaj odbiorcę','warn');return}
  dane.in_reply_to = inReplyTo || undefined;
  dane.references = references || undefined;
  dane.attachments = STATE.composeAtts || [];
  // Map signature_id to override
  if(dane.signature_id === '__none__'){dane.append_signature = false; delete dane.signature_id}
  else dane.append_signature = true;
  // Prepare ICS if any
  if(STATE.composeIcs) dane.ics = STATE.composeIcs;
  try{
    const r = await api('POST', '/api/poczta/kolejka', {
      acct: STATE.selectedAcct, dane, wyslac_o: d.toISOString(), typ: 'scheduled',
    });
    if(!r.ok){toast(r.error||'Błąd','err');return}
    toast('✓ Zaplanowano wysyłkę na '+d.toLocaleString('pl-PL'), 'ok');
    closeSchedule(); closeModal(); STATE.composeAtts = []; STATE.composeIcs = null;
  }catch(e){toast('Błąd: '+e.message,'err')}
}

function openIcsModal(){
  const host = document.getElementById('modals');
  const now = new Date(); now.setMinutes(now.getMinutes() + 60); now.setSeconds(0, 0);
  const end = new Date(now.getTime() + 60*60*1000);
  host.insertAdjacentHTML('beforeend', `
    <div class="modal-bg" id="ics-bg" onclick="if(event.target.id==='ics-bg')window.__poczta.closeIcs()">
      <div class="modal modal-md" onclick="event.stopPropagation()">
        <div class="modal-head">
          <h3>Zaproszenie kalendarzowe</h3>
          <button class="close-x" onclick="window.__poczta.closeIcs()">×</button>
        </div>
        <div class="modal-body">
          <div class="form-grid">
            <label style="grid-column:1/-1">Tytuł *<input id="ics-tytul" placeholder="Spotkanie z klientem"></label>
            <label>Start *<input type="datetime-local" id="ics-start" value="${now.toISOString().slice(0,16)}"></label>
            <label>Koniec *<input type="datetime-local" id="ics-end" value="${end.toISOString().slice(0,16)}"></label>
            <label style="grid-column:1/-1">Lokalizacja<input id="ics-loc" placeholder="np. Kancelaria, Cieszyn"></label>
            <label style="grid-column:1/-1">Opis<textarea id="ics-opis" rows="3"></textarea></label>
          </div>
        </div>
        <div class="modal-foot">
          <button class="btn ghost" onclick="window.__poczta.closeIcs()">Anuluj</button>
          <button class="btn primary" onclick="window.__poczta.attachIcs()">Dołącz do wiadomości</button>
        </div>
      </div>
    </div>`);
}
function closeIcs(){const e=document.getElementById('ics-bg'); if(e) e.remove()}
function attachIcs(){
  const tytul = document.getElementById('ics-tytul').value.trim();
  if(!tytul){toast('Tytuł wymagany','warn');return}
  const startEl = document.getElementById('ics-start').value;
  const endEl = document.getElementById('ics-end').value;
  if(!startEl || !endEl){toast('Czas wymagany','warn');return}
  STATE.composeIcs = {
    tytul,
    start: new Date(startEl).toISOString(),
    end: new Date(endEl).toISOString(),
    lokalizacja: document.getElementById('ics-loc').value || '',
    opis: document.getElementById('ics-opis').value || '',
    organizator: (STATE.konta.find(k=>k.id===STATE.selectedAcct)||{}).email || '',
    uczestnicy: (document.getElementById('cm-to')?.value || '').split(',').map(s=>s.trim()).filter(Boolean),
  };
  toast('✓ Zaproszenie zostanie dołączone do e-maila','ok');
  closeIcs();
}

async function attachFromSprawa(){
  // Lekka integracja: pobierz vault i pokaż listę spraw + dokumentów do wyboru
  try{
    const v = await fetch('/vault.json').then(r=>r.json());
    const cases = v.cases || [];
    if(!cases.length){toast('Brak spraw','warn');return}
    const host = document.getElementById('modals');
    host.insertAdjacentHTML('beforeend', `
      <div class="modal-bg" id="sprawa-bg" onclick="if(event.target.id==='sprawa-bg')document.getElementById('sprawa-bg').remove()">
        <div class="modal modal-md" onclick="event.stopPropagation()">
          <div class="modal-head">
            <h3>Dołącz z akt sprawy</h3>
            <button class="close-x" onclick="document.getElementById('sprawa-bg').remove()">×</button>
          </div>
          <div class="modal-body">
            <select id="sprawa-sel" style="width:100%;margin-bottom:10px">
              <option value="">— wybierz sprawę —</option>
              ${cases.map(c=>`<option value="${esc(c.id)}">${esc(c.sygnatura||c.id)} — ${esc(c.nazwa||'')}</option>`).join('')}
            </select>
            <div id="sprawa-docs" class="muted">Wybierz sprawę aby zobaczyć dokumenty.</div>
          </div>
        </div>
      </div>`);
    const sel = document.getElementById('sprawa-sel');
    sel.addEventListener('change', async ()=>{
      const cid = sel.value; if(!cid){document.getElementById('sprawa-docs').innerHTML = '';return}
      const sprawa = cases.find(c=>c.id===cid);
      const docs = (sprawa && sprawa.dokumenty) || [];
      const host = document.getElementById('sprawa-docs');
      if(!docs.length){host.innerHTML='<i>Brak dokumentów w tej sprawie.</i>';return}
      host.innerHTML = docs.map(d=>`
        <div style="padding:6px;border-bottom:1px solid #f0e8db;display:flex;justify-content:space-between;align-items:center">
          <span>${esc(d.nazwa_pliku||d.nazwa||'?')}</span>
          <button class="btn primary xs" onclick="window.__poczta.doAttachFromSprawa('${esc(cid)}','${esc(d.id||d.nazwa_pliku||'')}','${esc(d.nazwa_pliku||d.nazwa||'')}')">Dołącz</button>
        </div>
      `).join('');
    });
  }catch(e){toast('Błąd: '+e.message,'err')}
}

async function doAttachFromSprawa(cid, docId, fname){
  try{
    // Pobierz plik z endpointu /api/case/{cid}/file?nazwa= albo /sprawy/{folder}/{file}
    // Najpierw spróbuj endpoint dokumentu
    const r = await fetch('/api/case/' + encodeURIComponent(cid) + '/document/' + encodeURIComponent(docId) + '/file');
    if(!r.ok){
      // Fallback: pobierz przez nazwę pliku
      const r2 = await fetch('/sprawy/' + encodeURIComponent(cid) + '/' + encodeURIComponent(fname));
      if(!r2.ok){toast('Nie można pobrać pliku','err');return}
      const blob = await r2.blob();
      const buf = await blob.arrayBuffer();
      const bytes = new Uint8Array(buf); let bin='';
      for(let i=0;i<bytes.length;i++) bin += String.fromCharCode(bytes[i]);
      STATE.composeAtts = STATE.composeAtts || [];
      STATE.composeAtts.push({filename: fname, content_type: blob.type||'application/octet-stream', size: bytes.length, bytes: btoa(bin)});
      renderComposeAtts();
      const bg = document.getElementById('sprawa-bg'); if(bg) bg.remove();
      toast('✓ Dołączono '+fname,'ok');
      return;
    }
    const blob = await r.blob();
    const buf = await blob.arrayBuffer();
    const bytes = new Uint8Array(buf); let bin='';
    for(let i=0;i<bytes.length;i++) bin += String.fromCharCode(bytes[i]);
    STATE.composeAtts = STATE.composeAtts || [];
    STATE.composeAtts.push({filename: fname, content_type: blob.type||'application/octet-stream', size: bytes.length, bytes: btoa(bin)});
    renderComposeAtts();
    const bg = document.getElementById('sprawa-bg'); if(bg) bg.remove();
    toast('✓ Dołączono '+fname,'ok');
  }catch(e){toast('Błąd: '+e.message,'err')}
}

function insertLink(){
  const url = prompt('URL linku:', 'https://');
  if(!url) return;
  document.execCommand('createLink', false, url);
  document.getElementById('cm-body').focus();
}

function renderComposeAtts(){
  const host = document.getElementById('cm-attachments'); if(!host) return;
  const atts = STATE.composeAtts || [];
  host.innerHTML = atts.length ? atts.map((a,i)=>`<span class="compose-att">${esc(a.filename)} <span style="opacity:0.6">(${esc(fmtSize(a.size))})</span><button onclick="window.__poczta.removeAtt(${i})">×</button></span>`).join('') : '';
}
function removeAtt(i){(STATE.composeAtts||[]).splice(i,1); renderComposeAtts()}

async function sendCompose(inReplyTo, references){
  const d = collectComposeData();
  if(!d.to.length){toast('Podaj odbiorcę','warn');return}
  if(!d.subject && !confirm('Wysłać bez tematu?')) return;
  const undoEnabled = (STATE.prefs && STATE.prefs.undo_send_seconds) ? Number(STATE.prefs.undo_send_seconds) : 0;
  // Czy potrzebujemy advanced-path? Tylko gdy faktycznie jest jakaś dodatkowa funkcja.
  // UWAGA: stopka jest już WSTAWIONA do edytora (body_html), więc append_signature=false
  // — server NIE dodaje jej ponownie (brak dublowania).
  const hasIcs = !!STATE.composeIcs;
  const hasReadReceipt = !!d.read_receipt;
  const usesAdvanced = undoEnabled > 0 || hasIcs || hasReadReceipt;

  // Prosty payload zgodny ze STARYM (sprawdzonym) /api/poczta/send
  const basicPayload = {
    acct: STATE.selectedAcct,
    to: d.to,
    cc: d.cc.length ? d.cc : undefined,
    bcc: d.bcc.length ? d.bcc : undefined,
    subject: d.subject,
    body_html: d.body_html,
    body_text: d.body_text,
    in_reply_to: inReplyTo || undefined,
    references: references || undefined,
    attachments: STATE.composeAtts || [],
    append_signature: false,
    priority: d.priority,
  };

  try{
    if(!usesAdvanced){
      // ── Ścieżka prosta: stary endpoint /api/poczta/send (działa od początku) ──
      toast('Wysyłam…','ok');
      const r = await api('POST', '/api/poczta/send', basicPayload);
      _handleSendResult(r);
      return;
    }

    // ── Ścieżka advanced (read receipts / ICS / undo) ──
    // Stopka jest już w body_html (z edytora) → append_signature=false, brak signature_id.
    const dane = {...basicPayload};
    delete dane.acct;
    if(hasReadReceipt) dane.read_receipt = true;
    if(hasIcs) dane.ics = STATE.composeIcs;
    if(undoEnabled > 0) dane.undo_seconds = undoEnabled;

    if(undoEnabled > 0){
      const r = await api('POST', '/api/poczta/send-advanced', {acct: STATE.selectedAcct, ...dane});
      if(!r.ok){toast('Błąd: ' + (r.error||'?'), 'err');return}
      const entryId = (r.entry||{}).id;
      closeModal(); STATE.composeAtts=[]; STATE.composeIcs=null;
      showUndoBar(entryId, undoEnabled);
      return;
    }
    toast('Wysyłam…','ok');
    const r = await api('POST', '/api/poczta/send-advanced', {acct: STATE.selectedAcct, ...dane});
    _handleSendResult(r);
  }catch(e){toast('Błąd wysyłki: '+e.message, 'err')}
}

function _handleSendResult(r){
  if(!r || !r.ok){
    toast('Błąd wysyłki: ' + ((r && r.error) || 'nieznany'), 'err');
    return;
  }
  // Sukces SMTP — sprawdź dodatkowe info
  let msg = '✓ Wiadomość wysłana';
  if(r.appended_to_sent){
    msg += ` → kopia w „${r.sent_folder||'Wysłane'}"`;
  } else {
    // SMTP OK, ale Sent nie zadziałał — to wymaga pokazania w widocznym toaście
    msg += ' (⚠ kopia w „Wysłane" się NIE zapisała — sprawdź uprawnienia IMAP lub konfigurację folderu Sent w ustawieniach)';
  }
  if(r.refused_recipients && Object.keys(r.refused_recipients).length){
    msg += ` · ⚠ niektórzy odbiorcy odrzuceni: ${Object.keys(r.refused_recipients).join(', ')}`;
  }
  toast(msg, r.appended_to_sent && !r.refused_recipients ? 'ok' : 'warn');
  closeModal(); STATE.composeAtts=[]; STATE.composeIcs=null;
  loadFolders().then(()=>loadMessages());
}

function showUndoBar(entryId, seconds){
  let bar = document.getElementById('undo-bar'); if(bar) bar.remove();
  bar = document.createElement('div'); bar.id = 'undo-bar'; bar.className = 'undo-bar';
  let left = seconds;
  bar.innerHTML = `<span>Wysyłka za <strong id="undo-cnt">${left}</strong> s</span>
    <button onclick="window.__poczta.cancelUndo('${esc(entryId)}')">Cofnij</button>`;
  document.body.appendChild(bar);
  const timer = setInterval(()=>{
    left -= 1;
    const cnt = document.getElementById('undo-cnt'); if(cnt) cnt.textContent = left;
    if(left <= 0){clearInterval(timer); bar.remove()}
  }, 1000);
  bar._timer = timer;
}
async function cancelUndo(entryId){
  try{
    const r = await api('POST', '/api/poczta/kolejka/cancel', {id: entryId});
    if(r.ok){
      const bar = document.getElementById('undo-bar');
      if(bar){clearInterval(bar._timer); bar.remove()}
      toast('✓ Wysyłka anulowana','ok');
    } else {
      toast('Już wysłane: '+(r.error||''),'warn');
    }
  }catch(e){toast('Błąd: '+e.message,'err')}
}

async function saveDraft(){
  const to = document.getElementById('cm-to').value.split(',').map(s=>s.trim()).filter(Boolean);
  const cc = document.getElementById('cm-cc').value.split(',').map(s=>s.trim()).filter(Boolean);
  const subject = document.getElementById('cm-subject').value.trim();
  const bodyHtml = document.getElementById('cm-body').innerHTML;
  const bodyText = document.getElementById('cm-body').innerText;
  try{
    const r = await api('POST', '/api/poczta/draft', {acct: STATE.selectedAcct, to, cc, subject, body_html: bodyHtml, body_text: bodyText});
    if(r.ok){toast('✓ Zapisano jako wersję roboczą (' + r.folder + ')', 'ok'); closeModal(); await loadFolders()}
    else toast('Błąd: ' + (r.error||'?'), 'err');
  }catch(e){toast('Błąd: '+e.message, 'err')}
}

// ═══ KONTA — modal ═════════════════════════════════════════════
async function openAcctModal(acctId){
  const editing = !!acctId;
  let acct = {}; if(editing) acct = STATE.konta.find(k=>k.id===acctId) || {};
  let presets = {};
  try{const r = await api('GET','/api/poczta/presets'); presets = r.presets||{}}catch(e){}
  const provCards = Object.entries(presets).map(([k,p])=>`<div class="prov-card" data-provider="${esc(k)}"><div class="prov-name">${esc(p.nazwa)}</div></div>`).join('');
  const html = `
    <div class="modal-back" onclick="if(event.target===this)window.__poczta.closeModal()">
      <div class="modal modal-wide">
        <div class="modal-h"><h3>${editing?'✎ Edytuj konto':'+ Dodaj konto pocztowe'}</h3><button class="modal-x" onclick="window.__poczta.closeModal()">✕</button></div>
        <div class="modal-body">
          <div class="fld">
            <label class="fld-lbl">Dostawca (kliknij aby auto-wypełnić)</label>
            <div class="prov-grid">${provCards}</div>
            <div id="prov-notes" class="fld-hint"></div>
          </div>
          <div class="fld-row">
            <div class="fld"><label class="fld-lbl">Nazwa konta</label><input type="text" class="fld-input" id="ak-nazwa" value="${esc(acct.nazwa||'')}"></div>
            <div class="fld"><label class="fld-lbl">Adres email</label><input type="email" class="fld-input" id="ak-email" value="${esc(acct.email||'')}"></div>
          </div>
          <div class="fld-row">
            <div class="fld"><label class="fld-lbl">Nazwa nadawcy (From)</label><input type="text" class="fld-input" id="ak-fromname" value="${esc(acct.from_name||'')}"></div>
            <div class="fld"><label class="fld-lbl">Reply-To</label><input type="text" class="fld-input" id="ak-replyto" value="${esc(acct.reply_to||'')}"></div>
          </div>
          <div class="fld"><label class="fld-lbl">Użytkownik/Login</label><input type="text" class="fld-input" id="ak-user" value="${esc(acct.user||acct.email||'')}"></div>
          <div class="fld"><label class="fld-lbl">Hasło ${editing?'(zostaw puste = nie zmieniaj)':''}</label><input type="password" class="fld-input" id="ak-pass"></div>
          <div style="margin-top:14px;padding-top:12px;border-top:1px solid #e6e2d6">
            <div style="font:600 12px Inter,system-ui;color:#666;text-transform:uppercase;letter-spacing:0.06em;margin-bottom:10px">IMAP</div>
            <div class="fld-row">
              <div class="fld"><label class="fld-lbl">Host</label><input type="text" class="fld-input" id="ak-imap-host" value="${esc(acct.imap_host||'')}"></div>
              <div class="fld"><label class="fld-lbl">Port</label><input type="number" class="fld-input" id="ak-imap-port" value="${esc(acct.imap_port||993)}"></div>
            </div>
            <label style="font-size:12px"><input type="checkbox" id="ak-imap-ssl" ${acct.imap_ssl!==false?'checked':''}> SSL/TLS</label>
          </div>
          <div style="margin-top:14px;padding-top:12px;border-top:1px solid #e6e2d6">
            <div style="font:600 12px Inter,system-ui;color:#666;text-transform:uppercase;letter-spacing:0.06em;margin-bottom:10px">SMTP</div>
            <div class="fld-row">
              <div class="fld"><label class="fld-lbl">Host</label><input type="text" class="fld-input" id="ak-smtp-host" value="${esc(acct.smtp_host||'')}"></div>
              <div class="fld"><label class="fld-lbl">Port</label><input type="number" class="fld-input" id="ak-smtp-port" value="${esc(acct.smtp_port||587)}"></div>
            </div>
            <div style="display:flex;gap:14px;flex-wrap:wrap">
              <label style="font-size:12px"><input type="checkbox" id="ak-smtp-ssl" ${acct.smtp_ssl?'checked':''}> SSL (465)</label>
              <label style="font-size:12px"><input type="checkbox" id="ak-smtp-starttls" ${acct.smtp_starttls!==false?'checked':''}> STARTTLS (587)</label>
            </div>
          </div>
          <div id="ak-test-result" style="margin-top:14px"></div>
        </div>
        <div class="modal-foot">
          ${editing?`<button class="btn danger sm" onclick="window.__poczta.delAcct('${esc(acctId)}')">Usuń</button>`:''}
          <span style="flex:1"></span>
          <button class="btn ghost" onclick="window.__poczta.testAcct(${editing?`'${esc(acctId)}'`:'null'})">Testuj</button>
          <button class="btn ghost" onclick="window.__poczta.closeModal()">Anuluj</button>
          <button class="btn gold" onclick="window.__poczta.saveAcct(${editing?`'${esc(acctId)}'`:'null'})">Zapisz</button>
        </div>
      </div>
    </div>`;
  document.getElementById('modals').innerHTML = html;
  document.querySelectorAll('.prov-card').forEach(el=>{
    el.addEventListener('click', ()=>{
      document.querySelectorAll('.prov-card').forEach(x=>x.classList.remove('selected'));
      el.classList.add('selected');
      const p = presets[el.dataset.provider]; if(!p) return;
      document.getElementById('ak-imap-host').value = p.imap_host;
      document.getElementById('ak-imap-port').value = p.imap_port;
      document.getElementById('ak-imap-ssl').checked = p.imap_ssl;
      document.getElementById('ak-smtp-host').value = p.smtp_host;
      document.getElementById('ak-smtp-port').value = p.smtp_port;
      document.getElementById('ak-smtp-ssl').checked = p.smtp_ssl;
      document.getElementById('ak-smtp-starttls').checked = p.smtp_starttls;
      document.getElementById('prov-notes').textContent = p.notes||'';
    });
  });
}

async function saveAcct(id){
  const data = {
    id: id || undefined,
    nazwa: document.getElementById('ak-nazwa').value.trim(),
    email: document.getElementById('ak-email').value.trim(),
    from_name: document.getElementById('ak-fromname').value.trim(),
    reply_to: document.getElementById('ak-replyto').value.trim(),
    user: document.getElementById('ak-user').value.trim(),
    password: document.getElementById('ak-pass').value,
    imap_host: document.getElementById('ak-imap-host').value.trim(),
    imap_port: parseInt(document.getElementById('ak-imap-port').value) || 993,
    imap_ssl: document.getElementById('ak-imap-ssl').checked,
    smtp_host: document.getElementById('ak-smtp-host').value.trim(),
    smtp_port: parseInt(document.getElementById('ak-smtp-port').value) || 587,
    smtp_ssl: document.getElementById('ak-smtp-ssl').checked,
    smtp_starttls: document.getElementById('ak-smtp-starttls').checked,
  };
  if(!data.nazwa||!data.email||!data.imap_host||!data.smtp_host||!data.user){toast('Wypełnij wymagane pola','warn');return}
  try{
    const r = await api('POST','/api/poczta/accounts', data);
    toast('✓ Zapisano', 'ok'); closeModal();
    await loadKonta();
    if(r.account?.id) selectAcct(r.account.id);
  }catch(e){toast('Błąd: '+e.message, 'err')}
}
async function delAcct(id){
  if(!confirm('Usunąć konto?')) return;
  try{
    await api('DELETE','/api/poczta/accounts?id='+encodeURIComponent(id));
    toast('Usunięto', 'ok'); closeModal();
    if(STATE.selectedAcct===id) STATE.selectedAcct=null;
    await loadKonta();
  }catch(e){toast('Błąd: '+e.message, 'err')}
}
async function testAcct(id){
  if(!id){toast('Najpierw zapisz konto','warn');return}
  const host = document.getElementById('ak-test-result');
  host.innerHTML = '<div style="padding:10px;background:#fff8e6;border-radius:6px;color:#8a6820">Testuję…</div>';
  try{
    const r = await api('POST','/api/poczta/test', {acct: id});
    const imapOk = r.imap?.ok, smtpOk = r.smtp?.ok;
    const color = (imapOk&&smtpOk) ? '#1a4d2e' : '#a04040';
    host.innerHTML = `<div style="padding:10px;background:${(imapOk&&smtpOk)?'#e8f5e9':'#fef0f0'};border-radius:6px;color:${color};font-size:13px">
      ${imapOk?'✓ IMAP OK':'✗ IMAP: '+(r.imap?.error||'?')}<br>
      ${smtpOk?'✓ SMTP OK':'✗ SMTP: '+(r.smtp?.error||'?')}
    </div>`;
  }catch(e){host.innerHTML = '<div style="padding:10px;background:#fef0f0;border-radius:6px;color:#a04040">Błąd: '+esc(e.message)+'</div>'}
}

// ═══ STOPKA ═══════════════════════════════════════════════════
async function openSignatureModal(){
  if(!STATE.selectedAcct){toast('Wybierz konto','warn');return}
  let sig = '';
  try{const r = await api('GET','/api/poczta/signature?acct='+encodeURIComponent(STATE.selectedAcct)); sig = r.html||''}catch(e){}
  const acct = STATE.konta.find(k=>k.id===STATE.selectedAcct)||{};
  const html = `
    <div class="modal-back" onclick="if(event.target===this)window.__poczta.closeModal()">
      <div class="modal modal-wide">
        <div class="modal-h"><h3>Stopka HTML — ${esc(acct.nazwa||acct.email)}</h3><button class="modal-x" onclick="window.__poczta.closeModal()">✕</button></div>
        <div class="modal-body">
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:14px">
            <div><label class="fld-lbl">Kod HTML</label><textarea id="sig-html" class="fld-input" style="min-height:340px;font:13px/1.5 monospace">${esc(sig)}</textarea></div>
            <div><label class="fld-lbl">Podgląd</label><div id="sig-preview" style="min-height:340px;padding:14px;border:1px solid #d6d0c4;border-radius:6px;background:#fff;overflow-y:auto">${sig}</div></div>
          </div>
        </div>
        <div class="modal-foot"><button class="btn ghost" onclick="window.__poczta.closeModal()">Anuluj</button><button class="btn gold" onclick="window.__poczta.saveSig()">Zapisz</button></div>
      </div>
    </div>`;
  document.getElementById('modals').innerHTML = html;
  document.getElementById('sig-html').addEventListener('input', e=>{document.getElementById('sig-preview').innerHTML = e.target.value});
}
async function saveSig(){
  const html = document.getElementById('sig-html').value;
  await api('POST','/api/poczta/signature', {acct: STATE.selectedAcct, html: html});
  toast('✓ Stopka zapisana','ok'); closeModal();
}

// ═══ USTAWIENIA — modal z tabami ════════════════════════════════
async function loadRules(){
  if(!STATE.selectedAcct){STATE.rules=[];return}
  try{const r = await api('GET','/api/poczta/rules?acct='+encodeURIComponent(STATE.selectedAcct)); STATE.rules = r.rules||[]}catch(e){STATE.rules=[]}
}

async function openSettingsModal(){
  if(!STATE.selectedAcct){toast('Wybierz konto','warn');return}
  await loadPrefs();
  await loadRules();
  const p = STATE.prefs || {};
  const html = `
    <div class="modal-back" onclick="if(event.target===this)window.__poczta.closeModal()">
      <div class="modal modal-xl" style="height:80vh">
        <div class="modal-h"><h3>Ustawienia Danaco Poczta</h3><button class="modal-x" onclick="window.__poczta.closeModal()">✕</button></div>
        <div class="tabs">
          <div class="tab active" data-tab="general">Ogólne</div>
          <div class="tab" data-tab="compose">Pisanie wiadomości</div>
          <div class="tab" data-tab="toolbar">Pasek narzędzi</div>
          <div class="tab" data-tab="templates">Szablony</div>
          <div class="tab" data-tab="rules">Reguły</div>
          <div class="tab" data-tab="backup">Backup / Eksport</div>
        </div>
        <div class="modal-body">
          <div class="tab-content active" id="tab-general">
            <div class="pref-row"><div><div class="pref-row-label">Domyślne sortowanie</div></div>
              <div class="pref-row-control"><select id="pr-sort" class="fld-input">
                <option value="date_desc" ${p.sort==='date_desc'?'selected':''}>Data ↓</option>
                <option value="date_asc" ${p.sort==='date_asc'?'selected':''}>Data ↑</option>
                <option value="from_asc" ${p.sort==='from_asc'?'selected':''}>Nadawca A→Z</option>
                <option value="subject_asc" ${p.sort==='subject_asc'?'selected':''}>Temat A→Z</option>
                <option value="size_desc" ${p.sort==='size_desc'?'selected':''}>Rozmiar ↓</option>
              </select></div>
            </div>
            <div class="pref-row"><div><div class="pref-row-label">Maili na stronę</div></div>
              <div class="pref-row-control"><input type="number" id="pr-page-size" class="fld-input" value="${p.page_size||50}" min="10" max="500"></div>
            </div>
            <div class="pref-row"><div><div class="pref-row-label">Auto-odświeżanie</div><div class="pref-row-hint">Co ile sekund (0 = wyłączone)</div></div>
              <div class="pref-row-control"><input type="number" id="pr-refresh" class="fld-input" value="${p.auto_refresh_interval||0}" min="0" max="3600"></div>
            </div>
            <div class="pref-row"><div><div class="pref-row-label">Auto-archiwizacja</div><div class="pref-row-hint">Przenieś maile starsze niż N dni do Archive (0 = wyłączone)</div></div>
              <div class="pref-row-control"><input type="number" id="pr-archive-days" class="fld-input" value="${p.auto_archive_days||0}" min="0"></div>
            </div>
          </div>
          <div class="tab-content" id="tab-compose">
            <div class="pref-row"><div><div class="pref-row-label">Pozycja cytatu przy odpowiedzi</div></div>
              <div class="pref-row-control"><select id="pr-quote-pos" class="fld-input">
                <option value="above" ${p.reply_quote_position==='above'?'selected':''}>Powyżej cytowanej (Top-post)</option>
                <option value="below" ${p.reply_quote_position==='below'?'selected':''}>Poniżej cytowanej (Bottom-post)</option>
              </select></div>
            </div>
            <div class="pref-row"><div><div class="pref-row-label">Domyślna czcionka kompozycji</div></div>
              <div class="pref-row-control"><input type="text" id="pr-font" class="fld-input" value="${esc(p.compose_default_font||'Inter, system-ui')}"></div>
            </div>
            <div class="pref-row"><div><div class="pref-row-label">Domyślny rozmiar</div></div>
              <div class="pref-row-control"><input type="text" id="pr-fontsize" class="fld-input" value="${esc(p.compose_default_size||'14px')}"></div>
            </div>
            <div class="pref-row"><div><div class="pref-row-label">Domyślny kolor tekstu</div></div>
              <div class="pref-row-control"><input type="color" id="pr-color" value="${esc(p.compose_default_color||'#1a1a1a')}"></div>
            </div>
          </div>
          <div class="tab-content" id="tab-toolbar">
            <p style="font-size:12px;color:#888">Włącz/wyłącz przyciski w pasku narzędzi (przy podglądzie wiadomości). Zmień kolejność przeciągając.</p>
            <div class="toolbar-config" id="toolbar-config">${renderToolbarConfig(p.toolbar_buttons)}</div>
          </div>
          <div class="tab-content" id="tab-templates">
            <p style="font-size:12px;color:#888">Szablony wiadomości — dostępne w composerze jako "Wstaw szablon".</p>
            <div id="templates-list">${renderTemplates(p.templates)}</div>
            <button class="btn ghost sm" onclick="window.__poczta.addTemplate()">+ Dodaj szablon</button>
          </div>
          <div class="tab-content" id="tab-rules">
            <p style="font-size:12px;color:var(--text-3);margin-bottom:14px">Automatyczne akcje: gdy mail spełnia warunek, wykonaj akcję. Klik <em>Uruchom reguły</em> stosuje je do bieżącego INBOX-a.</p>
            <div id="rules-list">${renderRules(STATE.rules)}</div>
            <div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap">
              <button class="btn ghost sm" onclick="window.__poczta.addRule()">+ Dodaj regułę</button>
              <button class="btn gold sm" onclick="window.__poczta.applyRules()">Uruchom reguły teraz</button>
            </div>
          </div>
          <div class="tab-content" id="tab-backup">
            <p style="font-size:12px;color:#888">Eksport całego folderu do pliku .mbox (standard kopii zapasowych poczty, importowalny w Thunderbird/Mailbird/etc.).</p>
            <div style="display:flex;flex-direction:column;gap:8px;margin-top:14px">
              ${STATE.folders.map(f=>`<button class="btn ghost" onclick="window.open('/api/poczta/export?acct=${encodeURIComponent(STATE.selectedAcct)}&folder=${encodeURIComponent(f.name)}', '_blank')" style="text-align:left">Eksportuj ${esc(f.display_name||f.name)}</button>`).join('')}
            </div>
          </div>
        </div>
        <div class="modal-foot"><button class="btn ghost" onclick="window.__poczta.closeModal()">Anuluj</button><button class="btn gold" onclick="window.__poczta.savePrefsModal()">Zapisz ustawienia</button></div>
      </div>
    </div>`;
  document.getElementById('modals').innerHTML = html;
  document.querySelectorAll('.tab').forEach(t=>{
    t.addEventListener('click', ()=>{
      document.querySelectorAll('.tab').forEach(x=>x.classList.remove('active'));
      document.querySelectorAll('.tab-content').forEach(x=>x.classList.remove('active'));
      t.classList.add('active');
      document.getElementById('tab-'+t.dataset.tab).classList.add('active');
    });
  });
}

function renderToolbarConfig(buttons){
  const defaults = [
    {id:'reply', label:'Odpowiedz', icon:'↩'}, {id:'reply_all', label:'Odp. wszystkim', icon:'↩↩'},
    {id:'forward', label:'Prześlij', icon:'→'}, {id:'flag', label:'Oflaguj', icon:''},
    {id:'mark_unread', label:'Nieprzeczytane', icon:''}, {id:'archive', label:'Archiwizuj', icon:''},
    {id:'spam', label:'SPAM', icon:'⚠'}, {id:'move', label:'Przenieś', icon:''},
    {id:'delete', label:'Do kosza', icon:''}, {id:'priority', label:'Priorytet', icon:''},
  ];
  const config = buttons || defaults.map(b=>({...b, visible:true}));
  return config.map((b,i)=>`
    <div class="toolbar-cfg-item ${b.visible?'':'disabled'}" data-id="${esc(b.id)}">
      <input type="checkbox" ${b.visible?'checked':''} onchange="window.__poczta.toggleToolbarBtn(${i})">
      <span>${b.icon}</span>
      <span style="flex:1">${esc(b.label)}</span>
    </div>
  `).join('');
}

function renderRules(rules){
  rules = rules || [];
  if(!rules.length) return '<p style="font-size:12px;color:var(--text-3);padding:14px;text-align:center;background:var(--beige-1);border-radius:6px">Brak reguł. Dodaj pierwszą poniżej.</p>';
  const folderOpts = STATE.folders.map(f=>`<option value="${esc(f.name)}">${esc(f.display_name||f.name)}</option>`).join('');
  return rules.map((r,i)=>`
    <div style="padding:12px;border:1px solid var(--border-strong);border-radius:8px;margin-bottom:8px;background:var(--beige-1)">
      <div style="display:flex;gap:8px;align-items:center;margin-bottom:8px">
        <input type="text" class="fld-input" value="${esc(r.name||'')}" placeholder="Nazwa reguły" onchange="window.__poczta.updateRule(${i},'name',this.value)" style="flex:1">
        <button class="btn danger sm" onclick="window.__poczta.delRule(${i})"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg></button>
      </div>
      <div style="font:600 10px var(--ff-ui);color:var(--text-3);text-transform:uppercase;letter-spacing:0.06em;margin-bottom:6px">GDY mail zawiera:</div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:10px">
        <input type="text" class="fld-input" value="${esc(r.match?.from||'')}" placeholder="Od (zawiera)" onchange="window.__poczta.updateRule(${i},'match.from',this.value)">
        <input type="text" class="fld-input" value="${esc(r.match?.subject_contains||'')}" placeholder="Temat zawiera" onchange="window.__poczta.updateRule(${i},'match.subject_contains',this.value)">
      </div>
      <div style="font:600 10px var(--ff-ui);color:var(--text-3);text-transform:uppercase;letter-spacing:0.06em;margin-bottom:6px">WYKONAJ:</div>
      <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px">
        <select class="fld-input" onchange="window.__poczta.updateRule(${i},'action.move_to',this.value)">
          <option value="">Przenieś do…</option>
          ${folderOpts.replace(`value="${esc(r.action?.move_to||'')}"`, `value="${esc(r.action?.move_to||'')}" selected`)}
        </select>
        <label style="display:flex;align-items:center;gap:6px;font-size:12px"><input type="checkbox" ${r.action?.mark==='read'?'checked':''} onchange="window.__poczta.updateRule(${i},'action.mark',this.checked?'read':'')"> Oznacz jako przeczytane</label>
        <label style="display:flex;align-items:center;gap:6px;font-size:12px"><input type="checkbox" ${r.action?.flag?'checked':''} onchange="window.__poczta.updateRule(${i},'action.flag',this.checked)"> Oflaguj</label>
      </div>
    </div>
  `).join('');
}

function renderTemplates(templates){
  templates = templates || [];
  if(!templates.length) return '<p style="font-size:12px;color:var(--text-3);padding:14px;text-align:center;background:var(--beige-1);border-radius:6px">Brak szablonów. Dodaj pierwszy poniżej.</p>';
  return templates.map((t,i)=>`
    <div style="padding:10px;border:1px solid #d6d0c4;border-radius:6px;margin-bottom:8px;background:#f8f7f3">
      <div style="display:flex;gap:8px;align-items:center;margin-bottom:6px">
        <input type="text" class="fld-input" value="${esc(t.name||'')}" placeholder="Nazwa szablonu" onchange="window.__poczta.updateTemplate(${i}, 'name', this.value)" style="flex:1">
        <input type="text" class="fld-input" value="${esc(t.subject||'')}" placeholder="Temat (opcjonalnie)" onchange="window.__poczta.updateTemplate(${i}, 'subject', this.value)" style="flex:1">
        <button class="btn danger sm" onclick="window.__poczta.delTemplate(${i})"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg></button>
      </div>
      <textarea class="fld-input" placeholder="Treść HTML szablonu" style="min-height:80px;font:12px monospace" onchange="window.__poczta.updateTemplate(${i}, 'body', this.value)">${esc(t.body||'')}</textarea>
    </div>
  `).join('');
}

function toggleToolbarBtn(idx){
  if(!STATE.prefs.toolbar_buttons){STATE.prefs.toolbar_buttons = []}
  if(STATE.prefs.toolbar_buttons[idx]){
    STATE.prefs.toolbar_buttons[idx].visible = !STATE.prefs.toolbar_buttons[idx].visible;
  }
}
function addTemplate(){
  if(!STATE.prefs.templates) STATE.prefs.templates = [];
  STATE.prefs.templates.push({name:'Nowy szablon', subject:'', body:''});
  document.getElementById('templates-list').innerHTML = renderTemplates(STATE.prefs.templates);
}
function updateTemplate(i, field, val){
  if(!STATE.prefs.templates) STATE.prefs.templates = [];
  if(STATE.prefs.templates[i]) STATE.prefs.templates[i][field] = val;
}
function delTemplate(i){
  if(!STATE.prefs.templates) return;
  STATE.prefs.templates.splice(i, 1);
  document.getElementById('templates-list').innerHTML = renderTemplates(STATE.prefs.templates);
}

function addRule(){
  STATE.rules.push({name:'Nowa reguła', match:{}, action:{}});
  document.getElementById('rules-list').innerHTML = renderRules(STATE.rules);
}
function updateRule(i, path, val){
  if(!STATE.rules[i]) return;
  const parts = path.split('.');
  if(parts.length === 1){
    STATE.rules[i][parts[0]] = val;
  } else {
    if(!STATE.rules[i][parts[0]]) STATE.rules[i][parts[0]] = {};
    STATE.rules[i][parts[0]][parts[1]] = val;
  }
}
function delRule(i){
  STATE.rules.splice(i, 1);
  document.getElementById('rules-list').innerHTML = renderRules(STATE.rules);
}

async function savePrefsModal(){
  const newPrefs = {
    ...STATE.prefs,
    sort: document.getElementById('pr-sort').value,
    page_size: parseInt(document.getElementById('pr-page-size').value)||50,
    auto_refresh_interval: parseInt(document.getElementById('pr-refresh').value)||0,
    auto_archive_days: parseInt(document.getElementById('pr-archive-days').value)||0,
    reply_quote_position: document.getElementById('pr-quote-pos').value,
    compose_default_font: document.getElementById('pr-font').value,
    compose_default_size: document.getElementById('pr-fontsize').value,
    compose_default_color: document.getElementById('pr-color').value,
  };
  await savePrefs(newPrefs);
  // Zapisz też reguły
  try{
    await api('POST','/api/poczta/rules', {acct: STATE.selectedAcct, rules: STATE.rules});
  }catch(e){console.warn('save rules', e)}
  toast('✓ Ustawienia zapisane','ok'); closeModal();
  // Re-apply
  await loadPrefs();
  applyFilterAndSort();
  // Restart auto-refresh (na wypadek zmiany interval)
  setupAutoRefresh();
}

// ═══ RESIZE COLUMN HANDLES ═══════════════════════════════════════
function initResizeHandles(){
  document.querySelectorAll('.resize-handle').forEach(handle=>{
    const targetId = handle.dataset.target;
    let startX = 0, startW = 0, dragging = false;
    handle.addEventListener('mousedown', (e)=>{
      dragging = true; handle.classList.add('dragging');
      startX = e.clientX;
      startW = document.getElementById(targetId).offsetWidth;
      e.preventDefault();
    });
    document.addEventListener('mousemove', (e)=>{
      if(!dragging) return;
      const delta = e.clientX - startX;
      const newW = Math.max(180, Math.min(700, startW + delta));
      document.getElementById(targetId).style.width = newW + 'px';
    });
    document.addEventListener('mouseup', async ()=>{
      if(!dragging) return;
      dragging = false; handle.classList.remove('dragging');
      // Save width
      const widths = {
        sidebar: document.getElementById('sidebar').offsetWidth,
        maillist: document.getElementById('maillist').offsetWidth,
      };
      await savePrefs({column_widths: widths});
    });
  });
}

// ═══ AUTO-REFRESH ═══════════════════════════════════════════════
let autoRefreshTimer = null;
function setupAutoRefresh(){
  if(autoRefreshTimer){clearInterval(autoRefreshTimer);autoRefreshTimer = null}
  const interval = STATE.prefs?.auto_refresh_interval || 0;
  if(interval > 0){
    autoRefreshTimer = setInterval(()=>{
      console.log('[poczta] auto-refresh');
      loadMessages();
    }, interval * 1000);
  }
}

// ═══ MODAL helpers ═════════════════════════════════════════════
function closeModal(){document.getElementById('modals').innerHTML = ''}

// ═══ Search ═══════════════════════════════════════════════════
let searchTimer = null;
document.getElementById('ml-search').addEventListener('input', (e)=>{
  STATE.searchQ = e.target.value; STATE.page = 0;
  clearTimeout(searchTimer); searchTimer = setTimeout(loadMessages, 400);
});
document.getElementById('ml-sort').addEventListener('change', ()=>{
  savePrefs({sort: document.getElementById('ml-sort').value});
  applyFilterAndSort();
});
document.querySelectorAll('.chip[data-filter]').forEach(el=>{
  el.addEventListener('click', ()=>{
    document.querySelectorAll('.chip').forEach(c=>c.classList.remove('active'));
    el.classList.add('active');
    STATE.activeFilter = el.dataset.filter;
    applyFilterAndSort();
  });
});

// ═══ Bulk bar buttons ═══════════════════════════════════════════
document.querySelectorAll('[data-bulk]').forEach(btn=>{
  btn.addEventListener('click', ()=>bulkAction(btn.dataset.bulk));
});
document.getElementById('bulk-clear').addEventListener('click', ()=>{STATE.picked.clear(); renderMessages()});

// ═══ PHASE 3+: Nowe moduły (książka adresowa, snippety, tagi, multi-stopki) ═══

// State dla nowych modułów
STATE.kontakty = [];
STATE.tagi = {definicje:[], przypisania:{}};
STATE.snippety = [];
STATE.pin = {};
STATE.snoozeMap = {};
STATE.blocklist = [];
STATE.virtualFolders = [];
STATE.signatures = [];
STATE.linkSprawy = {};

async function loadModulesAll(){
  try{
    const [k, t, p, b, s, v] = await Promise.all([
      api('GET', '/api/poczta/kontakty'),
      api('GET', '/api/poczta/tagi'),
      api('GET', '/api/poczta/pin'),
      api('GET', '/api/poczta/blocklist'),
      api('GET', '/api/poczta/snippets'),
      api('GET', '/api/poczta/virtual'),
    ]);
    STATE.kontakty = k.kontakty || [];
    STATE.tagi = t || {definicje:[], przypisania:{}};
    STATE.pin = p || {};
    STATE.blocklist = b.lista || [];
    STATE.snippety = s.snippety || [];
    STATE.virtualFolders = v.virtual || [];
  }catch(e){console.warn('[loadModulesAll]', e)}
}

// ─── KSIĄŻKA ADRESOWA ─────────────────────────────────────────────
function openKontaktyModal(){
  loadModulesAll().then(()=>renderKontaktyModal());
}
function renderKontaktyModal(){
  const host = document.getElementById('modals');
  host.innerHTML = `
    <div class="modal-bg" onclick="window.__poczta.closeModal(event)">
      <div class="modal modal-xl" onclick="event.stopPropagation()">
        <div class="modal-head">
          <h3>Książka adresowa</h3>
          <button class="close-x" onclick="window.__poczta.closeModal()">×</button>
        </div>
        <div class="modal-body">
          <div class="kontakty-toolbar">
            <input type="text" id="kont-search" placeholder="Szukaj kontaktu (imię, email, firma)…" style="flex:1">
            <button class="btn primary sm" onclick="window.__poczta.newKontakt()">+ Nowy</button>
            <label class="btn ghost sm">Import .vcf
              <input type="file" accept=".vcf,text/vcard" style="display:none" onchange="window.__poczta.importVcf(this)">
            </label>
            <a class="btn ghost sm" href="/api/poczta/kontakty/export-vcf" download>Export .vcf</a>
          </div>
          <div class="kontakty-grid" id="kont-list">${renderKontaktyList()}</div>
        </div>
      </div>
    </div>`;
  const s = document.getElementById('kont-search');
  s.addEventListener('input', ()=>{
    document.getElementById('kont-list').innerHTML = renderKontaktyList(s.value);
  });
}
function renderKontaktyList(filter){
  const q = (filter||'').toLowerCase();
  const list = STATE.kontakty.filter(k=>{
    if(!q) return true;
    return (k.email||'').toLowerCase().includes(q) ||
           (k.imie||'').toLowerCase().includes(q) ||
           (k.nazwisko||'').toLowerCase().includes(q) ||
           (k.firma||'').toLowerCase().includes(q);
  });
  if(!list.length) return '<div class="empty-msg">Brak kontaktów — kliknij „+ Nowy" lub zaimportuj plik .vcf.</div>';
  const KAT = {klient:'Klient', sad:'Sąd', prokuratura:'Prokuratura', kontrahent:'Kontrahent', inne:'· Inne'};
  return list.map(k=>`
    <div class="kontakt-card" data-id="${esc(k.id)}">
      <div class="kontakt-avatar">${esc((k.imie||k.email||'?').charAt(0).toUpperCase())}</div>
      <div class="kontakt-body">
        <div class="kontakt-name">${esc((k.imie+' '+k.nazwisko).trim() || k.email)}</div>
        <div class="kontakt-email">${esc(k.email)}</div>
        ${k.firma?`<div class="kontakt-firma">${esc(k.firma)}</div>`:''}
        ${k.telefon?`<div class="kontakt-tel">${esc(k.telefon)}</div>`:''}
        <div class="kontakt-kat">${KAT[k.kategoria]||'· Inne'}</div>
        ${k.notatki?`<div class="kontakt-note">${esc(k.notatki)}</div>`:''}
      </div>
      <div class="kontakt-actions">
        <button class="btn ghost xs" onclick="window.__poczta.editKontakt('${esc(k.id)}')">✎</button>
        <button class="btn ghost xs" onclick="window.__poczta.composeTo('${esc(k.email)}')"></button>
        <button class="btn danger xs" onclick="window.__poczta.delKontakt('${esc(k.id)}')"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg></button>
      </div>
    </div>
  `).join('');
}
function newKontakt(){ kontaktForm(null) }
function editKontakt(id){
  const k = STATE.kontakty.find(x=>x.id===id);
  if(k) kontaktForm(k);
}
function kontaktForm(k){
  k = k || {};
  const host = document.getElementById('modals');
  host.innerHTML = `
    <div class="modal-bg" onclick="window.__poczta.closeModal(event)">
      <div class="modal modal-md" onclick="event.stopPropagation()">
        <div class="modal-head">
          <h3>${k.id?'Edycja':'Nowy'} kontakt</h3>
          <button class="close-x" onclick="window.__poczta.openKontaktyModal()">×</button>
        </div>
        <div class="modal-body">
          <form id="kont-form" class="form-grid">
            <input type="hidden" name="id" value="${esc(k.id||'')}">
            <label>Imię<input name="imie" value="${esc(k.imie||'')}"></label>
            <label>Nazwisko<input name="nazwisko" value="${esc(k.nazwisko||'')}"></label>
            <label style="grid-column:1/-1">Email *<input name="email" type="email" required value="${esc(k.email||'')}"></label>
            <label>Telefon<input name="telefon" value="${esc(k.telefon||'')}"></label>
            <label>Firma / instytucja<input name="firma" value="${esc(k.firma||'')}"></label>
            <label style="grid-column:1/-1">Kategoria
              <select name="kategoria">
                <option value="klient" ${k.kategoria==='klient'?'selected':''}>Klient</option>
                <option value="sad" ${k.kategoria==='sad'?'selected':''}>Sąd</option>
                <option value="prokuratura" ${k.kategoria==='prokuratura'?'selected':''}>Prokuratura</option>
                <option value="kontrahent" ${k.kategoria==='kontrahent'?'selected':''}>Kontrahent</option>
                <option value="inne" ${k.kategoria==='inne'||!k.kategoria?'selected':''}>· Inne</option>
              </select>
            </label>
            <label style="grid-column:1/-1">Notatki<textarea name="notatki" rows="3">${esc(k.notatki||'')}</textarea></label>
          </form>
        </div>
        <div class="modal-foot">
          <button class="btn ghost" onclick="window.__poczta.openKontaktyModal()">Anuluj</button>
          <button class="btn primary" onclick="window.__poczta.saveKontakt()">Zapisz</button>
        </div>
      </div>
    </div>`;
}
async function saveKontakt(){
  const f = document.getElementById('kont-form');
  const fd = new FormData(f);
  const data = Object.fromEntries(fd.entries());
  if(!data.email){toast('Email wymagany','warn');return}
  try{
    const r = await api('POST', '/api/poczta/kontakty', data);
    if(!r.ok){toast(r.error || 'Błąd','err');return}
    toast('✓ Zapisano kontakt','ok');
    await loadModulesAll();
    openKontaktyModal();
  }catch(e){toast('Błąd: '+e.message,'err')}
}
async function delKontakt(id){
  if(!confirm('Usunąć kontakt?')) return;
  try{
    await fetch(API + '/api/poczta/kontakty?id=' + encodeURIComponent(id), {method:'DELETE'});
    await loadModulesAll();
    openKontaktyModal();
  }catch(e){toast('Błąd: '+e.message,'err')}
}
async function importVcf(input){
  const f = input.files && input.files[0]; if(!f) return;
  const text = await f.text();
  try{
    const r = await fetch(API + '/api/poczta/kontakty/import-vcf', {
      method:'POST', headers:{'Content-Type':'text/plain'}, body: text
    });
    const j = await r.json();
    toast(`✓ Zaimportowano: ${j.dodane}, pominięto: ${j.pominiete}`, 'ok');
    await loadModulesAll();
    openKontaktyModal();
  }catch(e){toast('Błąd: '+e.message,'err')}
}

// ─── SNIPPETY ─────────────────────────────────────────────────────
function openSnippetyModal(){
  loadModulesAll().then(()=>renderSnippetyModal());
}
function renderSnippetyModal(){
  const host = document.getElementById('modals');
  const KAT = {powitanie:'Powitanie', zakonczenie:'Zakończenie', klauzula:'Klauzula', inne:'· Inne'};
  const rows = STATE.snippety.map(s=>`
    <tr data-id="${esc(s.id)}">
      <td><code>${esc(s.skrot)}</code></td>
      <td>${esc(s.tytul)}</td>
      <td>${KAT[s.kategoria]||'· Inne'}</td>
      <td class="snip-tresc">${esc((s.tresc||'').substring(0,120))}${(s.tresc||'').length>120?'…':''}</td>
      <td class="row-acts">
        <button class="btn ghost xs" onclick="window.__poczta.editSnippet('${esc(s.id)}')">✎</button>
        <button class="btn danger xs" onclick="window.__poczta.delSnippet('${esc(s.id)}')"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg></button>
      </td>
    </tr>`).join('') ||
    '<tr><td colspan="5" class="empty-msg">Brak snippetów. Dodaj pierwszy.</td></tr>';
  host.innerHTML = `
    <div class="modal-bg" onclick="window.__poczta.closeModal(event)">
      <div class="modal modal-xl" onclick="event.stopPropagation()">
        <div class="modal-head">
          <h3>Snippety / szablony wstawiane</h3>
          <button class="close-x" onclick="window.__poczta.closeModal()">×</button>
        </div>
        <div class="modal-body">
          <p class="muted">Snippety to krótkie szablony wstawiane do treści e-maila po wpisaniu skrótu (np. <code>/pwit</code>) lub kliknięciu z paska kompozytora.</p>
          <button class="btn primary sm" onclick="window.__poczta.newSnippet()" style="margin-bottom:8px">+ Nowy snippet</button>
          <table class="data-tbl">
            <thead><tr><th>Skrót</th><th>Tytuł</th><th>Kategoria</th><th>Treść (podgląd)</th><th></th></tr></thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      </div>
    </div>`;
}
function newSnippet(){ snippetForm(null) }
function editSnippet(id){
  const s = STATE.snippety.find(x=>x.id===id);
  if(s) snippetForm(s);
}
function snippetForm(s){
  s = s || {};
  const host = document.getElementById('modals');
  host.innerHTML = `
    <div class="modal-bg" onclick="window.__poczta.closeModal(event)">
      <div class="modal modal-md" onclick="event.stopPropagation()">
        <div class="modal-head">
          <h3>${s.id?'Edycja':'Nowy'} snippet</h3>
          <button class="close-x" onclick="window.__poczta.openSnippetyModal()">×</button>
        </div>
        <div class="modal-body">
          <form id="snip-form" class="form-grid">
            <input type="hidden" name="id" value="${esc(s.id||'')}">
            <label>Skrót (zacznij od <code>/</code>) *<input name="skrot" required value="${esc(s.skrot||'/')}"></label>
            <label>Tytuł<input name="tytul" value="${esc(s.tytul||'')}"></label>
            <label style="grid-column:1/-1">Kategoria
              <select name="kategoria">
                <option value="powitanie" ${s.kategoria==='powitanie'?'selected':''}>Powitanie</option>
                <option value="zakonczenie" ${s.kategoria==='zakonczenie'?'selected':''}>Zakończenie</option>
                <option value="klauzula" ${s.kategoria==='klauzula'?'selected':''}>Klauzula</option>
                <option value="inne" ${s.kategoria==='inne'||!s.kategoria?'selected':''}>· Inne</option>
              </select>
            </label>
            <label style="grid-column:1/-1">Treść (HTML lub plain) *
              <textarea name="tresc" rows="6" required>${esc(s.tresc||'')}</textarea>
            </label>
          </form>
        </div>
        <div class="modal-foot">
          <button class="btn ghost" onclick="window.__poczta.openSnippetyModal()">Anuluj</button>
          <button class="btn primary" onclick="window.__poczta.saveSnippet()">Zapisz</button>
        </div>
      </div>
    </div>`;
}
async function saveSnippet(){
  const f = document.getElementById('snip-form');
  const data = Object.fromEntries(new FormData(f).entries());
  try{
    const r = await api('POST', '/api/poczta/snippets', data);
    if(!r.ok){toast(r.error || 'Błąd','err');return}
    toast('✓ Zapisano','ok');
    await loadModulesAll();
    openSnippetyModal();
  }catch(e){toast('Błąd: '+e.message,'err')}
}
async function delSnippet(id){
  if(!confirm('Usunąć snippet?')) return;
  try{
    await fetch(API + '/api/poczta/snippets?id=' + encodeURIComponent(id), {method:'DELETE'});
    await loadModulesAll();
    openSnippetyModal();
  }catch(e){toast('Błąd: '+e.message,'err')}
}

// ─── MULTI-SIGNATURES ─────────────────────────────────────────────
async function openMultiSignatureModal(){
  if(!STATE.selectedAcct){toast('Wybierz konto','warn');return}
  try{
    const r = await api('GET', '/api/poczta/signatures?acct=' + encodeURIComponent(STATE.selectedAcct));
    STATE.signatures = r.signatures || [];
  }catch(e){console.warn(e)}
  const host = document.getElementById('modals');
  const rows = STATE.signatures.map(s=>`
    <div class="sig-row">
      <div class="sig-info">
        <div class="sig-name-row"><strong>${esc(s.nazwa)}</strong>
          <div class="sig-acts">
            <button class="btn ghost xs" onclick="window.__poczta.editSig('${esc(s.id)}')">✎ Edytuj</button>
            ${s.id==='default'?'':`<button class="btn danger xs" onclick="window.__poczta.delSig('${esc(s.id)}')"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg></button>`}
          </div>
        </div>
        <div class="sig-preview-frame">
          <div class="sig-preview-render" data-sigid="${esc(s.id)}"></div>
        </div>
      </div>
    </div>`).join('') || '<div class="empty-msg">Brak stopek.</div>';
  host.innerHTML = `
    <div class="modal-bg" onclick="window.__poczta.closeModal(event)">
      <div class="modal modal-xl" onclick="event.stopPropagation()">
        <div class="modal-head">
          <h3>Stopki HTML dla konta</h3>
          <button class="close-x" onclick="window.__poczta.closeModal()">×</button>
        </div>
        <div class="modal-body">
          <p class="muted">Podgląd na żywo — tak stopka wygląda w wysyłanej wiadomości. Możesz mieć wiele stopek i wybierać przy wysłaniu.</p>
          <button class="btn primary sm" onclick="window.__poczta.editSig('')">+ Nowa stopka</button>
          <div class="sig-list" style="margin-top:14px">${rows}</div>
        </div>
      </div>
    </div>`;
  // Wyrenderuj PEŁNY podgląd HTML każdej stopki (bezpiecznie — innerHTML w izolowanym divie)
  STATE.signatures.forEach(s=>{
    const el = host.querySelector(`.sig-preview-render[data-sigid="${CSS.escape(s.id)}"]`);
    if(el) el.innerHTML = s.html;
  });
}
function editSig(sigId){
  const s = STATE.signatures.find(x=>x.id===sigId) || {id:'', nazwa:'', html:''};
  const host = document.getElementById('modals');
  host.innerHTML = `
    <div class="modal-bg" onclick="window.__poczta.closeModal(event)">
      <div class="modal modal-xl" onclick="event.stopPropagation()">
        <div class="modal-head">
          <h3>${s.id?'Edycja stopki: '+esc(s.nazwa):'Nowa stopka'}</h3>
          <button class="close-x" onclick="window.__poczta.openMultiSignatureModal()">×</button>
        </div>
        <div class="modal-body">
          <label>Nazwa (ID — bez spacji, np. <code>formalna</code>)</label>
          <input type="text" id="sig-id" value="${esc(s.id||'')}" ${s.id==='default'?'readonly':''}>
          <label style="margin-top:8px">Kod HTML stopki</label>
          <textarea id="sig-html" rows="14" style="width:100%;font-family:monospace">${esc(s.html||'')}</textarea>
        </div>
        <div class="modal-foot">
          <button class="btn ghost" onclick="window.__poczta.openMultiSignatureModal()">Anuluj</button>
          <button class="btn primary" onclick="window.__poczta.saveSig2()">Zapisz</button>
        </div>
      </div>
    </div>`;
}
async function saveSig2(){
  const id = (document.getElementById('sig-id').value || 'default').trim();
  const html = document.getElementById('sig-html').value || '';
  if(!id){toast('Nazwa wymagana','warn');return}
  try{
    const r = await api('POST', '/api/poczta/signatures', {acct: STATE.selectedAcct, id, html});
    if(!r.ok){toast(r.error||'Błąd','err');return}
    toast('✓ Zapisano stopkę','ok');
    openMultiSignatureModal();
  }catch(e){toast('Błąd: '+e.message,'err')}
}
async function delSig(sigId){
  if(sigId==='default'){toast('Domyślnej nie usuwasz','warn');return}
  if(!confirm('Usunąć stopkę „'+sigId+'"?')) return;
  try{
    await fetch(API + '/api/poczta/signatures?acct=' + encodeURIComponent(STATE.selectedAcct) + '&id=' + encodeURIComponent(sigId), {method:'DELETE'});
    openMultiSignatureModal();
  }catch(e){toast('Błąd: '+e.message,'err')}
}

// ─── KONTAKT → COMPOSE ─────────────────────────────────────────────
function composeTo(email){
  closeModal();
  if(!STATE.selectedAcct){toast('Skonfiguruj konto','warn');openAcctModal();return}
  openCompose({to: email});
}

// ═══ PHASE 5: Pin / Snooze / Tag / Block / Mute / Link sprawa ═══

async function togglePinMsg(uid){
  try{
    await api('POST', '/api/poczta/pin', {acct: STATE.selectedAcct, folder: STATE.selectedFolder, uid});
    const pin = await api('GET', '/api/poczta/pin');
    STATE.pin = pin || {};
    renderMessages();
    if(STATE.openMsg && STATE.openMsg.uid === uid) renderPreviewMsg(STATE.openMsg);
  }catch(e){toast('Błąd: '+e.message,'err')}
}

async function snoozeMsg(uid){
  const host = document.getElementById('modals');
  const tomorrow = new Date(); tomorrow.setDate(tomorrow.getDate()+1); tomorrow.setHours(8,0,0,0);
  host.insertAdjacentHTML('beforeend', `
    <div class="modal-bg" id="snz-bg" onclick="if(event.target.id==='snz-bg')document.getElementById('snz-bg').remove()">
      <div class="modal modal-md" onclick="event.stopPropagation()">
        <div class="modal-head"><h3>Uśpij wiadomość</h3><button class="close-x" onclick="document.getElementById('snz-bg').remove()">×</button></div>
        <div class="modal-body">
          <p class="muted">Wiadomość zostanie ukryta i wróci do skrzynki o wskazanym czasie.</p>
          <input type="datetime-local" id="snz-when" value="${tomorrow.toISOString().slice(0,16)}" style="width:100%">
          <div style="display:flex;gap:6px;margin-top:10px;flex-wrap:wrap">
            <button class="btn ghost sm" onclick="document.getElementById('snz-when').value = window.__poczta._snzAt(180)">+3 godz.</button>
            <button class="btn ghost sm" onclick="document.getElementById('snz-when').value = window.__poczta._snzAt(1440)">Jutro 8:00</button>
            <button class="btn ghost sm" onclick="document.getElementById('snz-when').value = window.__poczta._snzAt(10080)">Za tydzień</button>
          </div>
        </div>
        <div class="modal-foot">
          <button class="btn ghost" onclick="document.getElementById('snz-bg').remove()">Anuluj</button>
          <button class="btn primary" onclick="window.__poczta.doSnooze('${esc(uid)}')">Uśpij</button>
        </div>
      </div>
    </div>`);
}
function _snzAt(minutes){
  const d = new Date(Date.now() + minutes*60*1000);
  if(minutes === 1440){const t=new Date();t.setDate(t.getDate()+1);t.setHours(8,0,0,0);return t.toISOString().slice(0,16)}
  return d.toISOString().slice(0,16);
}
async function doSnooze(uid){
  const when = document.getElementById('snz-when').value;
  if(!when){toast('Wybierz datę','warn');return}
  const d = new Date(when);
  try{
    await api('POST', '/api/poczta/snooze', {acct: STATE.selectedAcct, folder: STATE.selectedFolder, uid, until: d.toISOString()});
    toast('✓ Uśpiono — wróci '+d.toLocaleString('pl-PL'),'ok');
    document.getElementById('snz-bg')?.remove();
    await loadMessages();
  }catch(e){toast('Błąd: '+e.message,'err')}
}

async function tagPicker(uid){
  // Pokaż dostępne tagi, możesz dodać nowy
  const defs = (STATE.tagi && STATE.tagi.definicje) || [];
  const myIds = ((STATE.tagi.przypisania||{})[`${STATE.selectedAcct}:${STATE.selectedFolder}:${uid}`] || []);
  const opts = defs.map(t=>`
    <div class="tag-pick-row" onclick="window.__poczta.tagToggle('${esc(uid)}','${esc(t.id)}', ${myIds.includes(t.id)})">
      <input type="checkbox" ${myIds.includes(t.id)?'checked':''} style="pointer-events:none">
      <span class="tag-chip" style="background:${esc(t.kolor)}">${esc(t.nazwa)}</span>
    </div>`).join('') || '<i class="muted">Brak zdefiniowanych tagów.</i>';
  const host = document.getElementById('modals');
  host.insertAdjacentHTML('beforeend', `
    <div class="modal-bg" id="tag-bg" onclick="if(event.target.id==='tag-bg')document.getElementById('tag-bg').remove()">
      <div class="modal modal-md" onclick="event.stopPropagation()">
        <div class="modal-head"><h3>Etykiety</h3><button class="close-x" onclick="document.getElementById('tag-bg').remove()">×</button></div>
        <div class="modal-body">
          <div class="tag-pick-list">${opts}</div>
          <div style="margin-top:14px;padding-top:10px;border-top:1px solid #f0e8db">
            <div style="font-size:12px;color:#888;margin-bottom:6px">Nowy tag:</div>
            <div style="display:flex;gap:8px">
              <input type="text" id="newtag-name" placeholder="np. Pilne" style="flex:1">
              <input type="color" id="newtag-color" value="#aa8748">
              <button class="btn primary sm" onclick="window.__poczta.createTag('${esc(uid)}')">+ Dodaj</button>
            </div>
          </div>
        </div>
      </div>
    </div>`);
}
async function tagToggle(uid, tagId, isOn){
  try{
    await api('POST', '/api/poczta/tagi/assign', {
      acct: STATE.selectedAcct, folder: STATE.selectedFolder, uid, tag_id: tagId,
      op: isOn ? 'remove' : 'add',
    });
    const tagi = await api('GET', '/api/poczta/tagi');
    STATE.tagi = tagi || {definicje:[], przypisania:{}};
    document.getElementById('tag-bg')?.remove();
    renderMessages();
    if(STATE.openMsg && STATE.openMsg.uid === uid) renderPreviewMsg(STATE.openMsg);
  }catch(e){toast('Błąd: '+e.message,'err')}
}
async function createTag(uid){
  const name = document.getElementById('newtag-name').value.trim();
  const color = document.getElementById('newtag-color').value;
  if(!name){toast('Nazwa wymagana','warn');return}
  try{
    const r = await api('POST', '/api/poczta/tagi', {nazwa: name, kolor: color});
    if(!r.ok){toast(r.error||'Błąd','err');return}
    // Auto-assign do bieżącej wiadomości
    if(uid && r.tag){
      await api('POST', '/api/poczta/tagi/assign', {
        acct: STATE.selectedAcct, folder: STATE.selectedFolder, uid, tag_id: r.tag.id, op: 'add',
      });
    }
    const tagi = await api('GET', '/api/poczta/tagi');
    STATE.tagi = tagi || {definicje:[], przypisania:{}};
    document.getElementById('tag-bg')?.remove();
    renderMessages();
    if(STATE.openMsg && uid && STATE.openMsg.uid === uid) renderPreviewMsg(STATE.openMsg);
  }catch(e){toast('Błąd: '+e.message,'err')}
}
async function untagMsg(uid, tagId){
  try{
    await api('POST', '/api/poczta/tagi/assign', {
      acct: STATE.selectedAcct, folder: STATE.selectedFolder, uid, tag_id: tagId, op: 'remove',
    });
    const tagi = await api('GET', '/api/poczta/tagi');
    STATE.tagi = tagi || {definicje:[], przypisania:{}};
    renderMessages();
    if(STATE.openMsg && STATE.openMsg.uid === uid) renderPreviewMsg(STATE.openMsg);
  }catch(e){toast('Błąd: '+e.message,'err')}
}

async function blockSnd(email){
  if(!email){toast('Brak adresu','warn');return}
  if(!confirm(`Zablokować nadawcę ${email}? Wszystkie nowe wiadomości od niego trafią do SPAM-u (przy regule).`)) return;
  try{
    const r = await api('POST', '/api/poczta/block', {email});
    if(!r.ok){toast(r.error||'Błąd','err');return}
    const bl = await api('GET', '/api/poczta/blocklist');
    STATE.blocklist = bl.lista || [];
    toast('Zablokowano '+email,'ok');
    if(STATE.openMsg) renderPreviewMsg(STATE.openMsg);
  }catch(e){toast('Błąd: '+e.message,'err')}
}
async function unblockSnd(email){
  try{
    await api('POST', '/api/poczta/unblock', {email});
    const bl = await api('GET', '/api/poczta/blocklist');
    STATE.blocklist = bl.lista || [];
    toast('✓ Odblokowano','ok');
    if(STATE.openMsg) renderPreviewMsg(STATE.openMsg);
  }catch(e){toast('Błąd: '+e.message,'err')}
}

async function muteThr(temat){
  if(!temat){toast('Brak tematu','warn');return}
  try{
    const r = await api('POST', '/api/poczta/mute', {temat, acct: STATE.selectedAcct});
    if(!r.ok){toast(r.error||'Błąd','err');return}
    toast('Wątek wyciszony','ok');
  }catch(e){toast('Błąd: '+e.message,'err')}
}

async function linkToSprawa(uid, temat, tresc){
  // Najpierw autodetekcja
  let suggested = null;
  try{
    const r = await api('POST', '/api/poczta/auto-link', {temat, tresc});
    suggested = r.sprawa_id;
  }catch(e){}
  // Pokaż listę spraw
  const v = await fetch('/vault.json').then(r=>r.json()).catch(()=>({cases:[]}));
  const cases = v.cases || [];
  const opts = cases.map(c=>`<option value="${esc(c.id)}" ${c.id===suggested?'selected':''}>${esc(c.sygnatura||c.id)} — ${esc(c.nazwa||'')}</option>`).join('');
  const host = document.getElementById('modals');
  host.insertAdjacentHTML('beforeend', `
    <div class="modal-bg" id="ls-bg" onclick="if(event.target.id==='ls-bg')document.getElementById('ls-bg').remove()">
      <div class="modal modal-md" onclick="event.stopPropagation()">
        <div class="modal-head"><h3>Powiąż ze sprawą</h3><button class="close-x" onclick="document.getElementById('ls-bg').remove()">×</button></div>
        <div class="modal-body">
          ${suggested ? `<p class="muted">AI sugeruje: <strong>${esc((cases.find(c=>c.id===suggested)||{}).sygnatura || suggested)}</strong></p>` : '<p class="muted">Wybierz sprawę z listy.</p>'}
          <select id="ls-sprawa" style="width:100%">
            <option value="">— wybierz sprawę —</option>
            ${opts}
          </select>
        </div>
        <div class="modal-foot">
          <button class="btn ghost" onclick="document.getElementById('ls-bg').remove()">Anuluj</button>
          <button class="btn primary" onclick="window.__poczta.doLinkSprawa('${esc(uid)}')">Powiąż</button>
        </div>
      </div>
    </div>`);
}
async function doLinkSprawa(uid){
  const sid = document.getElementById('ls-sprawa').value;
  if(!sid){toast('Wybierz sprawę','warn');return}
  try{
    const r = await api('POST', '/api/poczta/link-sprawy', {
      acct: STATE.selectedAcct, folder: STATE.selectedFolder, uid, sprawa_id: sid, manual: true,
    });
    if(!r.ok){toast(r.error||'Błąd','err');return}
    toast('✓ Powiązano ze sprawą','ok');
    document.getElementById('ls-bg')?.remove();
  }catch(e){toast('Błąd: '+e.message,'err')}
}

async function saveContactFromMsg(email, name){
  if(!email){toast('Brak adresu','warn');return}
  const sp = (name||'').trim().split(/\s+/);
  const imie = sp[0] || '';
  const nazwisko = sp.slice(1).join(' ') || '';
  try{
    const r = await api('POST', '/api/poczta/kontakty', {email, imie, nazwisko, kategoria: 'inne'});
    if(!r.ok){toast(r.error||'Błąd','err');return}
    toast('✓ Dodano do książki adresowej','ok');
  }catch(e){toast('Błąd: '+e.message,'err')}
}

// ═══ LIKWIDACJA DUPLIKATÓW FOLDERÓW ═══════════════════════════
// Auto-clean — bez interaktywnego modala, jeden klik wszystko posprząta
async function autoSprzatajFoldery(){
  if(!STATE.selectedAcct){
    alert('Najpierw wybierz konto poczty w lewym panelu.');
    return;
  }
  console.log('[sprzatanie] Start, acct =', STATE.selectedAcct);
  let raport;
  try{
    raport = await api('GET', '/api/poczta/duplikaty?acct=' + encodeURIComponent(STATE.selectedAcct));
    console.log('[sprzatanie] Duplikaty:', raport);
  }catch(e){
    alert('Błąd pobierania duplikatów:\n' + e.message + '\n\nUpewnij się że serwer Python został zrestartowany.');
    console.error('[sprzatanie] Błąd API:', e);
    return;
  }
  const dups = raport.duplicates || {};
  const kinds = Object.keys(dups);
  if(!kinds.length){
    alert('Brak duplikatów! Foldery są już uporządkowane.');
    return;
  }
  // Plan: dla każdej grupy zostaw folder z największą liczbą wiadomości, resztę scal
  const operacje = [];
  const planTxt = [];
  for(const kind of kinds){
    const grp = dups[kind];
    const sorted = [...grp].sort((a,b) => (b.total||0) - (a.total||0));
    const primary = sorted[0];
    planTxt.push(`\n${kind.toUpperCase()}:`);
    planTxt.push(`   ZOSTAJE: ${primary.name} (${primary.total||0} wiadomości)`);
    for(let i=1; i<sorted.length; i++){
      const src = sorted[i];
      operacje.push({kind, src: src.name, dst: primary.name, srcTotal: src.total||0});
      planTxt.push(`   SCALAM: ${src.name} (${src.total||0} wiadomości) → ${primary.name}, potem KASUJĘ`);
    }
  }
  const potwierdz = confirm(
    `Plan sprzątania (${operacje.length} operacji):\n` +
    planTxt.join('\n') +
    `\n\nKontynuować?\n(OK = wykonaj, Anuluj = nic nie rób)`
  );
  if(!potwierdz){
    console.log('[sprzatanie] Anulowane przez użytkownika');
    return;
  }
  console.log('[sprzatanie] Wykonuję operacje:', operacje);
  toast(`Sprzątam ${operacje.length} folderów…`, 'ok');
  const wyniki = [];
  for(let i=0; i<operacje.length; i++){
    const op = operacje[i];
    console.log(`[sprzatanie ${i+1}/${operacje.length}] ${op.src} → ${op.dst}`);
    try{
      const r = await api('POST', '/api/poczta/scal-folder', {
        acct: STATE.selectedAcct,
        src: op.src,
        dst: op.dst,
        delete_src: true,
      });
      console.log(`[sprzatanie ${i+1}] Wynik:`, r);
      wyniki.push({...op, ...r});
    }catch(e){
      console.error(`[sprzatanie ${i+1}] Wyjątek:`, e);
      wyniki.push({...op, ok: false, error: e.message});
    }
  }
  // Pokaż podsumowanie
  const okCount = wyniki.filter(w=>w.ok).length;
  const errCount = wyniki.length - okCount;
  const podsumowanie = wyniki.map((w, i) => {
    if(w.ok){
      if(w.src_was_empty) return `${i+1}. ✓ ${w.src} → pusty, usunięty`;
      return `${i+1}. ✓ ${w.src} → ${w.dst} (przeniesiono ${w.moved||0}, usunięty: ${w.deleted?'tak':'nie'})`;
    }
    return `${i+1}. ✕ ${w.src}: ${w.error || (w.errors||[]).join('; ') || 'nieznany błąd'}`;
  }).join('\n');
  alert(
    `Sprzątanie zakończone!\n\n` +
    `✓ Udało się: ${okCount}\n` +
    `✕ Błędy: ${errCount}\n\n` +
    `Szczegóły:\n${podsumowanie}`
  );
  toast(`✓ Posprzątano ${okCount} folderów${errCount?`, ${errCount} błędów`:''}`, errCount?'warn':'ok');
  await loadFolders();
  await loadMessages();
}

async function openDuplikatyModal(){
  if(!STATE.selectedAcct){toast('Wybierz konto','warn');return}
  const host = document.getElementById('modals');
  host.innerHTML = `
    <div class="modal-bg" onclick="window.__poczta.closeModal(event)">
      <div class="modal modal-xl" onclick="event.stopPropagation()">
        <div class="modal-head">
          <h3>Likwidacja duplikatów folderów</h3>
          <button class="close-x" onclick="window.__poczta.closeModal()">×</button>
        </div>
        <div class="modal-body" id="dup-body">
          <div style="padding:30px;text-align:center;color:#888">
            <div style="font-size:32px"></div>
            <div style="margin-top:10px">Szukam duplikatów…</div>
          </div>
        </div>
      </div>
    </div>`;
  try{
    const r = await api('GET', '/api/poczta/duplikaty?acct=' + encodeURIComponent(STATE.selectedAcct));
    renderDuplikaty(r);
  }catch(e){
    document.getElementById('dup-body').innerHTML = '<div style="padding:30px;color:#c00">Błąd: ' + esc(e.message) + '</div>';
  }
}

function renderDuplikaty(r){
  const host = document.getElementById('dup-body'); if(!host) return;
  const dups = r.duplicates || {};
  const kindNames = {
    sent: 'Wysłane', drafts: 'Robocze', trash: 'Kosz',
    spam: 'Spam', archive: 'Archiwum',
  };
  if(!Object.keys(dups).length){
    host.innerHTML = `
      <div style="padding:40px;text-align:center">
        <div style="font-size:48px"></div>
        <div style="font-size:18px;color:#1a4d2e;font-weight:700;margin-top:14px">Brak duplikatów!</div>
        <div style="color:#666;margin-top:8px">Twoje foldery są już uporządkowane — każdy typ ma dokładnie jeden folder.</div>
      </div>`;
    return;
  }
  let html = `
    <p class="muted">Znaleziono <strong>${Object.keys(dups).length}</strong> typ${Object.keys(dups).length===1?'':'ów'} folderów z duplikatami. Dla każdego wybierz folder który ma <strong>zostać</strong> — pozostałe zostaną scalone z nim (wiadomości przeniesione) i usunięte.</p>
    <div class="dup-warn">
      ⚠ <strong>To operacja nieodwracalna.</strong> Wiadomości zostają przeniesione, ale puste foldery są kasowane. Przed scaleniem dobrze jest mieć backup.
    </div>
    <div class="dup-groups">`;
  for(const kind of Object.keys(dups)){
    const grp = dups[kind];
    const kindLabel = kindNames[kind] || kind;
    // Wybierz domyślnie folder z największą liczbą wiadomości jako "primary"
    const sorted = [...grp].sort((a,b) => (b.total||0) - (a.total||0));
    const primaryDefault = sorted[0].name;
    html += `
      <div class="dup-group" data-kind="${esc(kind)}">
        <div class="dup-group-h">${esc(kindLabel)} (${grp.length} duplikatów)</div>
        <div class="dup-list">
          ${grp.map((f, i)=>`
            <label class="dup-row">
              <input type="radio" name="dup-primary-${esc(kind)}" value="${esc(f.name)}" ${f.name===primaryDefault?'checked':''}>
              <div class="dup-info">
                <code class="dup-name">${esc(f.name)}</code>
                <span class="dup-stats">${f.total||0} wiadomości${(f.unread||0)?` · ${f.unread} nieprzeczytanych`:''}</span>
              </div>
              <span class="dup-tag">${f.name===primaryDefault?'zostaw':'scal'}</span>
            </label>
          `).join('')}
        </div>
      </div>`;
  }
  html += `
    </div>
    <div style="margin-top:18px;padding-top:14px;border-top:1px solid #f0e8db;display:flex;gap:10px;justify-content:flex-end">
      <button class="btn ghost" onclick="window.__poczta.closeModal()">Anuluj</button>
      <button class="btn primary" onclick="window.__poczta.runScalanie()">Scal i usuń duplikaty</button>
    </div>`;
  host.innerHTML = html;
  // Update tagów przy zmianie radia
  host.querySelectorAll('input[type="radio"]').forEach(r=>{
    r.addEventListener('change', ()=>{
      const grp = r.closest('.dup-group');
      grp.querySelectorAll('.dup-row').forEach(row=>{
        const tag = row.querySelector('.dup-tag');
        const ri = row.querySelector('input[type="radio"]');
        tag.textContent = ri.checked ? 'zostaw' : 'scal';
      });
    });
  });
}

async function runScalanie(){
  // Zbierz pary src → dst (dla każdej grupy: primary = dst, reszta = src)
  const groups = document.querySelectorAll('.dup-group');
  const operations = [];
  groups.forEach(grp=>{
    const primary = grp.querySelector('input[type="radio"]:checked');
    if(!primary) return;
    const dst = primary.value;
    grp.querySelectorAll('input[type="radio"]').forEach(r=>{
      if(r.value !== dst){
        operations.push({src: r.value, dst, kind: grp.dataset.kind});
      }
    });
  });
  if(!operations.length){toast('Nic do scalenia','warn');return}

  if(!confirm(`Wykonać ${operations.length} scaleń? Wiadomości zostaną przeniesione a puste foldery usunięte.`)) return;

  const host = document.getElementById('dup-body');
  host.innerHTML = `
    <div style="padding:30px;text-align:center;color:#888">
      <div style="font-size:32px"></div>
      <div style="margin-top:10px">Wykonuję ${operations.length} operacji scalania…</div>
      <div id="dup-progress" style="margin-top:14px;font-family:monospace;text-align:left;background:#1a1a1a;color:#0f0;padding:10px;border-radius:4px;font-size:12px;max-height:300px;overflow:auto"></div>
    </div>`;
  const prog = document.getElementById('dup-progress');
  const results = [];
  for(let i=0; i<operations.length; i++){
    const op = operations[i];
    prog.innerHTML += `[${i+1}/${operations.length}] Scalam „${esc(op.src)}" → „${esc(op.dst)}"…\n`;
    prog.scrollTop = prog.scrollHeight;
    try{
      const r = await api('POST', '/api/poczta/scal-folder', {
        acct: STATE.selectedAcct, src: op.src, dst: op.dst, delete_src: true,
      });
      results.push({...op, ...r});
      if(r.ok){
        if(r.src_was_empty){
          prog.innerHTML += `  ✓ pusty — usunięto folder\n`;
        } else {
          prog.innerHTML += `  ✓ przeniesiono ${r.moved} wiadomości, folder usunięty: ${r.deleted?'tak':'nie'}\n`;
        }
      } else {
        prog.innerHTML += `  ✕ błąd: ${r.error || (r.errors||[]).join('; ')}\n`;
      }
    }catch(e){
      results.push({...op, ok: false, error: e.message});
      prog.innerHTML += `  ✕ wyjątek: ${e.message}\n`;
    }
    prog.scrollTop = prog.scrollHeight;
  }

  const okCount = results.filter(r=>r.ok).length;
  const failCount = results.length - okCount;
  prog.innerHTML += `\n=== ZAKOŃCZONO: ${okCount} OK, ${failCount} błędów ===\n`;

  setTimeout(async ()=>{
    toast(`✓ Scalono ${okCount} folderów${failCount?`, ${failCount} błędów`:''}`, failCount?'warn':'ok');
    closeModal();
    await loadFolders();
    await loadMessages();
  }, 1500);
}

// ═══ DIAGNOZA KONTA ═══════════════════════════════════════════
async function openDiagModal(){
  if(!STATE.selectedAcct){toast('Wybierz konto','warn');return}
  const host = document.getElementById('modals');
  host.innerHTML = `
    <div class="modal-bg" onclick="window.__poczta.closeModal(event)">
      <div class="modal modal-xl" onclick="event.stopPropagation()">
        <div class="modal-head">
          <h3>Diagnoza konta poczty</h3>
          <button class="close-x" onclick="window.__poczta.closeModal()">×</button>
        </div>
        <div class="modal-body" id="diag-body">
          <div style="padding:40px;text-align:center;color:#888">
            <div style="font-size:32px"></div>
            <div style="margin-top:10px">Sprawdzam konto — IMAP login, lista folderów, próbny APPEND, SMTP login…</div>
          </div>
        </div>
      </div>
    </div>`;
  try{
    const r = await api('GET', '/api/poczta/diagnoza?acct=' + encodeURIComponent(STATE.selectedAcct));
    renderDiagReport(r);
  }catch(e){
    document.getElementById('diag-body').innerHTML = '<div style="padding:30px;color:#c00">Błąd diagnozy: ' + esc(e.message) + '</div>';
  }
}

function renderDiagReport(r){
  const host = document.getElementById('diag-body'); if(!host) return;
  const kroki = r.kroki || [];
  const ostr = r.ostrzezenia || [];
  // Sprawdź czy są duplikaty (krok 3 zwraca foldery)
  const folderKrok = kroki.find(k => k.krok === 'Lista folderów');
  const folders = (folderKrok && folderKrok.dane && folderKrok.dane.folders) || [];
  const kindCounts = {};
  folders.forEach(f => {
    if(f.kind && f.kind !== 'custom' && f.kind !== 'inbox'){
      kindCounts[f.kind] = (kindCounts[f.kind] || 0) + 1;
    }
  });
  const hasDuplicates = Object.values(kindCounts).some(c => c > 1);

  const html = `
    ${ostr.length ? `
      <div class="diag-warn">
        <strong>⚠ Krytyczne ostrzeżenia:</strong>
        <ul>${ostr.map(o=>`<li>${esc(o)}</li>`).join('')}</ul>
      </div>` : ''}
    ${hasDuplicates ? `
      <div class="diag-info">
        <strong>Wykryto duplikaty folderów:</strong> ${Object.entries(kindCounts).filter(([k,c])=>c>1).map(([k,c])=>`${k} (${c})`).join(', ')}
        <button class="btn primary sm" style="margin-left:10px" onclick="window.__poczta.openDuplikatyModal()">Uporządkuj</button>
      </div>` : ''}
    <div class="diag-steps">
      ${kroki.map(k=>renderDiagStep(k)).join('')}
    </div>
    <div style="margin-top:20px;padding-top:12px;border-top:1px solid #f0e8db;font-size:11px;color:#888">
      Pełny raport (JSON): <button class="btn ghost xs" onclick="window.__poczta.copyDiag('${esc(JSON.stringify(r).replace(/'/g,"\\'"))}')">Skopiuj</button>
    </div>
  `;
  host.innerHTML = html;
}

function renderDiagStep(k){
  const icon = k.ok ? '✓' : '✕';
  const cls = k.ok ? 'diag-ok' : 'diag-fail';
  let extra = '';
  if(k.dane){
    // Specjalne renderowanie dla list folderów
    if(k.dane.folders){
      extra = `<details class="diag-detail"><summary>Foldery (${k.dane.folders.length})</summary>
        <table class="data-tbl">
          <thead><tr><th>Wire name (IMAP)</th><th>Display</th><th>Kind</th><th>Total</th></tr></thead>
          <tbody>${k.dane.folders.map(f=>`
            <tr><td><code>${esc(f.name)}</code></td><td>${esc(f.display||'')}</td><td>${esc(f.kind||'')}</td><td>${f.total||0}</td></tr>
          `).join('')}</tbody>
        </table></details>`;
    } else if(k.dane.sent_folders){
      extra = `<details class="diag-detail" open><summary>Foldery sent</summary>
        <ul>${k.dane.sent_folders.map(f=>`<li><code>${esc(f.name)}</code> → „${esc(f.display||'')}"</li>`).join('')}</ul>
      </details>`;
    } else if(k.dane.wyniki){
      extra = `<details class="diag-detail" open><summary>Wyniki próbnych APPEND (${k.dane.wyniki.length})</summary>
        <table class="data-tbl">
          <thead><tr><th>Folder</th><th>Encoded</th><th>Status</th><th>Odpowiedź serwera</th></tr></thead>
          <tbody>${k.dane.wyniki.map(w=>`
            <tr style="background:${w.ok?'#e8f5e8':'#fee'}">
              <td><code>${esc(w.folder_raw)}</code></td>
              <td><code>${esc(w.folder_encoded)}</code></td>
              <td><strong>${w.ok?'✓':'✕'} ${esc(w.status)}</strong></td>
              <td style="font-family:monospace;font-size:11px">${esc(w.response||'')}</td>
            </tr>
          `).join('')}</tbody>
        </table></details>`;
    } else if(k.dane.ostatnie_30){
      extra = `<details class="diag-detail"><summary>Ostatnie ${k.dane.ostatnie_30.length} wpisów z _poczta_send.log</summary>
        <pre style="font-size:11px;background:#1a1a1a;color:#0f0;padding:10px;max-height:300px;overflow:auto">${esc(k.dane.ostatnie_30.join('\n'))}</pre>
      </details>`;
    } else if(Object.keys(k.dane).length){
      extra = `<details class="diag-detail"><summary>Szczegóły</summary>
        <pre style="font-size:11px;background:#faf6ef;padding:10px">${esc(JSON.stringify(k.dane, null, 2))}</pre>
      </details>`;
    }
  }
  return `
    <div class="diag-step ${cls}">
      <div class="diag-step-head">
        <span class="diag-icon">${icon}</span>
        <strong>${esc(k.krok)}</strong>
        <span class="diag-detail-text">${esc(k.detail||'')}</span>
      </div>
      ${extra}
    </div>`;
}

function copyDiag(jsonStr){
  navigator.clipboard.writeText(jsonStr).then(()=>{
    toast('✓ Raport skopiowany do schowka','ok');
  }).catch(()=>{
    toast('Nie udało się skopiować','err');
  });
}

// ═══ PHASE 5: AI prompts (Claude.ai) ═══════════════════════════
function _aiPrompt(prompt){
  // Skopiuj prompt do clipboard, otwórz claude.ai
  navigator.clipboard.writeText(prompt).then(()=>{
    toast('✓ Prompt skopiowany. Otwieram Claude.ai…','ok');
    window.open('https://claude.ai/new', '_blank');
  }).catch(()=>{
    // Fallback: pokaż w modal
    const host = document.getElementById('modals');
    host.insertAdjacentHTML('beforeend', `
      <div class="modal-bg" id="ai-bg" onclick="if(event.target.id==='ai-bg')document.getElementById('ai-bg').remove()">
        <div class="modal modal-xl" onclick="event.stopPropagation()">
          <div class="modal-head"><h3>Prompt do Claude</h3><button class="close-x" onclick="document.getElementById('ai-bg').remove()">×</button></div>
          <div class="modal-body">
            <p class="muted">Skopiuj poniższy prompt i wklej w <a href="https://claude.ai/new" target="_blank">claude.ai</a>:</p>
            <textarea readonly rows="14" style="width:100%;font-family:monospace;font-size:12px" onclick="this.select()">${esc(prompt)}</textarea>
          </div>
        </div>
      </div>`);
  });
}
function aiReplyGen(){
  const m = STATE.openMsg; if(!m){toast('Otwórz wiadomość','warn');return}
  const prompt = `Zachowujesz się jako prawnik z polskiej kancelarii. Wygeneruj profesjonalną odpowiedź na poniższą wiadomość e-mail. Odpowiedź ma być po polsku, formalna ale uprzejma, zwięzła (maks. 250 słów). Zachowaj uprzejmą formę, ale konkretnie ustosunkuj się do treści.

═══ WIADOMOŚĆ DO ODPOWIEDZI ═══
Od: ${m.from}
Data: ${m.date || ''}
Temat: ${m.subject || ''}

Treść:
${m.body_text || ''}

═══ ZADANIE ═══
Wygeneruj treść odpowiedzi (samo body, bez powitania nadawcy — to dopiszę sam). Odpowiedź wklej jako jeden blok tekstu, bez tagów HTML.`;
  _aiPrompt(prompt);
}
function aiSummary(){
  const m = STATE.openMsg; if(!m){toast('Otwórz wiadomość','warn');return}
  const prompt = `Streszczenie wiadomości e-mail w 3-5 punktach (po polsku). Zachowaj kluczowe informacje, daty, kwoty, terminy. Pomiń kurtuazję.

═══ WIADOMOŚĆ ═══
Od: ${m.from}
Temat: ${m.subject || ''}

${m.body_text || ''}`;
  _aiPrompt(prompt);
}
function aiTranslate(){
  const m = STATE.openMsg; if(!m){toast('Otwórz wiadomość','warn');return}
  const prompt = `Przetłumacz poniższą wiadomość e-mail na język polski. Zachowaj profesjonalny ton i kontekst prawniczy/biznesowy.

═══ ORYGINAŁ ═══
${m.body_text || ''}`;
  _aiPrompt(prompt);
}
function aiUrgency(){
  const m = STATE.openMsg; if(!m){toast('Otwórz wiadomość','warn');return}
  const prompt = `Oceń poniższą wiadomość e-mail pod kątem:
1. Pilność (1-5)
2. Sentyment (pozytywny/neutralny/negatywny/agresywny)
3. Termin reakcji (jeśli wynika z treści — kiedy najpóźniej odpowiedzieć)
4. Czy wymagana jest konkretna akcja?

═══ WIADOMOŚĆ ═══
Od: ${m.from}
Temat: ${m.subject || ''}

${m.body_text || ''}`;
  _aiPrompt(prompt);
}
function aiFolderSuggest(){
  const m = STATE.openMsg; if(!m){toast('Otwórz wiadomość','warn');return}
  const folders = STATE.folders.map(f=>f.display_name || f.name).join(', ');
  const prompt = `Na podstawie poniższej wiadomości zasugeruj DOKŁADNIE JEDNĄ nazwę folderu do której powinna trafić. Wybierz tylko z listy dostępnych folderów.

DOSTĘPNE FOLDERY: ${folders}

═══ WIADOMOŚĆ ═══
Od: ${m.from}
Temat: ${m.subject || ''}

${m.body_text || ''}

Odpowiedź: tylko jedna nazwa folderu, nic więcej.`;
  _aiPrompt(prompt);
}

// ═══ Bind przyciski sidebara + headera ═══════════════════════════
// Wszystkie zabezpieczone ?. — brak crasha gdy któregoś ID nie ma.
function _bind(id, handler){
  const el = document.getElementById(id);
  if(el){ el.addEventListener('click', handler); return true; }
  return false;
}
function _doCompose(){
  if(!STATE.selectedAcct){toast('Skonfiguruj konto','warn');openAcctModal();return}
  openCompose({});
}
const _bound = {
  composeTop:  _bind('btn-compose-top', _doCompose),
  refresh:     _bind('btn-refresh-top', ()=>loadMessages()),
  search:      _bind('btn-search-top', ()=>document.getElementById('ml-search')?.focus()),
  accounts:    _bind('btn-accounts', ()=>openAcctModal()),
  diag:        _bind('btn-diag', openDiagModal),
  settings:    _bind('btn-settings', openSettingsModal),
  signature:   _bind('btn-signature', openMultiSignatureModal),
  newFolder:   _bind('btn-new-folder', createFolderDialog),
  kontakty:    _bind('btn-kontakty', openKontaktyModal),
  snippety:    _bind('btn-snippety', openSnippetyModal),
};
// btn-cleanup-top i btn-cleanup-folders mają już inline onclick (autoSprzatajFoldery) — NIE bindujemy ponownie
console.log('[poczta] Bindowanie przycisków:', _bound);

// ═══════════════════════════════════════════════════════════════
// RIBBON — podłączenie wszystkich akcji paska narzędzi
// ═══════════════════════════════════════════════════════════════
STATE.unified = false;
STATE.dense = false;
STATE.conversations = false;

// Helper: pobierz plik przez ukryty link (download)
function _downloadFile(url, suggestedName){
  const a = document.createElement('a');
  a.href = url;
  if(suggestedName) a.download = suggestedName;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  setTimeout(()=>a.remove(), 1000);
}

// ── EKSPORT PDF ──
function exportMsgPdf(){
  if(!STATE.openMsg || !STATE.selectedUid){
    toast('Otwórz najpierw wiadomość do eksportu','warn'); return;
  }
  const acct = STATE.openMsg.acct_id || STATE.selectedAcct;
  const folder = STATE.openMsg.folder || STATE.selectedFolder;
  toast('Generuję PDF wiadomości…','ok');
  const url = `/api/poczta/export-pdf?acct=${encodeURIComponent(acct)}&folder=${encodeURIComponent(folder)}&uid=${encodeURIComponent(STATE.selectedUid)}`;
  _downloadFile(url, 'wiadomosc.pdf');
}
function exportFolderPdf(){
  if(!STATE.selectedAcct){toast('Wybierz konto','warn'); return;}
  if(STATE.unified){toast('Wybierz konkretny folder (nie tryb „Wszystkie konta")','warn'); return;}
  const total = STATE.total || (STATE.allMessages||[]).length;
  if(!confirm(`Wyeksportować całą historię folderu „${STATE.selectedFolder}" do PDF?\n(${total} wiadomości — może chwilę potrwać)`)) return;
  toast('Generuję PDF historii folderu — proszę czekać…','ok');
  const url = `/api/poczta/export-pdf?acct=${encodeURIComponent(STATE.selectedAcct)}&folder=${encodeURIComponent(STATE.selectedFolder)}&scope=folder&limit=500`;
  _downloadFile(url, 'historia_folderu.pdf');
}
function exportThreadPdf(){
  if(!STATE.openMsg || !STATE.openMsg.message_id){toast('Brak wątku do eksportu','warn'); return;}
  const acct = STATE.openMsg.acct_id || STATE.selectedAcct;
  const folder = STATE.openMsg.folder || STATE.selectedFolder;
  toast('Generuję PDF wątku…','ok');
  const url = `/api/poczta/export-pdf?acct=${encodeURIComponent(acct)}&folder=${encodeURIComponent(folder)}&thread=${encodeURIComponent(STATE.openMsg.message_id)}`;
  _downloadFile(url, 'watek.pdf');
}

// ── WIDOK ──
function toggleDensity(){
  STATE.dense = !STATE.dense;
  document.getElementById('main')?.classList.toggle('dense', STATE.dense);
  document.getElementById('rb-density')?.classList.toggle('rb-active', STATE.dense);
  toast(STATE.dense ? 'Widok kompaktowy' : 'Widok standardowy','ok');
}
function toggleConversations(){
  STATE.conversations = !STATE.conversations;
  document.getElementById('rb-conv')?.classList.toggle('rb-active', STATE.conversations);
  toast(STATE.conversations ? 'Grupowanie wg konwersacji — WŁ' : 'Grupowanie wg konwersacji — WYŁ','ok');
  applyFilterAndSort();
}

// ── MULTI-ACCOUNT: zunifikowana skrzynka ──
async function toggleUnified(){
  STATE.unified = !STATE.unified;
  document.getElementById('rb-unified')?.classList.toggle('rb-active', STATE.unified);
  if(STATE.unified){
    document.getElementById('ml-title').textContent = 'Wszystkie konta — Skrzynki odbiorcze';
    const pc = document.getElementById('page-crumb'); if(pc) pc.textContent = 'Wszystkie konta';
    await loadUnified();
  } else {
    document.getElementById('ml-title').textContent = 'Skrzynka odbiorcza';
    const pc = document.getElementById('page-crumb'); if(pc) pc.textContent = STATE.selectedFolder || 'Folder';
    await loadMessages();
  }
}
async function loadUnified(){
  const host = document.getElementById('ml-items');
  host.innerHTML = '<div class="mail-list-loading">Ładuję wiadomości ze wszystkich kont…</div>';
  try{
    const r = await api('GET', '/api/poczta/unified?limit=40');
    STATE.allMessages = (r.messages||[]).map(m=>({...m, _unified:true}));
    STATE.total = r.total || 0;
    applyFilterAndSort();
    toast(`✓ ${r.total} wiadomości z ${r.accounts} kont`, 'ok');
  }catch(e){
    host.innerHTML = '<div class="mail-list-empty"><div class="ic">⚠</div><div>Błąd: '+esc(e.message)+'</div></div>';
  }
}

// ── WYSYŁANIE/ODBIERANIE: odśwież wszystkie ──
async function syncAll(){
  toast('Odświeżam wszystkie konta i foldery…','ok');
  try{
    if(STATE.unified){ await loadUnified(); }
    else{ await loadFolders(); await loadMessages(); }
    updateHeaderStatus('ok');
    toast('✓ Zsynchronizowano','ok');
  }catch(e){toast('Błąd synchronizacji: '+e.message,'err'); updateHeaderStatus('err')}
}

// ── Aktualizacja stanu ribbon (przygaszenie akcji wymagających maila) ──
function updateRibbonState(){
  const hasMsg = !!STATE.openMsg;
  document.querySelectorAll('.rb-btn[data-need-msg]').forEach(b=>{
    b.classList.toggle('rb-disabled', !hasMsg);
  });
}

// ── Bindowanie ribbon ──
_bind('rb-compose', ()=>{if(!STATE.selectedAcct){toast('Skonfiguruj konto','warn');openAcctModal();return}openCompose({})});
_bind('rb-newfolder', createFolderDialog);
_bind('rb-trash', ()=>actionMsg('trash'));
_bind('rb-archive', ()=>actionMsg('archive'));
_bind('rb-spam', ()=>actionMsg('spam'));
_bind('rb-reply', ()=>{if(!STATE.openMsg){toast('Otwórz wiadomość','warn');return}openCompose({reply:true})});
_bind('rb-reply-all', ()=>{if(!STATE.openMsg){toast('Otwórz wiadomość','warn');return}openCompose({reply:true, replyAll:true})});
_bind('rb-forward', ()=>{if(!STATE.openMsg){toast('Otwórz wiadomość','warn');return}openCompose({forward:true})});
_bind('rb-move', ()=>{if(!STATE.openMsg){toast('Otwórz wiadomość','warn');return}moveDialog()});
_bind('rb-rules', ()=>openSettingsModal());
_bind('rb-unread', ()=>{if(!STATE.openMsg){toast('Otwórz wiadomość','warn');return}markUnread()});
_bind('rb-flag', ()=>{if(!STATE.openMsg){toast('Otwórz wiadomość','warn');return}toggleFlag()});
_bind('rb-tag', ()=>{if(!STATE.openMsg){toast('Otwórz wiadomość','warn');return}tagPicker(STATE.selectedUid)});
_bind('rb-pdf-msg', exportMsgPdf);
_bind('rb-pdf-folder', exportFolderPdf);
_bind('rb-conv', toggleConversations);
_bind('rb-density', toggleDensity);
_bind('rb-unified', toggleUnified);
_bind('rb-sync', syncAll);
updateRibbonState();

// ═══ Keyboard shortcuts ═══════════════════════════════════════
document.addEventListener('keydown', (e)=>{
  if(e.ctrlKey || e.metaKey){
    if(e.key === 'n' && !e.shiftKey){e.preventDefault(); _doCompose()}
    if(e.key === 'f' && !e.shiftKey){e.preventDefault(); document.getElementById('ml-search').focus()}
    if(e.key === 'k' && !e.shiftKey){e.preventDefault(); openKontaktyModal()}
  }
  if(e.key === 'F5'){e.preventDefault(); loadMessages()}
  if(e.key === 'Delete' && STATE.openMsg){actionMsg('trash')}
  if(e.key === 'Escape'){closeModal()}
});

// ═══ Public API ═══════════════════════════════════════════════
window.__poczta = {
  prevPage: ()=>{STATE.page=Math.max(0,STATE.page-1); loadMessages()},
  nextPage: ()=>{STATE.page++; loadMessages()},
  replyMsg: (all)=>openCompose({reply:true, replyAll:all}),
  forwardMsg: ()=>openCompose({forward:true}),
  toggleFlag, markUnread, actionMsg, moveDialog, doMove, doBulkMove,
  togglePick, sendCompose, removeAtt, saveDraft, insertLink,
  applyRules: async ()=>{
    if(!STATE.selectedAcct){toast('Wybierz konto','warn');return}
    if(!confirm('Uruchomić reguły na bieżącym folderze?')) return;
    try{
      const r = await api('POST', '/api/poczta/rules/apply', {acct: STATE.selectedAcct, folder: STATE.selectedFolder, limit: 100});
      toast('✓ Zastosowano reguł: ' + (r.matched||0) + ' (z ' + (r.total_scanned||0) + ' przeskanowanych)', 'ok');
      await loadMessages();
    }catch(e){toast('Błąd: '+e.message, 'err')}
  },
  autoArchive: async (days)=>{
    if(!STATE.selectedAcct){toast('Wybierz konto','warn');return}
    if(!confirm(`Przenieść wszystkie maile starsze niż ${days} dni do Archiwum?`)) return;
    try{
      const r = await api('POST', '/api/poczta/archive/auto', {acct: STATE.selectedAcct, days: days});
      toast('✓ Zarchiwizowano: ' + (r.archived||0) + ' wiadomości', 'ok');
      await loadFolders();
      await loadMessages();
    }catch(e){toast('Błąd: '+e.message, 'err')}
  },
  openAcctModal, saveAcct, delAcct, testAcct,
  editAcct: (id)=>openAcctModal(id),
  openSignatureModal, saveSig,
  openSettingsModal, savePrefsModal, toggleToolbarBtn,
  addTemplate, updateTemplate, delTemplate,
  addRule, updateRule, delRule,
  closeModal,
  // PHASE 3+: nowe moduły
  openKontaktyModal, newKontakt, editKontakt, saveKontakt, delKontakt,
  importVcf, composeTo,
  openSnippetyModal, newSnippet, editSnippet, saveSnippet, delSnippet,
  openMultiSignatureModal, editSig: editSig, saveSig2, delSig,
  loadModulesAll,
  // PHASE 4: compose enhancements
  openSnippetMenu, openScheduleSendModal, closeSchedule, schedQuick, doScheduleSend,
  openIcsModal, closeIcs, attachIcs, attachFromSprawa, doAttachFromSprawa,
  cancelUndo,
  // PHASE 5: lista + podgląd
  togglePinMsg, snoozeMsg, _snzAt, doSnooze,
  tagPicker, tagToggle, createTag, untagMsg,
  blockSnd, unblockSnd, muteThr,
  linkToSprawa, doLinkSprawa, saveContactFromMsg,
  aiReplyGen, aiSummary, aiTranslate, aiUrgency, aiFolderSuggest,
  // Diagnoza
  openDiagModal, copyDiag,
  // Likwidacja duplikatów
  openDuplikatyModal, runScalanie, autoSprzatajFoldery,
  // Ribbon: eksport PDF, widok, multi-account
  exportMsgPdf, exportFolderPdf, exportThreadPdf,
  toggleDensity, toggleConversations, toggleUnified, loadUnified, syncAll,
};

// ═══ RIBBON SCROLL — strzałki + kółko myszy + wskaźniki krawędzi ═══
function setupRibbonScroll(){
  const ribbon = document.getElementById('ribbon');
  if(!ribbon || ribbon._scrollSetup) return;
  ribbon._scrollSetup = true;

  // Owiń ribbon w kontener z relative positioning
  const wrap = document.createElement('div');
  wrap.className = 'ribbon-wrap';
  ribbon.parentNode.insertBefore(wrap, ribbon);
  // Strzałka lewa
  const arrowL = document.createElement('button');
  arrowL.className = 'ribbon-arrow ribbon-arrow-left';
  arrowL.type = 'button';
  arrowL.setAttribute('aria-label', 'Przewiń w lewo');
  arrowL.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>';
  // Strzałka prawa
  const arrowR = document.createElement('button');
  arrowR.className = 'ribbon-arrow ribbon-arrow-right';
  arrowR.type = 'button';
  arrowR.setAttribute('aria-label', 'Przewiń w prawo');
  arrowR.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>';
  wrap.appendChild(arrowL);
  wrap.appendChild(ribbon);
  wrap.appendChild(arrowR);

  const SCROLL_STEP = 220;
  arrowL.addEventListener('click', ()=>ribbon.scrollBy({left:-SCROLL_STEP, behavior:'smooth'}));
  arrowR.addEventListener('click', ()=>ribbon.scrollBy({left: SCROLL_STEP, behavior:'smooth'}));

  // Kółko myszy → poziome przewijanie nad ribbonem
  ribbon.addEventListener('wheel', (e)=>{
    if(e.deltaY !== 0 && ribbon.scrollWidth > ribbon.clientWidth){
      ribbon.scrollLeft += e.deltaY;
      e.preventDefault();
    }
  }, {passive:false});

  // Pokaż/ukryj strzałki + cienie krawędzi zależnie od pozycji
  function updateArrows(){
    const maxScroll = ribbon.scrollWidth - ribbon.clientWidth;
    const hasOverflow = maxScroll > 4;
    wrap.classList.toggle('has-overflow', hasOverflow);
    arrowL.classList.toggle('visible', hasOverflow && ribbon.scrollLeft > 4);
    arrowR.classList.toggle('visible', hasOverflow && ribbon.scrollLeft < maxScroll - 4);
  }
  ribbon.addEventListener('scroll', updateArrows);
  window.addEventListener('resize', updateArrows);
  setTimeout(updateArrows, 100);
  setTimeout(updateArrows, 500);
}

// ═══ Init ═══════════════════════════════════════════════════════
// Ribbon scroll uruchamiamy OD RAZU (ribbon jest w statycznym HTML, nie czeka na konta)
try{ setupRibbonScroll(); console.log('[poczta] ribbon scroll setup OK'); }
catch(e){ console.error('[poczta] ribbon scroll setup FAIL', e); }

loadKonta().then(()=>{
  initResizeHandles();
  setupRibbonScroll();
  setupAutoRefresh();
  loadModulesAll().then(()=>{
    // Sprawdź URL params (compose=1, openMsg=acct::folder::uid, subject=, sprawa_id=)
    const params = new URLSearchParams(window.location.search);
    if(params.get('compose') === '1'){
      // Czekaj na konta i otwórz kompozytor
      setTimeout(()=>{
        if(STATE.selectedAcct){
          openCompose({
            subject: params.get('subject') || '',
            to: params.get('to') || '',
          });
        }
      }, 400);
    }
    const om = params.get('openMsg');
    if(om && om.includes('::')){
      const [acct, folder, uid] = om.split('::');
      setTimeout(async ()=>{
        await selectAcct(acct);
        await selectFolder(folder);
        openMessage(uid);
      }, 400);
    }
  });
});

})();
