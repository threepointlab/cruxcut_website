// Homepage languages, most users first (app users by country, 2026-12-31). Shared by the Worker, the browser and the build script.
export const HOME_LANGS = [
  ['en','English'],['ja','日本語'],['th','ไทย'],['ko','한국어'],['es','Español'],['zh-HK','繁體中文（香港）'],['id','Bahasa Indonesia'],['de','Deutsch'],['fr','Français'],['zh-Hans','简体中文'],['he','עברית'],['pt','Português'],['it','Italiano'],['nl','Nederlands'],['pl','Polski'],['cs','Čeština'],['zh-Hant','繁體中文'],['uk','Українська'],['ru','Русский'],['tr','Türkçe'],['hu','Magyar'],['sk','Slovenčina'],
];
export const LANG_CODES = HOME_LANGS.map(([code]) => code);
export const LANG_COOKIE = 'cc_lang';
export const homePath = lang => (lang === 'en' ? '/' : `/${lang}/`);

// One BCP 47 tag -> a homepage language, or null when we have no page for it.
export function matchTag(tag) {
  const parts = String(tag || '').trim().toLowerCase().split('-');
  const primary = {iw:'he', in:'id'}[parts[0]] || parts[0];
  if (primary === 'yue') return 'zh-HK';
  if (primary === 'zh') return parts.includes('hk') || parts.includes('mo') ? 'zh-HK' : parts.includes('hant') || parts.includes('tw') ? 'zh-Hant' : 'zh-Hans';
  return LANG_CODES.includes(primary) ? primary : null;
}
// First supported language in the visitor's own order. Falls back to English.
export function pickLanguage(tags) { for (const tag of tags) { const lang = matchTag(tag); if (lang) return lang; } return 'en'; }
export function acceptLanguages(header) {
  return String(header || '').split(',').slice(0, 20).map((part, index) => {
    const [tag, ...params] = part.trim().split(';');
    const q = params.map(p => /^\s*q=([\d.]+)\s*$/i.exec(p)?.[1]).find(Boolean);
    return {tag, index, q: q === undefined ? 1 : Number(q) || 0};
  }).filter(x => x.tag && x.tag !== '*' && x.q > 0).sort((a, b) => b.q - a.q || a.index - b.index).map(x => x.tag);
}
export function cookieLanguage(header) {
  const value = new RegExp(`(?:^|;\\s*)${LANG_COOKIE}=([A-Za-z-]{2,8})(?:;|$)`).exec(header || '')?.[1];
  return LANG_CODES.includes(value) ? value : null;
}
