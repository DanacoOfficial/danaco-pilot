/* e-Administrator Danaco Group — pozycja menu w Danaco Hub.
   Jedyna ingerencja w Hub: ten skrypt (doklejony <script> w
   DanacoHub.redesign.html) dodaje w sekcji „Narzędzia" bocznego menu
   pozycję otwierającą /eadmin w ODDZIELNYM oknie przeglądarki. */
(function () {
  'use strict';
  function wstaw() {
    if (document.getElementById('sb-link-eadmin')) return true;
    var cel = document.querySelector('.sb-sec[data-sec="narzedzia"] .sb-sec-body')
           || document.querySelector('.sb-nav');
    if (!cel) return false;
    var przycisk = document.createElement('button');
    przycisk.type = 'button';
    przycisk.className = 'sb-link';
    przycisk.id = 'sb-link-eadmin';
    przycisk.title = 'e-Administrator · Danaco Group — otwiera się w osobnym oknie';
    przycisk.innerHTML = '<span class="ic"><svg viewBox="0 0 24 24">'
      + '<rect x="2" y="3" width="20" height="14" rx="2"/>'
      + '<line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/>'
      + '<polyline points="6 8 9 11 6 14"/><line x1="11" y1="14" x2="15" y2="14"/></svg></span>'
      + '<span>e-Administrator</span>'
      + '<span class="cnt" title="osobne okno">↗</span>';
    przycisk.addEventListener('click', function () {
      window.open('/eadmin', '_blank');
    });
    cel.appendChild(przycisk);
    return true;
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () {
      if (!wstaw()) setTimeout(wstaw, 1500);
    });
  } else if (!wstaw()) {
    setTimeout(wstaw, 1500);
  }
})();
