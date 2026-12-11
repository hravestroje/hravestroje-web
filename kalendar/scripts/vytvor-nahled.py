# Vytvoří kalendar/hs-kalendar-nahled.js – zkušební podobu kalendáře (návrh 11. 12. 2026):
# Honzovy ilustrace u typů, na PC filtry vlevo a akce vpravo, v mobilu filtry hned vidět.
# Vychází z hs-kalendar.js, živý kalendář se nemění. Kontejner: <div id="hs-kalendar-nahled"></div>
import re, pathlib
zdroj = pathlib.Path(__file__).resolve().parent.parent / 'hs-kalendar.js'
s = zdroj.read_text(encoding='utf8')

def rep(a, b, n=1):
    global s
    assert s.count(a) == n, (a[:70], s.count(a))
    s = s.replace(a, b)

rep("/*! hs-kalendar.js – celý kalendář", "/*! hs-kalendar-nahled.js – ZKUŠEBNÍ podoba (vygenerováno scripts/vytvor-nahled.py, needitovat ručně)\n * Původní popis: celý kalendář")
import sys
OSTRY = '--ostry' in sys.argv
if not OSTRY:
    rep("var ID_KORENE = 'hs-kalendar';", "var ID_KORENE = 'hs-kalendar-nahled';")
    rep("document.getElementById('hs-kal-styly')", "document.getElementById('hs-kal-nahled-styly')")
    rep("styl.id = 'hs-kal-styly';", "styl.id = 'hs-kal-nahled-styly';")

# Ilustrace typů (stejné jako v rubrice Podle druhu techniky)
IMG = "https://cdn.myshoptet.com/usr/www.hravestroje.cz/user/"
rep("  var DNY_ZKR = ['Po', 'Út', 'St', 'Čt', 'Pá', 'So', 'Ne'];",
"""  var DNY_ZKR = ['Po', 'Út', 'St', 'Čt', 'Pá', 'So', 'Ne'];
  var ILUSTRACE = {
    '': '""" + IMG + """documents/upload/lokomotiva-parni-zelena-320.png',
    vlaky: '""" + IMG + """articles/sections/images/autorsk___ilustrace_vlaku__traktoru_a_bagru_-_hrav___stroje.png',
    traktory: '""" + IMG + """articles/sections/images/autorsk___ilustrace_vlaku__traktoru_a_bagru_-_hrav___stroje_(4).png',
    auta: '""" + IMG + """articles/sections/images/autorsk___ilustrace_z__vodn___auto_hrav___stroje.png',
    lode: '""" + IMG + """articles/sections/images/autorsk___ilustrace_lo___hrav___stroje.png',
    letadla: '""" + IMG + """articles/sections/images/autorsk___ilustrace_letadla_hrav___stroje.png',
    ostatni: '""" + IMG + """articles/sections/images/autorsk___ilustrace_slun____ko_hrav___stroje.png'
  };
  function obrazekTypu(t) {
    return '<span class="hs-kal-cip-obr"><img src="' + ILUSTRACE[t] + '" alt="" loading="lazy" decoding="async"></span>';
  }""")
rep("""    el.cipyTyp.innerHTML = cip('data-typ', '', 'Vše') + L.PORADI_TYPU.map(function (t) {
      return cip('data-typ', t, (t === 'ostatni' ? '' : K.ikona(t)) + '<span>' + esc(TYPY[t].nazev) + '</span>');
    }).join('');""",
"""    el.cipyTyp.innerHTML = cip('data-typ', '', obrazekTypu('') + '<span>Vše</span>') + L.PORADI_TYPU.map(function (t) {
      return cip('data-typ', t, obrazekTypu(t) + '<span>' + esc(TYPY[t].nazev) + '</span>');
    }).join('');""")

# Vnitřní obal (kontejnerový dotaz nemůže stylovat sám kořen)
rep("""    return '' +
      '<form class="hs-kal-filtry" """, """    return '<div class="hs-kal-rozvrh">' +
      '<form class="hs-kal-filtry" """)
rep("""      '<div class="hs-kal-oznameni" data-hs-kal="oznameni" """, """      '</div>' +
      '<div class="hs-kal-oznameni" data-hs-kal="oznameni" """)

# Popisky skupin srozumitelněji
rep('id="hs-kal-popisek-typ">Typ</p>', 'id="hs-kal-popisek-typ">Co chcete vidět?</p>')
rep('id="hs-kal-popisek-kdy">Kdy</p>', 'id="hs-kal-popisek-kdy">Kdy?</p>')
rep('<span class="hs-kal-popisek">Kraj</span>', '<span class="hs-kal-popisek">Kde?</span>')

# Kraje jako tlačítka (Renča 11. 12.: ať je všechno tlačítka, ne rozbalovací seznam)
rep("""          '<div class="hs-kal-skupina">' +
            '<label class="hs-kal-vyber"><span class="hs-kal-popisek">Kde?</span>' +
              '<select data-hs-kal="kraj"><option value="">Všechny kraje</option></select></label>' +
          '</div>' +""",
"""          '<div class="hs-kal-skupina">' +
            '<p class="hs-kal-popisek" id="hs-kal-popisek-kraj">Kde?</p>' +
            '<div class="hs-kal-cipy hs-kal-cipy-kraj" role="group" aria-labelledby="hs-kal-popisek-kraj" data-hs-kal="cipy-kraj"></div>' +
            '<select data-hs-kal="kraj" hidden aria-hidden="true" tabindex="-1"><option value="">Všechny kraje</option></select>' +
          '</div>' +""")
rep("      mimo: prvek('mimo'), minikal: prvek('minikal')\n", "      mimo: prvek('mimo'), minikal: prvek('minikal'), cipyKraj: prvek('cipy-kraj')\n")
rep("""      el.kraj.value = stav.kraj;
    }

    function nastavPocetCipu""", """      el.kraj.value = stav.kraj;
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

    function nastavPocetCipu""")
rep("""    el.kraj.addEventListener('change', function () { stav.kraj = el.kraj.value; zmena(); });""",
"""    el.kraj.addEventListener('change', function () { stav.kraj = el.kraj.value; zmena(); });
    el.cipyKraj.addEventListener('click', function (e) {
      var b = e.target.closest('[data-kraj-cip]');
      if (!b) return;
      stav.kraj = b.getAttribute('data-kraj-cip');
      zmena();
    });""")

NOVE_CSS = r"""
    // ---- ZKUŠEBNÍ PODOBA (náhled 11. 12. 2026) ----
    // Typy jako dlaždice s ilustracemi
    S + ' .hs-kal-cipy[data-hs-kal="cipy-typ"]{display:grid;grid-template-columns:repeat(auto-fill,minmax(92px,1fr));gap:8px}',
    S + ' [data-hs-kal="cipy-typ"] .hs-kal-cip{display:grid;grid-template-rows:56px auto auto;justify-items:center;align-content:start;gap:2px;width:100%;min-height:0;' +
      'padding:8px 6px 6px;border-radius:14px;border:2px solid var(--hs-kal-okraj);background:#fff;color:var(--hs-kal-text);font-size:15px;line-height:1.2;text-align:center}',
    S + ' [data-hs-kal="cipy-typ"] .hs-kal-cip:hover{border-color:var(--hs-kal-zelena)}',
    S + ' [data-hs-kal="cipy-typ"] .hs-kal-cip[aria-pressed="true"]{color:var(--hs-kal-zelena-tmava);background:var(--hs-kal-zelena-svetla);border-color:var(--hs-kal-zelena);box-shadow:0 0 0 1px var(--hs-kal-zelena)}',
    S + ' .hs-kal-cip-obr{display:grid;place-items:center;width:100%;height:56px}',
    S + ' .hs-kal-cip-obr img{display:block;max-width:100%;max-height:56px;width:auto;height:auto;object-fit:contain}',
    S + ' [data-hs-kal="cipy-typ"] .hs-kal-cip-pocet{font-size:13px}',
    S + ' .hs-kal-popisek{font-size:18px}',
    S + ' .hs-kal-cipy-kraj .hs-kal-cip{min-height:40px;padding:4px 12px;font-size:15px}',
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
      S + ' .hs-kal-minikal{display:none}' +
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
      S + ' .hs-kal-cipy-kraj .hs-kal-cip{justify-content:center;width:100%;padding:4px 6px;font-size:14px}' +
      S + ' [data-hs-kal="cipy-kdy"] .hs-kal-cip{justify-content:center;width:100%;min-height:40px;padding:4px 8px;font-size:15px}' +
      S + ' .hs-kal-tlacitko-hotovo{display:none}' +
      S + ' .hs-kal-mrizka{grid-template-columns:repeat(2,minmax(0,1fr))!important}' +
      S + ' .hs-kal-mrizka > *{grid-column:auto!important}' +
    '}',
    '@container hs-kal (min-width: 1240px){' +
      S + ' .hs-kal-mrizka{grid-template-columns:repeat(3,minmax(0,1fr))!important}' +
    '}',"""
rep("    '@media (prefers-reduced-motion: no-preference){'", NOVE_CSS.strip('\n') + "\n    '@media (prefers-reduced-motion: no-preference){'")

out = zdroj.parent / ('hs-kalendar-ostry.js' if OSTRY else 'hs-kalendar-nahled.js')
out.write_text(s, encoding='utf8')
print('hotovo', out, len(s))
