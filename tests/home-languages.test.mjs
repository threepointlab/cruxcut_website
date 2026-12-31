import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import worker, {attributionEvent, crawlPage} from '../src/index.js';
import {HOME_LANGS, LANG_CODES, acceptLanguages, cookieLanguage, homePath, matchTag, pickLanguage} from '../assets/home/lang-core.mjs';
import {pageBucket} from '../assets/home/attribution-core.mjs';
import {translatePage} from '../scripts/home-i18n/extract.mjs';

const read = file => readFile(new URL(`../${file}`, import.meta.url), 'utf8');
const page = lang => (lang === 'en' ? 'index.html' : `${lang}/index.html`);
const env = {ASSETS: {fetch: async r => new Response(new URL(r.url).pathname, {headers: {'Content-Type': 'text/html', ETag: '"x"'}})}};
const open = (path, headers = {}, method = 'GET') => worker.fetch(new Request(`https://www.cruxcut.com${path}`, {method, headers: {Accept: 'text/html', 'User-Agent': 'Mozilla/5.0 (iPhone) Safari', ...headers}}), env);

test('language matching follows the visitor order and script variants', () => {
  for (const [tag, want] of [['ko-KR','ko'],['zh-CN','zh-Hans'],['zh','zh-Hans'],['zh-TW','zh-Hant'],['zh-Hant-HK','zh-HK'],['yue-Hant-HK','zh-HK'],['iw-IL','he'],['in-ID','id'],['pt-BR','pt'],['es-MX','es'],['sv-SE',null],['',null]]) assert.equal(matchTag(tag), want, tag);
  assert.equal(pickLanguage(acceptLanguages('sv-SE,ja;q=0.8,en;q=0.9')), 'en');
  assert.equal(pickLanguage(acceptLanguages('sv-SE,ja;q=0.8')), 'ja');
  assert.equal(pickLanguage(acceptLanguages('*')), 'en');
  assert.equal(pickLanguage(acceptLanguages('ko;q=0')), 'en');
  assert.equal(cookieLanguage('a=1; cc_lang=zh-Hans; b=2'), 'zh-Hans');
  for (const bad of ['cc_lang=xx','cc_lang=//evil','xcc_lang=ko','']) assert.equal(cookieLanguage(bad), null, bad);
});

test('the bare homepage follows the browser language and keeps campaign tags', async () => {
  const r = await open('/?utm_source=ig&utm_campaign=bio', {'Accept-Language': 'ko-KR,ko;q=0.9,en;q=0.8'});
  assert.equal(r.status, 302);
  assert.equal(r.headers.get('Location'), 'https://www.cruxcut.com/ko/?utm_source=ig&utm_campaign=bio');
  assert.match(r.headers.get('Vary'), /Accept-Language/); assert.match(r.headers.get('Cache-Control'), /no-store/);
  const en = await open('/', {'Accept-Language': 'en-US,en;q=0.9,ko;q=0.8'});
  assert.equal(en.status, 200); assert.match(en.headers.get('Vary'), /Accept-Language/);
});

test('a chosen language wins, direct links never move, crawlers and non-page requests stay on English', async () => {
  assert.equal((await open('/', {'Accept-Language': 'ko-KR', Cookie: 'cc_lang=en'})).status, 200);
  assert.equal((await open('/', {'Accept-Language': 'ko-KR', Cookie: 'cc_lang=ja'})).headers.get('Location'), 'https://www.cruxcut.com/ja/');
  assert.equal((await open('/ja/', {'Accept-Language': 'ko-KR', Cookie: 'cc_lang=en'})).status, 200);
  for (const ua of ['Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)','Yeti/1.1 (Naver Corp.)','GPTBot/1.2','facebookexternalhit/1.1']) assert.equal((await open('/', {'Accept-Language': 'ko-KR', 'User-Agent': ua})).status, 200, ua);
  assert.equal((await open('/', {'Accept-Language': 'ko-KR', Accept: '*/*'})).status, 200);
});

test('every homepage language is complete, self-canonical and lists every other language', async () => {
  const names = new Set(HOME_LANGS.map(([, n]) => n)); assert.equal(names.size, LANG_CODES.length);
  const english = JSON.parse(await read('scripts/home-i18n/en.json'));
  const sitemap = await read('sitemap.xml');
  for (const lang of LANG_CODES) {
    const html = await read(page(lang)); const url = `https://www.cruxcut.com${homePath(lang)}`;
    assert.match(html, new RegExp(`<html lang="${lang}"${lang === 'he' ? ' dir="rtl"' : ''}>`), lang);
    assert.ok(html.includes(`<link rel="canonical" href="${url}">`), `${lang} canonical`);
    for (const other of LANG_CODES) assert.ok(html.includes(`<link rel="alternate" hreflang="${other}" href="https://www.cruxcut.com${homePath(other)}">`) && html.includes(`data-lang="${other}"`), `${lang} -> ${other}`);
    assert.match(html, /hreflang="x-default" href="https:\/\/www\.cruxcut\.com\/"/);
    assert.equal((html.match(/aria-current="true"/g) || []).length, 1, lang);
    assert.equal((sitemap.match(new RegExp(`<loc>${url}</loc>`, 'g')) || []).length, 1, `${lang} sitemap`);
    for (const [, json] of html.matchAll(/<script type="application\/(?:ld\+)?json"[^>]*>([\s\S]*?)<\/script>/g)) JSON.parse(json);
    if (lang === 'en' || lang === 'ko') continue;
    const dict = JSON.parse(await read(`scripts/home-i18n/${lang}.json`));
    assert.deepEqual(Object.keys(dict), english, `${lang} keys`);
    for (const [source, text] of Object.entries(dict)) {
      assert.ok(text.trim(), `${lang}: ${source}`);
      for (const tag of [/<br>/g, /<strong>/g, /<\/strong>/g]) assert.equal((text.match(tag) || []).length, (source.match(tag) || []).length, `${lang} ${tag}: ${source}`);
      assert.doesNotMatch(text.replace(/<\/?(?:br|strong)>/g, ''), /[<>"]/, `${lang}: ${source}`);
    }
  }
});

test('generated pages match the English source and the translation files', async () => {
  const strip = s => s.replace(/<!--lang-->[\s\S]*?<!--\/lang-->/, '');
  const seen = new Set(); translatePage(strip(await read('index.html')), s => { seen.add(s); return s; });
  const english = new Set(JSON.parse(await read('scripts/home-i18n/en.json')));
  for (const s of seen) assert.ok(english.has(s), `new English text needs translating: ${s}`);
  for (const lang of LANG_CODES.filter(l => !['en','ko'].includes(l))) {
    const dict = JSON.parse(await read(`scripts/home-i18n/${lang}.json`));
    const html = await read(page(lang));
    for (const s of seen) assert.ok(html.includes(dict[s]) || html.includes(dict[s].replace(/"/g, '&quot;')), `${lang} is stale, run scripts/build-home-locales.mjs: ${s}`);
  }
});

test('language is counted per page without free text', async () => {
  assert.equal(pageBucket('/ja/'), 'home_ja'); assert.equal(pageBucket('/zh-Hans'), 'home_zh-Hans'); assert.equal(pageBucket('/ja/x'), 'other');
  assert.equal(crawlPage('/ja/'), 'home_ja');
  const points = [];
  const send = p => attributionEvent(new Request('https://www.cruxcut.com/api/attribution-event', {method: 'POST', headers: {'Content-Type': 'application/json', Origin: 'https://www.cruxcut.com'}, body: JSON.stringify({v:2,event:'pageview',source:'instagram',campaign:'bio',method:'utm',page:p,target:'none',placement:'none',exp:'home_v2',arm:'a',platform:'ios'})}), {WEB_ANALYTICS: {writeDataPoint: x => points.push(x)}});
  assert.equal((await send('home_ja')).status, 204); assert.equal((await send('home_xx')).status, 400); assert.equal(points.length, 1);
  const js = await read('assets/home/analytics.js');
  for (const s of ['browser_language','language_source','Web Language Changed','cruxcut\\.com$/.test(location.hostname)']) assert.ok(js.includes(s), s);
});

test('footer links wrap so long languages never push tablets sideways', async () => {
  const css = await readFile(new URL('../assets/home/home.css', import.meta.url), 'utf8');
  assert.match(css, /\.footer nav\{flex-wrap:wrap\}\n@media\(min-width:601px\)/);
});
