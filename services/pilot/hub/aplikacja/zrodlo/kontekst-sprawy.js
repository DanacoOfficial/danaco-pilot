// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* ════════════════════════════════════════════════════════════════════
   KONTEKST SPRAWY DLA SILNIKA — moduł
   ════════════════════════════════════════════════════════════════════
   Składa markdown, który idzie do Claude.ai razem z instrukcją wywołania
   agenta silnika: identyfikacja sprawy, wykaz dokumentów, dotychczasowy
   stan faktyczny, zarzuty, dowody, strategia, ryzyka, terminy, otwarte
   zadania, orzecznictwo, ostatnie czynności, pisma i ślad sesji.

   To jest DOKŁADNIE to, co model wie o sprawie. Pole, które wypadnie
   z tej funkcji, nie zniknie z ekranu ani nie zapali się na czerwono —
   po prostu przestanie docierać do modelu, a odpowiedź będzie o jeden
   fakt uboższa i nikt się nie dowie dlaczego. Dlatego funkcja ma testy
   (`testy/kontekst-sprawy.test.js`) sprawdzające, że każda sekcja
   pojawia się wtedy, gdy ma dane, i znika, gdy ich nie ma.

   Czysta funkcja: wejściem są dwa obiekty sprawy, wyjściem łańcuch
   znakowy. Bez drzewa dokumentu, bez sieci, bez stanu.
   ════════════════════════════════════════════════════════════════════ */

export function zbuduj(c, vc){
  c = c || {};
  const kd = (vc && vc.klient_dane) || {};
  const sd = (vc && vc.sprawa_dane) || {};
  const docs = (vc && vc.dokumenty) || [];
  const sf = (vc && vc.stan_faktyczny) || [];
  const zar = (vc && vc.zarzuty) || [];
  const dow = (vc && vc.dowody) || [];
  const strat = (vc && vc.strategia) || [];
  const ryz = (vc && vc.ryzyka) || [];
  const ter = (vc && vc.terminy) || [];
  const todo = (vc && vc.todo) || [];
  const orz = (vc && vc.orzecznictwo) || [];
  const dziennik = (vc && vc.dziennik) || [];
  const pisma = (vc && vc.pisma) || [];
  const sesje = (vc && vc.sesje_claude) || [];

  // Sprawa bez sygnatury i bez folderu jest stanem możliwym (świeży wpis,
  // dane niepełne) — do nagłówka idzie wtedy myślnik jak wszędzie indziej,
  // a nie napis „undefined", który model wziąłby za treść.
  let s = '# KONTEKST SPRAWY · ' + (c.sygnatura || c.folder || '—') + '\n\n';
  s += '## IDENTYFIKACJA\n';
  s += '- Sygnatura: ' + (c.sygnatura||'—') + '\n';
  s += '- Sąd / Organ: ' + (c.sad||c.organ||'—') + (sd.wydzial?' · '+sd.wydzial:'') + '\n';
  s += '- Sędzia / referent: ' + (sd.sedzia||'—') + '\n';
  s += '- Rodzaj sprawy: ' + (c.rodzaj||'—') + ' · reżim: **' + (c.rezim||'—') + '**\n';
  s += '- Strona / uczestnik: ' + ((kd.typ==='firma'?kd.firma:((kd.imie||'')+' '+(kd.nazwisko||''))).trim() || c.klient || '—') + ' (rola: ' + (c.rola||'—') + ')\n';
  if(kd.pesel||kd.nip) s += '- ' + (kd.typ==='firma'?'NIP':'PESEL') + ': ' + (kd.pesel||kd.nip) + '\n';
  if(kd.adres) s += '- Adres do doręczeń: ' + [kd.adres,(kd.kod_pocztowy||'')+' '+(kd.miasto||'')].filter(x=>x.trim()).join(', ') + '\n';
  s += '- Strona przeciwna: ' + (c.strona_przeciw||'—') + ((sd.pelnomocnik_przeciw)?' (pełn. '+sd.pelnomocnik_przeciw+')':'') + '\n';
  s += '- WPS: ' + (sd.wps||'n/d') + '\n';
  s += '- Etap procesowy: ' + (c.etap||'—') + ' · status: ' + (sd.status_sprawy||'aktywna') + '\n';
  if(sd.data_wszczecia) s += '- Wszczęcie: ' + sd.data_wszczecia + '\n';

  if(docs.length){
    s += '\n## DOKUMENTY W AKTACH ('+docs.length+')\n';
    s += '_Lista dokumentów to METADANE. **Pełna treść każdego dokumentu jest dołączona NIŻEJ w sekcji `# ZAŁĄCZNIK · PEŁNA TREŚĆ AKT SPRAWY`** (jeśli operator pobrał brief w wariancie "Brief + treść akt"). Używaj identyfikatorów D-XX z poniższej listy w pinpointach. Numery stron PDF oznaczone w treści `--- str. N ---`._\n\n';
    docs.forEach(d=>{
      s += '- **'+d.id+'** ['+d.cat+'] '+d.nazwa+' ('+(d.data_modyfikacji||'—')+', '+(d.rozmiar_kb||0)+' KB)';
      if(d.kluczowy) s += ' ★';
      if(d.pismo_typ) s += ' · typ: '+d.pismo_typ;
      if(d.watek_id) s += ' · wątek: '+d.watek_id;
      s += '\n';
    });
    s += '\n_Jeśli brak sekcji `# ZAŁĄCZNIK` — operator pobrał tylko brief. Wtedy zaznacz w odpowiedzi co da się odtworzyć z metadanych vs co wymaga lektury dokumentu (`do weryfikacji w dokumencie`). NIE zmyślaj treści._\n';
  }
  if(sf.length){
    s += '\n## DOTYCHCZASOWY STAN FAKTYCZNY ('+sf.length+')\n';
    sf.forEach(x=>{ s += '- '+(x.data||'—')+' | '+(x.fakt||x.t||'')+(x.pinpoint?' ('+x.pinpoint+')':'')+'\n'; });
  }
  if(zar.length){
    s += '\n## DOTYCHCZASOWE ZARZUTY ('+zar.length+')\n';
    zar.forEach(z=>{ s += '- '+(z.nr||'?')+'. '+(z.podstawa||'')+' — '+(z.tresc||'')+'\n'; });
  }
  if(dow.length){
    s += '\n## DOWODY KLUCZOWE ('+dow.length+')\n';
    dow.forEach(d=>{ s += '- '+(d.id||'?')+' | '+(d.nazwa||'')+' — '+(d.rola||'')+'\n'; });
  }
  if(strat.length){
    s += '\n## DOTYCHCZASOWA STRATEGIA\n';
    strat.forEach(st=>{ s += '- '+(st.wariant||'?')+' (p='+(st.prawdopodobienstwo||'—')+'): '+(st.cel||'')+'\n'; });
  }
  if(ryz.length){
    s += '\n## DOTYCHCZASOWE RYZYKA\n';
    ryz.forEach(r=>{ s += '- ['+(r.poziom||'średnie')+'] '+(r.opis||'')+'\n'; });
  }
  if(ter.length){
    s += '\n## OBECNE TERMINY ('+ter.length+')\n';
    ter.forEach(t=>{ s += '- '+(t.data||'—')+' | '+(t.rodzaj||t.typ||'')+' | '+(t.opis||t.label||'')+'\n'; });
  }
  if(todo.filter(t=>!t.zakonczone).length){
    s += '\n## OTWARTE ZADANIA OPERATORA\n';
    todo.filter(t=>!t.zakonczone).forEach(t=>{ s += '- '+(t.deadline||'—')+' ['+(t.priorytet||'sredni')+'] '+(t.tresc||'')+'\n'; });
  }
  if(orz.length){
    s += '\n## ZGROMADZONE ORZECZNICTWO ('+orz.length+')\n';
    orz.forEach(o=>{ s += '- '+(o.sygnatura||'?')+' | '+(o.sad||'')+' | '+(o.teza||'').slice(0,200)+'\n'; });
  }
  if(dziennik.length){
    s += '\n## OSTATNIE CZYNNOŚCI W SPRAWIE (max 10)\n';
    dziennik.slice().sort((a,b)=>(b.data||'').localeCompare(a.data||'')).slice(0,10).forEach(d=>{
      s += '- '+(d.data||'—')+' | '+(d.typ||'')+' | '+(d.opis||'')+'\n';
    });
  }
  if(pisma.length){
    s += '\n## PISMA W SPRAWIE ('+pisma.length+')\n';
    pisma.forEach(p=>{ s += '- '+(p.id||'?')+' | '+(p.tytul||p.typ||'')+' | '+(p.status||'draft')+' | '+(p.data||'')+'\n'; });
  }
  if(sesje.length){
    s += '\n## OSTATNIE SESJE Z CLAUDE.AI (audit trail, max 5)\n';
    sesje.slice(-5).forEach(s2=>{ s += '- '+(s2.data||'').slice(0,16)+' | '+(s2.preset||s2.preset_lab||'')+' | '+(s2.status||'')+'\n'; });
  }
  return s;
}
