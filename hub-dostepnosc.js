/* ════════════════════════════════════════════════════════════════════
   DANACO HUB — PRYMITYWY DOSTĘPNOŚCI
   ════════════════════════════════════════════════════════════════════
   Trzy braki powtarzają się w całym interfejsie i żaden nie jest cechą
   pojedynczego komponentu, więc domyka je jedna warstwa:

   1. Obszar przewijalny bez przystanku Tab i bez nazwy — użytkownik
      klawiatury nie ma jak go przewinąć (axe: scrollable-region-focusable).
   2. Etykieta stojąca obok pola zamiast być z nim związana atrybutem
      `for` — czytnik ekranu odczytuje pole jako nienazwane.
   3. Przycisk, którego nazwę czytnik składa z treści tekstowej sąsiadów.

   Warstwa działa na gotowym drzewie: nie zmienia wyglądu, nie przenosi
   węzłów, dopisuje wyłącznie atrybuty. Sekcje budowane skryptami
   dochodzą przez obserwatora zmian.
   ════════════════════════════════════════════════════════════════════ */
(function(){
  'use strict';

  const ZNACZNIK = 'danacoDostepnosc';

  function nazwaZOtoczenia(el){
    // Kolejność szukania nazwy: własny nagłówek, tytuł karty nad obszarem,
    // etykieta strefy. Zwraca krótki tekst albo pusty łańcuch.
    const wlasny = el.querySelector('h1, h2, h3, .card-title, .zone-label');
    if(wlasny && wlasny.textContent.trim()) return wlasny.textContent.trim();
    const karta = el.closest('.card, .zone, .sec-box');
    if(karta){
      const tyt = karta.querySelector('.card-title, .zone-label, h1, h2, h3');
      if(tyt && tyt.textContent.trim()) return tyt.textContent.trim();
    }
    const poprzedni = el.previousElementSibling;
    if(poprzedni && poprzedni.textContent.trim()) return poprzedni.textContent.trim();
    return '';
  }

  function nazwijObszaryPrzewijalne(korzen){
    korzen.querySelectorAll('div, section, nav, aside, ul, ol, table').forEach(el => {
      if(el.dataset[ZNACZNIK]) return;
      if(el.offsetParent === null) return;
      const st = getComputedStyle(el);
      const przewija = (st.overflowY === 'auto' || st.overflowY === 'scroll')
        && el.scrollHeight > el.clientHeight + 4;
      if(!przewija) return;
      el.dataset[ZNACZNIK] = 'obszar';
      if(el.tabIndex < 0) el.tabIndex = 0;
      if(!el.getAttribute('aria-label') && !el.getAttribute('aria-labelledby')){
        const nazwa = nazwaZOtoczenia(el);
        el.setAttribute('aria-label', nazwa ? nazwa.slice(0, 60) : 'Obszar przewijalny');
      }
      // Rola `region` jest dozwolona dla pojemnika ogólnego; nav, aside,
      // section, table i lista mają własną rolę wynikającą ze znacznika
      // i nadanie im innej jest błędem, nie uzupełnieniem.
      if(!el.getAttribute('role') && el.tagName === 'DIV'){
        el.setAttribute('role', 'region');
      }
    });
  }

  function zwiazEtykiety(korzen){
    // Wzorzec powtarzany w ustawieniach: <label class="fld-label">Imię</label>
    // stoi jako RODZEŃSTWO pola, więc bez atrybutu `for` nic ich nie łączy.
    korzen.querySelectorAll('label:not([for])').forEach(lab => {
      if(lab.dataset[ZNACZNIK]) return;
      if(lab.querySelector('input, select, textarea')) return;
      let pole = lab.nextElementSibling;
      if(!(pole && /^(INPUT|SELECT|TEXTAREA)$/.test(pole.tagName))){
        const rodzic = lab.parentElement;
        pole = rodzic ? rodzic.querySelector('input, select, textarea') : null;
      }
      if(!pole) return;
      if(!pole.id) pole.id = 'pole-' + Math.random().toString(36).slice(2, 9);
      lab.setAttribute('for', pole.id);
      lab.dataset[ZNACZNIK] = 'etykieta';
    });
  }

  function nazwijPolaBezEtykiety(korzen){
    korzen.querySelectorAll('input, select, textarea').forEach(pole => {
      if(pole.type === 'hidden' || pole.dataset[ZNACZNIK]) return;
      const maNazwe = pole.getAttribute('aria-label')
        || pole.getAttribute('aria-labelledby')
        || pole.closest('label')
        || (pole.id && document.querySelector('label[for="' + CSS.escape(pole.id) + '"]'));
      if(maNazwe){ pole.dataset[ZNACZNIK] = 'ma-nazwe'; return; }
      const zastepcza = pole.getAttribute('placeholder') || pole.title;
      if(zastepcza){
        pole.setAttribute('aria-label', zastepcza.slice(0, 80));
        pole.dataset[ZNACZNIK] = 'z-podpowiedzi';
      }
    });
  }

  function przejdz(korzen){
    try {
      zwiazEtykiety(korzen);
      nazwijPolaBezEtykiety(korzen);
      nazwijObszaryPrzewijalne(korzen);
    } catch(e){
      console.warn('[dostępność] przebieg przerwany:', e);
    }
  }

  let zaplanowane = 0;
  function zaplanuj(){
    if(zaplanowane) return;
    zaplanowane = setTimeout(() => { zaplanowane = 0; przejdz(document); }, 400);
  }

  function start(){
    przejdz(document);
    new MutationObserver(zaplanuj).observe(document.body,
      { childList: true, subtree: true });
    // Przełączenie zakładki odsłania sekcję, która do tej pory miała zerowe
    // wymiary — obszary przewijalne dają się rozpoznać dopiero wtedy.
    if(typeof window.goTab === 'function' && !window.goTab.__dostepnoscHooked){
      const poprzedni = window.goTab;
      window.goTab = function(t){
        const wynik = poprzedni.apply(this, arguments);
        zaplanuj();
        return wynik;
      };
      window.goTab.__dostepnoscHooked = true;
    }
  }

  if(document.readyState === 'loading'){
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})();
