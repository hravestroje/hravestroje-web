/*! hs-kalendar.js – celý kalendář dopravních akcí uvnitř stránky na hravestroje.cz (Shoptet)
 * Na stránce stačí:  <div id="hs-kalendar"></div>
 * a v HTML kódech:    <script src="https://hravestroje.github.io/hravestroje-web/kalendar/hs-kalendar.js" defer></script>
 *
 * Stejná logika jako stránka kalendar/ (řazení, filtry, monetizace) – načte se z logika.js
 * ze stejné složky jako tento skript. Data: akce.json, monetizace.json, ../produkty/produkty.json,
 * nabídky. Filtry jsou v adrese (?kraj=…&kdy=…), sdílené odkazy fungují. Do stránky vloží
 * JSON-LD (ItemList s Event) pro Google. Po každé 8. kartě nechá prázdné místo
 * <div class="hs-kal-reklama"></div> pro reklamu.
 * Styly jsou izolované (vše pod #hs-kalendar, třídy hs-kal-…). Bez cookies, bez cizích knihoven.
 * Na stránkách bez <div id="hs-kalendar"> nic nestahuje a nic nedělá.
 */
(function (koren, tovarna) {
  var H = tovarna();
  if (typeof module === 'object' && module.exports) module.exports = H; // testy v Node.js
  else H.spust(koren);
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ---- NASTAVENÍ ---------------------------------------------------------
  var VYCHOZI_ZAKLAD = 'https://hravestroje.github.io/hravestroje-web/kalendar/';
  var ID_KORENE = 'hs-kalendar';
  var REKLAMA_KAZDA = 12;     // místo pro reklamu po každé N-té kartě (atribut data-reklama-kazda, 0 = vypnout);
                              // 11. 12. 2026: 12 = na PC po 4 řadách (~1 800 px), e-shopová dlaždice uprostřed mezi nimi
  // AdSense do míst pro reklamu (in-article, stejná jednotka jako v článcích). Vloží se jen tam, kde
  // stránka knihovnu AdSense načítá (hs-ads-load v HTML kódech Shoptetu); data-adsense="0" = nevkládat.
  var ADSENSE_KLIENT = 'ca-pub-7613649100975149';
  var ADSENSE_SLOT = '5100816184';
  var MAX_JSONLD = 200;       // nejvýš tolik akcí v JSON-LD
  // ------------------------------------------------------------------------

  // Parametry adresy, které patří kalendáři (ostatní, např. utm_…, zůstanou beze změny).
  var KLICE_FILTRU = ['q', 'typ', 'rodiny', 'kraj', 'kdy', 'mesic', 'od', 'do'];
  var PORADI_KRAJU = [
    'Hlavní město Praha', 'Středočeský kraj', 'Jihočeský kraj', 'Plzeňský kraj',
    'Karlovarský kraj', 'Ústecký kraj', 'Liberecký kraj', 'Královéhradecký kraj',
    'Pardubický kraj', 'Kraj Vysočina', 'Jihomoravský kraj', 'Olomoucký kraj',
    'Zlínský kraj', 'Moravskoslezský kraj'
  ];
  var PARTNERSKY_REL = 'sponsored nofollow noopener';
  var MESICE = ['leden', 'únor', 'březen', 'duben', 'květen', 'červen', 'červenec', 'srpen', 'září', 'říjen', 'listopad', 'prosinec'];
  var DNY_ZKR = ['Po', 'Út', 'St', 'Čt', 'Pá', 'So', 'Ne'];
  var ILUSTRACE = {
    '': 'https://cdn.myshoptet.com/usr/www.hravestroje.cz/user/documents/upload/lokomotiva-parni-zelena-320.png',
    vlaky: 'https://cdn.myshoptet.com/usr/www.hravestroje.cz/user/articles/sections/images/autorsk___ilustrace_vlaku__traktoru_a_bagru_-_hrav___stroje.png',
    traktory: 'https://cdn.myshoptet.com/usr/www.hravestroje.cz/user/articles/sections/images/autorsk___ilustrace_vlaku__traktoru_a_bagru_-_hrav___stroje_(4).png',
    auta: 'https://cdn.myshoptet.com/usr/www.hravestroje.cz/user/articles/sections/images/autorsk___ilustrace_z__vodn___auto_hrav___stroje.png',
    lode: 'https://cdn.myshoptet.com/usr/www.hravestroje.cz/user/articles/sections/images/autorsk___ilustrace_lo___hrav___stroje.png',
    letadla: 'https://cdn.myshoptet.com/usr/www.hravestroje.cz/user/articles/sections/images/autorsk___ilustrace_letadla_hrav___stroje.png',
    ostatni: 'https://cdn.myshoptet.com/usr/www.hravestroje.cz/user/articles/sections/images/autorsk___ilustrace_slun____ko_hrav___stroje.png',
    // Pro rodiny: Honzův domeček (Renča 14. 12. 2026)
    rodiny: 'https://cdn.myshoptet.com/usr/www.hravestroje.cz/user/documents/upload/ilustrace/dum-ubytovani.png'
  };
  function obrazekTypu(t) {
    return '<span class="hs-kal-cip-obr"><img src="' + ILUSTRACE[t] + '" alt="" loading="lazy" decoding="async"></span>';
  }

  // ---------- Čisté funkce (testují se v Node.js) ----------

  // Složka, ze které se skript načetl (…/kalendar/). Jiná adresa → výchozí GitHub Pages.
  function zakladZeSkriptu(src) {
    if (!src || !/\/hs-kalendar(\.min)?\.js(\?|#|$)/.test(src)) return VYCHOZI_ZAKLAD;
    return src.split(/[?#]/)[0].replace(/[^/]*$/, '');
  }

  // Třídy z logika.js (ikona, zastupny…) dostanou předponu hs-kal-, aby je nestylovala šablona.
  function prefixujTridy(html) {
    return String(html).replace(/class="([^"]*)"/g, function (m, tridy) {
      return 'class="' + tridy.split(/\s+/).filter(Boolean).map(function (t) {
        return t.indexOf('hs-kal-') === 0 ? t : 'hs-kal-' + t;
      }).join(' ') + '"';
    });
  }

  // Nový query string: filtry kalendáře podle stavu, ostatní parametry adresy zůstanou.
  function adresaSFiltry(search, qsFiltru) {
    var p = new URLSearchParams(search || '');
    KLICE_FILTRU.forEach(function (k) { p.delete(k); });
    new URLSearchParams(qsFiltru || '').forEach(function (v, k) { p.append(k, v); });
    var s = p.toString();
    return s ? '?' + s : '';
  }

  // Přednastavený filtr z atributů <div id="hs-kalendar" data-kraj="…" data-typ="…"> – pro stránky
  // jednotlivých krajů a typů. Kraj: plný název, nebo bez „kraj“, velikost písmen a diakritika
  // nevadí („Královéhradecký kraj“, „kralovehradecky“, „Vysočina“, „Praha“). Typ: vlaky, traktory,
  // auta, lode, letadla, ostatni (i „Lodě“, „Traktory“). Neznámá hodnota se ignoruje.
  function normalizujKraj(t) {
    return String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
      .replace(/\bkraj\b/g, '').replace(/\bhlavni mesto\b/g, '').replace(/[^a-z]+/g, ' ').trim();
  }
  function predvolba(atrKraj, atrTyp, TYPY) {
    var vysledek = { kraj: '', typ: '' };
    var k = normalizujKraj(atrKraj);
    if (k) {
      for (var i = 0; i < PORADI_KRAJU.length; i++) {
        if (normalizujKraj(PORADI_KRAJU[i]) === k) { vysledek.kraj = PORADI_KRAJU[i]; break; }
      }
    }
    var t = String(atrTyp || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
    if (t) {
      Object.keys(TYPY || {}).forEach(function (klic) {
        if (klic === t || String(TYPY[klic].nazev).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase() === t) vysledek.typ = klic;
      });
    }
    return vysledek;
  }

  // Stav filtrů při načtení: filtry v adrese mají přednost (sdílený odkaz), jinak předvolba stránky.
  function pocatecniStav(L, search, pred) {
    var s = L.stavZAdresy(search);
    var p = new URLSearchParams(search || '');
    if (pred && pred.kraj && !p.has('kraj')) s.kraj = pred.kraj;
    if (pred && pred.typ && !p.has('typ')) s.typ = pred.typ;
    return s;
  }

  // Rozložení skupiny do bloků: mřížky karet oddělené místy pro reklamu.
  // `polozky` = akce, nebo položky seznamu z L.sestavSeznam ({ akce, den, probiha… }).
  // `stavPocitadla` = { karet: 0 } – počítá karty přes všechny skupiny (reklama po každé N-té kartě
  // celého seznamu, nikdy za úplně poslední kartou). `produktPo(a, poradi)` vrací dlaždici produktu
  // (nebo null) za danou kartou.
  function rozlozSkupinu(polozky, moznosti, stavPocitadla) {
    var kazdaReklama = moznosti.reklamaKazda | 0;
    var bloky = [], mrizka = [];
    polozky.forEach(function (x) {
      var a = x && x.akce ? x.akce : x;
      stavPocitadla.karet++;
      var poradi = stavPocitadla.karet;
      mrizka.push({ druh: 'karta', akce: a, polozka: x && x.akce ? x : { akce: a, den: a._z } });
      var p = moznosti.produktPo ? moznosti.produktPo(a, poradi) : null;
      if (p) mrizka.push({ druh: 'produkt', produkt: p, akce: a });
      if (kazdaReklama > 0 && poradi % kazdaReklama === 0 && poradi < moznosti.celkem) {
        bloky.push({ druh: 'mrizka', polozky: mrizka });
        bloky.push({ druh: 'reklama', poradi: poradi });
        mrizka = [];
      }
    });
    if (mrizka.length) bloky.push({ druh: 'mrizka', polozky: mrizka });
    return bloky;
  }

  // Na PC 3 sloupce: zbytek 1 → poslední 4 jako 2×2 (stejně jako kalendar/), zbytek 2 → poslední
  // 2 přes celou řadu (mřížky jsou kvůli reklamě kratší, poloprázdná řada by byla častější).
  function sirokeVMrizce(n) {
    if (n >= 4 && n % 3 === 1) return 4;
    if (n % 3 === 2) return 2;
    return 0;
  }

  function vytvor(L) {
    var TYPY = L.TYPY, esc = L.esc;

    function ikona(nazev) { return prefixujTridy(L.ikona(nazev)); }
    function zastupny(typ) { return prefixujTridy(L.zastupnyObrazek(typ)); }

    // Odkaz na článek / produkt: na vlastním webu bez UTM (interní UTM by v Google Analytics
    // přepsaly zdroj návštěvy), jinde s UTM jako na stránce kalendar/.
    function odkazWebu(u, typ, obsah, hostitel) {
      var url = L.bezpecnaUrl(u);
      if (!url) return '';
      if (hostitel && new URL(url).hostname.replace(/^www\./, '') === String(hostitel).replace(/^www\./, '')) return url;
      return L.pridejUtm(url, typ, obsah);
    }

    function idKarty(a) { return 'hs-kal-akce-' + String(a.id || L.bezDiakritiky(a.nazev).replace(/[^a-z0-9]+/g, '-')); }

    // ---------- JSON-LD pro Google ----------
    function datumLd(puvodni, d, sCasem) {
      if (sCasem && puvodni && /T\d/.test(puvodni)) return String(puvodni);
      return L.isoDen(d);
    }

    function eventLd(a) {
      var url = L.bezpecnaUrl(a.url);
      var img = L.obrazekAkce(a);
      var plakatLd = a.plakat ? L.bezpecnaUrl(a.plakat) : '';
      var adresa = { '@type': 'PostalAddress', addressCountry: 'CZ' };
      if (a.obec || a.adresa) adresa.addressLocality = a.obec || a.adresa;
      if (a.kraj) adresa.addressRegion = a.kraj;
      if (a.adresa && a.adresa !== adresa.addressLocality) adresa.streetAddress = a.adresa;
      var ev = {
        '@type': 'Event',
        name: String(a.nazev),
        startDate: datumLd(a.zacatek, a._z, a._sCasem),
        endDate: datumLd(a.konec || (a._sCasem ? a.zacatek : ''), a._k, a._sCasem),
        eventStatus: 'https://schema.org/' + (a.zruseno ? 'EventCancelled' : a.presunuto ? 'EventRescheduled' : 'EventScheduled'),
        eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
        location: { '@type': 'Place', name: String(a.misto || a.obec || a.adresa || a.kraj || 'Česká republika'), address: adresa }
      };
      if (a.popis) ev.description = String(a.popis);
      if (img) ev.image = plakatLd && plakatLd !== img ? [img, plakatLd] : [img]; // náš obrázek první (Discover, sítě), plakát jako další
      if (url) ev.url = url;
      return ev;
    }

    // Všechny nadcházející akce (bez ohledu na filtry), seřazené jako v kalendáři.
    function jsonLd(akce, ted, nazev, adresaStranky) {
      var c = L.rozdelAkce(akce.filter(function (a) { return !a.prehled; }), ted);
      var vse = c.probiha.concat(c.nadchazejici).slice(0, MAX_JSONLD);
      var ld = {
        '@context': 'https://schema.org',
        '@type': 'ItemList',
        name: nazev || 'Kalendář dopravních akcí pro děti',
        numberOfItems: vse.length,
        itemListOrder: 'https://schema.org/ItemListOrderAscending',
        itemListElement: vse.map(function (a, i) {
          return { '@type': 'ListItem', position: i + 1, item: eventLd(a) };
        })
      };
      if (adresaStranky) ld.url = adresaStranky;
      return ld;
    }

    // JSON do <script>: „<“ jako <, aby text akce nemohl ukončit značku.
    function jsonLdText(ld) {
      return JSON.stringify(ld).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
    }

    // ---------- HTML karet ----------
    // Datum na kartě: v chronologickém seznamu den, pod kterým akce je (u probíhající dnešek),
    // u dlouhodobé akce začátek, nebo „do …“, když už běží.
    function datumBadge(a, p, ted) {
      var doKonce = p.dlouhodoba && a._z < L.zacatekDne(ted);
      var d = p.dlouhodoba ? (doKonce ? a._k : a._z) : p.den;
      return '<div class="hs-kal-datum' + (doKonce ? ' hs-kal-datum-do' : '') + '" aria-hidden="true">' +
        (doKonce ? '<small>do</small>' : '') +
        '<strong>' + d.getDate() + '</strong><span>' + L.MESICE_ZKR[d.getMonth()] + '</span></div>';
    }

    function komercniPrvek(a, kontext) {
      var mon = kontext.mon, ted = kontext.ted;
      if (!L.monetizaceZapnuta(mon) || a.zruseno) return ''; // u zrušené akce nic neprodáváme
      var typ = L.hlavniTyp(a);
      if (mon.nabidky !== false && kontext.nabidky) {
        var n = L.vyberNabidku(kontext.nabidky, a, kontext.pouziteNabidky, ted);
        if (n) {
          kontext.pouziteNabidky[n.url] = true;
          return '<aside class="hs-kal-nabidka">' +
            '<p class="hs-kal-oznaceni">Tip na výlet (reklama)</p>' +
            '<a href="' + esc(L.pridejUtm(n.url, typ, 'nabidka')) + '" target="_blank" rel="' + PARTNERSKY_REL + '">' +
              esc(n.nazev) + '</a>' +
            (n.popis ? '<p>' + esc(n.popis) + '</p>' : '') +
          '</aside>';
        }
      }
      var booking = L.bookingOdkaz(a, mon, ted);
      if (booking) {
        return '<a class="hs-kal-tlacitko hs-kal-tlacitko-partner" href="' + esc(booking) + '" target="_blank" rel="' + PARTNERSKY_REL + '">' +
          ikona('postel') + '<span>Ubytování poblíž</span><small>partnerský odkaz · Booking.com</small></a>';
      }
      return '';
    }

    // p = položka seznamu { den, probiha, dalsiDen, dlouhodoba }; id jen u prvního výskytu akce
    function karta(a, p, kontext, trida, sId) {
      var ted = kontext.ted;
      var konkretniDen = L.maKonkretniDny(a) && !p.dlouhodoba;
      var typ = L.hlavniTyp(a);
      var url = odkazWebu(a.url, typ, 'clanek', kontext.hostitel);
      // Oficiální plakát pořadatele má na dlaždici přednost před naší ilustrací (Renča 11. 12. 2026);
      // plakát bývá na výšku, proto celý (contain) na rozmazaném podkladu z téhož obrázku.
      var plakat = a.plakat ? L.bezpecnaUrl(a.plakat) : '';
      var img = plakat || L.obrazekAkce(a);
      var misto = [a.misto, a.obec && (a.misto || '').indexOf(a.obec) < 0 ? a.obec : ''].filter(Boolean).join(', ');

      var stitky = [];
      if (a.zruseno) stitky.push('<li class="hs-kal-pozor">Zrušeno</li>');
      if (a.presunuto) stitky.push('<li class="hs-kal-pozor">Přesunuto</li>');
      if (p.probiha) stitky.push('<li class="hs-kal-probiha">' + esc(L.stitekProbiha(a, ted)) + '</li>');
      if (p.dlouhodoba) stitky.push('<li class="hs-kal-obdobi">' + esc(L.stitekOdDo(a, ted)) + '</li>');
      if (p.dalsiDen) stitky.push('<li class="hs-kal-obdobi">další termín ' + esc(L.formatDenKonani(p.dalsiDen, ted)) + '</li>');
      a._typy.forEach(function (t) {
        stitky.push('<li' + (t === 'prehled' ? ' class="hs-kal-stitek-prehled"' : '') + '>' + (t === 'ostatni' ? '' : ikona(t)) + TYPY[t].nazev + '</li>');
      });
      if (a.pro_rodiny) stitky.push('<li class="hs-kal-rodiny">' + ikona('rodiny') + 'Pro rodiny</li>');
      if (a.kraj) stitky.push('<li>' + esc(a.kraj) + '</li>');

      return '<article class="hs-kal-karta' + (a.zruseno ? ' hs-kal-zrusena' : '') + (a.prehled ? ' hs-kal-karta-prehled' : '') + (trida ? ' ' + trida : '') + '"' + (sId ? ' id="' + esc(idKarty(a)) + '"' : '') + '>' +
        // Obrázek i nadpis vedou na stejný cíl jako tlačítko „Více o akci“ (Renča 13. 12. 2026)
        (url ? '<a class="hs-kal-karta-obrazek' + (plakat ? ' hs-kal-s-plakatem' : '') + '" data-typ="' + typ + '" href="' + esc(url) + '" tabindex="-1" aria-hidden="true">'
          : '<div class="hs-kal-karta-obrazek' + (plakat ? ' hs-kal-s-plakatem' : '') + '" data-typ="' + typ + '">') +
          (plakat ? '<img class="hs-kal-plakat-pozadi" src="' + esc(plakat) + '" alt="" aria-hidden="true" loading="lazy" decoding="async">' +
            '<img class="hs-kal-plakat" src="' + esc(plakat) + '" alt="Plakát: ' + esc(a.nazev) + '" loading="lazy" decoding="async">'
          : img ? '<img src="' + esc(img) + '" alt="" loading="lazy" decoding="async">' : zastupny(typ)) +
          datumBadge(a, p, ted) +
        (url ? '</a>' : '</div>') +
        '<div class="hs-kal-karta-telo">' +
          '<h3>' + (url ? '<a class="hs-kal-karta-nazev" href="' + esc(url) + '">' + esc(a.nazev) + '</a>' : esc(a.nazev)) + '</h3>' +
          '<p class="hs-kal-termin"><time datetime="' + esc(konkretniDen ? L.isoDen(p.den) : a.zacatek) + '">' +
            esc(konkretniDen ? L.formatDenKonani(p.den, ted) : L.formatTermin(a, ted)) + '</time></p>' +
          (misto ? '<p class="hs-kal-misto">' + ikona('misto') + '<span>' + esc(misto) + '</span></p>' : '') +
          (stitky.length ? '<ul class="hs-kal-stitky">' + stitky.join('') + '</ul>' : '') +
          '<div class="hs-kal-karta-akce">' +
            (url ? '<a class="hs-kal-tlacitko" href="' + esc(url) + '">' + (a.prehled ? 'Všechny akce víkendu' : 'Více o akci') + '</a>' : '') +
            (a.prehled ? '' : '<div class="hs-kal-male-akce">' +
              '<button type="button" class="hs-kal-male" data-hs-kal-akce="ics" data-id="' + esc(a.id) + '">' + ikona('kalendar') + '<span>Přidat do kalendáře</span></button>' +
              '<button type="button" class="hs-kal-male" data-hs-kal-akce="sdilet" data-id="' + esc(a.id) + '">' + ikona('sdilet') + '<span>Sdílet</span></button>' +
            '</div>') +
            (a.prehled ? '' : komercniPrvek(a, kontext)) +
          '</div>' +
        '</div>' +
      '</article>';
    }

    function dlazdiceProduktu(p, typ, trida, hostitel) {
      var url = odkazWebu(p.url, typ, 'eshop', hostitel);
      var img = L.bezpecnaUrl(p.obrazek);
      var cena = typeof p.cena === 'number' ? p.cena.toLocaleString('cs-CZ') + ' Kč' : '';
      return '<aside class="hs-kal-karta hs-kal-produkt' + (trida ? ' ' + trida : '') + '">' +
        '<a href="' + esc(url) + '">' +
          '<p class="hs-kal-oznaceni">Z našeho e-shopu</p>' +
          '<div class="hs-kal-produkt-obrazek">' + (img ? '<img src="' + esc(img) + '" alt="" loading="lazy" decoding="async">' : zastupny(typ)) + '</div>' +
          '<div class="hs-kal-karta-telo">' +
            '<h3>' + esc(p.nazev) + '</h3>' +
            (cena ? '<p class="hs-kal-cena">' + (p.puvodni_cena > p.cena ? '<s>' + p.puvodni_cena.toLocaleString('cs-CZ') + ' Kč</s> ' : '') + esc(cena) + '</p>' : '') +
            '<span class="hs-kal-tlacitko hs-kal-tlacitko-obrys">Prohlédnout v e-shopu</span>' +
          '</div>' +
        '</a>' +
      '</aside>';
    }

    function sklonujAkce(n) {
      if (n === 1) return '1 akce';
      if (n >= 2 && n <= 4) return n + ' akce';
      return n + ' akcí';
    }

    // HTML seznamu akcí pro daný výsledek filtrování: jeden souvislý seznam podle data
    // („Dnes“, pak měsíce) a pod ním sbalitelná sekce „Sezónní a dlouhodobé akce“.
    // kontext: { ted, stav, mon, produkty, nabidky, reklamaKazda, hostitel }
    // Místa pro reklamu jen v chronologickém seznamu (ve sbalené sekci by nebyla vidět).
    function seznamHtml(vysledek, kontext) {
      var ted = kontext.ted, mon = kontext.mon;
      var seznam = L.sestavSeznam(vysledek, kontext.stav || L.prazdnyStav(), ted);

      var kazda = L.monetizaceZapnuta(mon) && mon.eshop !== false && kontext.produkty ? Math.max(2, +mon.eshop_kazda_karta || 6) : 0;
      var celkem = seznam.pocetPolozek;
      var pouziteProdukty = {}, sId = {};
      kontext.pouziteNabidky = {};
      var pocitadlo = { karet: 0 };

      function produktPo(a, poradi) {
        if (!kazda || poradi % kazda !== 0 || poradi >= celkem + seznam.dlouhodobe.length) return null;
        // reklama a dlaždice e-shopu nikdy hned za sebou – kde je reklama, produkt se vynechá
        var rk = kontext.reklamaKazda | 0;
        if (rk > 0 && poradi % rk === 0 && poradi < celkem) return null;
        var typ = L.hlavniTyp(a);
        var p = L.vyberProdukt(kontext.produkty, typ, a.id || a.nazev, pouziteProdukty);
        if (p) pouziteProdukty[p.url] = true;
        return p;
      }

      function blokyHtml(bloky) {
        return bloky.map(function (b) {
          if (b.druh === 'reklama') return '<div class="hs-kal-reklama"></div>';
          var siroke = sirokeVMrizce(b.polozky.length);
          return '<div class="hs-kal-mrizka">' + b.polozky.map(function (x, i) {
            var trida = i >= b.polozky.length - siroke ? 'hs-kal-siroka' : '';
            if (x.druh === 'produkt') return dlazdiceProduktu(x.produkt, L.hlavniTyp(x.akce), trida, kontext.hostitel);
            var prvni = !sId[x.akce.id];
            sId[x.akce.id] = true;
            return karta(x.akce, x.polozka, kontext, trida, prvni);
          }).join('') + '</div>';
        }).join('');
      }

      var html = seznam.skupiny.map(function (s) {
        var bloky = rozlozSkupinu(s.polozky, { reklamaKazda: kontext.reklamaKazda, celkem: celkem, produktPo: produktPo }, pocitadlo);
        return '<section class="hs-kal-skupina-akci' + (s.klic === 'dnes' ? ' hs-kal-dnes-sekce' : '') + '">' +
          '<h2 class="hs-kal-mesic">' + esc(s.nazev) + '</h2>' + blokyHtml(bloky) + '</section>';
      }).join('');
      if (seznam.dlouhodobe.length) {
        var polozky = seznam.dlouhodobe.map(function (a) { return { akce: a, den: a._z, dlouhodoba: true }; });
        var bloky = rozlozSkupinu(polozky, { reklamaKazda: 0, celkem: celkem, produktPo: produktPo }, pocitadlo);
        html += '<details class="hs-kal-skupina-akci hs-kal-dlouhodobe" id="hs-kal-dlouhodobe"' + (seznam.skupiny.length ? '' : ' open') + '>' +
          '<summary><h2 class="hs-kal-mesic">Sezónní a dlouhodobé akce <span class="hs-kal-pocet-dlouhodobych">(' +
            seznam.dlouhodobe.length + ')</span></h2></summary>' + blokyHtml(bloky) + '</details>';
      }
      return html;
    }

    function souhrnText(pocet, filtruje) {
      return filtruje ? 'Nalezeno: ' + sklonujAkce(pocet) : 'Nadcházející akce: ' + pocet;
    }

    // Seznam krajů (ze všech nadcházejících akcí) s počty. `pocitane` = akce, ze kterých se počty
    // berou – v kalendáři akce vyhovující ostatním zvoleným filtrům (typ, termín, hledání), aby
    // číslo v závorce sedělo s tím, co se po výběru kraje ukáže. Bez `pocitane` = všechny akce.
    function seradKraje(akce, vybrany, pocitane) {
      var existuje = {}, pocty = {};
      akce.forEach(function (a) { if (a.kraj) existuje[a.kraj] = true; });
      (pocitane || akce).forEach(function (a) { if (a.kraj) pocty[a.kraj] = (pocty[a.kraj] || 0) + 1; });
      var kraje = Object.keys(existuje).sort(function (a, b) {
        var ia = PORADI_KRAJU.indexOf(a), ib = PORADI_KRAJU.indexOf(b);
        return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.localeCompare(b, 'cs');
      });
      if (vybrany && !existuje[vybrany]) kraje.push(vybrany);
      return kraje.map(function (k) { return { nazev: k, pocet: pocty[k] || 0 }; });
    }

    // Stav bez jednoho filtru (pro počty u voleb: „kolik akcí bych viděl, kdybych zvolil tohle“).
    function stavBez(stav, co) {
      var s = Object.assign({}, stav);
      if (co === 'datum') s.kdy = s.mesic = s.od = s.do = '';
      else s[co] = '';
      return s;
    }

    // Náhled měsíce: dny měsíce (rok, mesic 0–11) s počtem akcí, které ten den probíhají.
    // Sezónní/dlouhodobé akce (déle než týden, bez konkrétních dnů) se nepočítají – jinak by
    // tečku měl každý den. `akce` = už vyfiltrované podle typu, kraje a hledání.
    function dnyMesice(akce, rok, mesic) {
      var dny = [];
      var posledni = new Date(rok, mesic + 1, 0).getDate();
      var kratke = akce.filter(function (a) { return !L.jeDlouhodoba(a); });
      for (var d = 1; d <= posledni; d++) {
        var zac = new Date(rok, mesic, d), kon = new Date(rok, mesic, d, 23, 59, 59, 999);
        var n = 0;
        kratke.forEach(function (a) {
          if (L.maKonkretniDny(a)) { if (L.dnyKonani(a, zac, kon).length) n++; }
          else if (a._z <= kon && a._k >= zac) n++;
        });
        dny.push({ den: zac, pocet: n });
      }
      return dny;
    }

    // Zvolené filtry jako krátké texty pro řádek „Vybráno:“ (každý jde křížkem zrušit).
    function popisFiltru(stav, ted) {
      var vysledek = [];
      if (stav.q) vysledek.push({ klic: 'q', text: 'hledám „' + stav.q + '“' });
      if (stav.typ && TYPY[stav.typ]) vysledek.push({ klic: 'typ', text: TYPY[stav.typ].nazev });
      if (stav.rodiny) vysledek.push({ klic: 'rodiny', text: 'Pro rodiny' });
      if (stav.kdy) {
        var k = L.KDY.filter(function (x) { return x[0] === stav.kdy; })[0];
        if (k) vysledek.push({ klic: 'datum', text: k[1] });
      } else if (stav.mesic) {
        var m = /^(\d{4})-(\d{2})$/.exec(stav.mesic);
        if (m) vysledek.push({ klic: 'datum', text: MESICE[+m[2] - 1] + ' ' + m[1] });
      } else if (stav.od || stav.do) {
        var r = L.rozsahData(stav, ted);
        var f = function (d) { return d.getDate() + '. ' + (d.getMonth() + 1) + '. ' + d.getFullYear(); };
        var text = stav.od && stav.do ? (stav.od === stav.do ? f(r.od) : f(r.od) + ' – ' + f(r.do))
          : stav.od ? 'od ' + f(r.od) : 'do ' + f(r.do);
        vysledek.push({ klic: 'datum', text: text });
      }
      if (stav.kraj) vysledek.push({ klic: 'kraj', text: stav.kraj });
      return vysledek;
    }

    return {
      ikona: ikona,
      odkazWebu: odkazWebu,
      idKarty: idKarty,
      eventLd: eventLd,
      jsonLd: jsonLd,
      jsonLdText: jsonLdText,
      karta: karta,
      seznamHtml: seznamHtml,
      souhrnText: souhrnText,
      seradKraje: seradKraje,
      stavBez: stavBez,
      dnyMesice: dnyMesice,
      popisFiltru: popisFiltru,
      sklonujAkce: sklonujAkce
    };
  }

  // ---------- Styly (vše pod #hs-kalendar) ----------
  var S = '#' + ID_KORENE;
  var CSS = [
    S + '{--hs-kal-zelena:#1f6f3d;--hs-kal-zelena-tmava:#16532d;--hs-kal-zelena-svetla:#e6f1ea;--hs-kal-cihlova:#c0392b;' +
      '--hs-kal-cihlova-svetla:#fbeae7;--hs-kal-text:#1d2420;--hs-kal-tlumeny:#59635d;--hs-kal-pozadi:#f6f5f1;--hs-kal-okraj:#dfe3dd;' +
      '--hs-kal-stin:0 1px 2px rgba(0,0,0,.06),0 4px 14px rgba(0,0,0,.06);--hs-kal-radius:14px;' +
      'display:block;container:hs-kal/inline-size;clear:both;width:auto;max-width:100%;margin:0 0 24px;padding:0;' +
      'color:var(--hs-kal-text);font-size:16px;line-height:1.45;text-align:left;letter-spacing:normal;word-break:normal;overflow-wrap:break-word}',
    S + ' *,' + S + ' *::before,' + S + ' *::after{box-sizing:border-box}',
    // reset prvků, které šablona e-shopu může stylovat
    S + ' h2,' + S + ' h3,' + S + ' p,' + S + ' ul,' + S + ' li,' + S + ' form,' + S + ' label,' + S + ' section,' + S + ' article,' +
      S + ' aside,' + S + ' time,' + S + ' small,' + S + ' strong,' + S + ' s{margin:0;padding:0;border:0;background:none;box-shadow:none;' +
      'font-family:inherit;text-transform:none;text-indent:0;letter-spacing:normal;float:none;text-align:inherit}',
    S + ' li{list-style:none}',
    S + ' li::before,' + S + ' li::after,' + S + ' h2::after,' + S + ' h3::after,' + S + ' h3::before{content:none}',
    S + ' h2,' + S + ' h3{font-weight:700;color:inherit;text-decoration:none}',
    S + ' a{color:var(--hs-kal-zelena)}',
    S + ' img{max-width:none;border:0;border-radius:0;box-shadow:none}',
    S + ' button,' + S + ' input,' + S + ' select{margin:0;font:inherit;font-size:inherit;line-height:1.3;text-transform:none;letter-spacing:normal;' +
      'box-shadow:none;height:auto;float:none;text-shadow:none}',
    S + ' [hidden]{display:none!important}',
    S + ' .hs-kal-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}',
    S + ' .hs-kal-ikona{display:inline-block;flex:0 0 auto;width:1.15em;height:1.15em;vertical-align:-.2em;fill:none}',

    // filtry
    S + ' .hs-kal-filtry{display:block;margin:0;padding:10px 0;border-bottom:1px solid var(--hs-kal-okraj)}',
    S + ' .hs-kal-horni-radek{display:grid;grid-template-columns:1fr auto;gap:8px}',
    S + ' .hs-kal-hledani{display:block}',
    S + ' .hs-kal-hledani input,' + S + ' .hs-kal-vyber select,' + S + ' .hs-kal-vlastni input{display:block;width:100%;max-width:none;min-height:46px;' +
      'padding:10px 16px;font-size:17px;color:var(--hs-kal-text);background:#fff;border:1px solid #b9c4bc;border-radius:999px;-webkit-appearance:none;appearance:none;outline:0}',
    S + ' .hs-kal-vyber select{padding-right:38px;background-image:url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'12\' height=\'8\'%3E%3Cpath d=\'M1 1l5 5 5-5\' fill=\'none\' stroke=\'%231f6f3d\' stroke-width=\'2\'/%3E%3C/svg%3E");' +
      'background-repeat:no-repeat;background-position:right 14px center}',
    S + ' .hs-kal-vlastni input{min-height:44px;padding:6px 12px;font-size:16px}',
    S + ' .hs-kal-hledani input:focus,' + S + ' .hs-kal-vyber select:focus,' + S + ' .hs-kal-vlastni input:focus,' + S + ' .hs-kal-cip:focus-visible,' +
      S + ' .hs-kal-male:focus-visible,' + S + ' .hs-kal-prepinac:focus-visible,' + S + ' .hs-kal-tlacitko:focus-visible{outline:3px solid rgba(31,111,61,.35);outline-offset:1px;border-color:var(--hs-kal-zelena)}',
    S + ' .hs-kal-prepinac{display:inline-flex;align-items:center;gap:6px;min-height:46px;padding:8px 16px;font-weight:700;color:#fff;' +
      'background:var(--hs-kal-zelena);border:0;border-radius:999px;cursor:pointer;width:auto}',
    S + ' .hs-kal-prepinac::after{content:"";width:8px;height:8px;margin-left:2px;border:solid currentColor;border-width:0 2px 2px 0;transform:translateY(-2px) rotate(45deg);transition:transform .15s ease}',
    S + ' .hs-kal-prepinac[aria-expanded="true"]::after{transform:translateY(2px) rotate(-135deg)}',
    S + ' .hs-kal-pocet-filtru{display:inline-grid;place-items:center;min-width:24px;height:24px;padding:0 6px;font-size:.9em;color:var(--hs-kal-zelena);background:#fff;border-radius:999px}',
    S + ' .hs-kal-panel{display:none;gap:12px;padding:12px 2px 4px}',
    S + ' .hs-kal-panel.hs-kal-otevreno{display:grid}',
    S + ' .hs-kal-skupina{display:grid;gap:8px}',
    S + ' .hs-kal-popisek{display:block;margin:0;font-size:17px;font-weight:700;letter-spacing:0;text-transform:none;color:var(--hs-kal-text)}',
    S + ' .hs-kal-skupina .hs-kal-vyber{display:grid;gap:8px}',
    S + ' .hs-kal-cipy{display:flex;flex-wrap:wrap;gap:8px}',
    S + ' .hs-kal-cip{display:inline-flex;align-items:center;gap:6px;flex:0 0 auto;width:auto;min-height:44px;padding:6px 16px;font-size:16px;font-weight:600;' +
      'color:var(--hs-kal-zelena);background:#fff;border:2px solid var(--hs-kal-zelena);border-radius:999px;cursor:pointer;-webkit-tap-highlight-color:transparent}',
    S + ' .hs-kal-cip .hs-kal-ikona{width:1.3em;height:1.3em}',
    S + ' .hs-kal-cip[aria-pressed="true"]{color:#fff;background:var(--hs-kal-zelena)}',
    S + ' .hs-kal-cip-pocet{font-size:.85em;font-weight:400;opacity:.8}',
    S + ' .hs-kal-cip[data-prazdny="1"]:not([aria-pressed="true"]){color:#7b857e;border-color:#c9d1cb}',
    S + ' .hs-kal-radek-datum{display:grid;gap:8px}',
    S + ' .hs-kal-vlastni{display:grid;grid-template-columns:1fr 1fr;gap:8px}',
    S + ' .hs-kal-vlastni label{display:grid;gap:2px;font-size:15px;font-weight:600;color:var(--hs-kal-tlumeny)}',
    S + ' .hs-kal-tlacitko.hs-kal-tlacitko-hotovo{width:100%;min-height:50px;border:0;font-size:17px;font-weight:700;cursor:pointer;background:var(--hs-kal-cihlova)}',
    S + ' .hs-kal-tlacitko.hs-kal-tlacitko-hotovo:hover,' + S + ' .hs-kal-tlacitko.hs-kal-tlacitko-hotovo:focus{background:#a5311f}',
    // náhled měsíce
    S + ' .hs-kal-datum-oblast{display:grid;gap:12px}',
    S + ' .hs-kal-minikal{width:100%;max-width:330px;padding:10px;background:#fff;border:1px solid var(--hs-kal-okraj);border-radius:12px}',
    S + ' .hs-kal-minikal-hlava{display:grid;grid-template-columns:40px 1fr 40px;align-items:center;margin-bottom:6px;text-align:center;font-weight:700;font-size:16px}',
    S + ' .hs-kal-minikal-hlava span::first-letter{text-transform:uppercase}',
    S + ' .hs-kal-minikal-sipka{width:40px;height:40px;padding:0;font-size:22px;line-height:1;color:var(--hs-kal-zelena);background:var(--hs-kal-zelena-svetla);border:0;border-radius:50%;cursor:pointer}',
    S + ' .hs-kal-minikal-sipka:disabled{opacity:.35;cursor:default}',
    S + ' .hs-kal-minikal-mrizka{display:grid;grid-template-columns:repeat(7,1fr);gap:2px}',
    S + ' .hs-kal-minikal-dt{padding:2px 0;text-align:center;font-size:13px;font-weight:700;color:var(--hs-kal-tlumeny)}',
    S + ' .hs-kal-minikal-den{position:relative;display:grid;place-items:center;width:100%;height:38px;padding:0;font-size:15px;color:var(--hs-kal-text);background:none;border:0;border-radius:8px;cursor:pointer}',
    S + ' .hs-kal-minikal-den:hover:not(:disabled){background:var(--hs-kal-zelena-svetla)}',
    S + ' .hs-kal-minikal-den:disabled{color:#b3bab5;cursor:default}',
    S + ' .hs-kal-minikal-den.hs-kal-ma-akce{font-weight:700}',
    S + ' .hs-kal-minikal-den.hs-kal-ma-akce::after{content:"";position:absolute;left:50%;bottom:4px;width:6px;height:6px;margin-left:-3px;background:var(--hs-kal-cihlova);border-radius:50%}',
    S + ' .hs-kal-minikal-den.hs-kal-v-rozsahu{color:var(--hs-kal-zelena-tmava);background:#cfe5d6;border-radius:0}',
    S + ' .hs-kal-minikal-den.hs-kal-kraj-rozsahu{color:#fff;background:var(--hs-kal-zelena);border-radius:8px}',
    S + ' .hs-kal-minikal-den.hs-kal-kraj-rozsahu::after{background:#fff}',
    S + ' .hs-kal-minikal-den.hs-kal-dnes{box-shadow:inset 0 0 0 2px var(--hs-kal-cihlova)}',
    S + ' .hs-kal-minikal-den:focus-visible{outline:3px solid rgba(31,111,61,.35)}',
    S + ' .hs-kal-minikal-napoveda{margin:6px 0 0;font-size:13px;color:var(--hs-kal-tlumeny)}',

    // souhrn
    S + ' .hs-kal-souhrn{display:grid;gap:8px;margin:14px 0 4px;padding:12px 14px;color:var(--hs-kal-text);background:var(--hs-kal-zelena-svetla);border-radius:12px;scroll-margin-top:90px;transition:box-shadow .3s ease}',
    S + ' .hs-kal-souhrn.hs-kal-blik{box-shadow:0 0 0 3px var(--hs-kal-zelena)}',
    S + ' .hs-kal-souhrn-radek{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:4px 12px}',
    S + ' .hs-kal-souhrn-pocet{font-size:18px}',
    S + ' .hs-kal-souhrn-pocet strong{color:var(--hs-kal-zelena-tmava)}',
    S + ' .hs-kal-souhrn-pozn{font-size:15px;color:var(--hs-kal-tlumeny)}',
    S + ' .hs-kal-vybrano{display:flex;flex-wrap:wrap;align-items:center;gap:6px;font-size:15px}',
    S + ' .hs-kal-vybrano-popisek{font-weight:700;margin-right:2px}',
    S + ' .hs-kal-stitek-filtru{display:inline-flex;align-items:center;gap:6px;width:auto;min-height:34px;padding:4px 8px 4px 12px;font-size:15px;font-weight:600;' +
      'color:#fff;background:var(--hs-kal-zelena);border:0;border-radius:999px;cursor:pointer}',
    S + ' .hs-kal-stitek-filtru b{display:inline-grid;place-items:center;width:20px;height:20px;font-size:14px;line-height:1;color:var(--hs-kal-zelena);background:#fff;border-radius:50%}',
    S + ' .hs-kal-stitek-filtru:hover{background:var(--hs-kal-zelena-tmava)}',
    S + ' .hs-kal-mimo{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px;padding:10px 12px;font-size:16px;background:var(--hs-kal-cihlova-svetla);border-radius:10px}',
    S + ' .hs-kal-mimo button{width:auto;min-height:40px;padding:6px 14px;font-weight:700;color:#fff;background:var(--hs-kal-cihlova);border:0;border-radius:999px;cursor:pointer}',
    S + ' .hs-kal-odkaz{width:auto;min-height:0;padding:6px 0;font-size:16px;font-weight:700;color:var(--hs-kal-cihlova);background:none;border:0;border-radius:0;text-decoration:underline;cursor:pointer}',

    // seznam
    S + ' .hs-kal-skupina-akci{display:block;margin-top:18px}',
    S + ' .hs-kal-mesic{margin:0 0 10px;font-size:1.1em;line-height:1.3;color:var(--hs-kal-zelena);text-transform:capitalize}',
    S + ' .hs-kal-dnes-sekce .hs-kal-mesic{color:var(--hs-kal-cihlova);text-transform:none}',
    S + ' .hs-kal-dnes-sekce .hs-kal-mesic::before{content:"";display:inline-block;width:10px;height:10px;margin-right:8px;background:var(--hs-kal-cihlova);' +
      'border-radius:50%;box-shadow:0 0 0 4px var(--hs-kal-cihlova-svetla);vertical-align:.05em}',
    S + ' .hs-kal-dlouhodobe{margin-top:28px;padding-top:14px;border-top:1px solid var(--hs-kal-okraj)}',
    S + ' .hs-kal-dlouhodobe summary{display:flex;align-items:center;gap:10px;min-height:44px;margin:0 0 10px;padding:0;cursor:pointer;list-style:none}',
    S + ' .hs-kal-dlouhodobe summary::-webkit-details-marker{display:none}',
    S + ' .hs-kal-dlouhodobe summary::after{content:"";width:9px;height:9px;margin-left:2px;border:solid var(--hs-kal-zelena);border-width:0 2px 2px 0;' +
      'transform:rotate(45deg) translateY(-3px);transition:transform .15s}',
    S + ' .hs-kal-dlouhodobe[open] summary::after{transform:rotate(-135deg) translateY(-1px)}',
    S + ' .hs-kal-dlouhodobe summary .hs-kal-mesic{margin:0;text-transform:none}',
    S + ' .hs-kal-pocet-dlouhodobych{color:var(--hs-kal-tlumeny);font-weight:400}',
    S + ' .hs-kal-dlouhodobe summary:focus-visible{outline:3px solid var(--hs-kal-zelena);outline-offset:3px;border-radius:6px}',
    S + ' .hs-kal-mrizka{display:grid;gap:14px}',
    S + ' .hs-kal-mrizka + .hs-kal-reklama,' + S + ' .hs-kal-reklama + .hs-kal-mrizka{margin-top:14px}',
    S + ' .hs-kal-reklama{display:block;clear:both;width:100%;overflow:hidden;text-align:center}',
    S + ' .hs-kal-reklama-adsense{margin:18px 0;padding-top:6px;border-top:1px solid #e3e3e3}',
    S + ' .hs-kal-reklama-stitek{margin:0 0 4px;font-size:11px;letter-spacing:.04em;text-transform:uppercase;color:#888}',
    S + ' .hs-kal-s-plakatem{overflow:hidden;background:#2f3b33}',
    S + ' .hs-kal-s-plakatem img.hs-kal-plakat-pozadi{position:absolute;inset:-12px;width:calc(100% + 24px);height:calc(100% + 24px);object-fit:cover;filter:blur(14px) brightness(.75);transform:scale(1.05)}',
    S + ' .hs-kal-s-plakatem img.hs-kal-plakat{position:relative;object-fit:contain}',
    S + ' .hs-kal-stitek-prehled{font-weight:700}',
    S + ' .hs-kal-karta{display:flex;flex-direction:column;overflow:hidden;min-width:0;background:#fff;border-radius:var(--hs-kal-radius);box-shadow:var(--hs-kal-stin);scroll-margin-top:90px}',
    S + ' .hs-kal-karta.hs-kal-zvyraznena{outline:3px solid var(--hs-kal-cihlova);outline-offset:2px}',
    S + ' .hs-kal-karta-obrazek{position:relative;aspect-ratio:16/9;background:var(--hs-kal-zelena-svetla)}',
    S + ' a.hs-kal-karta-obrazek{display:block;color:inherit;text-decoration:none;cursor:pointer}',
    S + ' a.hs-kal-karta-nazev{color:inherit;text-decoration:none}',
    S + ' a.hs-kal-karta-nazev:hover,' + S + ' a.hs-kal-karta-nazev:focus-visible{color:var(--hs-kal-zelena);text-decoration:underline}',
    S + ' .hs-kal-karta-obrazek img,' + S + ' .hs-kal-produkt-obrazek img{display:block;width:100%;height:100%;margin:0;object-fit:cover}',
    S + ' .hs-kal-zastupny{position:relative;display:grid;place-items:center;height:100%;overflow:hidden;color:#fff;' +
      'background:radial-gradient(circle at 85% 15%,rgba(255,255,255,.12) 0 18%,transparent 19%),radial-gradient(circle at 10% 95%,rgba(255,255,255,.08) 0 25%,transparent 26%),' +
      'linear-gradient(135deg,var(--hs-kal-zelena) 0%,var(--hs-kal-zelena-tmava) 100%)}',
    S + ' .hs-kal-zastupny-kruh{display:grid;place-items:center;width:38%;max-width:120px;aspect-ratio:1;border:2px solid rgba(255,255,255,.55);border-radius:50%}',
    S + ' .hs-kal-zastupny-kruh .hs-kal-ikona{width:56%;height:56%;stroke-width:1.5}',
    S + ' .hs-kal-zastupny-znacka{position:absolute;right:12px;bottom:8px;font-size:.72em;font-weight:700;letter-spacing:.06em;text-transform:uppercase;opacity:.85}',
    S + ' .hs-kal-zastupny-znacka::before{content:"● ";color:var(--hs-kal-cihlova)}',
    S + ' .hs-kal-datum{position:absolute;left:12px;bottom:-18px;min-width:58px;padding:6px 8px;text-align:center;color:#fff;background:var(--hs-kal-cihlova);' +
      'border-radius:10px;box-shadow:0 2px 6px rgba(0,0,0,.2);line-height:1.05}',
    S + ' .hs-kal-datum small{display:block;font-size:.7em;text-transform:uppercase;opacity:.9;color:inherit}',
    S + ' .hs-kal-datum strong{display:block;font-size:1.45em;color:inherit}',
    S + ' .hs-kal-datum span{font-size:.78em;text-transform:uppercase;letter-spacing:.03em}',
    S + ' .hs-kal-karta-telo{display:flex;flex:1;flex-direction:column;gap:6px;padding:26px 14px 14px}',
    S + ' .hs-kal-karta h3{margin:0;font-size:1.12em;line-height:1.25;color:var(--hs-kal-text)}',
    S + ' .hs-kal-termin{font-weight:600}',
    S + ' .hs-kal-misto{display:flex;gap:4px;color:var(--hs-kal-tlumeny)}',
    S + ' .hs-kal-misto .hs-kal-ikona{color:var(--hs-kal-zelena);margin-top:.1em}',
    S + ' .hs-kal-stitky{display:flex;flex-wrap:wrap;gap:6px;margin:2px 0 6px;padding:0}',
    S + ' .hs-kal-stitky li{display:inline-flex;align-items:center;gap:4px;margin:0;padding:2px 10px;font-size:.82em;font-weight:600;line-height:1.45;' +
      'color:var(--hs-kal-zelena-tmava);background:var(--hs-kal-zelena-svetla);border-radius:999px}',
    S + ' .hs-kal-stitky .hs-kal-ikona{color:var(--hs-kal-zelena)}',
    S + ' .hs-kal-stitky .hs-kal-rodiny{color:#7a4b00;background:#fff1cf}',
    S + ' .hs-kal-stitky .hs-kal-rodiny .hs-kal-ikona{color:#b36b00}',
    S + ' .hs-kal-stitky .hs-kal-pozor{color:#fff;background:var(--hs-kal-cihlova)}',
    S + ' .hs-kal-stitky .hs-kal-probiha{color:var(--hs-kal-cihlova);background:var(--hs-kal-cihlova-svetla)}',
    S + ' .hs-kal-stitky .hs-kal-obdobi{color:var(--hs-kal-zelena-tmava);background:var(--hs-kal-zelena-svetla)}',
    S + ' .hs-kal-karta-akce{display:grid;gap:8px;margin-top:auto}',
    S + ' .hs-kal-tlacitko{display:block;width:auto;padding:12px 16px;text-align:center;font-weight:700;line-height:1.3;color:#fff;background:var(--hs-kal-zelena);' +
      'border:0;border-radius:999px;text-decoration:none}',
    S + ' a.hs-kal-tlacitko:hover,' + S + ' a.hs-kal-tlacitko:focus{color:#fff;background:var(--hs-kal-zelena-tmava);text-decoration:none}',
    S + ' .hs-kal-tlacitko-obrys,' + S + ' .hs-kal-produkt a:hover .hs-kal-tlacitko-obrys{color:var(--hs-kal-zelena);background:#fff;border:2px solid var(--hs-kal-zelena);padding:10px 16px}',
    S + ' .hs-kal-male-akce{display:grid;grid-template-columns:1fr auto;gap:8px}',
    S + ' .hs-kal-male{display:inline-flex;align-items:center;justify-content:center;gap:6px;width:auto;min-height:40px;padding:6px 14px;font-size:.86em;white-space:nowrap;' +
      'font-weight:600;color:var(--hs-kal-zelena);background:var(--hs-kal-zelena-svetla);border:0;border-radius:999px;cursor:pointer}',
    S + ' .hs-kal-male:hover{color:var(--hs-kal-zelena);background:#d5e8db}',
    S + ' a.hs-kal-tlacitko-partner,' + S + ' a.hs-kal-tlacitko-partner:hover{display:grid;grid-template-columns:auto 1fr;align-items:center;column-gap:8px;padding:8px 14px;' +
      'text-align:left;font-weight:600;color:var(--hs-kal-text);background:#fff;border:1px solid var(--hs-kal-okraj)}',
    S + ' a.hs-kal-tlacitko-partner:hover{background:var(--hs-kal-pozadi)}',
    S + ' .hs-kal-tlacitko-partner .hs-kal-ikona{grid-row:span 2;color:var(--hs-kal-zelena);width:1.4em;height:1.4em}',
    S + ' .hs-kal-tlacitko-partner small{font-size:.74em;font-weight:400;color:var(--hs-kal-tlumeny)}',
    S + ' .hs-kal-oznaceni{margin:0;font-size:.72em;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:var(--hs-kal-tlumeny)}',
    S + ' .hs-kal-nabidka{display:grid;gap:2px;padding:10px 12px;font-size:.9em;background:var(--hs-kal-pozadi);border:1px dashed var(--hs-kal-okraj);border-radius:10px}',
    S + ' .hs-kal-nabidka a{font-weight:700}',
    S + ' .hs-kal-nabidka p:not(.hs-kal-oznaceni){color:var(--hs-kal-tlumeny)}',
    S + ' .hs-kal-produkt{background:#fffdf7;border:1px solid #efe7d2;box-shadow:none}',
    S + ' .hs-kal-produkt > a{display:flex;flex:1;flex-direction:column;color:inherit;text-decoration:none}',
    S + ' .hs-kal-produkt .hs-kal-oznaceni{padding:10px 14px 0}',
    S + ' .hs-kal-produkt-obrazek{aspect-ratio:16/9;margin:8px 14px 0;overflow:hidden;background:#fff;border-radius:10px}',
    S + ' .hs-kal-produkt-obrazek img{object-fit:contain}',
    S + ' .hs-kal-produkt .hs-kal-karta-telo{padding-top:10px}',
    S + ' .hs-kal-produkt .hs-kal-tlacitko{margin-top:auto}',
    S + ' .hs-kal-cena{font-weight:700;color:var(--hs-kal-cihlova)}',
    S + ' .hs-kal-cena s{font-weight:400;color:var(--hs-kal-tlumeny);text-decoration:line-through}',
    S + ' .hs-kal-karta.hs-kal-zrusena h3{text-decoration:line-through}',
    S + ' .hs-kal-info{margin:28px 0;padding:18px;text-align:center;color:var(--hs-kal-tlumeny);background:var(--hs-kal-pozadi);border-radius:var(--hs-kal-radius)}',
    S + ' .hs-kal-oznameni{position:fixed;left:50%;bottom:calc(20px + env(safe-area-inset-bottom));z-index:2147483000;margin:0;padding:10px 18px;color:#fff;' +
      'background:var(--hs-kal-text);border-radius:999px;transform:translateX(-50%);box-shadow:var(--hs-kal-stin)}',
    S + ' .hs-kal-paticka{margin-top:32px;padding-top:16px;font-size:.92em;color:var(--hs-kal-tlumeny);border-top:1px solid var(--hs-kal-okraj)}',
    S + ' .hs-kal-paticka p{margin:0 0 6px}',
    S + ' .hs-kal-drobne{font-size:.82em}',

    // širší obsah stránky (podle šířky bloku, ne okna – v Shoptetu bývá vedle obsahu menu)
    '@container hs-kal (min-width: 600px){' +
      S + ' .hs-kal-mrizka{grid-template-columns:repeat(2,minmax(0,1fr))}' +
      S + ' .hs-kal-filtry{padding:14px 0}' +
      S + ' .hs-kal-horni-radek{grid-template-columns:1fr}' +
      S + ' .hs-kal-prepinac{display:none}' +
      S + ' .hs-kal-panel{display:grid;grid-template-columns:1fr 1fr;padding:12px 0 0}' +
      S + ' .hs-kal-skupina:nth-child(2),' + S + ' .hs-kal-tlacitko-hotovo{grid-column:1/-1}' +
      S + ' .hs-kal-tlacitko-hotovo{justify-self:start;width:auto;min-width:300px;padding-left:28px;padding-right:28px}' +
      S + ' .hs-kal-datum-oblast{grid-template-columns:minmax(0,1fr) 330px;align-items:start}' +
      S + ' .hs-kal-vlastni{max-width:400px}' +
    '}',
    // 3 sloupce (6 dílků); když by v poslední řadě zůstala jediná karta, poslední 4 jdou 2×2
    '@container hs-kal (min-width: 860px){' +
      S + ' .hs-kal-mrizka{grid-template-columns:repeat(6,minmax(0,1fr))}' +
      S + ' .hs-kal-mrizka > *{grid-column:span 2}' +
      S + ' .hs-kal-mrizka > .hs-kal-siroka{grid-column:span 3}' +
      S + ' .hs-kal-panel{grid-template-columns:1fr 320px}' +
      S + ' .hs-kal-skupina:nth-child(1){grid-column:1}' +
      S + ' .hs-kal-skupina:nth-child(3){grid-column:2;grid-row:1;align-self:end}' +
    '}',
    // ---- Nová podoba (schválena 11. 12. 2026): ilustrace u typů, kraje jako tlačítka, PC filtry vlevo ----
    // Typy jako dlaždice s ilustracemi
    S + ' .hs-kal-cipy[data-hs-kal="cipy-typ"]{display:grid;grid-template-columns:repeat(auto-fill,minmax(92px,1fr));gap:8px}',
    S + ' [data-hs-kal="cipy-typ"] .hs-kal-cip{display:grid;grid-template-rows:56px auto auto;justify-items:center;align-content:start;gap:2px;width:100%;min-height:0;' +
      'padding:8px 6px 6px;border-radius:14px;border:2px solid var(--hs-kal-okraj);background:#fff;color:var(--hs-kal-text);font-size:15px;line-height:1.2;text-align:center}',
    S + ' [data-hs-kal="cipy-typ"] .hs-kal-cip:hover{border-color:var(--hs-kal-zelena)}',
    S + ' [data-hs-kal="cipy-typ"] .hs-kal-cip[aria-pressed="true"]{color:var(--hs-kal-zelena-tmava);background:var(--hs-kal-zelena-svetla);border-color:var(--hs-kal-zelena);box-shadow:0 0 0 1px var(--hs-kal-zelena)}',
    S + ' .hs-kal-cip-obr{display:grid;place-items:center;width:100%;height:56px}',
    S + ' .hs-kal-cip-obr .hs-kal-ikona{width:44px;height:44px;color:var(--hs-kal-zelena);stroke-width:1.5}',
    S + ' .hs-kal-cip-obr img{display:block;max-width:100%;max-height:56px;width:auto;height:auto;object-fit:contain}',
    S + ' [data-hs-kal="cipy-typ"] .hs-kal-cip-pocet{font-size:13px}',
    S + ' .hs-kal-popisek{font-size:18px}',
    S + ' .hs-kal-cipy-kraj .hs-kal-cip{min-height:40px;padding:4px 12px;font-size:15px}',
    // Sbalitelné skupiny Kdy? a Kde? (Renča 11. 12.: ať to není tak dlouhé)
    S + ' .hs-kal-sbal{display:flex;align-items:center;gap:8px;box-sizing:border-box;width:100%;max-width:100%;margin:0;padding:10px 14px;font:inherit;color:var(--hs-kal-text);text-align:left;background:#fff;border:2px solid var(--hs-kal-okraj);border-radius:12px;cursor:pointer;-webkit-tap-highlight-color:transparent}',
    S + ' .hs-kal-sbal:hover{border-color:var(--hs-kal-zelena)}',
    S + ' .hs-kal-sbal .hs-kal-popisek{margin:0}',
    S + ' .hs-kal-sbal-hodnota{margin-left:auto;font-weight:700;color:var(--hs-kal-zelena);text-align:right}',
    S + ' .hs-kal-sbal-sipka::after{content:"\\25BE";font-size:18px;color:var(--hs-kal-zelena)}',
    S + ' .hs-kal-sbal[aria-expanded="true"] .hs-kal-sbal-sipka::after{content:"\\25B4"}',
    S + ' .hs-kal-sbal-obsah{padding-top:10px}',
    S + ' .hs-kal-panel > .hs-kal-skupina,' + S + ' .hs-kal-sbal-obsah,' + S + ' .hs-kal-cipy{min-width:0;max-width:100%}',
    S + ' .hs-kal-panel > .hs-kal-skupina:nth-child(1){order:1}',
    S + ' .hs-kal-panel > .hs-kal-skupina:nth-child(3){order:2}',
    S + ' .hs-kal-panel > .hs-kal-skupina:nth-child(2){order:3}',
    S + ' .hs-kal-panel > .hs-kal-tlacitko-hotovo{order:4}',
    // Mobil: filtry hned vidět, typy i termíny v jednom posuvném řádku, žádný skrytý panel
    S + ' .hs-kal-prepinac{display:none}',
    S + ' .hs-kal-panel{display:grid;padding-top:12px}',
    S + ' .hs-kal-horni-radek{grid-template-columns:1fr}',
    '@container hs-kal (max-width: 599px){' +
      S + ' .hs-kal-cipy[data-hs-kal="cipy-typ"]{display:flex;flex-wrap:nowrap;overflow-x:auto;padding-bottom:6px;scroll-snap-type:x proximity}' +
      S + ' [data-hs-kal="cipy-typ"] .hs-kal-cip{flex:0 0 96px;scroll-snap-align:start}' +
      S + ' [data-hs-kal="cipy-kdy"],' + S + ' .hs-kal-cipy-kraj{flex-wrap:nowrap;overflow-x:auto;padding-bottom:6px}' +
      S + ' .hs-kal-minikal{max-width:none;margin-top:8px}' + S + ' .hs-kal-minikal-den{height:42px}' +
      S + ' .hs-kal-cipy[data-hs-kal="cipy-typ"],' + S + ' [data-hs-kal="cipy-kdy"],' + S + ' .hs-kal-cipy-kraj{-webkit-mask-image:linear-gradient(to right,#000 82%,transparent);mask-image:linear-gradient(to right,#000 82%,transparent);padding-right:28px}' +
      S + ' .hs-kal-tlacitko-hotovo{position:sticky;bottom:10px;z-index:5;box-shadow:0 4px 14px rgba(0,0,0,.18)}' +
    '}',
    // PC: filtry vlevo (sloupec 320 px, drží se při posouvání), akce vpravo
    '@container hs-kal (min-width: 960px){' +
      S + ' .hs-kal-rozvrh{display:grid;grid-template-columns:320px minmax(0,1fr);column-gap:28px;align-items:start}' +
      S + ' .hs-kal-rozvrh > .hs-kal-filtry{grid-column:1;grid-row:1 / span 4;position:sticky;top:12px;max-height:calc(100vh - 24px);overflow:auto;padding:16px;background:var(--hs-kal-pozadi);border:0;border-radius:var(--hs-kal-radius)}' +
      S + ' .hs-kal-rozvrh > .hs-kal-souhrn,' + S + ' .hs-kal-rozvrh > .hs-kal-seznam,' + S + ' .hs-kal-rozvrh > .hs-kal-paticka{grid-column:2}' +
      S + ' .hs-kal-rozvrh > .hs-kal-souhrn{margin-top:0}' +
      S + ' .hs-kal-panel{grid-template-columns:1fr!important}' +
      S + ' .hs-kal-skupina{grid-column:1!important;grid-row:auto!important}' +
      S + ' .hs-kal-datum-oblast{grid-template-columns:1fr!important}' +
      S + ' .hs-kal-minikal{max-width:none}' +
      S + ' .hs-kal-cipy[data-hs-kal="cipy-typ"]{grid-template-columns:repeat(3,minmax(0,1fr))}' + S + ' [data-hs-kal="cipy-typ"] .hs-kal-cip{font-size:14px;padding:6px 4px}' +
      S + ' [data-hs-kal="cipy-kdy"],' + S + ' .hs-kal-cipy-kraj{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px}' +
      S + ' .hs-kal-cipy-kraj .hs-kal-cip,' + S + ' [data-hs-kal="cipy-kdy"] .hs-kal-cip{flex-wrap:wrap;justify-content:center;gap:0 4px;width:100%;min-width:0;height:auto;min-height:40px;padding:5px 6px;font-size:13.5px;line-height:1.2;text-align:center;white-space:normal;overflow-wrap:anywhere;border-radius:14px}' +

      S + ' .hs-kal-tlacitko-hotovo{display:none}' +
      S + ' .hs-kal-mrizka{grid-template-columns:repeat(2,minmax(0,1fr))!important}' +
      S + ' .hs-kal-mrizka > *{grid-column:auto!important}' +
    '}',
    '@container hs-kal (min-width: 1240px){' +
      S + ' .hs-kal-mrizka{grid-template-columns:repeat(3,minmax(0,1fr))!important}' +
    '}',
    '@media (prefers-reduced-motion: no-preference){' + S + ' .hs-kal-karta{transition:transform .15s ease}' + S + ' .hs-kal-karta:hover{transform:translateY(-2px)}}'
  ].join('\n');

  function kostraHtml() {
    return '<div class="hs-kal-rozvrh">' +
      '<form class="hs-kal-filtry" role="search" onsubmit="return false">' +
        '<div class="hs-kal-horni-radek">' +
          '<label class="hs-kal-hledani"><span class="hs-kal-sr">Hledat akci</span>' +
            '<input type="search" data-hs-kal="hledat" placeholder="Hledat akci, město…" autocomplete="off" enterkeyhint="search"></label>' +
          '<button type="button" class="hs-kal-prepinac" data-hs-kal="prepinac" aria-expanded="false" aria-controls="hs-kal-panel">' +
            '<span>Filtry</span> <span class="hs-kal-pocet-filtru" data-hs-kal="pocet-filtru" hidden></span></button>' +
        '</div>' +
        '<div class="hs-kal-panel" id="hs-kal-panel" data-hs-kal="panel">' +
          '<div class="hs-kal-skupina">' +
            '<p class="hs-kal-popisek" id="hs-kal-popisek-typ">Co chcete vidět?</p>' +
            '<div class="hs-kal-cipy" role="group" aria-labelledby="hs-kal-popisek-typ" data-hs-kal="cipy-typ"></div>' +
          '</div>' +
          '<div class="hs-kal-skupina">' +
            '<button type="button" class="hs-kal-sbal" data-hs-kal="sbal-kdy" aria-expanded="false" aria-controls="hs-kal-obsah-kdy">' +
              '<span class="hs-kal-popisek" id="hs-kal-popisek-kdy">Kdy?</span>' +
              '<span class="hs-kal-sbal-hodnota" data-hs-kal="hodnota-kdy"></span><span class="hs-kal-sbal-sipka" aria-hidden="true"></span></button>' +
            '<div class="hs-kal-sbal-obsah" id="hs-kal-obsah-kdy" data-hs-kal="obsah-kdy" hidden>' +
            '<div class="hs-kal-cipy" role="group" aria-labelledby="hs-kal-popisek-kdy" data-hs-kal="cipy-kdy"></div>' +
            '<div class="hs-kal-datum-oblast">' +
              '<div class="hs-kal-radek-datum">' +
                '<label class="hs-kal-vyber"><span class="hs-kal-sr">Vybrat měsíc</span><select data-hs-kal="mesic"></select></label>' +
                '<div class="hs-kal-vlastni" data-hs-kal="vlastni" hidden>' +
                  '<label><span>Od</span> <input type="date" data-hs-kal="od"></label>' +
                  '<label><span>Do</span> <input type="date" data-hs-kal="do"></label>' +
                '</div>' +
              '</div>' +
              '<div class="hs-kal-minikal" data-hs-kal="minikal" aria-label="Náhled měsíce"></div>' +
            '</div>' +
            '</div>' +
          '</div>' +
          '<div class="hs-kal-skupina">' +
            '<button type="button" class="hs-kal-sbal" data-hs-kal="sbal-kraj" aria-expanded="false" aria-controls="hs-kal-obsah-kraj">' +
              '<span class="hs-kal-popisek" id="hs-kal-popisek-kraj">Kde?</span>' +
              '<span class="hs-kal-sbal-hodnota" data-hs-kal="hodnota-kraj"></span><span class="hs-kal-sbal-sipka" aria-hidden="true"></span></button>' +
            '<div class="hs-kal-sbal-obsah" id="hs-kal-obsah-kraj" data-hs-kal="obsah-kraj" hidden>' +
            '<div class="hs-kal-cipy hs-kal-cipy-kraj" role="group" aria-labelledby="hs-kal-popisek-kraj" data-hs-kal="cipy-kraj"></div>' +
            '</div>' +
            '<select data-hs-kal="kraj" hidden aria-hidden="true" tabindex="-1"><option value="">Všechny kraje</option></select>' +
          '</div>' +
          '<button type="button" class="hs-kal-tlacitko hs-kal-tlacitko-hotovo" data-hs-kal="hotovo">Zobrazit akce</button>' +
        '</div>' +
      '</form>' +
      '<div class="hs-kal-souhrn" data-hs-kal="souhrn">' +
        '<div class="hs-kal-souhrn-radek">' +
          '<p class="hs-kal-souhrn-pocet" aria-live="polite"><strong data-hs-kal="pocet"></strong> <span class="hs-kal-souhrn-pozn" data-hs-kal="pocet-pozn"></span></p>' +
          '<button type="button" class="hs-kal-odkaz" data-hs-kal="zrusit" hidden>Zrušit filtry</button>' +
        '</div>' +
        '<div class="hs-kal-vybrano" data-hs-kal="vybrano"></div>' +
        '<div class="hs-kal-mimo" data-hs-kal="mimo" aria-live="polite" hidden></div>' +
      '</div>' +
      '<div class="hs-kal-seznam" data-hs-kal="seznam"><p class="hs-kal-info">Načítám akce…</p></div>' +
      '<div class="hs-kal-paticka">' +
        '<p>Termíny se mohou změnit – před cestou si je prosím ověřte u pořadatele.</p>' +
        '<p class="hs-kal-drobne" data-hs-kal="partnerske" hidden>Některé odkazy jsou partnerské – pomáhají nám kalendář provozovat zdarma.</p>' +
        '<p class="hs-kal-drobne" data-hs-kal="aktualizace"></p>' +
      '</div>' +
      '</div>' +
      '<div class="hs-kal-oznameni" data-hs-kal="oznameni" role="status" aria-live="polite" hidden></div>';
  }

  // ---------- Spuštění v prohlížeči ----------
  function spust(okno) {
    var document = okno.document;
    var skript = document.currentScript;
    var zaklad = zakladZeSkriptu(skript && skript.src);

    function start() {
      var koren = document.getElementById(ID_KORENE);
      if (!koren || koren.getAttribute('data-hs-kal-spusteno')) return;
      koren.setAttribute('data-hs-kal-spusteno', '1');
      if (/[?&]hs-kal=vypnout\b/.test(okno.location.search)) return;
      var zakladDat = koren.getAttribute('data-zaklad') || zaklad;
      nactiLogiku(zakladDat, function (L) {
        if (!L) {
          koren.innerHTML = '<p style="padding:12px;text-align:center">Kalendář akcí se nepodařilo načíst. Zkuste stránku obnovit.</p>';
          return;
        }
        aplikace(okno, koren, L, zakladDat);
      });
    }

    function nactiLogiku(zakladDat, hotovo) {
      if (okno.KalendarLogika) return hotovo(okno.KalendarLogika);
      var s = document.createElement('script');
      s.src = zakladDat + 'logika.js';
      s.async = true;
      s.onload = function () { hotovo(okno.KalendarLogika || null); };
      s.onerror = function () { hotovo(null); };
      (document.head || document.documentElement).appendChild(s);
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
    else start();
  }

  function aplikace(okno, koren, L, zaklad) {
    var document = okno.document, location = okno.location, history = okno.history;
    var K = vytvor(L);
    var TYPY = L.TYPY, esc = L.esc;

    if (!document.getElementById('hs-kal-styly')) {
      var styl = document.createElement('style');
      styl.id = 'hs-kal-styly';
      styl.textContent = CSS;
      (document.head || document.documentElement).appendChild(styl);
    }
    koren.classList.add('hs-kal');
    koren.innerHTML = kostraHtml();

    function prvek(n) { return koren.querySelector('[data-hs-kal="' + n + '"]'); }
    var el = {
      hledat: prvek('hledat'), kraj: prvek('kraj'), mesic: prvek('mesic'), od: prvek('od'), do: prvek('do'),
      vlastni: prvek('vlastni'), cipyTyp: prvek('cipy-typ'), cipyKdy: prvek('cipy-kdy'), prepinac: prvek('prepinac'),
      panel: prvek('panel'), pocetFiltru: prvek('pocet-filtru'), hotovo: prvek('hotovo'), seznam: prvek('seznam'),
      pocet: prvek('pocet'), zrusit: prvek('zrusit'), aktualizace: prvek('aktualizace'), partnerske: prvek('partnerske'),
      oznameni: prvek('oznameni'), souhrn: prvek('souhrn'), pocetPozn: prvek('pocet-pozn'), vybrano: prvek('vybrano'),
      mimo: prvek('mimo'), minikal: prvek('minikal'), cipyKraj: prvek('cipy-kraj'),
      sbalKdy: prvek('sbal-kdy'), sbalKraj: prvek('sbal-kraj'), hodnotaKdy: prvek('hodnota-kdy'), hodnotaKraj: prvek('hodnota-kraj')
    };

    // „Dnes“ jde pro test přepsat: data-dnes="2026-12-01" nebo ?hs-kal-dnes=2026-12-01
    function dnes() {
      var p = new URLSearchParams(location.search).get('hs-kal-dnes') || koren.getAttribute('data-dnes') || '';
      var d = L.prectiDatum(p, false);
      if (!d || d.sCasem) return new Date();
      var t = new Date();
      d.datum.setHours(t.getHours(), t.getMinutes());
      return d.datum;
    }

    var atrReklama = koren.getAttribute('data-reklama-kazda');
    var reklamaKazda = atrReklama != null && atrReklama !== '' && !isNaN(+atrReklama) ? Math.max(0, +atrReklama | 0) : REKLAMA_KAZDA;
    var zdrojAkci = koren.getAttribute('data-akce') || zaklad + 'akce.json';
    var SOUBOR_MONETIZACE = zaklad + 'monetizace.json';
    var SOUBOR_PRODUKTU = zaklad + '../produkty/produkty.json';
    var SOUBORY_NABIDEK = [zaklad + 'nabidky.json', zaklad + '../nabidky/nabidky.json', zaklad + '../nabidky.json'];

    var pred = predvolba(koren.getAttribute('data-kraj'), koren.getAttribute('data-typ'), TYPY);
    // „Zrušit filtry“ vrátí stránku na její předvolbu (kraj/typ stránky)
    function vychoziStav() {
      var s = L.prazdnyStav();
      s.kraj = pred.kraj;
      s.typ = pred.typ;
      return s;
    }
    var stav = vychoziStav();
    var vlastniOtevreno = false;
    var akce = [], podleId = {};
    var mon = null, produkty = null, nabidky = null;

    // ---------- Ovládací prvky ----------
    function cip(atribut, hodnota, obsah) {
      return '<button type="button" class="hs-kal-cip" ' + atribut + '="' + esc(hodnota) + '" aria-pressed="false">' + obsah +
        ' <span class="hs-kal-cip-pocet"></span></button>';
    }
    el.cipyTyp.innerHTML = cip('data-typ', '', obrazekTypu('') + '<span>Vše</span>') + L.PORADI_TYPU.map(function (t) {
      return cip('data-typ', t, obrazekTypu(t) + '<span>' + esc(TYPY[t].nazev) + '</span>');
    }).join('') + cip('data-rodiny', '1', obrazekTypu('rodiny') + '<span>Pro rodiny</span>');
    el.cipyKdy.innerHTML = cip('data-kdy', '', 'Kdykoli') + L.KDY.map(function (k) {
      return cip('data-kdy', k[0], esc(k[1]));
    }).join('') + cip('data-kdy', 'vlastni', 'Vlastní termín');
    el.mesic.innerHTML = '<option value="">Vybrat měsíc…</option>' + L.mesiceDopredu(dnes(), 12).map(function (m) {
      return '<option value="' + m.hodnota + '">' + esc(m.nazev) + '</option>';
    }).join('');
    el.od.min = el.do.min = L.isoDen(dnes());

    function pocetAktivnich() {
      return (stav.typ ? 1 : 0) + (stav.rodiny ? 1 : 0) + (stav.kraj ? 1 : 0) + (L.filtrujeSeDatem(stav) ? 1 : 0);
    }
    // předvolba stránky se nepočítá jako filtr (tlačítko „Zrušit filtry“ se kvůli ní neukazuje)
    function nejakyFiltr() {
      return !!(stav.q || L.filtrujeSeDatem(stav) || stav.kraj !== pred.kraj || stav.typ !== pred.typ || stav.rodiny);
    }

    function ulozDoAdresy() {
      try {
        // do adresy jen to, co se liší od předvolby stránky („Všechny kraje“ na stránce kraje = kraj=)
        var s = Object.assign({}, stav);
        var qs = new URLSearchParams(L.adresaZeStavu(s));
        ['kraj', 'typ'].forEach(function (k) {
          if (pred[k] && stav[k] === pred[k]) qs.delete(k);
          else if (pred[k] && !stav[k]) qs.set(k, '');
        });
        history.replaceState(history.state, '', location.pathname + adresaSFiltry(location.search, qs.toString()) + location.hash);
      } catch (e) { /* např. v sandboxu – filtry jen nebudou v adrese */ }
    }

    function promitniStav() {
      if (el.hledat.value.trim() !== stav.q) el.hledat.value = stav.q;
      el.kraj.value = stav.kraj;
      if (stav.mesic && !el.mesic.querySelector('option[value="' + stav.mesic + '"]')) {
        var o = document.createElement('option');
        o.value = stav.mesic;
        o.textContent = stav.mesic;
        el.mesic.appendChild(o);
      }
      el.mesic.value = stav.mesic;
      el.od.value = stav.od;
      el.do.value = stav.do;
      var vlastni = vlastniOtevreno || !!(stav.od || stav.do);
      el.vlastni.hidden = !vlastni;
      el.cipyTyp.querySelectorAll('[data-typ]').forEach(function (b) {
        b.setAttribute('aria-pressed', String(b.getAttribute('data-typ') === stav.typ));
      });
      el.cipyTyp.querySelectorAll('[data-rodiny]').forEach(function (b) {
        b.setAttribute('aria-pressed', String(!!stav.rodiny));
      });
      el.cipyKdy.querySelectorAll('[data-kdy]').forEach(function (b) {
        var k = b.getAttribute('data-kdy');
        var aktivni = k === 'vlastni' ? vlastni : k === '' ? !L.filtrujeSeDatem(stav) && !vlastni : k === stav.kdy;
        b.setAttribute('aria-pressed', String(aktivni));
      });
      var vybranyKdy = el.cipyKdy.querySelector('[aria-pressed="true"]');
      el.hodnotaKdy.textContent = stav.mesic && el.mesic.selectedIndex > 0 ? el.mesic.options[el.mesic.selectedIndex].text
        : vybranyKdy ? (vybranyKdy.firstChild && vybranyKdy.firstChild.nodeType === 3 ? vybranyKdy.firstChild.nodeValue : vybranyKdy.textContent).replace(/\(\d+\)/, '').trim() : 'Kdykoli';
      el.hodnotaKraj.textContent = stav.kraj ? stav.kraj.replace(/^Hlavní město /, '').replace(/^Kraj /, '').replace(/ kraj$/, '') : 'Celá ČR';
      var n = pocetAktivnich();
      el.pocetFiltru.hidden = !n;
      el.pocetFiltru.textContent = n;
      el.zrusit.hidden = !nejakyFiltr();
    }

    function zmena() {
      mesicNahledu = null; // náhled měsíce se vrátí na zvolený termín
      promitniStav();
      ulozDoAdresy();
      vykresli(true);
    }

    // Počty v závorkách vždy podle ostatních zvolených filtrů (kraj podle typu, termínu a hledání,
    // typ podle kraje…), aby číslo sedělo s tím, co se po výběru ukáže.
    function naplnKraje(ted) {
      var pocitane = L.filtruj(akce, K.stavBez(stav, 'kraj'), ted || dnes());
      el.kraj.innerHTML = '<option value="">Všechny kraje (' + pocitane.length + ')</option>' + K.seradKraje(akce, stav.kraj, pocitane).map(function (k) {
        return '<option value="' + esc(k.nazev) + '">' + esc(k.nazev) + ' (' + k.pocet + ')</option>';
      }).join('');
      el.kraj.value = stav.kraj;
      var kratce = function (k) { return k.replace(/^Hlavní město /, '').replace(/^Kraj /, '').replace(/ kraj$/, ''); };
      el.cipyKraj.innerHTML = cip('data-kraj-cip', '', '<span>Celá ČR</span>') + K.seradKraje(akce, stav.kraj, pocitane).map(function (k) {
        return cip('data-kraj-cip', k.nazev, '<span>' + esc(kratce(k.nazev)) + '</span>');
      }).join('');
      el.cipyKraj.querySelectorAll('[data-kraj-cip]').forEach(function (b) {
        var k = b.getAttribute('data-kraj-cip');
        b.setAttribute('aria-pressed', String(k === (stav.kraj || '')));
        nastavPocetCipu(b, k ? pocitane.filter(function (a) { return a.kraj === k; }).length : pocitane.length);
      });
    }

    function nastavPocetCipu(b, n) {
      var span = b.querySelector('.hs-kal-cip-pocet');
      if (span) span.textContent = n == null ? '' : '(' + n + ')';
      if (n === 0) b.setAttribute('data-prazdny', '1'); else b.removeAttribute('data-prazdny');
    }

    function aktualizujPocty(ted) {
      naplnKraje(ted);
      var bezTypu = L.filtruj(akce, K.stavBez(stav, 'typ'), ted);
      el.cipyTyp.querySelectorAll('[data-typ]').forEach(function (b) {
        var t = b.getAttribute('data-typ');
        nastavPocetCipu(b, t ? bezTypu.filter(function (a) { return a._typy.indexOf(t) >= 0; }).length : bezTypu.length);
      });
      var bezRodin = L.filtruj(akce, K.stavBez(stav, 'rodiny'), ted);
      el.cipyTyp.querySelectorAll('[data-rodiny]').forEach(function (b) {
        nastavPocetCipu(b, bezRodin.filter(function (a) { return a.pro_rodiny; }).length);
      });
      var bezData = K.stavBez(stav, 'datum');
      el.cipyKdy.querySelectorAll('[data-kdy]').forEach(function (b) {
        var k = b.getAttribute('data-kdy');
        if (k === 'vlastni') return nastavPocetCipu(b, null);
        var s = Object.assign({}, bezData, { kdy: k });
        nastavPocetCipu(b, L.filtruj(akce, s, ted).length);
      });
    }

    // ---------- Náhled měsíce ----------
    var mesicNahledu = null; // null = podle zvoleného termínu (jinak měsíc vybraný šipkami)
    function zobrazenyMesic(ted) {
      if (mesicNahledu) return mesicNahledu;
      var r = L.rozsahData(stav, ted);
      var d = r && r.od > ted && r.od.getFullYear() < 9999 ? r.od : ted;
      return new Date(d.getFullYear(), d.getMonth(), 1);
    }

    function vykresliNahled(ted) {
      if (!el.minikal) return;
      var m = zobrazenyMesic(ted);
      var dnesZ = L.zacatekDne(ted);
      var prvniMesic = new Date(dnesZ.getFullYear(), dnesZ.getMonth(), 1);
      var r = L.rozsahData(stav, ted);
      var dny = K.dnyMesice(L.filtruj(akce, K.stavBez(stav, 'datum'), ted), m.getFullYear(), m.getMonth());
      var html = '<div class="hs-kal-minikal-hlava">' +
        '<button type="button" class="hs-kal-minikal-sipka" data-hs-kal-mesic="-1" aria-label="Předchozí měsíc"' + (m <= prvniMesic ? ' disabled' : '') + '>‹</button>' +
        '<span>' + esc(MESICE[m.getMonth()] + ' ' + m.getFullYear()) + '</span>' +
        '<button type="button" class="hs-kal-minikal-sipka" data-hs-kal-mesic="1" aria-label="Další měsíc">›</button>' +
        '</div><div class="hs-kal-minikal-mrizka">' +
        DNY_ZKR.map(function (d) { return '<span class="hs-kal-minikal-dt" aria-hidden="true">' + d + '</span>'; }).join('');
      var posun = (m.getDay() + 6) % 7; // pondělí = 0
      for (var i = 0; i < posun; i++) html += '<span></span>';
      dny.forEach(function (x) {
        var tridy = ['hs-kal-minikal-den'];
        var minuly = x.den < dnesZ;
        if (x.pocet && !minuly) tridy.push('hs-kal-ma-akce');
        if (L.isoDen(x.den) === L.isoDen(dnesZ)) tridy.push('hs-kal-dnes');
        if (r && x.den >= r.od && x.den <= r.do && !minuly) {
          var kraj = L.isoDen(x.den) === L.isoDen(r.od) || L.isoDen(x.den) === L.isoDen(r.do) ||
            (L.isoDen(x.den) === L.isoDen(dnesZ) && r.od < dnesZ);
          tridy.push(kraj ? 'hs-kal-kraj-rozsahu' : 'hs-kal-v-rozsahu');
        }
        var popis = x.den.getDate() + '. ' + (x.den.getMonth() + 1) + '.: ' + (x.pocet ? K.sklonujAkce(x.pocet) : 'žádná akce');
        html += '<button type="button" class="' + tridy.join(' ') + '" data-hs-kal-den="' + L.isoDen(x.den) + '"' +
          (minuly ? ' disabled' : '') + ' title="' + esc(popis) + '" aria-label="' + esc(popis) + '">' + x.den.getDate() + '</button>';
      });
      html += '</div><p class="hs-kal-minikal-napoveda">Tečka = den s akcí. Klikněte na den, pro rozsah od–do pak na druhý den.</p>';
      el.minikal.innerHTML = html;
    }

    if (el.minikal) {
      el.minikal.addEventListener('click', function (e) {
        var sipka = e.target.closest('[data-hs-kal-mesic]');
        var ted = dnes();
        if (sipka) {
          var m = zobrazenyMesic(ted);
          mesicNahledu = new Date(m.getFullYear(), m.getMonth() + (+sipka.getAttribute('data-hs-kal-mesic')), 1);
          vykresliNahled(ted);
          return;
        }
        var b = e.target.closest('[data-hs-kal-den]');
        if (!b || b.disabled) return;
        var den = b.getAttribute('data-hs-kal-den');
        var drzetMesic = mesicNahledu;
        // druhé kliknutí na pozdější den = konec rozsahu
        if (stav.od && stav.od === stav.do && den > stav.od && !stav.kdy && !stav.mesic) {
          stav.do = den;
        } else {
          stav.kdy = stav.mesic = '';
          stav.od = stav.do = den;
        }
        vlastniOtevreno = true;
        zmena();
        if (drzetMesic) { mesicNahledu = drzetMesic; vykresliNahled(ted); }
      });
    }

    // ---------- Souhrn: počet, co je vybráno, výsledky mimo filtry ----------
    function aktualizujSouhrn(vysledek, ted) {
      var seznam = vysledek.length ? L.sestavSeznam(vysledek, stav, ted) : null;
      var sezonnich = seznam ? seznam.dlouhodobe.length : 0;
      el.pocetPozn.textContent = sezonnich && sezonnich < vysledek.length
        ? '(z toho ' + sezonnich + (sezonnich === 1 ? ' sezónní či dlouhodobá' : sezonnich <= 4 ? ' sezónní a dlouhodobé' : ' sezónních a dlouhodobých') + ' – dole pod seznamem)'
        : sezonnich ? '(sezónní a dlouhodobé akce)' : '';
      var popisy = K.popisFiltru(stav, ted);
      el.vybrano.innerHTML = '<span class="hs-kal-vybrano-popisek">Vybráno:</span>' + (popisy.length
        ? popisy.map(function (p) {
          return '<button type="button" class="hs-kal-stitek-filtru" data-hs-kal-zrus="' + p.klic + '" aria-label="Zrušit filtr ' + esc(p.text) + '">' +
            esc(p.text) + ' <b aria-hidden="true">×</b></button>';
        }).join('')
        : '<span>všechny nadcházející akce</span>');
      // hledání: kolik akcí odpovídá textu mimo zvolené filtry
      var mimo = 0;
      if (stav.q && (stav.typ || stav.rodiny || stav.kraj || L.filtrujeSeDatem(stav))) {
        var s = L.prazdnyStav();
        s.q = stav.q;
        mimo = L.filtruj(akce, s, ted).length - vysledek.length;
      }
      el.mimo.hidden = mimo <= 0;
      el.mimo.innerHTML = mimo > 0
        ? '<span>Pro „' + esc(stav.q) + '“ ' + (mimo >= 2 && mimo <= 4 ? 'jsou' : 'je') + ' mimo zvolené filtry ještě <strong>' + esc(K.sklonujAkce(mimo)) + '</strong>.</span>' +
          '<button type="button" data-hs-kal="hledat-vse">Hledat ve všech akcích</button>'
        : '';
      el.hotovo.textContent = vysledek.length ? 'Zobrazit ' + K.sklonujAkce(vysledek.length) : 'Žádná akce – upravte filtry';
    }

    function blikni() {
      el.souhrn.classList.remove('hs-kal-blik');
      void el.souhrn.offsetWidth;
      el.souhrn.classList.add('hs-kal-blik');
      clearTimeout(blikni.t);
      blikni.t = setTimeout(function () { el.souhrn.classList.remove('hs-kal-blik'); }, 700);
    }

    el.souhrn.addEventListener('click', function (e) {
      var z = e.target.closest('[data-hs-kal-zrus]');
      if (z) {
        var klic = z.getAttribute('data-hs-kal-zrus');
        if (klic === 'datum') { stav.kdy = stav.mesic = stav.od = stav.do = ''; vlastniOtevreno = false; }
        else stav[klic] = '';
        zmena();
        return;
      }
      if (e.target.closest('[data-hs-kal="hledat-vse"]')) {
        var q = stav.q;
        stav = L.prazdnyStav();
        stav.q = q;
        vlastniOtevreno = false;
        zmena();
      }
    });

    function vlozJsonLd() {
      var stary = document.getElementById('hs-kal-jsonld');
      if (stary) stary.remove();
      if (!akce.length) return;
      var s = document.createElement('script');
      s.type = 'application/ld+json';
      s.id = 'hs-kal-jsonld';
      var kanonicka = document.querySelector('link[rel="canonical"]');
      // na stránce kraje/typu jen akce, které stránka ukazuje
      var akceStranky = pred.kraj || pred.typ ? L.filtruj(akce, vychoziStav(), dnes()) : akce;
      if (!akceStranky.length) return;
      s.textContent = K.jsonLdText(K.jsonLd(akceStranky, dnes(), document.title ? String(document.title).split('|')[0].trim() : '',
        kanonicka ? kanonicka.href : location.origin + location.pathname));
      (document.head || document.documentElement).appendChild(s);
    }

    // ---------- Vykreslení ----------
    function vykresli(odUzivatele) {
      var ted = dnes();
      var vysledek = L.filtruj(akce, stav, ted);
      el.pocet.textContent = K.souhrnText(vysledek.length, nejakyFiltr());
      aktualizujSouhrn(vysledek, ted);
      aktualizujPocty(ted);
      vykresliNahled(ted);
      if (odUzivatele) blikni();
      if (!vysledek.length) {
        el.seznam.innerHTML = '<p class="hs-kal-info">' + (akce.length
          ? 'Pro zvolené filtry jsme nenašli žádnou akci. Zkuste jiný termín, kraj nebo typ – nebo filtry zrušte.'
          : 'Zatím tu nejsou žádné nadcházející akce. Mrkněte sem brzy znovu.') + '</p>';
      } else {
        el.seznam.innerHTML = K.seznamHtml(vysledek, { ted: ted, stav: stav, mon: mon, produkty: produkty, nabidky: nabidky, reklamaKazda: reklamaKazda, hostitel: location.hostname });
      }
      // Místa pro reklamu jsou po každém vykreslení nová (prázdná) – kód reklamy se do nich vloží
      // v posluchači této události (viz README).
      var reklamy = Array.prototype.slice.call(el.seznam.querySelectorAll('.hs-kal-reklama'));
      var udalost;
      try {
        udalost = new okno.CustomEvent('hs-kalendar:vykresleno', { bubbles: true, detail: { reklamy: reklamy, pocet: vysledek.length } });
      } catch (e) {
        udalost = document.createEvent('CustomEvent');
        udalost.initCustomEvent('hs-kalendar:vykresleno', true, false, { reklamy: reklamy, pocet: vysledek.length });
      }
      koren.dispatchEvent(udalost);
      vlozAdsense(reklamy);
    }

    function vlozAdsense(reklamy) {
      if (!reklamy.length || koren.getAttribute('data-adsense') === '0') return;
      var knihovna = document.querySelector('script[src*="pagead2.googlesyndication.com/pagead/js/adsbygoogle.js"]');
      if (!knihovna) return;
      var klient = koren.getAttribute('data-adsense-klient') || ADSENSE_KLIENT;
      var slot = koren.getAttribute('data-adsense-slot') || ADSENSE_SLOT;
      reklamy.forEach(function (misto) {
        if (misto.querySelector('ins.adsbygoogle')) return;
        misto.classList.add('hs-kal-reklama-adsense');
        misto.innerHTML = '<p class="hs-kal-reklama-stitek">Reklama</p>' +
          '<ins class="adsbygoogle" style="display:block;text-align:center" data-ad-layout="in-article" data-ad-format="fluid"' +
          ' data-ad-client="' + esc(klient) + '" data-ad-slot="' + esc(slot) + '"></ins>';
        try { (okno.adsbygoogle = okno.adsbygoogle || []).push({}); } catch (e) { /* blokátor reklam apod. */ }
      });
    }

    // Nefunkční obrázek → jednotný zástupný obrázek s ikonou typu
    el.seznam.addEventListener('error', function (e) {
      var img = e.target;
      if (!img || img.tagName !== 'IMG') return;
      if (img.classList.contains('hs-kal-plakat-pozadi')) { img.remove(); return; }
      if (img.classList.contains('hs-kal-plakat')) {
        var ram = img.parentNode;
        ram.classList.remove('hs-kal-s-plakatem');
        var poz = ram.querySelector('.hs-kal-plakat-pozadi');
        if (poz) poz.remove();
      }
      var obal = img.closest('[data-typ]');
      var typ = obal ? obal.getAttribute('data-typ') : 'ostatni';
      var div = document.createElement('div');
      div.innerHTML = prefixujTridy(L.zastupnyObrazek(typ));
      img.parentNode.replaceChild(div.firstChild, img);
    }, true);

    // ---------- Přidat do kalendáře, sdílet ----------
    var casovacOznameni;
    function oznam(text) {
      el.oznameni.textContent = text;
      el.oznameni.hidden = false;
      clearTimeout(casovacOznameni);
      casovacOznameni = setTimeout(function () { el.oznameni.hidden = true; }, 2600);
    }

    function stahniIcs(a) {
      var blob = new Blob([L.ics(a, new Date())], { type: 'text/calendar;charset=utf-8' });
      var odkaz = document.createElement('a');
      odkaz.href = URL.createObjectURL(blob);
      odkaz.download = L.nazevSouboru(a);
      odkaz.hidden = true;
      koren.appendChild(odkaz);
      odkaz.click();
      setTimeout(function () { URL.revokeObjectURL(odkaz.href); odkaz.remove(); }, 1000);
    }

    function zkopiruj(text) {
      if (okno.navigator.clipboard && okno.isSecureContext) return okno.navigator.clipboard.writeText(text);
      return new Promise(function (ok, chyba) {
        var t = document.createElement('textarea');
        t.value = text;
        t.setAttribute('readonly', '');
        t.style.position = 'fixed';
        t.style.opacity = '0';
        koren.appendChild(t);
        t.select();
        try { document.execCommand('copy') ? ok() : chyba(); } catch (e) { chyba(e); }
        t.remove();
      });
    }

    function sdilej(a) {
      var url = location.origin + location.pathname + '#' + K.idKarty(a);
      var data = { title: a.nazev, text: a.nazev + ' – ' + L.formatTermin(a, dnes()), url: url };
      if (okno.navigator.share) {
        okno.navigator.share(data).catch(function () {});
        return;
      }
      zkopiruj(url).then(function () { oznam('Odkaz zkopírován do schránky'); },
        function () { okno.prompt('Zkopírujte odkaz:', url); });
    }

    el.seznam.addEventListener('click', function (e) {
      var b = e.target.closest('button[data-hs-kal-akce]');
      if (!b) return;
      var a = podleId[b.getAttribute('data-id')];
      if (!a) return;
      if (b.getAttribute('data-hs-kal-akce') === 'ics') stahniIcs(a);
      else sdilej(a);
    });

    // ---------- Události filtrů ----------
    var casovac;
    el.hledat.addEventListener('input', function () {
      clearTimeout(casovac);
      casovac = setTimeout(function () {
        stav.q = el.hledat.value.trim();
        el.zrusit.hidden = !nejakyFiltr();
        ulozDoAdresy();
        vykresli(true);
      }, 200);
    });
    // Enter ve vyhledávání = přejít na výsledky
    el.hledat.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      clearTimeout(casovac);
      stav.q = el.hledat.value.trim();
      ulozDoAdresy();
      zmena();
      el.souhrn.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    el.kraj.addEventListener('change', function () { stav.kraj = el.kraj.value; zmena(); });
    [[el.sbalKdy, 'obsah-kdy'], [el.sbalKraj, 'obsah-kraj']].forEach(function (x) {
      x[0].addEventListener('click', function () {
        var otevrit = x[0].getAttribute('aria-expanded') !== 'true';
        x[0].setAttribute('aria-expanded', String(otevrit));
        prvek(x[1]).hidden = !otevrit;
      });
    });
    el.cipyKraj.addEventListener('click', function (e) {
      var b = e.target.closest('[data-kraj-cip]');
      if (!b) return;
      stav.kraj = b.getAttribute('data-kraj-cip');
      zmena();
    });
    el.cipyTyp.addEventListener('click', function (e) {
      var r = e.target.closest('[data-rodiny]');
      if (r) {
        stav.rodiny = stav.rodiny ? '' : '1';
        zmena();
        return;
      }
      var b = e.target.closest('[data-typ]');
      if (!b) return;
      stav.typ = b.getAttribute('data-typ');
      zmena();
    });
    function vymazDatum() { stav.kdy = stav.mesic = stav.od = stav.do = ''; }
    el.cipyKdy.addEventListener('click', function (e) {
      var b = e.target.closest('[data-kdy]');
      if (!b) return;
      var k = b.getAttribute('data-kdy');
      vymazDatum();
      vlastniOtevreno = k === 'vlastni';
      if (k !== 'vlastni') stav.kdy = k;
      zmena();
      if (vlastniOtevreno) el.od.focus();
    });
    el.mesic.addEventListener('change', function () {
      vymazDatum();
      vlastniOtevreno = false;
      stav.mesic = el.mesic.value;
      zmena();
    });
    function zmenaRozsahu() {
      stav.kdy = stav.mesic = '';
      stav.od = el.od.value;
      stav.do = el.do.value;
      if (stav.od) el.do.min = stav.od;
      zmena();
    }
    el.od.addEventListener('change', zmenaRozsahu);
    el.do.addEventListener('change', zmenaRozsahu);
    el.zrusit.addEventListener('click', function () {
      stav = vychoziStav();
      vlastniOtevreno = false;
      zmena();
    });

    // Mobil: filtry v rozbalovacím panelu
    function nastavPanel(otevrit) {
      el.prepinac.setAttribute('aria-expanded', String(otevrit));
      el.panel.classList.toggle('hs-kal-otevreno', otevrit);
    }
    el.prepinac.addEventListener('click', function () {
      nastavPanel(el.prepinac.getAttribute('aria-expanded') !== 'true');
    });
    el.hotovo.addEventListener('click', function () {
      nastavPanel(false);
      blikni();
      el.souhrn.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });

    // ---------- Návrat z detailu akce („zpět“) na stejnou kartu ----------
    // Seznam se načítá až po otevření stránky. Když prohlížeč stránku nemá schovanou v paměti
    // (bfcache), posune ji dřív, než jsou karty hotové, a skončí jinde (Renča 24. 12. 2026).
    // Proto si při odchodu zapamatujeme kartu a její polohu v okně a po návratu ji tam vrátíme.
    // Ukládá se k záznamu v historii panelu (history.state) – bez cookies a bez úložiště prohlížeče.
    var navrat = (function () {
      var KLIC = 'hsKalNavrat', TRVANI = 6000, STROP = 20000;
      var kliknuta = null, cil = null, konec = 0, casovacNavratu = null;
      var VSTUPY = ['wheel', 'touchstart', 'mousedown', 'keydown'];
      function karty() { return Array.prototype.slice.call(el.seznam.querySelectorAll('article.hs-kal-karta')); }
      function odkaz(k) { var o = k.querySelector('a[href]'); return o ? o.getAttribute('href') : ''; }

      function uloz() {
        try {
          if (cil) return; // odchod dřív, než se poloha stihla vrátit – platí ta původní
          var vse = karty();
          var k = kliknuta && vse.indexOf(kliknuta) >= 0 ? kliknuta : vse.filter(function (x) {
            var r = x.getBoundingClientRect();
            return r.height && r.bottom > 0 && r.top < okno.innerHeight;
          })[0];
          var z = { y: Math.round(okno.pageYOffset) };
          if (k) {
            // stejná akce může být v seznamu víckrát (více dnů) → odkaz + pořadí výskytu
            z.odkaz = odkaz(k);
            z.vyskyt = vse.slice(0, vse.indexOf(k)).filter(function (x) { return odkaz(x) === z.odkaz; }).length;
            z.odsazeni = Math.round(k.getBoundingClientRect().top);
          }
          var d = el.seznam.querySelector('details.hs-kal-dlouhodobe');
          z.dlouhodobe = !!(d && d.open);
          var s = Object.assign({}, history.state);
          s[KLIC] = z;
          history.replaceState(s, '');
        } catch (e) { /* historie není dostupná – chová se jako dřív */ }
      }

      function ukonci() {
        if (!cil) return;
        cil = null;
        clearTimeout(casovacNavratu);
        VSTUPY.forEach(function (u) { okno.removeEventListener(u, ukonci, true); });
        try { history.scrollRestoration = 'auto'; } catch (e) { /* starší prohlížeč */ }
      }

      function srovnej() {
        if (!cil) return;
        var k = cil.odkaz ? karty().filter(function (x) { return odkaz(x) === cil.odkaz; })[cil.vyskyt] : null;
        var y = k ? okno.pageYOffset + k.getBoundingClientRect().top - cil.odsazeni : cil.y;
        if (Math.abs(y - okno.pageYOffset) > 1) {
          try { okno.scrollTo({ top: y, behavior: 'instant' }); } catch (e) { okno.scrollTo(0, y); }
        }
      }

      function hlidej() {
        if (!cil) return;
        srovnej();
        // reklamy a obrázky nad kartou se načítají postupně – chvíli polohu držíme
        if (Date.now() > konec && document.readyState === 'complete') return ukonci();
        casovacNavratu = setTimeout(hlidej, 100);
      }

      // po načtení stránky: vrací se návštěvník tlačítkem zpět/vpřed?
      function priprav() {
        try {
          var n = okno.performance.getEntriesByType('navigation')[0];
          if (!n || n.type !== 'back_forward') return;
          cil = (history.state && history.state[KLIC]) || null;
          if (!cil) return;
          history.scrollRestoration = 'manual'; // ať se s námi prohlížeč nepřetahuje
          // jakmile začne návštěvník sám posouvat, dál do toho nezasahujeme
          VSTUPY.forEach(function (u) { okno.addEventListener(u, ukonci, { capture: true, passive: true }); });
          setTimeout(ukonci, STROP);
        } catch (e) { cil = null; }
      }

      // po každém vykreslení seznamu; vrací true, když se poloha obnovuje
      function obnov() {
        if (!cil) return false;
        var d = el.seznam.querySelector('details.hs-kal-dlouhodobe');
        if (d && cil.dlouhodobe) d.open = true;
        konec = Date.now() + TRVANI;
        clearTimeout(casovacNavratu);
        hlidej();
        return true;
      }

      el.seznam.addEventListener('click', function (e) {
        var o = e.target.closest('a[href]');
        kliknuta = o ? o.closest('article.hs-kal-karta') : null;
        if (kliknuta) uloz();
      });
      // posouvání po kliknutí (např. detail otevřený v nové záložce) → platí nová poloha
      okno.addEventListener('scroll', function () { kliknuta = null; }, { passive: true });
      okno.addEventListener('pagehide', function () { if (!kliknuta) uloz(); });
      return { priprav: priprav, obnov: obnov };
    })();

    // ---------- Start ----------
    navrat.priprav();
    stav = pocatecniStav(L, location.search, pred);
    promitniStav();

    function nactiJson(adresa) {
      // bez cookies: credentials 'omit'
      return okno.fetch(adresa, { cache: 'no-cache', credentials: 'omit' }).then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      });
    }
    function volitelne(adresa) { return nactiJson(adresa).catch(function () { return null; }); }
    function prvniExistujici(adresy) {
      return adresy.reduce(function (p, adresa) {
        return p.then(function (v) { return v || volitelne(adresa); });
      }, Promise.resolve(null));
    }

    var monetizaceHotova = volitelne(SOUBOR_MONETIZACE).then(function (m) {
      mon = m;
      if (!L.monetizaceZapnuta(mon)) return;
      el.partnerske.hidden = false;
      return Promise.all([
        mon.eshop !== false ? volitelne(SOUBOR_PRODUKTU).then(function (d) { produkty = d; }) : null,
        mon.nabidky !== false ? prvniExistujici(SOUBORY_NABIDEK).then(function (d) { nabidky = d; }) : null
      ]);
    });

    Promise.all([nactiJson(zdrojAkci), koren.getAttribute('data-prehledy') === '0' ? null : volitelne(zaklad + 'prehledy.json')])
      .then(function (vysledky) {
        var data = vysledky[0];
        var prehledy = vysledky[1] && Array.isArray(vysledky[1].prehledy) ? vysledky[1].prehledy : [];
        if (prehledy.length) {
          data = Object.assign({}, data, { akce: (data.akce || []).concat(prehledy.map(function (p) {
            return Object.assign({}, p, { prehled: true, typy: ['prehled'] });
          })) });
        }
        akce = L.pripravAkce(data, dnes());
        podleId = {};
        akce.forEach(function (a) { podleId[a.id] = a; });
        naplnKraje();
        promitniStav();
        vlozJsonLd();
        if (data.aktualizovano) {
          var d = new Date(data.aktualizovano);
          if (!isNaN(d)) {
            el.aktualizace.textContent = 'Seznam aktualizován ' + d.getDate() + '. ' + (d.getMonth() + 1) + '. ' +
              d.getFullYear() + ' v ' + L.cas(d) + '.';
          }
        }
        // s monetizací vykreslíme jednou (žádné poskočení stránky), nejdéle ale po 1,5 s
        var monetizaceDorazila = false;
        monetizaceHotova.then(function () { monetizaceDorazila = true; });
        return Promise.race([monetizaceHotova, new Promise(function (ok) { setTimeout(ok, 1500); })]).then(function () {
          var predMonetizaci = !monetizaceDorazila;
          vykresli();
          navrat.obnov();
          if (predMonetizaci) {
            return monetizaceHotova.then(function () {
              if (!L.monetizaceZapnuta(mon)) return;
              vykresli();
              navrat.obnov();
            });
          }
        });
      })
      .then(function () {
        // sdílený odkaz na konkrétní akci (#hs-kal-akce-…, i starší #akce-…)
        var h = decodeURIComponent(location.hash.slice(1) || '');
        if (!h || navrat.obnov()) return;
        var cil = koren.querySelector('[id="' + h.replace(/"/g, '') + '"]') ||
          (h.indexOf('akce-') === 0 ? koren.querySelector('[id="hs-kal-' + h.replace(/"/g, '') + '"]') : null);
        if (cil) {
          var obal = cil.closest('details');
          if (obal) obal.open = true;
          cil.classList.add('hs-kal-zvyraznena');
          cil.scrollIntoView({ block: 'center' });
        }
      })
      .catch(function () {
        el.seznam.innerHTML = '<p class="hs-kal-info">Akce se nepodařilo načíst. Zkontrolujte připojení k internetu a zkuste stránku obnovit.</p>';
      });
  }

  return {
    VYCHOZI_ZAKLAD: VYCHOZI_ZAKLAD,
    REKLAMA_KAZDA: REKLAMA_KAZDA,
    KLICE_FILTRU: KLICE_FILTRU,
    CSS: CSS,
    zakladZeSkriptu: zakladZeSkriptu,
    prefixujTridy: prefixujTridy,
    adresaSFiltry: adresaSFiltry,
    predvolba: predvolba,
    pocatecniStav: pocatecniStav,
    rozlozSkupinu: rozlozSkupinu,
    sirokeVMrizce: sirokeVMrizce,
    kostraHtml: kostraHtml,
    vytvor: vytvor,
    spust: spust
  };
});
