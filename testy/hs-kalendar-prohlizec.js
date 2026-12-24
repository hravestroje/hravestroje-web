// Test vložitelného kalendáře (kalendar/hs-kalendar.js) v Chromiu přes Playwright, na PC i mobilu.
// Stránka kalendar/hs-kalendar-demo.html napodobuje šablonu Shoptetu s „agresivními“ styly.
//   node testy/hs-kalendar-prohlizec.js [složka-pro-snímky]
// Když Playwright není nainstalovaný (např. v GitHub Actions), test se přeskočí.
const http = require('http');
const fs = require('fs');
const path = require('path');
let chromium;
try { ({ chromium } = require('playwright')); } catch (e) {
  console.log('PŘESKOČENO: Playwright není nainstalovaný (test v prohlížeči se spouští jen místně).');
  process.exit(0);
}
const L = require('../kalendar/logika.js');
const KOREN = path.join(__dirname, '..');
const snimky = process.argv[2];
const ok = (podminka, text) => { if (!podminka) { console.error('CHYBA: ' + text); process.exit(1); } };

// Ukázková data: 20 akcí od 5. 11. 2026, „dnes“ = středa 4. 11. 2026
const DNES = '2026-11-04';
const KRAJE = ['Jihomoravský kraj', 'Zlínský kraj', 'Hlavní město Praha'];
const TYPY = ['vlaky', 'traktory', 'auta', 'lode', 'letadla'];
const AKCE = { aktualizovano: '2026-11-04T21:00:00Z', akce: [] };
for (let i = 0; i < 20; i++) {
  const d = new Date(2026, 10, 5 + i * 3);
  AKCE.akce.push({
    id: 'x' + i, nazev: 'Testovací akce ' + i, zacatek: L.isoDen(d), typy: [TYPY[i % 5]], kraj: KRAJE[i % 3],
    obec: 'Obec ' + i, misto: 'Místo ' + i, url: 'https://www.hravestroje.cz/kalendar-dopravnich-akci/test-' + i + '/',
    obrazek: i % 4 ? null : 'http://127.0.0.1/neexistuje-' + i + '.jpg', popis: 'Popis ' + i,
    ...(i % 6 === 2 ? { pro_rodiny: true } : {}) // x2, x8, x14: štítek „Pro rodiny“
  });
}
AKCE.akce.push({ id: 'prob', nazev: 'Probíhající výstava', zacatek: '2026-10-20', konec: '2026-11-30', typy: ['vlaky'], kraj: 'Zlínský kraj', obec: 'Zlín' });
const PRODUKTY = { produkty: [1, 2, 3, 4].map((i) => ({ nazev: 'Vláček ' + i, url: 'https://www.hravestroje.cz/vlacek-' + i + '/', cena: 199 * i, skladem: true, temata: ['vlaky'] })) };

const server = http.createServer((req, res) => {
  const cesta = path.join(KOREN, decodeURIComponent(req.url.split('?')[0]));
  if (!cesta.startsWith(KOREN) || !fs.existsSync(cesta) || fs.statSync(cesta).isDirectory()) { res.writeHead(404); return res.end(); }
  const typ = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css' }[path.extname(cesta)] || 'text/plain';
  res.writeHead(200, { 'Content-Type': typ + '; charset=utf-8' });
  fs.createReadStream(cesta).pipe(res);
});

function ocekavanyPocet(search) {
  const ted = new Date(2026, 10, 4, 12);
  return L.filtruj(L.pripravAkce(AKCE, ted), L.stavZAdresy(search), ted).length;
}

async function stranka(browser, viewport, adresa) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 2, isMobile: viewport.width < 600, hasTouch: viewport.width < 600 });
  const page = await context.newPage();
  const cizi = [];
  const chyby = [];
  page.on('request', (r) => { if (!/^(http:\/\/127\.0\.0\.1|https:\/\/cdn\.myshoptet\.com\/usr\/www\.hravestroje\.cz\/|data:|blob:)/.test(r.url())) cizi.push(r.url()); });
  page.on('pageerror', (e) => chyby.push(String(e)));
  await page.route('**/kalendar/akce.json', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(AKCE) }));
  // víkendové přehledy z repozitáře (prehledy.json) by přidaly karty navíc – test počítá jen ukázková data
  await page.route('**/kalendar/prehledy.json', (r) => r.fulfill({ contentType: 'application/json', body: '{"prehledy":[]}' }));
  await page.route('**/produkty/produkty.json', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(PRODUKTY) }));
  await page.route(/neexistuje/, (r) => r.fulfill({ status: 404, body: '' }));
  await page.goto(adresa);
  return { context, page, cizi, chyby };
}

async function cekejNaKarty(page) {
  await page.waitForSelector('#hs-kalendar .hs-kal-karta');
  await page.waitForTimeout(300);
}

const STYL_SABLONY = () => {
  const s = (sel) => { const c = getComputedStyle(document.querySelector(sel)); return [c.fontSize, c.color, c.backgroundColor, c.borderTopWidth, c.textTransform, c.margin, c.fontFamily].join('|'); };
  return { h1: s('h1'), h2: s('#sablona-h2'), karta: s('#sablona-karta'), p: s('#sablona-test'), body: s('body'), menu: s('.sablona-menu') };
};

(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const zaklad = `http://127.0.0.1:${server.address().port}`;
  const demo = `${zaklad}/kalendar/hs-kalendar-demo.html`;
  const browser = await chromium.launch();
  try {
    for (const [nazev, viewport] of [['pc', { width: 1280, height: 900 }], ['mobil', { width: 390, height: 844 }]]) {
      // 0) styly šablony bez kalendáře (pro porovnání)
      const bez = await stranka(browser, viewport, `${demo}?hs-kal=vypnout`);
      const stylBez = await bez.page.evaluate(STYL_SABLONY);
      ok(await bez.page.evaluate(() => !document.getElementById('hs-kal-styly')), `${nazev}: ?hs-kal=vypnout má kalendář vypnout`);
      await bez.context.close();

      // 1) výchozí zobrazení
      const { context, page, cizi, chyby } = await stranka(browser, viewport, `${demo}?hs-kal-dnes=${DNES}&utm_source=test`);
      await cekejNaKarty(page);
      const r = await page.evaluate(() => {
        const k = document.getElementById('hs-kalendar');
        const karty = [...k.querySelectorAll('article.hs-kal-karta')];
        const x = new Set(karty.slice(1, 4).map((c) => Math.round(c.getBoundingClientRect().left)));
        const h3 = getComputedStyle(karty[0].querySelector('h3'));
        const li = k.querySelector('.hs-kal-stitky li');
        const cip = getComputedStyle(k.querySelector('.hs-kal-cip[data-typ="vlaky"]'));
        const ld = [...document.querySelectorAll('script[type="application/ld+json"]')].map((s) => JSON.parse(s.textContent));
        const tridy = new Set([...k.querySelectorAll('[class]')].flatMap((e) => [...e.classList]));
        return {
          karet: karty.length,
          reklam: k.querySelectorAll('.hs-kal-reklama').length,
          vyplnenych: [...k.querySelectorAll('.hs-kal-reklama')].filter((d) => d.textContent.includes('Místo pro reklamu')).length,
          produktu: k.querySelectorAll('.hs-kal-produkt').length,
          sloupcu: x.size,
          h3: [h3.fontSize, h3.color, h3.textDecorationLine, h3.marginTop].join('|'),
          liPred: getComputedStyle(li, '::before').content,
          liMargin: getComputedStyle(li).marginLeft,
          cip: [cip.height, cip.backgroundColor, cip.textTransform, cip.fontFamily].join('|'),
          zastupnych: k.querySelectorAll('.hs-kal-zastupny').length,
          ld, spatneTridy: [...tridy].filter((t) => !t.startsWith('hs-kal')),
          souhrn: k.querySelector('[data-hs-kal="pocet"]').textContent,
          presah: document.documentElement.scrollWidth - window.innerWidth,
          cookie: document.cookie,
          hlavicka: !!document.querySelector('style#hs-kal-styly')
        };
      });
      const n = ocekavanyPocet('');
      ok(r.karet === n, `${nazev}: čekám ${n} karet, je ${r.karet}`);
      ok(r.reklam === Math.floor((n - 1) / 12), `${nazev}: míst pro reklamu ${r.reklam}, čekám ${Math.floor((n - 1) / 12)}`);
      ok(r.vyplnenych === r.reklam, `${nazev}: událost hs-kalendar:vykresleno nepředala všechna místa (${r.vyplnenych}/${r.reklam})`);
      ok(r.produktu >= 1, `${nazev}: chybí dlaždice e-shopu`);
      ok(r.souhrn === 'Nadcházející akce: ' + n, `${nazev}: souhrn ${r.souhrn}`);
      ok(r.zastupnych >= 1, `${nazev}: nefunkční obrázek se má nahradit zástupným`);
      ok(r.sloupcu === (nazev === 'pc' ? 3 : 1), `${nazev}: sloupců ${r.sloupcu}`);
      ok(r.h3.startsWith('17.92px|rgb(29, 36, 32)|none|0px'), `${nazev}: styl šablony prosákl do nadpisu karty: ${r.h3}`);
      ok(r.liPred === 'none' && r.liMargin === '0px', `${nazev}: styl šablony prosákl do štítků: ${r.liPred} ${r.liMargin}`);
      ok(!r.cip.startsWith('30px') && r.cip.includes('rgb(255, 255, 255)') && r.cip.includes('|none|') && !r.cip.includes('monospace'), `${nazev}: styl šablony prosákl do tlačítek: ${r.cip}`);
      ok(r.spatneTridy.length === 0, `${nazev}: třídy bez předpony: ${r.spatneTridy}`);
      ok(r.presah <= 0, `${nazev}: stránka přetéká do šířky o ${r.presah}px`);
      ok(r.cookie === '' && (await context.cookies()).length === 0, `${nazev}: nesmí vzniknout cookies`);
      ok(cizi.length === 0, `${nazev}: požadavky mimo web: ${cizi.join(', ')}`);
      ok(chyby.length === 0, `${nazev}: chyby JS: ${chyby.join(' | ')}`);
      const ld = r.ld.find((x) => x['@type'] === 'ItemList');
      ok(ld && ld.itemListElement.length === AKCE.akce.length, `${nazev}: JSON-LD ItemList (${ld && ld.itemListElement.length})`);
      ok(ld.itemListElement.every((x) => x.item['@type'] === 'Event' && x.item.startDate && x.item.location), `${nazev}: JSON-LD Event`);
      ok(ld.url === 'https://www.hravestroje.cz/kalendar-akci/', `${nazev}: JSON-LD url z canonical: ${ld.url}`);
      const stylS = await page.evaluate(STYL_SABLONY);
      ok(JSON.stringify(stylS) === JSON.stringify(stylBez), `${nazev}: kalendář změnil vzhled šablony:\n${JSON.stringify(stylBez)}\n${JSON.stringify(stylS)}`);
      if (snimky) await page.screenshot({ path: path.join(snimky, `hs-kalendar-${nazev}.png`), fullPage: false });
      if (snimky) await page.locator('#hs-kalendar').screenshot({ path: path.join(snimky, `hs-kalendar-${nazev}-cely.png`) });

      // 2) klik na filtr → adresa ?kdy=…, cizí parametr zůstane
      // Kdy? a Kde? jsou sbalené (Renča 11. 12. 2026) – po kliknutí na nadpis se otevřou
      ok(!(await page.isVisible('[data-kdy="vikend"]')), `${nazev}: Kdy má být sbalené`);
      await page.click('[data-hs-kal="sbal-kdy"]');
      ok(await page.isVisible('[data-hs-kal="panel"] [data-kdy="vikend"]'), `${nazev}: po rozbalení má být Kdy vidět`);
      await page.click('[data-kdy="vikend"]');
      await page.waitForTimeout(100);
      const url1 = new URL(page.url());
      ok(url1.searchParams.get('kdy') === 'vikend' && url1.searchParams.get('utm_source') === 'test', `${nazev}: adresa po filtru ${page.url()}`);
      const nV = ocekavanyPocet('?kdy=vikend');
      const karetV = await page.locator('#hs-kalendar article.hs-kal-karta').count();
      ok(karetV === nV, `${nazev}: víkend – čekám ${nV}, je ${karetV}`);
      await page.click('[data-hs-kal="sbal-kdy"]');
      await page.click('[data-hs-kal="sbal-kraj"]');
      await page.click('[data-kraj-cip="Zlínský kraj"]');
      const url2 = new URL(page.url());
      ok(url2.searchParams.get('kraj') === 'Zlínský kraj' && url2.searchParams.get('kdy') === 'vikend', `${nazev}: adresa po kraji ${page.url()}`);
      if (nazev === 'mobil') await page.click('[data-hs-kal="hotovo"]');
      await page.click('[data-hs-kal="zrusit"]');
      const url3 = new URL(page.url());
      ok(!url3.searchParams.has('kdy') && !url3.searchParams.has('kraj') && url3.searchParams.get('utm_source') === 'test', `${nazev}: zrušit filtry ${page.url()}`);
      await context.close();

      // 3) sdílený odkaz ?kraj=…&kdy=…
      const sdileny = '?kraj=' + encodeURIComponent('Zlínský kraj') + '&kdy=pristi-mesic';
      const s = await stranka(browser, viewport, `${demo}${sdileny}&hs-kal-dnes=${DNES}`);
      await cekejNaKarty(s.page);
      const nS = ocekavanyPocet(sdileny);
      const r3 = await s.page.evaluate(() => ({
        karet: document.querySelectorAll('#hs-kalendar article.hs-kal-karta').length,
        kraj: document.querySelector('[data-hs-kal="kraj"]').value,
        kdy: document.querySelector('[data-kdy="pristi-mesic"]').getAttribute('aria-pressed'),
        souhrn: document.querySelector('[data-hs-kal="pocet"]').textContent,
        kraje: [...document.querySelectorAll('#hs-kalendar article .hs-kal-stitky')].map((u) => u.textContent)
      }));
      ok(nS > 0 && r3.karet === nS, `${nazev}: sdílený odkaz – čekám ${nS}, je ${r3.karet}`);
      ok(r3.kraj === 'Zlínský kraj' && r3.kdy === 'true', `${nazev}: sdílený odkaz – filtry v ovládání ${r3.kraj} ${r3.kdy}`);
      ok(r3.kraje.every((t) => t.includes('Zlínský kraj')), `${nazev}: sdílený odkaz – jen Zlínský kraj`);
      ok(/^Nalezeno: /.test(r3.souhrn), `${nazev}: souhrn ${r3.souhrn}`);
      await s.context.close();

      // 3b) Pro rodiny: chip s počtem, štítek na kartě, filtr v adrese, kombinace s krajem
      const rod = await stranka(browser, viewport, `${demo}?hs-kal-dnes=${DNES}&utm_source=test`);
      await cekejNaKarty(rod.page);
      const nR = ocekavanyPocet('?rodiny=1');
      ok(nR === 3, `${nazev}: čekám 3 akce pro rodiny, je ${nR}`);
      const chip = await rod.page.evaluate(() => {
        const c = [...document.querySelectorAll('#hs-kalendar [data-hs-kal="cipy-typ"] .hs-kal-cip')];
        const posledni = c[c.length - 1];
        return { posledni: posledni.getAttribute('data-rodiny'), text: posledni.textContent.replace(/\s+/g, ' ').trim(), ikona: !!posledni.querySelector('img, svg.hs-kal-ikona'),
          stitku: document.querySelectorAll('#hs-kalendar .hs-kal-stitky .hs-kal-rodiny').length, nactena: (posledni.querySelector('img') || { naturalWidth: 1 }).naturalWidth > 0, ikonaVelka: posledni.querySelector('img, svg').getBoundingClientRect().width };
      });
      ok(chip.posledni === '1' && chip.text === 'Pro rodiny (' + nR + ')' && chip.ikona, `${nazev}: chip Pro rodiny: ${JSON.stringify(chip)}`);
      ok(chip.ikonaVelka > 30 || !chip.nactena, `${nazev}: ikona chipu je malá: ${chip.ikonaVelka}`);
      ok(chip.stitku === 3, `${nazev}: štítků Pro rodiny na kartách ${chip.stitku}`);
      await rod.page.click('[data-rodiny]');
      await rod.page.waitForTimeout(100);
      const u = new URL(rod.page.url());
      ok(u.searchParams.get('rodiny') === '1' && u.searchParams.get('utm_source') === 'test', `${nazev}: adresa po chipu ${rod.page.url()}`);
      ok((await rod.page.locator('#hs-kalendar article.hs-kal-karta').count()) === nR, `${nazev}: filtr Pro rodiny – karet`);
      ok(await rod.page.locator('#hs-kalendar article.hs-kal-karta:not(:has(.hs-kal-rodiny))').count() === 0, `${nazev}: jen karty se štítkem`);
      ok((await rod.page.textContent('[data-hs-kal="vybrano"]')).includes('Pro rodiny'), `${nazev}: Vybráno: Pro rodiny`);
      ok(await rod.page.$eval('[data-rodiny]', (b) => b.getAttribute('aria-pressed')) === 'true', `${nazev}: chip aktivní`);
      await rod.page.click('[data-hs-kal="sbal-kraj"]');
      await rod.page.click('[data-kraj-cip="Hlavní město Praha"]');
      const sK = '?rodiny=1&kraj=' + encodeURIComponent('Hlavní město Praha');
      ok((await rod.page.locator('#hs-kalendar article.hs-kal-karta').count()) === ocekavanyPocet(sK), `${nazev}: Pro rodiny + kraj – karet`);
      ok(rod.chyby.length === 0, `${nazev}: chyby JS: ${rod.chyby.join(' | ')}`);
      await rod.context.close();
      const rs = await stranka(browser, viewport, `${demo}?rodiny=1&hs-kal-dnes=${DNES}`);
      await cekejNaKarty(rs.page);
      ok((await rs.page.locator('#hs-kalendar article.hs-kal-karta').count()) === nR, `${nazev}: sdílený odkaz ?rodiny=1`);
      ok(await rs.page.$eval('[data-rodiny]', (b) => b.getAttribute('aria-pressed')) === 'true', `${nazev}: chip aktivní po načtení odkazu`);
      await rs.context.close();

      // 4) odkaz na konkrétní akci (#hs-kal-akce-…)
      const h = await stranka(browser, viewport, `${demo}?hs-kal-dnes=${DNES}#hs-kal-akce-x10`);
      await cekejNaKarty(h.page);
      ok(await h.page.evaluate(() => document.getElementById('hs-kal-akce-x10').classList.contains('hs-kal-zvyraznena')), `${nazev}: zvýraznění sdílené akce`);
      await h.context.close();
    }

    // 4b) návrat tlačítkem zpět z detailu: karta je v okně na stejném místě, i když se data načítají pomalu
    //     a nad kartou se dodatečně roztáhne reklama (bez bfcache – tu Chromium přes Playwright nepoužívá)
    for (const [nazev, viewport] of [['pc', { width: 1280, height: 900 }], ['mobil', { width: 390, height: 844 }]]) {
      for (const [popis, dotaz, karta] of [['bez filtru', '', 14], ['s filtrem kraje', '&kraj=' + encodeURIComponent('Zlínský kraj'), 4]]) {
        const z = await stranka(browser, viewport, `${demo}?hs-kal-dnes=${DNES}${dotaz}`);
        await z.page.route('https://www.hravestroje.cz/kalendar-dopravnich-akci/**', (r) => r.fulfill({ contentType: 'text/html', body: '<h1>Detail</h1>' }));
        await z.page.route('**/kalendar/akce.json', async (r) => { await new Promise((k) => setTimeout(k, 700)); r.fulfill({ contentType: 'application/json', body: JSON.stringify(AKCE) }); });
        await cekejNaKarty(z.page);
        const poloha = () => z.page.evaluate((i) => Math.round(document.querySelectorAll('#hs-kalendar article.hs-kal-karta')[i].getBoundingClientRect().top), karta);
        await z.page.evaluate((i) => { document.querySelectorAll('#hs-kalendar article.hs-kal-karta')[i].scrollIntoView({ block: 'center' }); }, karta);
        await z.page.waitForTimeout(200);
        const pred = await poloha();
        await z.page.evaluate((i) => document.querySelectorAll('#hs-kalendar article.hs-kal-karta')[i].querySelector('.hs-kal-tlacitko').click(), karta);
        await z.page.waitForSelector('text=Detail');
        await z.page.goBack();
        await cekejNaKarty(z.page);
        await z.page.waitForTimeout(300);
        ok(Math.abs(await poloha() - pred) <= 3, `${nazev}, ${popis}: po návratu je karta na ${await poloha()} px místo ${pred} px`);
        await z.page.evaluate(() => { const d = document.createElement('div'); d.style.height = '300px'; document.getElementById('hs-kalendar').before(d); });
        await z.page.waitForTimeout(400);
        ok(Math.abs(await poloha() - pred) <= 3, `${nazev}, ${popis}: po roztažení reklamy nad kartou ${await poloha()} px místo ${pred} px`);
        // odchod jiným odkazem než kartou (menu, mapa) → stejné místo v seznamu
        await z.page.evaluate(() => { window.dispatchEvent(new WheelEvent("wheel")); });
        await z.page.waitForTimeout(200);
        await z.page.evaluate(() => window.scrollBy(0, -700));
        await z.page.waitForTimeout(200);
        const predMenu = await poloha();
        await z.page.evaluate(() => { location.href = 'https://www.hravestroje.cz/kalendar-dopravnich-akci/jinam/'; });
        await z.page.waitForSelector('text=Detail');
        await z.page.goBack();
        await cekejNaKarty(z.page);
        await z.page.waitForTimeout(300);
        ok(Math.abs(await poloha() - predMenu) <= 3, `${nazev}, ${popis}: po odchodu jiným odkazem ${await poloha()} px místo ${predMenu} px`);
        // návštěvník začne sám posouvat → poloha se už nevrací
        await z.page.evaluate(() => { window.dispatchEvent(new WheelEvent('wheel')); window.scrollTo(0, 0); });
        await z.page.waitForTimeout(400);
        ok(await z.page.evaluate(() => window.scrollY) === 0, `${nazev}, ${popis}: kalendář se přetahuje s návštěvníkem o posun`);
        ok(z.chyby.length === 0, `${nazev}: chyby JS: ${z.chyby.join(' | ')}`);
        // nové otevření (ne zpět) začíná nahoře
        await z.page.goto(`${demo}?hs-kal-dnes=${DNES}${dotaz}&x=1`);
        await cekejNaKarty(z.page);
        ok(await z.page.evaluate(() => window.scrollY) === 0, `${nazev}, ${popis}: nové otevření nemá začínat uprostřed seznamu`);
        await z.context.close();
      }
    }

    // 5) stávající stránka kalendar/ dál funguje beze změny
    const p = await stranka(browser, { width: 1280, height: 900 }, `${zaklad}/kalendar/index.html?kraj=${encodeURIComponent('Zlínský kraj')}`);
    await p.page.waitForSelector('#seznam .karta');
    const r5 = await p.page.evaluate(() => ({ karet: document.querySelectorAll('#seznam article.karta').length, ld: document.querySelectorAll('script[type="application/ld+json"]').length }));
    ok(r5.karet > 0 && r5.ld === 0, `kalendar/index.html: ${JSON.stringify(r5)}`);
    await p.context.close();
  } finally {
    await browser.close();
    server.close();
  }
  console.log('OK: hs-kalendar.js v Chromiu – PC i mobil: karty, místa pro reklamu, filtry v adrese, sdílené odkazy, JSON-LD, izolované styly, bez cookies');
})().catch((e) => { console.error(e); process.exit(1); });
