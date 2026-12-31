/*! hs-hledani.js – náhledové obrázky článků ve výsledcích vyhledávání hravestroje.cz
 * Ve skupině „Články“ doplní ke každému výsledku obrázek článku (og:image).
 * Obrázek se načte, až když se výsledek objeví na obrazovce. Když se cokoli
 * nepovede, odkaz zůstane funkční jako dřív. Bez knihoven.
 */
(function () {
  'use strict';
  if (location.pathname.indexOf('/vyhledavani') !== 0) return;

  var CSS =
    '#search-group-articles ul{display:grid!important;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px;list-style:none!important;padding:0!important;margin:0 0 12px!important;columns:auto!important}' +
    '#search-group-articles li{list-style:none!important;margin:0!important;padding:0!important;width:auto!important;float:none!important}' +
    '#search-group-articles li:before{display:none!important}' +
    '#search-group-articles li a{display:block;text-decoration:none;line-height:1.4;font-weight:600}' +
    '#search-group-articles .hsn{display:block;width:100%;aspect-ratio:1200/630;border-radius:10px;overflow:hidden;background:#eaf4ed;margin-bottom:8px}' +
    '#search-group-articles .hsn img{width:100%;height:100%;object-fit:cover;display:block}' +
    '@media(max-width:767px){#search-group-articles ul{grid-template-columns:minmax(0,1fr);gap:12px}' +
    '#search-group-articles li a{display:flex;align-items:center;gap:12px}' +
    '#search-group-articles .hsn{flex:0 0 120px;width:120px;margin:0}}';

  function obrazek(url) {
    var klic = 'hsn:' + url;
    try { var c = sessionStorage.getItem(klic); if (c) return Promise.resolve(c); } catch (e) {}
    return fetch(url, { credentials: 'same-origin' }).then(function (r) {
      if (!r.ok) return '';
      var ct = r.body.getReader(), d = new TextDecoder(), s = '';
      function dal() {
        return ct.read().then(function (x) {
          if (x.value) s += d.decode(x.value, { stream: true });
          var m = s.match(/property="og:image"\s+content="([^"]+)"/);
          if (!m && !x.done && s.length < 120000) return dal();
          try { ct.cancel(); } catch (e) {}
          var v = m ? m[1].replace(/&amp;/g, '&') : '';
          if (v) try { sessionStorage.setItem(klic, v); } catch (e) {}
          return v;
        });
      }
      return dal();
    });
  }

  function start() {
    var box = document.querySelector('#search-group-articles .search-results-group-list');
    if (!box || box.getAttribute('data-hsn') || !window.IntersectionObserver || !window.fetch) return;
    box.setAttribute('data-hsn', '1');
    var st = document.createElement('style');
    st.textContent = CSS;
    document.head.appendChild(st);
    var io = new IntersectionObserver(function (zaznamy) {
      zaznamy.forEach(function (z) {
        if (!z.isIntersecting) return;
        io.unobserve(z.target);
        obrazek(z.target.getAttribute('href')).then(function (v) {
          if (!v) return;
          var i = new Image();
          i.alt = '';
          i.decoding = 'async';
          i.onerror = function () { i.remove(); };
          i.src = v;
          z.target.querySelector('.hsn').appendChild(i);
        }).catch(function () {});
      });
    }, { rootMargin: '150px' });
    box.querySelectorAll('li a').forEach(function (a) {
      var f = document.createElement('span');
      f.className = 'hsn';
      a.insertBefore(f, a.firstChild);
      io.observe(a);
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
