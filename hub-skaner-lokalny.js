/* ════════════════════════════════════════════════════════════════════
   DANACO HUB — klient lokalnego mostka skanera (eSCL).
   Łączy się z agentem na http://127.0.0.1:7755 (danaco_skaner_agent.py),
   który skanuje przez eSCL w sieci LAN i oddaje PDF. Przeglądarka (zalogowana)
   wgrywa PDF do repozytorium skanera przez /api/skaner/upload.
   Wywołanie: window.__skanLokalny()
   ════════════════════════════════════════════════════════════════════ */
(function(){
  'use strict';
  var AGENT = 'http://127.0.0.1:7755';

  function toast(msg, kind){ try{ (window.toast||window.__pulToast||function(){})(msg, kind||'info'); }catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-skaner-lokalny.js:12'); } }

  function b64ToBytes(b64){
    var bin = atob(b64); var len = bin.length; var u8 = new Uint8Array(len);
    for(var i=0;i<len;i++) u8[i] = bin.charCodeAt(i);
    return u8;
  }

  async function _fetchT(url, opts, ms){
    var ctl = new AbortController();
    var t = setTimeout(function(){ ctl.abort(); }, ms||8000);
    try { return await fetch(url, Object.assign({signal: ctl.signal}, opts||{})); }
    finally { clearTimeout(t); }
  }

  // Sprawdź czy agent działa (krótki timeout).
  window.__skanAgentStatus = async function(){
    try {
      var r = await _fetchT(AGENT + '/status', {cache:'no-store'}, 3500);
      if(!r.ok) return {agent:false};
      return await r.json();
    } catch(e){ return {agent:false, error:String(e)}; }
  };

  // Główne: skan + wgranie do akt.
  window.__skanLokalny = async function(params){
    params = params || {source:'duplex', color:'gray', dpi:300};
    // 1) agent obecny?
    var st = await window.__skanAgentStatus();
    if(!st || !st.agent){
      toast('Agent skanera nie działa. Uruchom „Uruchom-skaner-Danaco.bat" na tym komputerze.', 'warn');
      return;
    }
    if(st.scanner_ok === false){
      toast('Agent działa, ale skaner nie odpowiada (IP ' + ((st.info&&st.info.ip)||'?') + '). Sprawdź zasilanie / sieć skanera.', 'warn');
      return;
    }
    toast('Skanuję (ADF duplex)… nie wyjmuj kartek z podajnika.', 'info');
    // 2) skan (długi timeout — wielostronicowy ADF)
    var data;
    try {
      var r = await _fetchT(AGENT + '/scan', {
        method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(params)
      }, 240000);
      data = await r.json();
    } catch(e){
      toast('Błąd skanowania (agent): ' + String(e.message||e), 'warn');
      return;
    }
    if(!data || !data.ok || !data.files || !data.files.length){
      toast('Skan nieudany: ' + ((data&&data.error)||'brak dokumentów (pusty podajnik?)'), 'warn');
      return;
    }
    // 3) wgraj każdy PDF do repozytorium skanera (sesja przeglądarki = autoryzacja)
    var ok = 0, fail = 0;
    for(var i=0;i<data.files.length;i++){
      var f = data.files[i];
      try {
        var up = await fetch('/api/skaner/upload', {
          method:'POST',
          headers:{'X-Filename': encodeURIComponent(f.nazwa), 'Content-Type':'application/pdf'},
          body: b64ToBytes(f.b64)
        });
        if(up.ok) ok++; else fail++;
      } catch(e){ fail++; }
    }
    toast('Zeskanowano ' + data.files.length + ' dok. · wgrano ' + ok + (fail?(' · '+fail+' błędów'):'') + '. Plik(i) w „Dokumenty" (nieprzypisane).', fail?'warn':'ok');
    // 4) odśwież widok Dokumenty (nieprzypisane)
    try { if(typeof window.docsRepoSetScope === 'function') window.docsRepoSetScope('unassigned'); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-skaner-lokalny.js:80'); }
  };
})();
