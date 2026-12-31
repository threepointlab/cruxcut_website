// Generates every homepage language from index.html (English) + scripts/home-i18n/<lang>.json.
// Usage: node scripts/build-home-locales.mjs   (edit index.html / ko/index.html / the JSON files, never the generated pages)
import {readFileSync, writeFileSync, mkdirSync, existsSync} from 'node:fs';
import {translatePage} from './home-i18n/extract.mjs';
import {HOME_LANGS, homePath} from '../assets/home/lang-core.mjs';
const root = new URL('../', import.meta.url);
const read = p => readFileSync(new URL(p, root), 'utf8');
const write = (p, s) => { if (!existsSync(new URL(p, root)) || read(p) !== s) writeFileSync(new URL(p, root), s); };
const SITE = 'https://www.cruxcut.com';
const OG = {en:'en_US',ja:'ja_JP',th:'th_TH',ko:'ko_KR',es:'es_MX','zh-HK':'zh_HK',id:'id_ID',de:'de_DE',fr:'fr_FR','zh-Hans':'zh_CN',he:'he_IL',pt:'pt_BR',it:'it_IT',nl:'nl_NL',pl:'pl_PL',cs:'cs_CZ','zh-Hant':'zh_TW',uk:'uk_UA',ru:'ru_RU',tr:'tr_TR',hu:'hu_HU',sk:'sk_SK'};
const must = (s, re, to, what) => { if (!re.test(s)) throw new Error(`missing ${what}`); return s.replace(re, to); };

const alternates = [...HOME_LANGS.map(([l]) => [l, SITE + homePath(l)]), ['x-default', SITE + '/']];
const hreflang = alternates.map(([l, u]) => `<link rel="alternate" hreflang="${l}" href="${u}">`).join('');
const GLOBE = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.8" d="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 0c2.5 2.6 3.7 5.6 3.7 9s-1.2 6.4-3.7 9c-2.5-2.6-3.7-5.6-3.7-9S9.500 5.600 12 3ZM3.500 9h17M3.500 15h17"/></svg>';
const switcher = (lang, label) => `<!--lang--><details class="lang-switch"><summary aria-label="${label}">${GLOBE}<span>${lang === 'zh-Hans' ? '简' : lang === 'zh-Hant' ? '繁' : lang === 'zh-HK' ? '港' : lang.toUpperCase()}</span></summary><div class="lang-menu" dir="ltr">${HOME_LANGS.map(([l, name]) => `<a href="${homePath(l)}" hreflang="${l}" lang="${l}" data-lang="${l}"${l === lang ? ' aria-current="true"' : ''}>${name}</a>`).join('')}</div></details><!--/lang-->`;
const SWITCH = /<!--lang-->[\s\S]*?<!--\/lang-->/;
const HREFLANG = /(?:<link rel="alternate" hreflang="[^"]+" href="[^"]+">)+/;
const common = (html, lang, label) => must(must(html, SWITCH, () => switcher(lang, label), 'language switcher'), HREFLANG, hreflang, 'hreflang');

const jsKeys = JSON.parse(read('scripts/home-i18n/js-keys.json'));
const strip = s => s.replace(/<br\s*\/?>/g, ' ').replace(/<[^>]+>/g, '');
const decode = s => strip(s).replace(/&rsquo;/g, '’').replace(/&#8209;/g, '\u2011').replace(/&amp;/g, '&').replace(/&quot;/g, '"');

let en = common(read('index.html'), 'en', 'Language');
en = must(en, /"inLanguage":\[[^\]]*\]/, `"inLanguage":${JSON.stringify(HOME_LANGS.map(([l]) => l))}`, 'site languages');
write('index.html', en);
write('ko/index.html', common(read('ko/index.html'), 'ko', '언어'));

const source = en.replace(SWITCH, '<!--lang--><!--/lang-->');
for (const [lang] of HOME_LANGS) {
  if (lang === 'en' || lang === 'ko') continue;
  const file = `scripts/home-i18n/${lang}.json`;
  if (!existsSync(new URL(file, root))) throw new Error(`missing ${file}`);
  const dict = JSON.parse(read(file));
  const missing = new Set();
  const t = s => { if (!dict[s]) missing.add(s); return dict[s] || s; };
  let html = translatePage(source, t);
  jsKeys.forEach(t); t('Language');
  if (missing.size) throw new Error(`${lang}: ${missing.size} untranslated: ${[...missing].slice(0, 5).join(' | ')}`);
  const url = SITE + homePath(lang);
  const faq = [...source.matchAll(/<summary>([\s\S]*?)<\/summary><p>([\s\S]*?)<\/p>/g)].map(([, q, a]) => ({'@type':'Question', name: decode(t(q)), acceptedAnswer: {'@type':'Answer', text: decode(t(a))}}));
  const graph = {'@context':'https://schema.org','@graph':[
    {'@type':'WebPage','@id':`${url}#webpage`,url,name:decode(t('CruxCut — Climbing Video Editor for iPhone & Android')),inLanguage:lang,isPartOf:{'@id':`${SITE}/#website`},about:{'@id':`${SITE}/#app`},publisher:{'@id':`${SITE}/#organization`}},
    {'@type':'FAQPage','@id':`${url}#faq`,inLanguage:lang,mainEntity:faq}]};
  html = must(html, /<html lang="en">/, `<html lang="${lang}"${lang === 'he' ? ' dir="rtl"' : ''}>`, 'html lang');
  html = must(html, /<body>/, '<body class="home-locale">', 'body');
  html = must(html, /<link rel="canonical" href="[^"]+">/, `<link rel="canonical" href="${url}">`, 'canonical');
  html = must(html, /<meta property="og:url" content="[^"]+">/, `<meta property="og:url" content="${url}"><meta property="og:locale" content="${OG[lang]}">`, 'og:url');
  html = must(html, /<script type="application\/ld\+json">[\s\S]*?<\/script>/, () => `<script type="application/ld+json">${JSON.stringify(graph).replace(/</g, '\\u003c')}</script>`, 'json-ld');
  html = html.replace(SWITCH, () => switcher(lang, t('Language')))
    .replace(/(class="(?:hero-)?wordmark" href=)"\/"/g, `$1"${homePath(lang)}"`)
    .replace(/ct=website_home&/g, `ct=website_home_${lang.toLowerCase()}&`)
    .replace('href="/guides"', `href="/${lang}/guides/"`).replace('href="/guides/automatic-climbing-highlights"', `href="/${lang}/guides/automatic-climbing-highlights"`);
  const copy = Object.fromEntries(jsKeys.concat('Get CruxCut on Google Play').map(k => [k, t(k)]));
  html = must(html, /<meta name="cruxcut-amplitude-key"/, () => `<script type="application/json" id="cc-home-copy">${JSON.stringify(copy).replace(/</g, '\\u003c')}</script>\n<meta name="cruxcut-amplitude-key"`, 'scripts');
  mkdirSync(new URL(`${lang}/`, root), {recursive: true});
  write(`${lang}/index.html`, html);
}

// Sitemap: one entry per homepage, each listing every language. Guide entries are left alone.
const live = HOME_LANGS.filter(([l]) => l === 'en' || existsSync(new URL(`${l}/index.html`, root))).map(([l]) => SITE + homePath(l));
let map = read('sitemap.xml');
const today = process.env.LASTMOD || new Date().toISOString().slice(0, 10);
const old = [...map.matchAll(/\s*<url>\s*<loc>([^<]+)<\/loc>\s*<lastmod>([^<]+)<\/lastmod>[\s\S]*?<\/url>/g)].filter(m => HOME_LANGS.some(([l]) => m[1] === SITE + homePath(l)));
const kept = new Map(old.map(m => [m[1], m[0].includes(`href="${SITE}/ja/"`) ? m[2] : today]));
for (const m of old) map = map.replace(m[0], '');
const links = alternates.map(([l, u]) => `    <xhtml:link rel="alternate" hreflang="${l}" href="${u}"/>`).join('\n');
map = map.replace(/(<urlset[^>]*>)/, (m) => m + live.map(u => `\n  <url>\n    <loc>${u}</loc>\n    <lastmod>${kept.get(u) || today}</lastmod>\n${links}\n  </url>`).join(''));
write('sitemap.xml', map);
console.log(`home languages: ${live.length}`);
