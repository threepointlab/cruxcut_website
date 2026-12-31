/* Homepage language: remembers an explicit choice, labels visits for analytics, keeps long words inside the screen. */
import {LANG_COOKIE, LANG_CODES, matchTag, pickLanguage, cookieLanguage} from './lang-core.mjs';
const root = document.documentElement;
const shown = LANG_CODES.includes(root.lang) ? root.lang : 'en';
const preferred = navigator.languages?.length ? [...navigator.languages] : [navigator.language || ''];
const chosen = cookieLanguage(document.cookie);
// Bounded labels only: a standard language tag, never free text or an identifier.
root.dataset.browserLang = /^[A-Za-z]{2,3}(-[A-Za-z]{4})?(-([A-Za-z]{2}|\d{3}))?$/.test(preferred[0] || '') ? preferred[0] : 'other';
root.dataset.langSource = chosen === shown ? 'chosen' : pickLanguage(preferred) === shown ? 'matched' : 'other';
try {
  const from = sessionStorage.getItem('cc_lang_from'); sessionStorage.removeItem('cc_lang_from');
  if (LANG_CODES.includes(from) && from !== shown) window.__ccLangChange = {from, to: shown};
} catch { /* Storage is optional. */ }

const menu = document.querySelector('.lang-switch');
menu?.addEventListener('click', event => {
  const link = event.target.closest?.('a[data-lang]'); if (!link || !matchTag(link.dataset.lang)) return;
  document.cookie = `${LANG_COOKIE}=${link.dataset.lang}; Path=/; Max-Age=31536000; SameSite=Lax${location.protocol === 'https:' ? '; Secure' : ''}`;
  if (event.ctrlKey || event.metaKey || event.shiftKey) return;
  try { sessionStorage.setItem('cc_lang_from', shown); } catch { /* Optional. */ }
  if (link.dataset.lang !== shown) { event.preventDefault(); location.assign(link.getAttribute('href') + location.search); } else { event.preventDefault(); menu.open = false; }
});
document.addEventListener('click', event => { if (menu?.open && !menu.contains(event.target)) menu.open = false; });
document.addEventListener('keydown', event => { if (event.key === 'Escape' && menu?.open) { menu.open = false; menu.querySelector('summary').focus(); } });

// Generated languages can have words wider than a phone at headline size: shrink only the lines that do not fit.
if (document.body.classList.contains('home-locale')) {
  const fit = () => document.querySelectorAll('main h1, main h2, main h2 strong, main h3, .feature-story-copy > p').forEach(el => {
    if (el.classList.contains('fit-lines') || el.clientWidth < 10) return;
    el.style.fontSize = ''; el.style.whiteSpace = '';
    const start = parseFloat(getComputedStyle(el).fontSize);
    const box = () => (getComputedStyle(el).display === 'inline' ? el.closest('h2') : el);
    const shrink = floor => { for (let size = start; size > start * floor && box().clientWidth > 0 && box().scrollWidth > box().clientWidth + 1;) el.style.fontSize = `${size = Math.floor(size * .95)}px`; return box().scrollWidth <= box().clientWidth + 1; };
    // Headlines written as separate lines keep those lines; anything still too long wraps normally.
    if (el.querySelector('br') || el.tagName === 'STRONG') {
      el.style.whiteSpace = 'nowrap';
      if (shrink(.7)) return;
      el.style.whiteSpace = ''; el.style.fontSize = '';
    }
    shrink(.5);
  });
  const start = () => { fit(); document.fonts?.ready?.then(fit); };
  if (document.readyState === 'complete') start(); else window.addEventListener('load', start);
  document.addEventListener('DOMContentLoaded', fit);
  let timer; window.addEventListener('resize', () => { clearTimeout(timer); timer = setTimeout(fit, 150); });
}
