#!/usr/bin/env node
// Stáhne akce z hravestroje.cz do souboru akce.json.
//
// 1. Projde sitemapu (i sitemap index s dalšími sitemapami).
// 2. Vybere články, jejichž adresa začíná /kalendar-dopravnich-akci.
// 3. Z každého článku vytáhne strukturovaná data JSON-LD typu Event.
// 4. Články bez Event JSON-LD přeskočí a vypíše do logu.
//
// Spuštění:  node scripts/stahni-akce.mjs
// Volby (proměnné prostředí):
//   SITEMAP_URL  – jiná sitemapa (výchozí https://www.hravestroje.cz/sitemap.xml)
//   PREFIX       – začátek cesty článků (výchozí /kalendar-dopravnich-akci)
//   VYSTUP       – kam uložit výsledek (výchozí akce.json vedle index.html)
//   DOPLNKY      – soubor s ručními opravami (výchozí doplnky.json vedle index.html)
//
// Nepotřebuje žádné balíčky z npm, stačí Node.js 20 nebo novější.

import { readFile, writeFile, appendFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const KOREN = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SITEMAP_URL = process.env.SITEMAP_URL || 'https://www.hravestroje.cz/sitemap.xml';
const PREFIX = process.env.PREFIX || '/kalendar-dopravnich-akci';
const VYSTUP = path.resolve(KOREN, process.env.VYSTUP || 'akce.json');
const DOPLNKY = path.resolve(KOREN, process.env.DOPLNKY || 'doplnky.json');
const VYSTUP_PREHLEDU = path.resolve(KOREN, process.env.VYSTUP_PREHLEDU || path.join(path.dirname(VYSTUP), 'prehledy.json'));
const SOUBEZNE = 4;
const USER_AGENT = 'HraveStroje-KalendarAkci/1.0 (+https://www.hravestroje.cz)';
const V_GITHUB = !!process.env.GITHUB_ACTIONS;

// ---------- Kraje ----------
export const KRAJE = [
  ['praha', 'Hlavní město Praha', ['praha', 'prague']],
  ['stredocesky', 'Středočeský kraj', ['stredocesk', 'kladno', 'mlada boleslav', 'kolin', 'kutna hora', 'pribram', 'benesov', 'beroun', 'melnik', 'nymburk', 'rakovnik', 'lysa nad labem']],
  ['jihocesky', 'Jihočeský kraj', ['jihocesk', 'ceske budejovice', 'cesky krumlov', 'tabor', 'pisek', 'strakonice', 'jindrichuv hradec', 'prachatice']],
  ['plzensky', 'Plzeňský kraj', ['plzensk', 'plzen', 'klatovy', 'domazlice', 'rokycany', 'tachov']],
  ['karlovarsky', 'Karlovarský kraj', ['karlovarsk', 'karlovy vary', 'cheb', 'sokolov', 'marianske lazne']],
  ['ustecky', 'Ústecký kraj', ['ustecky', 'usti nad labem', 'decin', 'teplice', 'most', 'chomutov', 'litomerice', 'louny', 'zatec']],
  ['liberecky', 'Liberecký kraj', ['libereck', 'liberec', 'jablonec nad nisou', 'ceska lipa', 'semily', 'turnov']],
  ['kralovehradecky', 'Královéhradecký kraj', ['kralovehradeck', 'hradec kralove', 'trutnov', 'nachod', 'jicin', 'rychnov nad kneznou']],
  ['pardubicky', 'Pardubický kraj', ['pardubick', 'pardubice', 'chrudim', 'svitavy', 'usti nad orlici']],
  ['vysocina', 'Kraj Vysočina', ['vysocin', 'jihlava', 'trebic', 'havlickuv brod', 'zdar nad sazavou', 'pelhrimov']],
  ['jihomoravsky', 'Jihomoravský kraj', ['jihomoravsk', 'brno', 'znojmo', 'breclav', 'hodonin', 'vyskov', 'blansko']],
  ['olomoucky', 'Olomoucký kraj', ['olomouck', 'olomouc', 'prostejov', 'prerov', 'sumperk', 'jesenik']],
  ['zlinsky', 'Zlínský kraj', ['zlinsk', 'zlin', 'uherske hradiste', 'kromeriz', 'vsetin', 'valasske mezirici']],
  ['moravskoslezsky', 'Moravskoslezský kraj', ['moravskoslezsk', 'ostrava', 'opava', 'karvina', 'frydek', 'novy jicin', 'havirov', 'trinec', 'bruntal']],
];

// ---------- Typy akcí ----------
// Slova se hledají v názvu, popisu, klíčových slovech a adrese článku (bez diakritiky).
// Akce bez shody dostane typ „ostatni“. Typ jde ručně přepsat v doplnky.json.
export const TYPY = {
  vlaky: [/vlak/, /vlacek/, /zeleznic/, /lokomotiv/, /\bparni(?!k)/, /masink/, /drezin/, /nadrazi/, /motorak/, /tramvaj/, /\bmetro\b/, /\bmuzeum\s+dopravy/,
    /motorac/, /\bdrah[ay]\b/, /\bdraze\b/, /kolejist/, /\bdep(a|o|u)\b/, /\bexpres/],
  traktory: [/traktor/, /zemedel/, /kombajn/, /buldocek/, /zetor/, /\bfarm/],
  auta: [/\bauta?\b/, /\baut\b/, /\bauto[\s-]/, /automobil/, /autobus/, /veteran/, /nakladak/, /kamion/, /\btatr[ay]?\b/, /hasic/, /\btruck/, /off-?road/, /rallye?/, /motorist/, /\bjeep/],
  lode: [/\blod/, /plavb/, /parnik/, /pristav/],
  letadla: [/letadl/, /letadel/, /letist/, /leteck/, /aviati/, /vrtulnik/],
};
export const POVOLENE_TYPY = [...Object.keys(TYPY), 'ostatni'];

// ---------- Pomocné funkce ----------
export function bezDiakritiky(text) {
  return String(text || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
}

const ENTITY = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', hellip: '…' };
export function dekodujEntity(text) {
  if (typeof text !== 'string') return text;
  return text
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, n) => ENTITY[n.toLowerCase()] ?? m)
    .replace(/\s+/g, ' ')
    .trim();
}

function prvni(hodnota) {
  return Array.isArray(hodnota) ? hodnota[0] : hodnota;
}

function absolutniUrl(url, zaklad) {
  if (!url || typeof url !== 'string') return null;
  try {
    return new URL(url.trim(), zaklad).href;
  } catch {
    return null;
  }
}

// Shoptet občas na několik minut odmítá požadavky ze serverů GitHubu (HTTP 403/429/5xx) –
// tak skončily běhy #73, #77 a #78 (sitemapa vrátila 403). U sitemapy proto čekáme déle
// (celkem ~7 min), u jednotlivých článků stačí krátké pauzy (při chybě zůstanou minulé údaje).
const CEKANI_SITEMAPA = [15, 45, 120, 240];
const DOCASNA_CHYBA = (status) => status === 403 || status === 429 || status >= 500;

async function stahni(url, pokusu = 3, cekani = null) {
  let posledniChyba;
  if (cekani) pokusu = cekani.length + 1;
  for (let i = 0; i < pokusu; i++) {
    try {
      const odpoved = await fetch(url, {
        headers: { 'User-Agent': USER_AGENT, Accept: 'text/html,application/xml;q=0.9,*/*;q=0.8' },
        signal: AbortSignal.timeout(20000),
        redirect: 'follow',
      });
      if (!odpoved.ok) {
        const chyba = new Error(`HTTP ${odpoved.status}`);
        chyba.status = odpoved.status;
        // 404/410 = stránka neexistuje, opakování nepomůže
        throw chyba;
      }
      if (url.endsWith('.gz')) {
        const proud = odpoved.body.pipeThrough(new DecompressionStream('gzip'));
        return await new Response(proud).text();
      }
      return await odpoved.text();
    } catch (chyba) {
      posledniChyba = chyba;
      if (chyba.status === 404 || chyba.status === 410) break;
      if (i < pokusu - 1) {
        const pauza = cekani && (!chyba.status || DOCASNA_CHYBA(chyba.status)) ? cekani[i] * 1000 : 1500 * (i + 1);
        if (cekani) console.log(`Stažení ${url} se nepovedlo (${chyba.message}), pokus ${i + 1}/${pokusu}, další za ${pauza / 1000} s.`);
        await new Promise((r) => setTimeout(r, pauza));
      }
    }
  }
  throw posledniChyba;
}

// ---------- Sitemapa ----------
function hodnotyLoc(xml) {
  return [...xml.matchAll(/<loc>\s*(?:<!\[CDATA\[)?\s*([^<\]]+?)\s*(?:\]\]>)?\s*<\/loc>/gi)].map((m) => dekodujEntity(m[1]));
}

async function nactiSitemapu(url, navstivene = new Set()) {
  if (navstivene.has(url)) return [];
  navstivene.add(url);
  const xml = await stahni(url, 3, process.env.CEKANI_SITEMAPA === '0' ? null : CEKANI_SITEMAPA);
  if (/<sitemapindex[\s>]/i.test(xml)) {
    const deti = hodnotyLoc(xml);
    console.log(`Sitemap index ${url}: ${deti.length} dílčích sitemap`);
    const vysledek = [];
    for (const dite of deti) {
      try {
        vysledek.push(...(await nactiSitemapu(dite, navstivene)));
      } catch (chyba) {
        console.log(`${V_GITHUB ? '::warning::' : ''}Nepodařilo se načíst sitemapu ${dite}: ${chyba.message}`);
      }
    }
    return vysledek;
  }
  return hodnotyLoc(xml);
}

export function jeClanekKalendare(url) {
  try {
    const cesta = decodeURI(new URL(url).pathname);
    return cesta.startsWith(PREFIX);
  } catch {
    return false;
  }
}

// ---------- JSON-LD ----------
export function vytahniJsonLd(html) {
  const bloky = [];
  const re = /<script\b[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi;
  for (const m of html.matchAll(re)) {
    let text = m[1].trim().replace(/^<!\[CDATA\[/, '').replace(/\]\]>$/, '').replace(/^<!--/, '').replace(/-->$/, '');
    try {
      bloky.push(JSON.parse(text));
    } catch {
      try {
        // některé pluginy vkládají nepovolené řídicí znaky (nové řádky v textech)
        bloky.push(JSON.parse(text.replace(/[\u0000-\u001f]+/g, ' ')));
      } catch {
        console.log('  JSON-LD blok nejde přečíst, přeskakuji ho');
      }
    }
  }
  return bloky;
}

function typy(uzel) {
  const t = uzel && uzel['@type'];
  return (Array.isArray(t) ? t : [t]).filter((x) => typeof x === 'string');
}

function jeEvent(uzel) {
  return typy(uzel).some((t) => /Event$|^Festival$/i.test(t.replace(/^.*[/#:]/, '')));
}

export function najdiEventy(data) {
  const nalezene = [];
  const navstivene = new Set();
  (function projdi(uzel) {
    if (!uzel || typeof uzel !== 'object' || navstivene.has(uzel)) return;
    navstivene.add(uzel);
    if (Array.isArray(uzel)) return uzel.forEach(projdi);
    if (jeEvent(uzel)) {
      nalezene.push(uzel);
      // podakce (subEvent) bereme jako samostatné akce jen tehdy, když hlavní akce nemá datum
      if (uzel.startDate) return;
    }
    for (const klic of Object.keys(uzel)) {
      if (typeof uzel[klic] === 'object') projdi(uzel[klic]);
    }
  })(data);
  return nalezene;
}

function textAdresy(adresa) {
  adresa = prvni(adresa);
  if (!adresa) return {};
  if (typeof adresa === 'string') return { text: dekodujEntity(adresa) };
  const ulice = dekodujEntity(adresa.streetAddress || '');
  const psc = dekodujEntity(adresa.postalCode || '');
  const obec = dekodujEntity(adresa.addressLocality || '');
  const region = dekodujEntity(adresa.addressRegion || '');
  const text = [ulice, [psc, obec].filter(Boolean).join(' ')].filter(Boolean).join(', ');
  return { text, obec, region, psc };
}

function misto(location) {
  const loc = prvni(location);
  if (!loc) return { nazev: '', adresa: {} };
  if (typeof loc === 'string') return { nazev: dekodujEntity(loc), adresa: {} };
  if (typy(loc).includes('VirtualLocation')) return { nazev: 'Online', adresa: {} };
  return {
    nazev: dekodujEntity(loc.name || ''),
    adresa: textAdresy(loc.address),
    geo: loc.geo && loc.geo.latitude && loc.geo.longitude
      ? { lat: Number(loc.geo.latitude), lng: Number(loc.geo.longitude) }
      : undefined,
  };
}

function obrazek(image) {
  const img = prvni(image);
  if (!img) return null;
  if (typeof img === 'string') return img;
  return img.url || img.contentUrl || img['@id'] || null;
}

export function urciKraj(...texty) {
  // nejdřív samotný region z adresy, potom ostatní texty (obec, místo, ulice)
  for (const text of texty) {
    const t = bezDiakritiky(text);
    if (!t) continue;
    for (const [, nazev, klice] of KRAJE) {
      // klíče končící na „k“ nebo „vysocin“ jsou kmeny slov (jihomoravsk-ý), ostatní celé názvy obcí
      if (klice.some((k) => new RegExp(`(^|[^a-z])${k}${/(k|vysocin)$/.test(k) ? '' : '(?![a-z])'}`).test(t))) return nazev;
    }
  }
  return null;
}

export function urciTypy(text) {
  const t = bezDiakritiky(text).replace(/[-_/]+/g, ' ');
  const nalezene = Object.entries(TYPY)
    .filter(([, vzory]) => vzory.some((v) => v.test(t)))
    .map(([typ]) => typ);
  return nalezene.length ? nalezene : ['ostatni'];
}

// Ruční oprava z doplnky.json pro článek (klíč = adresa článku, lomítko na konci nevadí).
export function najdiDoplnek(doplnky, url) {
  if (!doplnky || typeof doplnky !== 'object') return {};
  const bez = (u) => String(u || '').replace(/\/+$/, '');
  if (doplnky[url] && typeof doplnky[url] === 'object') return doplnky[url];
  const klic = Object.keys(doplnky).find((k) => !k.startsWith('_') && bez(k) === bez(url));
  return klic && typeof doplnky[klic] === 'object' ? doplnky[klic] : {};
}

// "dny" z doplnky.json → seřazená platná data RRRR-MM-DD (neplatná se vypíšou do logu); nic → null
export function normalizujDny(x, url = '') {
  if (x == null) return null;
  const seznam = Array.isArray(x) ? x : [x];
  const platne = [], neplatne = [];
  for (const d of seznam) {
    const t = String(d ?? '').trim();
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t);
    const dt = m && new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    if (dt && dt.getUTCMonth() === +m[2] - 1 && dt.getUTCDate() === +m[3]) platne.push(t);
    else neplatne.push(t);
  }
  if (neplatne.length) {
    console.log(`${V_GITHUB ? '::warning::' : ''}Neplatné datum v "dny" v doplnky.json (${url}): ${neplatne.join(', ')} – pište ve tvaru 2026-11-07`);
  }
  return platne.length ? [...new Set(platne)].sort() : null;
}

// "dny_v_tydnu" z doplnky.json → zkratky po, ut, st, ct, pa, so, ne (i „sobota“, „Út“…); nic → null
const DNY_V_TYDNU = ['po', 'ut', 'st', 'ct', 'pa', 'so', 'ne'];
export function normalizujDnyVTydnu(x, url = '') {
  if (x == null) return null;
  const seznam = Array.isArray(x) ? x : [x];
  const platne = [], neplatne = [];
  for (const d of seznam) {
    const k = bezDiakritiky(String(d ?? '')).trim().slice(0, 2);
    if (DNY_V_TYDNU.includes(k)) platne.push(k);
    else neplatne.push(String(d));
  }
  if (neplatne.length) {
    console.log(`${V_GITHUB ? '::warning::' : ''}Neznámý den v "dny_v_tydnu" v doplnky.json (${url}): ${neplatne.join(', ')} – povolené jsou ${DNY_V_TYDNU.join(', ')}`);
  }
  return platne.length ? DNY_V_TYDNU.filter((k) => platne.includes(k)) : null;
}

// Použije ruční opravu na akci:
//   "kraj": "Jihomoravský kraj"
//   "typy": ["lode"]  nebo  "typ": "lode"   (vlaky, traktory, auta, lode, letadla, ostatni)
//   "obrazek": "zastupny"  → skryje obrázek článku, kalendář ukáže jednotný zástupný obrázek
//   "obrazek": "https://…" → vlastní obrázek
//   "dny": ["2026-11-07", "2026-11-08"]   → akce se koná jen v tyto dny (v kalendáři v každém z nich)
//   "dny_v_tydnu": ["so", "ne"]            → jen tyto dny v týdnu mezi začátkem a koncem akce
//   "pro_rodiny": true                    → štítek „Pro rodiny“ (akce s programem pro děti podle pořadatele)
export function pouzijDoplnek(akce, doplnek = {}) {
  const a = { ...akce };
  const dny = normalizujDny(doplnek.dny, a.url);
  if (dny) a.dny = dny;
  const tyden = normalizujDnyVTydnu(doplnek.dny_v_tydnu, a.url);
  if (tyden) a.dny_v_tydnu = tyden;
  if (doplnek.pro_rodiny === true) a.pro_rodiny = true;
  if (typeof doplnek.kraj === 'string' && doplnek.kraj.trim()) a.kraj = doplnek.kraj.trim();
  const typy = Array.isArray(doplnek.typy) ? doplnek.typy : doplnek.typ ? [doplnek.typ] : null;
  if (typy) {
    const platne = typy.map((t) => bezDiakritiky(t).trim()).filter((t) => POVOLENE_TYPY.includes(t));
    const neplatne = typy.filter((t) => !POVOLENE_TYPY.includes(bezDiakritiky(t).trim()));
    if (neplatne.length) {
      console.log(`${V_GITHUB ? '::warning::' : ''}Neznámý typ v doplnky.json (${a.url}): ${neplatne.join(', ')} – povolené jsou ${POVOLENE_TYPY.join(', ')}`);
    }
    if (platne.length) a.typy = [...new Set(platne)];
  }
  if (typeof doplnek.obrazek === 'string' && doplnek.obrazek.trim()) {
    const o = doplnek.obrazek.trim();
    if (bezDiakritiky(o) === 'zastupny') a.obrazek = null;
    else a.obrazek = absolutniUrl(o, a.url) || a.obrazek;
  }
  return a;
}

function datum(hodnota) {
  const h = prvni(hodnota);
  if (!h || typeof h !== 'string') return null;
  const s = h.trim();
  // povolíme "2026-05-01", "2026-05-01T10:00", "2026-05-01T10:00:00+02:00"
  if (!/^\d{4}-\d{2}-\d{2}/.test(s)) {
    const d = new Date(s);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  return s;
}

// Obrázek pro sdílení článku (og:image). Atributy mohou být v libovolném pořadí,
// místo property se občas používá name. Prázdná hodnota = žádný obrázek.
export function ogImage(html) {
  for (const tag of String(html || '').match(/<meta\b[^>]*>/gi) || []) {
    if (!/\b(?:property|name)\s*=\s*["']og:image["']/i.test(tag)) continue;
    const m = tag.match(/\bcontent\s*=\s*"([^"]*)"/i) || tag.match(/\bcontent\s*=\s*'([^']*)'/i);
    const url = m && dekodujEntity(m[1]);
    if (url) return url;
  }
  return null;
}

// Obrázek akce: přednostně og:image článku (obrázek pro sdílení bývá aktuální a opravený),
// obrázek z JSON-LD Event jen tehdy, když og:image chybí.
export function obrazekAkce(ev, html, clanekUrl) {
  return absolutniUrl(ogImage(html), clanekUrl) || absolutniUrl(obrazek(ev.image), clanekUrl);
}

// Oficiální plakát pořadatele pro dlaždici v kalendáři (Renča 11. 12. 2026: lidé akci poznají
// podle plakátu, ne podle naší ilustrace). Plakát = obrázek, jehož adresa nebo alt obsahuje
// „plakát“ / „plakat“ / „poster“. Hledá se jen v obsahu článku (od H1 po první blok s kartami
// jiných článků, PDF nebo produkty), aby se nevzal plakát jiné akce z „Kam dál“.
const KONEC_OBSAHU = ['class="hs-karty', 'class="hs-dalsi', 'class="hs-pdf-karty', 'class="hs-grid', 'class="hs-stays'];
const JE_PLAKAT = /plak[aá]t|plak&aacute;t|poster/i;
export function plakatyVClanku(html, clanekUrl) {
  const h = String(html || '');
  const zacatek = Math.max(0, h.search(/<h1[\s>]/i));
  const konce = KONEC_OBSAHU.map((s) => h.indexOf(s, zacatek)).filter((i) => i > 0);
  const obsah = h.slice(zacatek, konce.length ? Math.min(...konce) : h.length);
  const vysledek = [];
  for (const tag of obsah.match(/<img\b[^>]*>/gi) || []) {
    const atr = (nazev) => {
      const m = tag.match(new RegExp(`\\b${nazev}\\s*=\\s*"([^"]*)"`, 'i')) || tag.match(new RegExp(`\\b${nazev}\\s*=\\s*'([^']*)'`, 'i'));
      return m ? dekodujEntity(m[1]) : '';
    };
    const src = atr('data-src') || atr('src');
    if (!src || /\/user\/shop\//.test(src)) continue;
    if (!JE_PLAKAT.test(src) && !JE_PLAKAT.test(atr('alt')) && !JE_PLAKAT.test(atr('title'))) continue;
    const url = absolutniUrl(src, clanekUrl);
    if (url && !vysledek.includes(url)) vysledek.push(url);
  }
  return vysledek;
}

// Plakát pro jednu akci: článek s jednou akcí → první plakát v obsahu; článek s víc akcemi →
// jen obrázek z JSON-LD Event, pokud je to plakát (jinak by se akcím přiřadil cizí plakát).
export function plakatAkce(ev, html, clanekUrl, pocetAkci = 1) {
  // Plakát může být v JSON-LD i jako druhý obrázek (první bývá naše scéna 1200×630 pro
  // Google Discover) – projít všechny (Renča 18. 12. 2026, Obrataňka bez plakátu ve výpisu).
  const obrazkyLd = [].concat((ev && ev.image) || []).map((i) => absolutniUrl(obrazek(i), clanekUrl));
  const zLd = obrazkyLd.find((u) => u && JE_PLAKAT.test(u));
  if (zLd) return zLd;
  if (pocetAkci > 1) return null;
  return plakatyVClanku(html, clanekUrl)[0] || null;
}

// Víkendové přehledy „Co se děje o víkendu …“ nemají Event JSON-LD – do kalendáře jdou zvlášť
// (soubor prehledy.json), aby je nebraly akce pro mapu, piny ani kostru dalšího přehledu.
const MESICE_URL = ['ledna', 'unora', 'brezna', 'dubna', 'kvetna', 'cervna', 'cervence', 'srpna', 'zari', 'rijna', 'listopadu', 'prosince'];
export function jePrehledVikendu(url) {
  try {
    return /\/co-se-deje-o-vikendu-[^/]+\/?$/.test(new URL(url).pathname);
  } catch {
    return false;
  }
}

// Termín z adresy: …-18-20-prosince-2026, …-30-rijna-1-listopadu-2026, …-31-12-2026-3-1-2027 apod.
export function terminPrehledu(url) {
  const m = /co-se-deje-o-vikendu-([^/]+)/.exec(String(url));
  if (!m) return null;
  const tokeny = m[1].split('-');
  const rok = Number(tokeny.filter((t) => /^\d{4}$/.test(t)).pop());
  if (!rok) return null;
  const dny = []; // { den, mesic? }
  for (const t of tokeny) {
    if (/^\d{4}$/.test(t)) continue;
    const mi = MESICE_URL.indexOf(t);
    if (mi >= 0) { dny.filter((d) => d.mesic == null).forEach((d) => { d.mesic = mi; }); continue; }
    if (/^\d{1,2}$/.test(t)) {
      const n = Number(t);
      dny.push({ den: n });
    }
  }
  if (!dny.length) return null;
  const posledniMesic = [...dny].reverse().find((d) => d.mesic != null);
  dny.forEach((d) => { if (d.mesic == null) d.mesic = posledniMesic ? posledniMesic.mesic : null; });
  const z = dny[0], k = dny[dny.length - 1];
  if (z.mesic == null || k.mesic == null) return null;
  const rokZ = z.mesic > k.mesic ? rok - 1 : rok;
  const iso = (r, mes, den) => `${r}-${String(mes + 1).padStart(2, '0')}-${String(den).padStart(2, '0')}`;
  const zacatek = iso(rokZ, z.mesic, z.den), konec = iso(rok, k.mesic, k.den);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(zacatek) || konec < zacatek) return null;
  return { zacatek, konec };
}

function metaObsah(html, vzor) {
  for (const tag of String(html || '').match(/<meta\b[^>]*>/gi) || []) {
    if (!vzor.test(tag)) continue;
    const m = tag.match(/\bcontent\s*=\s*"([^"]*)"/i) || tag.match(/\bcontent\s*=\s*'([^']*)'/i);
    if (m) return dekodujEntity(m[1]);
  }
  return '';
}

export function prevedPrehled(url, html) {
  const termin = terminPrehledu(url);
  if (!termin) return null;
  const h1 = /<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(String(html || ''));
  const nazev = dekodujEntity((h1 ? h1[1] : '').replace(/<[^>]+>/g, ' ')) ||
    dekodujEntity(metaObsah(html, /\bproperty\s*=\s*["']og:title["']/i)).replace(/\s*\|.*$/, '');
  return {
    id: 'prehled-' + createHash('sha1').update(url).digest('hex').slice(0, 10),
    prehled: true,
    nazev: nazev || 'Co se děje o víkendu',
    zacatek: termin.zacatek,
    konec: termin.konec,
    url,
    obrazek: absolutniUrl(ogImage(html), url),
    popis: metaObsah(html, /\bname\s*=\s*["']description["']/i).slice(0, 300),
  };
}

export function prevedEvent(ev, clanekUrl, html, doplnek = {}, pocetAkci = 1) {
  const zacatek = datum(ev.startDate);
  if (!zacatek) return null;
  const konec = datum(ev.endDate) || zacatek;
  const nazev = dekodujEntity(ev.name || ev.headline || '');
  const popis = dekodujEntity(String(ev.description || '').replace(/<[^>]+>/g, ' ')).slice(0, 400);
  const m = misto(ev.location);
  const keywords = Array.isArray(ev.keywords) ? ev.keywords.join(' ') : ev.keywords || '';
  const kraj = urciKraj(m.adresa.region, m.adresa.obec, m.nazev, m.adresa.text)
    || null;
  const typyAkce = urciTypy([nazev, popis, keywords, decodeURI(new URL(clanekUrl).pathname)].join(' '));
  const stav = String(ev.eventStatus || '');
  const id = createHash('sha1').update(`${clanekUrl}|${nazev}|${zacatek}`).digest('hex').slice(0, 12);

  return pouzijDoplnek({
    id,
    nazev,
    zacatek,
    konec,
    misto: m.nazev,
    adresa: m.adresa.text || '',
    obec: m.adresa.obec || '',
    kraj,
    typy: typyAkce,
    url: clanekUrl,
    obrazek: obrazekAkce(ev, html, clanekUrl),
    ...((() => { const p = plakatAkce(ev, html, clanekUrl, pocetAkci); return p ? { plakat: p } : {}; })()),
    popis,
    ...(m.geo ? { geo: m.geo } : {}),
    ...(/Cancelled/i.test(stav) ? { zruseno: true } : {}),
    ...(/Postponed|Rescheduled/i.test(stav) ? { presunuto: true } : {}),
  }, doplnek);
}

async function poJednom(polozky, pocet, prace) {
  const vysledky = new Array(polozky.length);
  let dalsi = 0;
  await Promise.all(
    Array.from({ length: Math.min(pocet, polozky.length) }, async () => {
      while (dalsi < polozky.length) {
        const i = dalsi++;
        vysledky[i] = await prace(polozky[i], i);
      }
    }),
  );
  return vysledky;
}

async function nactiJson(soubor, vychozi) {
  try {
    return JSON.parse(await readFile(soubor, 'utf8'));
  } catch {
    return vychozi;
  }
}

// ---------- Hlavní běh ----------
async function main() {
  const predchozi = await nactiJson(VYSTUP, { akce: [] });
  const doplnky = await nactiJson(DOPLNKY, {});

  console.log(`Načítám sitemapu ${SITEMAP_URL}`);
  const vsechnyUrl = await nactiSitemapu(SITEMAP_URL);
  const clanky = [...new Set(vsechnyUrl.filter(jeClanekKalendare))];
  console.log(`V sitemapě je ${vsechnyUrl.length} adres, z toho ${clanky.length} článků kalendáře.\n`);

  const bezJsonLd = [];
  const chyby = [];
  const akce = [];
  const prehledy = [];

  await poJednom(clanky, SOUBEZNE, async (url) => {
    let html;
    try {
      html = await stahni(url);
    } catch (chyba) {
      chyby.push({ url, duvod: chyba.message, status: chyba.status });
      // Článek se nepodařilo stáhnout – necháme akce z minulého běhu, ať nezmizí kvůli výpadku.
      // Smazaný článek (404/410) ale vyřadíme.
      if (chyba.status !== 404 && chyba.status !== 410) {
        akce.push(...(predchozi.akce || []).filter((a) => a.url === url)
          .map((a) => pouzijDoplnek(a, najdiDoplnek(doplnky, url))));
      }
      return;
    }
    if (jePrehledVikendu(url)) {
      const p = prevedPrehled(url, html);
      if (p) { prehledy.push(p); console.log(`✓ ${url} → víkendový přehled`); }
      else console.log(`${V_GITHUB ? '::warning::' : ''}Víkendový přehled bez rozpoznaného termínu: ${url}`);
      return;
    }
    const eventy = vytahniJsonLd(html).flatMap(najdiEventy);
    const prevedene = eventy
      .map((ev) => prevedEvent(ev, url, html, najdiDoplnek(doplnky, url), eventy.length))
      .filter(Boolean);
    if (!prevedene.length) {
      bezJsonLd.push(url);
      return;
    }
    console.log(`✓ ${url} → ${prevedene.length}× akce`);
    akce.push(...prevedene);
  });

  // odstranit duplicity (stejná akce může být ve více blocích JSON-LD)
  const unikatni = [...new Map(akce.map((a) => [a.id, a])).values()];
  unikatni.sort((a, b) => a.zacatek.localeCompare(b.zacatek) || a.nazev.localeCompare(b.nazev, 'cs'));

  const varovani = V_GITHUB ? '::warning::' : '';
  console.log('');
  if (bezJsonLd.length) {
    console.log(`Přeskočeno – článek nemá Event JSON-LD (${bezJsonLd.length}):`);
    bezJsonLd.sort().forEach((u) => console.log(`${varovani}Bez Event JSON-LD: ${u}`));
  }
  if (chyby.length) {
    console.log(`Nepodařilo se stáhnout (${chyby.length}), ponechány minulé údaje:`);
    chyby.forEach((c) => console.log(`${varovani}Chyba stahování ${c.url}: ${c.duvod}`));
  }
  const bezKraje = unikatni.filter((a) => !a.kraj);
  bezKraje.forEach((a) => console.log(`${varovani}Nezjištěn kraj: ${a.nazev} (${a.url}) – doplňte ho v doplnky.json`));
  const bezTypu = unikatni.filter((a) => !a.typy.length || a.typy.includes('ostatni'));
  bezTypu.forEach((a) => console.log(`Nezjištěn typ: ${a.nazev} (${a.url})`));

  if (!unikatni.length && (predchozi.akce || []).length) {
    console.log('::error::Nenašla se žádná akce, ale minule jich bylo ' + predchozi.akce.length + '. Soubor nepřepisuji (web je možná nedostupný).');
    process.exit(1);
  }

  const vystup = {
    aktualizovano: new Date().toISOString(),
    zdroj: SITEMAP_URL,
    pocet: unikatni.length,
    akce: unikatni,
  };
  await writeFile(VYSTUP, JSON.stringify(vystup, null, 1) + '\n');
  // víkendové přehledy: při výpadku stahování ponechat minulé (ať nezmizí), nové podle termínu
  const minulePrehledy = (await nactiJson(VYSTUP_PREHLEDU, { prehledy: [] })).prehledy || [];
  const noveUrl = new Set(prehledy.map((p) => p.url));
  const chybneUrl = new Set(chyby.filter((c) => c.status !== 404).map((c) => c.url));
  const vsechnyPrehledy = [...prehledy, ...minulePrehledy.filter((p) => !noveUrl.has(p.url) && chybneUrl.has(p.url))]
    .sort((a, b) => a.zacatek.localeCompare(b.zacatek));
  await writeFile(VYSTUP_PREHLEDU, JSON.stringify({ aktualizovano: vystup.aktualizovano, pocet: vsechnyPrehledy.length, prehledy: vsechnyPrehledy }, null, 1) + '\n');
  console.log(`Uloženo ${vsechnyPrehledy.length} víkendových přehledů do ${path.basename(VYSTUP_PREHLEDU)}.`);
  console.log(`Akcí s plakátem pořadatele: ${unikatni.filter((a) => a.plakat).length} z ${unikatni.length}.`);
  console.log(`\nUloženo ${unikatni.length} akcí do ${path.relative(process.cwd(), VYSTUP) || VYSTUP}.`);

  if (process.env.GITHUB_STEP_SUMMARY) {
    const radky = [
      '## Aktualizace kalendáře akcí',
      `- článků v kalendáři: **${clanky.length}**`,
      `- uložených akcí: **${unikatni.length}**`,
      `- přeskočeno bez Event JSON-LD: **${bezJsonLd.length}**`,
      `- chyby stahování: **${chyby.length}**`,
      `- akce bez kraje: **${bezKraje.length}**`,
      '',
      ...(bezJsonLd.length ? ['### Články bez Event JSON-LD', ...bezJsonLd.map((u) => `- ${u}`), ''] : []),
      ...(bezKraje.length ? ['### Akce bez kraje (doplňte v doplnky.json)', ...bezKraje.map((a) => `- ${a.nazev} – ${a.url}`), ''] : []),
    ];
    await appendFile(process.env.GITHUB_STEP_SUMMARY, radky.join('\n') + '\n');
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((chyba) => {
    console.error('::error::' + (chyba && chyba.stack ? chyba.stack : chyba));
    process.exit(1);
  });
}
