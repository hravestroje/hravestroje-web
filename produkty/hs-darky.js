/*! hs-darky.js – aktuální produkty z e-shopu v článcích hravestroje.cz
 * Najde <div class="hs-darky" data-tema="vlaky">…</div>, načte produkty.json
 * a místo původního obsahu vykreslí karty produktů. Když se cokoli nepovede,
 * původní (statický) obsah divu zůstane beze změny. Bez knihoven.
 */
(function () {
  'use strict';

  // ---- NASTAVENÍ ---------------------------------------------------------
  var NASTAVENI = {
    data: '',              // adresa produkty.json; prázdné = stejná složka jako tento skript
    pocet: 6,              // kolik karet vykreslit (lze změnit atributem data-pocet)
    minimum: 4,            // když se najde méně produktů, nechá se původní obsah
    tlacitko: 'Prohlédnout',
    stitek: 'Ukázka obsahu uvnitř', // štítek u produktů s ručním náhledem (nahledy.json)
    maxObrazku: 5,         // kolik obrázků jde na mobilu prolistovat
    doplnit: true,         // málo produktů k tématu → doplnit jinými (vypnete data-doplnit="ne")
    casovyLimit: 8000      // ms; pak to vzdáme a necháme původní obsah
  };
  // ------------------------------------------------------------------------

  var skript = document.currentScript;
  var parametry = location.search;

  if (window.__hsDarkyNacteno) return; // skript vložený v článku i v zápatí → stačí jednou
  window.__hsDarkyNacteno = true;
  if (/[?&]hs-darky=vypnout/.test(parametry)) return; // pro porovnání se statickým obsahem
  if (!window.JSON || !document.querySelectorAll || ![].forEach) return;

  // Doplňkové styly webu (11. 12. 2026): rozbalovací „Obsah článku“ musí na první pohled vypadat
  // jako tlačítko, ať čtenáře napadne na něj kliknout. (HTML kódy Shoptetu jsou u limitu znaků.)
  (function stylObsahu() {
    if (document.getElementById('hs-obsah-styl')) return;
    var st = document.createElement('style');
    st.id = 'hs-obsah-styl';
    st.textContent =
      'details.hs-obsah>summary{list-style:none;display:flex;align-items:center;justify-content:space-between;gap:10px;min-height:44px}' +
      'details.hs-obsah>summary::-webkit-details-marker{display:none}' +
      'details.hs-obsah>summary::after{content:"Zobrazit \\25BE";flex:0 0 auto;padding:5px 14px;font-size:.9em;font-weight:700;color:#fff;background:#1f6f3d;border-radius:999px;white-space:nowrap}' +
      'details.hs-obsah[open]>summary::after{content:"Skrýt \\25B4";color:#1f6f3d;background:#e6f1ea}';
    (document.head || document.documentElement).appendChild(st);
  })();

  function adresaDat() {
    if (typeof window.HS_DARKY_DATA === 'string') return window.HS_DARKY_DATA;
    if (NASTAVENI.data) return NASTAVENI.data;
    var src = skript && skript.src;
    return src ? src.replace(/[^\/?#]*([?#].*)?$/, '') + 'produkty.json' : '';
  }

  function nactiData(hotovo) {
    if (window.HS_DARKY_DATA && typeof window.HS_DARKY_DATA === 'object') {
      return hotovo(window.HS_DARKY_DATA);
    }
    var url = adresaDat();
    if (!url) return;
    var xhr = new XMLHttpRequest();
    xhr.open('GET', url, true);
    xhr.timeout = NASTAVENI.casovyLimit;
    xhr.onload = function () {
      if (xhr.status !== 200) return;
      var data;
      try { data = JSON.parse(xhr.responseText); } catch (e) { return; }
      if (data && data.produkty && data.produkty.length) hotovo(data);
    };
    xhr.send();
  }

  // Náhodné pořadí, které je pro stejný den a stejnou stránku pořád stejné.
  function nahoda(text) {
    var h = 2166136261;
    for (var i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
    return function () {
      h = (h + 0x6D2B79F5) | 0;
      var t = Math.imul(h ^ (h >>> 15), 1 | h);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function zamichej(pole, rnd) {
    for (var i = pole.length - 1; i > 0; i--) {
      var j = Math.floor(rnd() * (i + 1)), x = pole[i];
      pole[i] = pole[j]; pole[j] = x;
    }
    return pole;
  }

  function ma(p, temata) {
    for (var i = 0; i < temata.length; i++) if ((p.temata || []).indexOf(temata[i]) > -1) return true;
    return false;
  }

  function aktualniMesic() {
    var m = /[?&]hs-mesic=(\d{1,2})/.exec(parametry); // test: ?hs-mesic=11
    return m ? +m[1] : new Date().getMonth() + 1;
  }

  // Vybere produkty pro jeden box podle tématu a sezóny.
  function vyber(data, temata, pocet, doplnit, rnd) {
    var mesic = aktualniMesic(), vSezone = [], mimoSezonu = [];
    (data.sezony || []).forEach(function (s) {
      ((s.mesice || []).indexOf(mesic) > -1 ? vSezone : mimoSezonu).push(s.tema);
    });
    // mimo sezónu se sezónní produkty neukazují (pokud o ně box výslovně nežádá)
    var zakazane = mimoSezonu.filter(function (t) { return temata.indexOf(t) < 0; });

    var kandidati = data.produkty.filter(function (p) {
      return p.skladem && p.nazev && /^https?:\/\//.test(p.url) && !ma(p, zakazane);
    });

    var skupiny = temata.length
      ? [
          function (p) { return ma(p, temata) && ma(p, vSezone); }, // téma + sezóna
          function (p) { return ma(p, temata); },                  // téma
          function (p) { return doplnit && ma(p, vSezone); },      // doplnění: sezóna
          function () { return doplnit; }                           // doplnění: cokoli
        ]
      : [
          function (p) { return ma(p, vSezone); },                 // sezóna
          function () { return true; }                              // celoroční
        ];

    var vybrane = [], pouzite = {};
    skupiny.forEach(function (patri) {
      var skupina = zamichej(kandidati.filter(function (p) {
        return !pouzite[p.url] && patri(p);
      }), rnd);
      skupina.forEach(function (p) {
        if (vybrane.length < pocet) { vybrane.push(p); pouzite[p.url] = 1; }
      });
    });
    return vybrane;
  }

  function cena(castka, mena) {
    try {
      return new Intl.NumberFormat('cs-CZ', {
        style: 'currency', currency: mena || 'CZK',
        minimumFractionDigits: castka % 1 ? 2 : 0, maximumFractionDigits: 2
      }).format(castka);
    } catch (e) { return castka + ' Kč'; }
  }

  function prvek(znacka, trida, text) {
    var el = document.createElement(znacka);
    if (trida) el.className = trida;
    if (text != null) el.textContent = text;
    return el;
  }

  function odkaz(url, trida, text) {
    var a = prvek('a', trida, text);
    a.href = url;
    return a;
  }

  function obrazkyProduktu(p) {
    var seznam = (p.obrazky && p.obrazky.length ? p.obrazky : [p.obrazek]).filter(function (o) {
      return typeof o === 'string' && /^https?:\/\//.test(o);
    });
    return seznam.filter(function (o, i) { return seznam.indexOf(o) === i; });
  }

  // PC s myší: 2. obrázek po najetí; dotyk: listování (tečky a šipky)
  var mys = !!(window.matchMedia && matchMedia('(hover:hover) and (pointer:fine)').matches);

  function obrazek(src, alt, prvni) {
    var img = prvek('img');
    img.alt = alt;
    img.width = 800;  // rozměry 4:3 předem → stránka při načítání neposkakuje
    img.height = 600;
    img.loading = 'lazy';
    img.decoding = 'async';
    img.draggable = false;
    img.onerror = function () { img.style.visibility = 'hidden'; };
    img.src = src;
    if (!prvni) img.setAttribute('aria-hidden', 'true');
    return img;
  }

  function listovani(foto, pas, pocet) {
    var tecky = prvek('div', 'hs-darky-tecky'), aktivni = 0;
    for (var i = 0; i < pocet; i++) tecky.appendChild(prvek('span', i ? '' : 'hs-aktivni'));
    tecky.setAttribute('aria-hidden', 'true');

    function nastav(i) {
      if (i === aktivni || i < 0 || i >= pocet) return;
      tecky.children[aktivni].className = '';
      tecky.children[i].className = 'hs-aktivni';
      aktivni = i;
    }
    var cil = null, hodiny;
    function jdiNa(i) {
      i = (i + pocet) % pocet;
      cil = i; // během plynulého posunu ignorujeme mezipolohy (rychlé klikání na šipky)
      clearTimeout(hodiny);
      hodiny = setTimeout(function () { cil = null; }, 700);
      nastav(i);
      if (pas.scrollTo) pas.scrollTo({ left: i * pas.clientWidth, behavior: 'smooth' });
      else pas.scrollLeft = i * pas.clientWidth;
    }
    function sipka(trida, popis, smer) {
      var b = prvek('button', 'hs-darky-sipka ' + trida, smer < 0 ? '‹' : '›');
      b.type = 'button';
      b.setAttribute('aria-label', popis);
      b.onclick = function (e) { e.preventDefault(); e.stopPropagation(); jdiNa(aktivni + smer); };
      return b;
    }
    pas.addEventListener('scroll', function () {
      var i = Math.round(pas.scrollLeft / (pas.clientWidth || 1));
      if (cil !== null) { if (i === cil) cil = null; return; }
      nastav(i);
    }, { passive: true });

    foto.appendChild(sipka('hs-darky-sipka--zpet', 'Předchozí obrázek', -1));
    foto.appendChild(sipka('hs-darky-sipka--dal', 'Další obrázek', 1));
    foto.appendChild(tecky);
  }

  function karta(p, mena) {
    var k = prvek('div', 'hs-darky-karta');
    var obrazky = obrazkyProduktu(p).slice(0, mys ? 2 : NASTAVENI.maxObrazku);

    var foto = prvek('div', 'hs-darky-foto');
    var obr = odkaz(p.url, 'hs-darky-obr');
    obr.setAttribute('aria-label', p.nazev);
    var pas = prvek('div', 'hs-darky-pas');
    obrazky.forEach(function (src, i) { pas.appendChild(obrazek(src, i ? '' : p.nazev, !i)); });
    obr.appendChild(pas);
    foto.appendChild(obr);

    if (obrazky.length > 1) {
      k.className += ' hs-darky-karta--vice';
      if (!mys) listovani(foto, pas, obrazky.length);
    }
    if (p.nahled && obrazky.length > 1) foto.appendChild(prvek('span', 'hs-darky-stitek', NASTAVENI.stitek));
    k.appendChild(foto);

    var telo = prvek('div', 'hs-darky-telo');
    telo.appendChild(odkaz(p.url, 'hs-darky-nazev', p.nazev));

    var c = prvek('div', 'hs-darky-cena');
    if (p.puvodni_cena > p.cena) {
      c.appendChild(prvek('del', '', cena(p.puvodni_cena, mena)));
      c.appendChild(document.createTextNode(' '));
    }
    c.appendChild(prvek('strong', '', cena(p.cena, mena)));
    telo.appendChild(c);

    telo.appendChild(odkaz(p.url, 'hs-darky-tlacitko', NASTAVENI.tlacitko));
    k.appendChild(telo);
    return k;
  }

  // Kolik sloupců: nejvýš 3, poslední řada vždy plná (4 = 2×2, 6 = 3×2, 8 = 2×4).
  function sloupce(pocet) {
    if (pocet <= 3) return pocet;
    return pocet % 3 === 0 ? 3 : 2;
  }

  var ZELENA = '#1f6f3d';
  var CSS =
    '.hs-darky-mrizka{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:20px;margin:20px 0}' +
    '.hs-darky-mrizka--1{grid-template-columns:minmax(0,420px)}' +
    '.hs-darky-mrizka--2{grid-template-columns:repeat(2,minmax(0,1fr))}' +
    '@media(max-width:639px){.hs-darky-mrizka,.hs-darky-mrizka--1,.hs-darky-mrizka--2{grid-template-columns:minmax(0,1fr);gap:16px}}' +
    '.hs-darky-karta{display:flex;flex-direction:column;background:#fff;border:1px solid #e6e6e6;border-radius:12px;overflow:hidden;' +
      'box-shadow:0 1px 3px rgba(0,0,0,.06);transition:box-shadow .2s,transform .2s;text-align:left}' +
    '.hs-darky-foto{position:relative;aspect-ratio:4/3;background:#f3f1ed;overflow:hidden}' +
    '.hs-darky-obr,.hs-darky-pas{display:block;width:100%;height:100%}' +
    '.hs-darky-pas img{display:block;width:100%;height:100%;object-fit:cover;margin:0;max-width:none;border:0;border-radius:0}' +
    // PC s myší: obrázky přes sebe, po najetí plynule 2. obrázek
    '@media(hover:hover) and (pointer:fine){' +
      '.hs-darky-karta:hover{box-shadow:0 6px 18px rgba(0,0,0,.12);transform:translateY(-2px)}' +
      '.hs-darky-pas{position:relative}' +
      '.hs-darky-pas img{position:absolute;inset:0;transition:opacity .45s ease,transform .6s ease}' +
      '.hs-darky-pas img+img{opacity:0}' +
      '.hs-darky-karta--vice:hover .hs-darky-pas img+img{opacity:1}' +
      '.hs-darky-karta:hover .hs-darky-pas img{transform:scale(1.03)}' +
      '.hs-darky-sipka,.hs-darky-tecky{display:none}' +
    '}' +
    // dotyk: vodorovné listování prstem (scroll-snap), tečky a šipky
    '@media not all and (hover:hover) and (pointer:fine){' +
      '.hs-darky-pas{display:flex;overflow-x:auto;scroll-snap-type:x mandatory;scrollbar-width:none;-webkit-overflow-scrolling:touch}' +
      '.hs-darky-pas::-webkit-scrollbar{display:none}' +
      '.hs-darky-pas img{flex:0 0 100%;scroll-snap-align:start}' +
    '}' +
    '.hs-darky-sipka{position:absolute;top:50%;margin-top:-17px;width:34px;height:34px;padding:0;border:0;border-radius:50%;' +
      'background:rgba(255,255,255,.9);color:#222;font:700 24px/32px sans-serif;text-align:center;cursor:pointer;box-shadow:0 1px 4px rgba(0,0,0,.25)}' +
    '.hs-darky-sipka--zpet{left:8px}.hs-darky-sipka--dal{right:8px}' +
    '.hs-darky-tecky{position:absolute;left:0;right:0;bottom:8px;display:flex;justify-content:center;gap:6px;pointer-events:none}' +
    '.hs-darky-tecky span{width:8px;height:8px;border-radius:50%;background:rgba(255,255,255,.65);box-shadow:0 0 2px rgba(0,0,0,.5);transition:background .2s,transform .2s}' +
    '.hs-darky-tecky .hs-aktivni{background:#fff;transform:scale(1.3)}' +
    '.hs-darky-stitek{position:absolute;top:10px;left:10px;padding:4px 10px;border-radius:999px;background:' + ZELENA + ';color:#fff;' +
      'font-size:13px;font-weight:700;line-height:1.3;pointer-events:none;box-shadow:0 1px 4px rgba(0,0,0,.2)}' +
    '.hs-darky-telo{display:flex;flex-direction:column;flex:1;padding:14px 16px 16px}' +
    '.hs-darky-nazev{flex:1;font-size:1.05em;font-weight:700;line-height:1.3;color:inherit;text-decoration:none;margin-bottom:8px}' +
    '.hs-darky-nazev:hover{text-decoration:underline}' +
    '.hs-darky-cena{margin-bottom:12px}.hs-darky-cena strong{font-size:1.3em}.hs-darky-cena del{opacity:.6;font-size:.9em;margin-right:4px}' +
    '.hs-darky a.hs-darky-tlacitko{display:block;width:100%;box-sizing:border-box;padding:12px 16px;border-radius:8px;background:' + ZELENA + ';' +
      'color:#fff;font-weight:700;font-size:1.05em;text-align:center;text-decoration:none;transition:background .2s}' +
    '.hs-darky a.hs-darky-tlacitko:hover,.hs-darky a.hs-darky-tlacitko:focus{background:#175a2f;color:#fff}' +
    '@media (prefers-reduced-motion:reduce){.hs-darky-karta,.hs-darky-pas img{transition:none!important;transform:none!important}}';

  function pridejCss() {
    if (document.getElementById('hs-darky-css')) return;
    var s = prvek('style', '', CSS);
    s.id = 'hs-darky-css';
    (document.head || document.documentElement).appendChild(s);
  }

  // data-tema="vlaky", "vlaky auta", "vlaky|vanoce" nebo třída hs-darky--vlaky
  function temataBoxu(box) {
    var t = (box.getAttribute('data-tema') || '').toLowerCase();
    var m = (' ' + box.className + ' ').match(/ hs-darky--[a-z0-9_-]+(?= )/g) || [];
    m.forEach(function (x) { t += ' ' + x.slice(11); });
    return t.split(/[\s,|;]+/).filter(Boolean);
  }

  function vykresli(box, data, index) {
    if (box.getAttribute('data-hs-hotovo')) return;
    var pocet = parseInt(box.getAttribute('data-pocet'), 10) || NASTAVENI.pocet;
    var doplnit = NASTAVENI.doplnit && box.getAttribute('data-doplnit') !== 'ne';
    var temata = temataBoxu(box);
    var den = new Date().toISOString().slice(0, 10);
    var rnd = nahoda(den + location.pathname + index + temata.join());

    var produkty = vyber(data, temata, pocet, doplnit, rnd);
    if (produkty.length < Math.min(NASTAVENI.minimum, pocet)) return; // necháme statický obsah

    // poslední řada bez díry: 5 → 4 (2×2), 7 → 6 (3×2)
    if (produkty.length > 3 && produkty.length % 2 && produkty.length % 3) produkty = produkty.slice(0, -1);

    var mrizka = prvek('div', 'hs-darky-mrizka hs-darky-mrizka--' + sloupce(produkty.length));
    produkty.forEach(function (p) { mrizka.appendChild(karta(p, data.mena)); });

    pridejCss();
    box.innerHTML = '';
    box.appendChild(mrizka);
    box.setAttribute('data-hs-hotovo', '1');
  }

  // ---- AUTOMATICKY NA CELÉM WEBU (9. 12. 2026) ------------------------------
  // Skript v HTML kódech (zápatí) s data-auto="1": v článcích Kalendáře, Kam s dětmi
  // a Pro rodiče najde pod nadpisem „Tipy na dárky…“ statickou mřížku produktů
  // (.hs-pdf-karty nebo .hs-grid s odkazy do e-shopu) a obalí ji <div class="hs-darky">.
  // Statická mřížka zůstává uvnitř jako záloha. Vypnutí: data-auto="0" v zápatí,
  // v jednom článku třída hs-darky-ne na mřížce, pro test ?hs-darky=vypnout.
  var RUBRIKY = /^\/(kalendar-dopravnich-akci[^\/]*|kam-s-detmi[^\/]*|pro-rodice[^\/]*)\/[^\/]+\/?$/;
  var NE_PRODUKT = /^\/(kalendar|kam-s-detmi|pro-rodice|nez-vyrazite|ke-stazeni|akce-pro-deti|hracky|tipy-na-darky|kontakt|admin|kosik|pruvodce)/;

  function autoZapnuto() {
    var s = document.querySelectorAll('script[src*="hs-darky.js"]');
    for (var i = 0; i < s.length; i++) if (s[i].getAttribute('data-auto') === '1') return true;
    return false;
  }

  function odkazyDoEshopu(el) {
    var n = 0, a = el.querySelectorAll('a[href]');
    for (var i = 0; i < a.length; i++) {
      var u = a[i].pathname || '';
      if ((!a[i].host || a[i].host === location.host) && /^\/[^\/]+\/$/.test(u) && !NE_PRODUKT.test(u)) n++;
    }
    return n;
  }

  function temaClanku() {
    var h1 = document.querySelector('.news-item-detail h1, h1');
    var t = ((h1 ? h1.textContent : '') + ' ' + decodeURIComponent(location.pathname.replace(/\/$/, '').split('/').pop())).toLowerCase(); // jen název článku, ne rubrika
    var tem = [];
    if (/vlak|vláč|vlač|lokomotiv|železni|zeleznic|zubačk|zubac|drezín|drezin|motorák|motorak|úzkokolej|uzkokolej|nádraží|nadrazi|kolejiš|kolejis|tramvaj|metro|parní|parni|mašink|masink/.test(t)) tem.push('vlaky');
    if (/traktor|zeměděl|zemedel|kombajn|farm/.test(t)) tem.push('traktory');
    if (/\baut[aoy]?\b|autíč|auticek|veterán|veteran|hasič|hasic|autobus|bagr|kamion|tatra|nákladn|nakladn|dopravní hřiště|dopravni-hriste|trolejbus/.test(t)) tem.push('auta');
    if (/vánoč|vanoc|advent|mikuláš|mikulas|čert|cert-|betlém|betlem|silvestr/.test(t)) tem.push('vanoce');
    return tem.join(' ');
  }

  function obalMrizky() {
    if (!autoZapnuto() || !RUBRIKY.test(location.pathname)) return;
    var text = document.querySelector('.news-item-detail .text') || document.querySelector('.news-item-detail');
    if (!text) return;
    var tema = temaClanku();
    [].forEach.call(text.querySelectorAll('h2'), function (h) {
      if (!(h.querySelector('img[src*="darek"]') || /dárk/i.test(h.textContent))) return;
      for (var e = h.nextElementSibling; e && e.tagName !== 'H2'; e = e.nextElementSibling) {
        var g = e.matches && e.matches('.hs-pdf-karty, .hs-grid') ? e : (e.querySelector && e.querySelector('.hs-pdf-karty, .hs-grid'));
        if (!g) continue;
        if (g.closest('.hs-darky') || g.closest('.hs-darky-ne') || /hs-darky-ne/.test(g.className)) return;
        var karet = odkazyDoEshopu(g);
        if (karet < 2) continue;
        var pocet = g.children.length || 6;
        pocet = Math.max(4, Math.min(8, pocet));
        if (pocet % 2) pocet++;
        var box = document.createElement('div');
        box.className = 'hs-darky';
        if (tema) box.setAttribute('data-tema', tema);
        box.setAttribute('data-pocet', String(pocet));
        box.setAttribute('data-auto', '1');
        g.parentNode.insertBefore(box, g);
        box.appendChild(g);
        return;
      }
    });
  }

  // Tipy na výlet (reklama) – blok hs-nabidky.js se sám vloží do článků v rubrikách výletů a akcí
  // (Renča 11. 12. 2026: „určitě dát“). Kraj z boxu Akce v okolí, jinak z textu „v kostce“.
  // Místo: před Ubytování, jinak před Časté otázky, jinak před Tipy na dárky / Sledujte nás.
  // Když pro kraj a typ nic není, hs-nabidky.js blok skryje – v článku nezůstane prázdné místo.
  var KRAJE_TIPY = ['Hlavní město Praha', 'Středočeský kraj', 'Jihočeský kraj', 'Plzeňský kraj', 'Karlovarský kraj',
    'Ústecký kraj', 'Liberecký kraj', 'Královéhradecký kraj', 'Pardubický kraj', 'Kraj Vysočina', 'Jihomoravský kraj',
    'Olomoucký kraj', 'Zlínský kraj', 'Moravskoslezský kraj'];
  function tipyNaVylet() {
    var b = document.body;
    if (!b || !/\btype-post\b/.test(b.className)) return;
    if (!/\bin-(kalendar-dopravnich-akci|kam-s-detmi-za-vlaky-traktory-a-dalsimi-stroji)\b/.test(b.className)) return;
    if (document.querySelector('div.hs-nabidky')) return;
    var h2 = [].slice.call(document.querySelectorAll('main h2'));
    if (h2.length < 2) return;
    function najdi(re) { for (var i = 1; i < h2.length; i++) if (re.test(h2[i].textContent)) return h2[i]; return null; }
    var pred = najdi(/Ubytov/i) || najdi(/Časté otázky|Často se ptáte/i) || najdi(/Tipy na dárky|Sledujte nás/i);
    var kraj = '';
    var okoli = document.querySelector('.hs-akce-v-okoli[data-kraj]');
    if (okoli) kraj = okoli.getAttribute('data-kraj');
    if (!kraj) {
      var t = '', el = h2[0].nextElementSibling, n = 0;
      while (el && el.tagName !== 'H2' && n++ < 6) { t += ' ' + el.textContent; el = el.nextElementSibling; }
      var nalezene = KRAJE_TIPY.filter(function (k) { return t.indexOf(k) >= 0 || (k === 'Hlavní město Praha' && /\bPraha\b/.test(t) && t.indexOf(' kraj') < 0); });
      if (nalezene.length === 1) kraj = nalezene[0]; // víc krajů = přehledový článek → jen celostátní nabídky
    }
    var titulek = (document.querySelector('h1') || {}).textContent || '';
    var typ = /traktor|zemědělsk|orba|dožínk/i.test(titulek) ? 'traktory'
      : /letad|letec|letišt|balón|vrtulník/i.test(titulek) ? 'letadla'
      : /\blod|parník|plavb|přívoz/i.test(titulek) ? 'lode'
      : /\baut|veterán|autobus|tramvaj|trolejbus|kamion|truck|bagr|hasič/i.test(titulek) ? 'auta' : 'vlaky';
    var box = document.createElement('div');
    box.className = 'hs-nabidky';
    if (kraj) box.setAttribute('data-kraj', kraj);
    box.setAttribute('data-typ', typ);
    box.setAttribute('data-pocet', '4');
    if (pred) pred.parentNode.insertBefore(box, pred);
    else h2[h2.length - 1].parentNode.appendChild(box);
    var sc = document.createElement('script');
    sc.src = 'https://hravestroje.github.io/hravestroje-web/nabidky/hs-nabidky.js';
    sc.defer = true;
    document.body.appendChild(sc);
  }

  function start() {
    try { tipyNaVylet(); } catch (e) { /* bez tipů */ }
    try { obalMrizky(); } catch (e) { /* bez obalení zůstane statická mřížka */ }
    var boxy = document.querySelectorAll('div.hs-darky');
    if (!boxy.length) return;
    nactiData(function (data) {
      [].forEach.call(boxy, function (box, i) {
        try { vykresli(box, data, i); } catch (e) { /* box zůstane statický */ }
      });
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();

/*! hs-hledani.js – náhledové obrázky článků ve výsledcích vyhledávání hravestroje.cz
 * Ve skupině „Články“ doplní ke každému výsledku obrázek článku (og:image).
 * Obrázek se načte, až když se výsledek objeví na obrazovce. Když se cokoli
 * nepovede, odkaz zůstane funkční jako dřív. Bez knihoven. Je tady, protože tenhle
 * soubor se načítá na celém webu a HTML kódy šablony v Shoptetu jsou na stropu.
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
    '.search-results-group .hsn-vse{display:inline-flex;align-items:center;justify-content:center;gap:10px;min-height:50px;box-sizing:border-box;margin:8px 0 28px!important;padding:12px 28px!important;border:0!important;border-radius:12px;background:#1f6f3d!important;color:#fff!important;font-size:17px;font-weight:700;line-height:1.3;text-decoration:none!important;cursor:pointer}' +
    '.search-results-group .hsn-vse:hover,.search-results-group .hsn-vse:focus-visible{background:#17552e!important;color:#fff!important}' +
    '.search-results-group .hsn-vse:focus-visible{outline:3px solid #c0392b;outline-offset:2px}' +
    '@media(max-width:767px){.search-results-group .hsn-vse{display:flex;width:100%}}' +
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
    var st = document.createElement('style');
    st.textContent = CSS;
    document.head.appendChild(st);
    // „Zobrazit vše“ jako výrazné tlačítko u všech skupin výsledků
    document.querySelectorAll('.search-results-group a,.search-results-group button,.search-results-group span').forEach(function (e) {
      if (!e.children.length && !(e.closest && e.closest('li')) && /^\s*zobrazit v/i.test(e.textContent)) (e.closest('a,button') || e).classList.add('hsn-vse');
    });
    var box = document.querySelector('#search-group-articles .search-results-group-list');
    if (!box || box.getAttribute('data-hsn') || !window.IntersectionObserver || !window.fetch) return;
    box.setAttribute('data-hsn', '1');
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

/*! hs-tabulky.js – tabulky ve starších článcích na mobilu
 * Tabulky v .hs-tabulka-wrap měly pevnou šířku a na telefonu roztáhly celou
 * stránku. Bez úpravy článků: tabulka se přizpůsobí šířce displeje, a když se
 * nevejde ani tak, změní se řádky na karty s popiskem sloupce. Tabulky
 * s vlastními kartami (hs-karty) zůstávají beze změny.
 * Schválila Renča 31. 12. 2026 („tabulky ano“). Zpět: smazat tento blok.
 */
(function () {
  'use strict';
  var T = 'table.hs-tm', M = '@media(max-width:767px){';
  var CSS = M +
    T + '{min-width:0!important;width:100%!important;font-size:.9em}' +
    T + ' th,' + T + ' td{padding:6px 5px!important;overflow-wrap:break-word;white-space:normal!important}' +
    T + '.hs-tk,' + T + '.hs-tk tbody,' + T + '.hs-tk tr,' + T + '.hs-tk td{display:block!important;width:auto!important}' +
    T + '.hs-tk .hs-tk-h{display:none!important}' +
    T + '.hs-tk{border:0!important;background:none!important}' +
    T + '.hs-tk tr{margin:0 0 10px;border:1px solid #bcdcc5;border-radius:8px;background:#f7fbf8;padding:6px 10px}' +
    T + '.hs-tk td{border:0!important;padding:4px 0!important;text-align:left!important;overflow-wrap:anywhere}' +
    T + '.hs-tk td[data-hst]:before{content:attr(data-hst) ": ";font-weight:700;color:#1f6f3d}}';

  function naKarty(t) {
    var h = t.rows[0];
    if (!h || !h.cells.length || t.querySelector('[rowspan]:not([rowspan="1"])')) return false;
    if ([].some.call(h.cells, function (c) { return c.tagName !== 'TH' || c.colSpan > 1; })) return false;
    var n = [].map.call(h.cells, function (c) { return c.textContent.trim(); });
    h.classList.add('hs-tk-h');
    [].slice.call(t.rows, 1).forEach(function (r) {
      if (r.cells.length !== n.length) return;
      [].forEach.call(r.cells, function (c, i) { if (n[i] && c.textContent.trim()) c.setAttribute('data-hst', n[i]); });
    });
    t.classList.add('hs-tk');
    return true;
  }

  function start() {
    if (!window.matchMedia || !matchMedia('(max-width:767px)').matches) return;
    var tab = [].filter.call(document.querySelectorAll('.hs-tabulka-wrap table,.hs-tab-wrap table'), function (t) {
      return !t.classList.contains('hs-karty') && !t.classList.contains('hs-tm');
    });
    if (!tab.length) return;
    var st = document.createElement('style');
    st.textContent = CSS;
    document.head.appendChild(st);
    tab.forEach(function (t) { t.classList.add('hs-tm'); });
    function kontrola() {
      tab.forEach(function (t) {
        var o = t.parentElement;
        if (!o.clientWidth || t.classList.contains('hs-tk') || t.offsetWidth <= o.clientWidth + 1) return;
        if (!naKarty(t)) o.style.setProperty('overflow-x', 'auto', 'important');
      });
    }
    kontrola();
    window.addEventListener('load', kontrola);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();

/*! hs-uvod.js – akce na nejbližší víkend na úvodní stránce (Renča schválila 1. 1. 2027)
 * Naplní <div id="hsh-akce"> v uvítacím textu (uvod/uvitaci-text.html) z kalendar/akce.json.
 * Nejdřív krátké akce víkendu, pak dlouhodobé, když je jich málo, nejbližší další. Jinde nic nestahuje.
 */
(function () {
  'use strict';
  var DNY = ['ne', 'po', 'út', 'st', 'čt', 'pá', 'so'];
  function den(d) { return String(d || '').slice(0, 10); }
  function posun(d, n) { var x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); }
  function vTydnu(d) { return new Date(d + 'T12:00:00Z').getUTCDay(); }
  function cd(d) { return +d.slice(8, 10) + '. ' + +d.slice(5, 7) + '.'; }
  function vyber(akce, dnes) {
    var w = vTydnu(dnes), ne = posun(dnes, w === 0 ? 0 : 7 - w), pa = posun(ne, -2), od = dnes > pa ? dnes : pa;
    var s = akce.map(function (a) { var z = den(a.zacatek), k = den(a.konec) || z; return { a: a, z: z, k: k, d: (Date.parse(k) - Date.parse(z)) / 864e5 }; })
      .filter(function (x) { return x.z && x.a.url && x.a.nazev; });
    var v = s.filter(function (x) { return x.z <= ne && x.k >= od; }).sort(function (x, y) { return (x.d > 4) - (y.d > 4) || (x.d > 4 ? (x.k < y.k ? -1 : 1) : 0) || (x.z < y.z ? -1 : x.z > y.z ? 1 : 0) || x.d - y.d; });
    var kr = v.filter(function (x) { return x.d <= 4; }).length;
    var n = kr >= 6 ? 6 : 3, vik = v.length >= 3;
    if (!vik) v = v.concat(s.filter(function (x) { return x.z > ne; }).sort(function (x, y) { return x.z < y.z ? -1 : 1; }));
    return { akce: v.slice(0, n), vikend: vik, od: od, ne: ne };
  }
  function termin(x, dnes) {
    if (x.d > 14) return 'do ' + cd(x.k) + (x.k.slice(0, 4) !== String(dnes).slice(0, 4) ? ' ' + x.k.slice(0, 4) : '');
    if (x.z === x.k) return DNY[vTydnu(x.z)] + ' ' + cd(x.z);
    return DNY[vTydnu(x.z)] + '–' + DNY[vTydnu(x.k)] + ' ' + (x.z.slice(5, 7) === x.k.slice(5, 7) ? +x.z.slice(8, 10) + '.' : cd(x.z)) + '–' + cd(x.k);
  }
  function prvek(t, c, o) { var e = document.createElement(t); if (c) e.className = c; if (o) e.textContent = o; return e; }
  // Přihlášení k tipům e-mailem: odešle adresu do Ecomailu a poděkuje přímo na stránce. Bez skriptu se formulář odešle běžně.
  function mail() {
    var f = document.getElementById('hsh-mail');
    if (!f || f.dataset.hs || !window.fetch) return;
    f.dataset.hs = '1';
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var b = f.querySelector('button'), v = f.querySelector('input[type=email]').value.trim();
      b.disabled = true;
      fetch(f.getAttribute('action'), { method: 'POST', mode: 'no-cors', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'email=' + encodeURIComponent(v) }).then(function () {
        var d = prvek('p', 'hsh-dik', 'Děkujeme. Poslali jsme vám e-mail s odkazem, kterým přihlášení potvrdíte.');
        d.setAttribute('role', 'status'); f.textContent = ''; f.appendChild(d);
      }).catch(function () {
        b.disabled = false;
        if (!f.querySelector('.hsh-dik')) f.appendChild(prvek('p', 'hsh-dik', 'Odeslání se nepovedlo. Zkuste to prosím znovu.'));
      });
    });
  }
  function start() {
    mail();
    var m = document.getElementById('hsh-akce');
    if (!m || m.children.length || !window.fetch) return;
    fetch('https://hravestroje.github.io/hravestroje-web/kalendar/akce.json').then(function (r) { return r.json(); }).then(function (j) {
      var dnes = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Prague' }).format(new Date());
      var v = vyber(j.akce || [], dnes);
      if (!v.akce.length) throw 0;
      v.akce.forEach(function (x) {
        var a = prvek('a'); a.href = x.a.url;
        if (/^https:\/\/cdn\.myshoptet\.com\//.test(x.a.obrazek || '')) { // náhledová fotka (Renča 1. 1. 2027), nefunkční se odebere
          var o = prvek('img'); o.alt = ''; o.loading = 'lazy'; o.decoding = 'async';
          o.onerror = function () { this.remove(); };
          o.src = x.a.obrazek; a.appendChild(o);
        }
        var t = prvek('div'); a.appendChild(t);
        t.appendChild(prvek('span', 'hsh-den', termin(x, dnes)));
        t.appendChild(prvek('strong', '', x.a.nazev));
        var mi = [x.a.obec, x.a.kraj].filter(function (q, i, p) { return q && p.indexOf(q) === i; }).join(', ');
        if (mi) t.appendChild(prvek('em', '', mi));
        m.appendChild(a);
      });
      if (!v.vikend) { var h = document.getElementById('hsh-akce-nadpis'); if (h) h.textContent = 'Nejbližší akce pro děti'; }
    }).catch(function () { m.style.display = 'none'; });
  }
  if (typeof module === 'object' && module.exports) { module.exports.uvodVyber = vyber; module.exports.uvodTermin = termin; return; }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
