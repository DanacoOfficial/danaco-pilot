// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* ═══════════════════════════════════════════════════════════════
   DANACO HUB — Lock Screen (Windows Hello / WebAuthn)
   ═══════════════════════════════════════════════════════════════ */
(function(){
  'use strict';
  const API = window.__DANACO_API_BASE__ || location.origin;
  const TOKEN_KEY = 'danaco_auth_token';

  const STATE = {
    lockEnabled: false,
    ttlMin: 480,                   // 8 godzin zamiast 30 min
    inactivityTimer: null,
    lastActivity: Date.now(),
    overlayShown: false,
    initialChecked: false,
  };

  // ─── HELPERY ────────────────────────────────────────────────────
  function esc(s){
    return String(s==null?'':s).replace(/[&<>"]/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  }
  async function api(method, url, body){
    const opts = {method, cache:'no-store'};
    if(body !== undefined){
      opts.headers = {'Content-Type':'application/json'};
      opts.body = JSON.stringify(body);
    }
    const r = await fetch(API + url, opts);
    if(!r.ok){
      const t = await r.text().catch(()=>'?');
      throw new Error('HTTP '+r.status+': '+t.slice(0,300));
    }
    return await r.json();
  }
  // base64url ↔ ArrayBuffer dla WebAuthn — zrodlo/base64.js (jedna kopia
  // zamiast dwóch identycznych, tu i w hub-pozostale.js; z testami).
  function __b64(){
    const m = window.__danacoBase64;
    if(!m) throw new Error('Brak window.__danacoBase64 — podstawa (assets/zbudowane/podstawa.js) nie wstała.');
    return m;
  }
  function b64urlToBuf(b64u){ return __b64().base64urlNaBufor(b64u); }
  function bufToB64url(buf){ return __b64().buforNaBase64url(buf); }
  function getToken(){
    try { return localStorage.getItem(TOKEN_KEY) || ''; } catch(e){ return ''; }
  }
  function setToken(t){
    try { localStorage.setItem(TOKEN_KEY, t); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-lockscreen.js:53'); }
  }
  function clearToken(){
    try { localStorage.removeItem(TOKEN_KEY); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-lockscreen.js:56'); }
  }

  // ─── OVERLAY HTML ────────────────────────────────────────────────
  function ensureOverlay(){
    let ov = document.getElementById('danaco-lockscreen');
    if(ov) return ov;
    ov = document.createElement('div');
    ov.id = 'danaco-lockscreen';
    ov.innerHTML = `
      <div class="lock-bg"><div class="lock-bg-grid"></div></div>
      <div class="lock-card">

        <div class="lock-brand">
          <div class="lock-brand-inner">
            <div class="lock-monogram"><span>D</span></div>
            <div class="lock-brand-wordmark">DANACO</div>
            <div class="lock-brand-sub">Kancelaria Adwokacka</div>
            <div class="lock-brand-rule"></div>
            <div class="lock-brand-label">System Zarządzania Sprawami</div>
            <div class="lock-brand-grow"></div>
            <div class="lock-brand-time" id="lock-clock-time"></div>
            <div class="lock-brand-date" id="lock-clock-date"></div>
            <div class="lock-brand-rule lock-brand-rule--dim"></div>
            <div class="lock-brand-law">
              Tajemnica adwokacka<br>
              <span>art. 6 ust. 1 ustawy – Prawo o adwokaturze</span>
            </div>
          </div>
        </div>

        <div class="lock-form">
          <div class="lock-form-badge">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none">
              <path d="M12 1L3 5v6c0 5.55 3.84 10.74 9 12 5.16-1.26 9-6.45 9-12V5l-9-4z" fill="#aa8748" fill-opacity="0.18" stroke="#aa8748" stroke-width="1.6"/>
              <path d="M9 12l2 2 4-4" stroke="#aa8748" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
            <span>Dostęp chroniony</span>
          </div>
          <h2 class="lock-form-title">Weryfikacja tożsamości</h2>
          <p class="lock-form-desc">Aplikacja zablokowana — potwierdź tożsamość, aby kontynuować pracę z systemem.</p>

          <button class="lock-btn-unlock" id="lock-btn-unlock">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none">
              <path d="M12 2C9.243 2 7 4.243 7 7v2H5a1 1 0 00-1 1v10a1 1 0 001 1h14a1 1 0 001-1V10a1 1 0 00-1-1h-2V7c0-2.757-2.243-5-5-5zm0 2c1.654 0 3 1.346 3 3v2H9V7c0-1.654 1.346-3 3-3zm0 9a1.5 1.5 0 110 3 1.5 1.5 0 010-3z" fill="currentColor"/>
            </svg>
            <span>Odblokuj przez Windows Hello</span>
          </button>

          <div class="lock-alt-sep" id="lock-alt-sep"><span>lub</span></div>

          <div class="lock-pin-section" id="lock-pin-row">
            <label class="lock-pin-label">Kod PIN zapasowy</label>
            <div class="lock-pin-row-inner">
              <input type="password" id="lock-pin-input" inputmode="numeric" autocomplete="off"
                     placeholder="••••••" maxlength="32">
              <button class="lock-btn-pin" id="lock-btn-pin">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none">
                  <path d="M5 12h14M12 5l7 7-7 7" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
                </svg>
              </button>
            </div>
          </div>

          <div id="lock-status" class="lock-status"></div>
        </div>

      </div>
    `;
    document.body.appendChild(ov);

    document.getElementById('lock-btn-unlock').addEventListener('click', unlock);
    const pinBtn = document.getElementById('lock-btn-pin');
    const pinInput = document.getElementById('lock-pin-input');
    if(pinBtn) pinBtn.addEventListener('click', unlockByPin);
    if(pinInput){
      pinInput.addEventListener('keydown', e => {
        if(e.key === 'Enter'){ e.preventDefault(); unlockByPin(); }
      });
    }

    fetch(API + '/api/auth/webauthn/status', {cache:'no-store'})
      .then(r => r.json())
      .then(s => {
        if(!s.pin_set){
          const sep = ov.querySelector('#lock-alt-sep');
          const row = ov.querySelector('#lock-pin-row');
          if(sep) sep.style.display = 'none';
          if(row) row.style.display = 'none';
        }
      })
      .catch(() => {});

    function tick(){
      const te = document.getElementById('lock-clock-time');
      const de = document.getElementById('lock-clock-date');
      if(te && ov.classList.contains('visible')){
        const now = new Date();
        te.textContent = now.toLocaleTimeString('pl-PL', {hour:'2-digit', minute:'2-digit', second:'2-digit'});
        if(de) de.textContent = now.toLocaleDateString('pl-PL', {weekday:'long', day:'numeric', month:'long', year:'numeric'});
      }
    }
    setInterval(tick, 1000); tick();
    injectStyles();
    return ov;
  }

  function showOverlay(){
    if(STATE.overlayShown) return;
    const ov = ensureOverlay();
    ov.classList.add('visible');
    STATE.overlayShown = true;
    document.body.style.overflow = 'hidden';
    setTimeout(() => {
      const btn = document.getElementById('lock-btn-unlock');
      if(btn) btn.focus();
    }, 100);
  }

  function hideOverlay(){
    const ov = document.getElementById('danaco-lockscreen');
    if(ov){
      ov.classList.remove('visible');
      setTimeout(() => {
        const s = document.getElementById('lock-status');
        if(s) s.innerHTML = '';
      }, 300);
    }
    STATE.overlayShown = false;
    document.body.style.overflow = '';
    resetInactivity();
  }

  // ─── UNLOCK PRZEZ WEBAUTHN ───────────────────────────────────────
  async function unlock(){
    const btn = document.getElementById('lock-btn-unlock');
    const status = document.getElementById('lock-status');
    if(btn) btn.disabled = true;
    if(status) status.innerHTML = '<span class="lock-status-info">Otwieram Windows Hello…</span>';
    try {
      if(!window.PublicKeyCredential) throw new Error('Przeglądarka nie wspiera WebAuthn');
      const beginRes = await api('POST', '/api/auth/webauthn/auth/begin', {});
      const opts = beginRes.options;
      opts.challenge = b64urlToBuf(opts.challenge);
      if(opts.allowCredentials){
        opts.allowCredentials = opts.allowCredentials.map(c => ({...c, id: b64urlToBuf(c.id)}));
      }
      const cred = await navigator.credentials.get({publicKey: opts});
      const credJson = {
        id: cred.id,
        rawId: bufToB64url(cred.rawId),
        type: cred.type,
        response: {
          authenticatorData: bufToB64url(cred.response.authenticatorData),
          clientDataJSON: bufToB64url(cred.response.clientDataJSON),
          signature: bufToB64url(cred.response.signature),
          userHandle: cred.response.userHandle ? bufToB64url(cred.response.userHandle) : null,
        },
        clientExtensionResults: cred.getClientExtensionResults ? cred.getClientExtensionResults() : {},
      };
      const r = await api('POST', '/api/auth/webauthn/auth/complete', {credential: credJson});
      if(r.verified){
        setToken(r.token);
        if(status) status.innerHTML = '<span class="lock-status-ok">Zweryfikowano. Odblokowuję…</span>';
        setTimeout(hideOverlay, 400);
      } else {
        throw new Error('Nieautoryzowany');
      }
    } catch(e){
      let msg = e.message || e.name;
      if(e.name === 'NotAllowedError') msg = 'Anulowano albo brak credentials. Spróbuj ponownie.';
      if(status) status.innerHTML = '<span class="lock-status-err">'+esc(msg)+'</span>';
      if(btn) btn.disabled = false;
    }
  }

  // ─── UNLOCK PRZEZ PIN ───────────────────────────────────────────
  async function unlockByPin(){
    const input = document.getElementById('lock-pin-input');
    const pinBtn = document.getElementById('lock-btn-pin');
    const status = document.getElementById('lock-status');
    const pin = input ? input.value.trim() : '';
    if(!pin){
      if(status) status.innerHTML = '<span class="lock-status-err">Wpisz PIN</span>';
      if(input) input.focus();
      return;
    }
    if(pinBtn) pinBtn.disabled = true;
    if(input) input.disabled = true;
    if(status) status.innerHTML = '<span class="lock-status-info">Sprawdzam PIN…</span>';
    try {
      const r = await fetch(API + '/api/auth/pin/verify', {
        method:'POST', headers:{'Content-Type':'application/json'},
        body: JSON.stringify({pin}),
      });
      if(r.status === 429){
        const t = await r.text().catch(()=>'?');
        try { const j = JSON.parse(t); throw new Error(j.error || 'Lockout'); }
        catch(_){ throw new Error('Zbyt wiele prób — odczekaj 5 min.'); }
      }
      const data = await r.json();
      if(data.verified && data.token){
        setToken(data.token);
        if(status) status.innerHTML = '<span class="lock-status-ok">Zweryfikowano. Odblokowuję…</span>';
        setTimeout(hideOverlay, 400);
      } else {
        const left = data.attempts_left != null ? ` (zostało prób: ${data.attempts_left})` : '';
        if(status) status.innerHTML = '<span class="lock-status-err">Niepoprawny PIN'+left+'</span>';
        if(input){ input.value = ''; input.disabled = false; input.focus(); }
        if(pinBtn) pinBtn.disabled = false;
      }
    } catch(e){
      if(status) status.innerHTML = '<span class="lock-status-err">'+esc(e.message)+'</span>';
      if(input){ input.disabled = false; input.focus(); }
      if(pinBtn) pinBtn.disabled = false;
    }
  }

  // ─── INACTIVITY TRACKING ─────────────────────────────────────────
  function resetInactivity(){
    STATE.lastActivity = Date.now();
    if(STATE.inactivityTimer){ clearTimeout(STATE.inactivityTimer); STATE.inactivityTimer = null; }
    if(STATE.lockEnabled && !STATE.overlayShown){
      STATE.inactivityTimer = setTimeout(() => {
        // audyt v2 #24: TWARDA blokada — unieważnij sesję SERWEROWO + wyczyść
        // token, potem overlay. Soft-lock (sam overlay z ważnym tokenem) był
        // obchodzony przez DevTools/bezpośredni call /api/*. Odblokowanie tworzy
        // nową sesję (PIN/WebAuthn).
        const token = getToken();
        try { fetch(API + '/api/auth/lock', {method:'POST', body:'{}',
              headers: token ? {'X-Auth-Token': token} : {}}); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-lockscreen.js:286'); }
        clearToken();
        showOverlay();
      }, STATE.ttlMin * 60 * 1000);
    }
  }

  function startActivityTracking(){
    const events = ['mousemove','mousedown','keydown','touchstart','scroll'];
    events.forEach(ev => document.addEventListener(ev, resetInactivity, {passive:true, capture:true}));
  }

  // ─── INIT ────────────────────────────────────────────────────────
  async function checkAuthStatus(){
    try {
      const s = await api('GET', '/api/auth/status');
      STATE.lockEnabled = !!s.lock_enabled;
      STATE.ttlMin = s.session_ttl_min || 480;
      if(!STATE.lockEnabled) return;
      const token = getToken();
      if(!token){ showOverlay(); return; }
      const r = await fetch(API + '/api/auth/status', {
        cache: 'no-store',
        headers: {'X-Auth-Token': token},
      });
      if(r.ok){
        const ss = await r.json();
        if(ss.authenticated){ startActivityTracking(); resetInactivity(); return; }
      }
      clearToken();
      showOverlay();
    } catch(e){
      console.warn('[lockscreen] checkAuthStatus', e);
    }
  }

  // ─── PUBLIC API ─────────────────────────────────────────────────
  window.danacoLockNow = function(){
    // audyt v2 #24: unieważnij sesję serwerowo przy ręcznej blokadzie.
    const token = getToken();
    try { fetch(API + '/api/auth/lock', {method:'POST', body:'{}',
          headers: token ? {'X-Auth-Token': token} : {}}); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-lockscreen.js:327'); }
    clearToken(); showOverlay();
  };
  window.danacoLogout = async function(){
    const token = getToken();
    try { await api('POST', '/api/auth/logout', {token}); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-lockscreen.js:332'); }
    clearToken();
    location.reload();
  };
  window.pozLockNow = window.danacoLockNow;

  // ─── STYLES ──────────────────────────────────────────────────────
  function injectStyles(){
    if(document.getElementById('danaco-lockscreen-styles')) return;
    const s = document.createElement('style');
    s.id = 'danaco-lockscreen-styles';
    s.textContent = `
      #danaco-lockscreen{
        position:fixed; inset:0; z-index:calc(var(--dn-warstwa-powiadomienie) + 4);
        display:none; align-items:center; justify-content:center;
        font-family:'Inter',system-ui,sans-serif;
      }
      #danaco-lockscreen.visible{
        display:flex; animation:lockFadeIn 0.28s ease-out both;
      }
      @keyframes lockFadeIn{from{opacity:0}to{opacity:1}}

      .lock-bg{
        position:absolute; inset:0;
        background:
          radial-gradient(ellipse at 25% 50%, rgba(26,77,46,0.55) 0%, transparent 55%),
          radial-gradient(ellipse at 78% 50%, rgba(26,77,46,0.35) 0%, transparent 55%),
          #0a1510;
      }
      .lock-bg-grid{
        position:absolute; inset:0;
        background-image:
          linear-gradient(rgba(170,135,72,0.045) 1px, transparent 1px),
          linear-gradient(90deg, rgba(170,135,72,0.045) 1px, transparent 1px);
        background-size:64px 64px;
      }

      .lock-card{
        position:relative; z-index:var(--dn-warstwa-tresc);
        display:flex; max-width:860px; width:94%;
        border-radius:var(--dn-r-xl); overflow:hidden;
        box-shadow:
          0 48px 120px rgba(0,0,0,0.55),
          0 8px 32px rgba(0,0,0,0.28),
          0 0 0 1px rgba(170,135,72,0.18);
        animation:lockCardIn 0.38s cubic-bezier(0.34,1.4,0.64,1) both;
        animation-delay:0.04s;
      }
      @keyframes lockCardIn{
        from{opacity:0;transform:translateY(24px) scale(0.98)}
        to{opacity:1;transform:translateY(0) scale(1)}
      }

      /* ── LEFT BRAND PANEL ── */
      .lock-brand{
        width:300px; flex-shrink:0;
        background:linear-gradient(162deg, #1e5534 0%, #153b24 55%, #0d261a 100%);
        position:relative; overflow:hidden;
        padding:44px 36px;
      }
      .lock-brand::before{
        content:''; position:absolute; inset:0;
        background:radial-gradient(circle at 50% 15%, rgba(170,135,72,0.16) 0%, transparent 65%);
        pointer-events:none;
      }
      .lock-brand::after{
        content:''; position:absolute;
        right:-90px; top:-90px;
        width:300px; height:300px;
        border-radius:50%;
        border:1px solid rgba(170,135,72,0.10);
        pointer-events:none;
      }
      .lock-brand-inner{
        position:relative; z-index:var(--dn-warstwa-tresc);
        display:flex; flex-direction:column;
        height:100%; min-height:400px;
      }
      .lock-monogram{
        width:54px; height:54px; border-radius:var(--dn-r-lg);
        background:linear-gradient(135deg,rgba(170,135,72,0.22),rgba(170,135,72,0.08));
        border:1px solid rgba(170,135,72,0.38);
        display:flex; align-items:center; justify-content:center;
        margin-bottom:20px;
        box-shadow:0 4px 18px rgba(0,0,0,0.22);
      }
      .lock-monogram span{
        font:700 var(--dn-fs-2xl)/1 'Cormorant Garamond',Georgia,serif;
        color:#c9a55a; letter-spacing:-0.02em;
      }
      .lock-brand-wordmark{
        font:700 var(--dn-fs-xl)/1 'Inter',system-ui;
        color:#f0ece4; letter-spacing:0.28em;
        margin-bottom:5px;
      }
      .lock-brand-sub{
        font:400 var(--dn-fs-sm)/1.4 'Inter',system-ui;
        color:rgba(170,135,72,0.80);
        letter-spacing:0.04em; margin-bottom:22px;
      }
      .lock-brand-rule{
        height:1px; background:rgba(170,135,72,0.22);
        margin-bottom:16px;
      }
      .lock-brand-rule--dim{
        background:rgba(255,255,255,0.07);
        margin-top:0; margin-bottom:14px;
      }
      .lock-brand-label{
        font:400 var(--dn-fs-xs)/1 'Inter',system-ui;
        color:rgba(255,255,255,0.35);
        letter-spacing:0.14em; text-transform:uppercase;
      }
      .lock-brand-grow{flex:1; min-height:16px}
      .lock-brand-time{
        font:600 var(--dn-fs-3xl)/1 'JetBrains Mono',monospace;
        color:#f0ece4; letter-spacing:0.02em;
        margin-bottom:6px;
      }
      .lock-brand-date{
        font:400 var(--dn-fs-sm)/1.5 'Inter',system-ui;
        color:rgba(240,236,228,0.50);
        text-transform:capitalize; margin-bottom:20px;
      }
      .lock-brand-law{
        font:400 var(--dn-fs-xs)/1.75 'Inter',system-ui;
        color:rgba(240,236,228,0.48);
      }
      .lock-brand-law span{
        display:block; font-size:var(--dn-fs-xs);
        color:rgba(170,135,72,0.62);
        letter-spacing:0.03em;
      }

      /* ── RIGHT FORM PANEL ── */
      .lock-form{
        flex:1; background:#faf9f5;
        padding:44px 48px;
        display:flex; flex-direction:column;
      }
      .lock-form-badge{
        display:inline-flex; align-items:center; gap:7px;
        padding:5px 13px 5px 10px;
        background:rgba(170,135,72,0.10);
        border:1px solid rgba(170,135,72,0.24);
        border-radius:var(--dn-r-xl); margin-bottom:26px;
        align-self:flex-start;
      }
      .lock-form-badge span{
        font:600 var(--dn-fs-xs) 'Inter',system-ui;
        color:#7a6018;
        text-transform:uppercase; letter-spacing:0.13em;
      }
      .lock-form-title{
        font:500 var(--dn-fs-2xl)/1.2 'Cormorant Garamond',Georgia,serif;
        color:#1a1510; margin:0 0 10px;
      }
      .lock-form-desc{
        font:400 var(--dn-fs-base)/1.65 'Inter',system-ui;
        color:#6a6460; margin:0 0 32px;
      }

      .lock-btn-unlock{
        display:flex; align-items:center; justify-content:center; gap:10px;
        width:100%; padding:15px 24px;
        background:linear-gradient(135deg,#1A4D2E 0%,#275e3a 100%);
        color:#fff; border:none; border-radius:var(--dn-r-md);
        font:600 var(--dn-fs-base)/1 'Inter',system-ui;
        cursor:pointer;
        transition: background-color 0.18s ease, border-color 0.18s ease, color 0.18s ease, box-shadow 0.18s ease, opacity 0.18s ease, transform 0.18s ease, filter 0.18s ease;
        box-shadow:0 4px 16px rgba(26,77,46,0.26),0 1px 3px rgba(26,77,46,0.18);
        margin-bottom:20px;
      }
      .lock-btn-unlock:hover:not([disabled]){
        transform:translateY(-1px);
        box-shadow:0 8px 24px rgba(26,77,46,0.34),0 2px 6px rgba(26,77,46,0.18);
        background:linear-gradient(135deg,#1e5534 0%,#2c6a42 100%);
      }
      .lock-btn-unlock:active:not([disabled]){transform:translateY(0)}
      .lock-btn-unlock:disabled{opacity:0.6;cursor:wait}

      .lock-alt-sep{
        position:relative; margin:4px 0 20px;
        text-align:center;
        font:500 var(--dn-fs-xs) 'Inter',system-ui;
        color:#b8b4ae; text-transform:uppercase; letter-spacing:0.12em;
      }
      .lock-alt-sep::before,.lock-alt-sep::after{
        content:''; position:absolute; top:50%;
        width:40%; height:1px;
        background:rgba(0,0,0,0.08);
      }
      .lock-alt-sep::before{left:0}
      .lock-alt-sep::after{right:0}
      .lock-alt-sep span{background:#faf9f5; padding:0 12px; position:relative}

      .lock-pin-section{margin-bottom:6px}
      .lock-pin-label{
        display:block;
        font:500 var(--dn-fs-xs) 'Inter',system-ui;
        color:#9a9490; letter-spacing:0.06em;
        text-transform:uppercase; margin-bottom:9px;
      }
      .lock-pin-row-inner{display:flex; gap:8px}
      #lock-pin-input{
        flex:1; padding:13px 16px;
        border:1.5px solid #e4e0d8; border-radius:var(--dn-r-md);
        font:500 var(--dn-fs-lg)/1 'JetBrains Mono',monospace;
        letter-spacing:0.28em; text-align:center;
        background:#fff; color:#1a1510;
        transition:border-color 0.15s,box-shadow 0.15s;
      }
      #lock-pin-input:focus{
        outline:none; border-color:#aa8748;
        box-shadow:0 0 0 3px rgba(170,135,72,0.11);
      }
      #lock-pin-input:disabled{opacity:0.5}
      #lock-pin-input::placeholder{color:#ccc8c0;letter-spacing:0.18em}

      .lock-btn-pin{
        width:50px; height:50px; flex-shrink:0;
        display:flex; align-items:center; justify-content:center;
        background:#aa8748; color:#fff;
        border:none; border-radius:var(--dn-r-md);
        cursor:pointer;
        transition: background-color 0.15s, border-color 0.15s, color 0.15s, box-shadow 0.15s, opacity 0.15s, transform 0.15s, filter 0.15s;
        box-shadow:0 2px 8px rgba(170,135,72,0.28);
      }
      .lock-btn-pin:hover:not([disabled]){background:#9a7838;transform:translateY(-1px)}
      .lock-btn-pin:active:not([disabled]){transform:translateY(0)}
      .lock-btn-pin:disabled{opacity:0.5;cursor:wait}

      .lock-status{
        min-height:22px; margin-top:16px;
        font:400 var(--dn-fs-sm)/1.5 'Inter',system-ui;
      }
      .lock-status-info{color:#8a6820}
      .lock-status-ok{color:#3a6a4a}
      .lock-status-err{color:#a04040}

      @media(max-width:640px){
        .lock-brand{display:none}
        .lock-form{padding:36px 28px; border-radius:var(--dn-r-xl)}
        .lock-card{max-width:420px; border-radius:var(--dn-r-xl)}
      }
    `;
    document.head.appendChild(s);
  }

  // ─── BOOT ───────────────────────────────────────────────────────
  function boot(){
    if(STATE.initialChecked) return;
    STATE.initialChecked = true;
    ensureOverlay();
    setTimeout(checkAuthStatus, 200);
  }
  if(document.readyState === 'loading'){
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
