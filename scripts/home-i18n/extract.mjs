// Splits the English homepage into translatable strings. Used by build-home-locales.mjs and to refresh en.json.
const SKIP_TEXT = new Set(['cruxcut','CruxCut','Android','App Store','Google Play','App Store · iPhone','Google Play · Android','CruxCut · Android','×','↓','9:16','.']);
const ATTRS = /\b(alt|aria-label|data-faq-question|content)="([^"]*)"/g;
const META = /name="(description|twitter:title|twitter:description)"|property="(og:title|og:description|og:image:alt)"/;
export function translatePage(html, translate) {
  const tokens = html.split(/(<!--[\s\S]*?-->|<script\b[\s\S]*?<\/script>|<style\b[\s\S]*?<\/style>|<[^>]+>)/);
  let out = '', run = '', inP = false, skip = false;
  const flush = () => {
    if (!run) return;
    const [, a, body, b] = /^(\s*)([\s\S]*?)(\s*)$/.exec(run); run = '';
    out += a + (skip || !/\p{L}/u.test(body.replace(/<[^>]+>|&[a-z#0-9]+;/gi, '')) || SKIP_TEXT.has(body) ? body : translate(body)) + b;
  };
  for (const t of tokens) {
    if (!t) continue;
    if (!t.startsWith('<')) { run += t; continue; }
    if (/^<br\b/.test(t) || (inP && /^<\/?strong>$/.test(t))) { run += t; continue; }
    flush();
    if (/^<p[\s>]/.test(t)) inP = true; if (/^<\/p>/.test(t)) inP = false;
    if (/^<p>$/.test(t) && /<\/nav>$/.test(out)) skip = true; // footer legal line stays as registered
    if (skip && /^<\/p>/.test(t)) skip = false;
    if (/^<(script|style|!--)/.test(t)) { out += t; continue; }
    out += t.replace(ATTRS, (m, name, value) => {
      if (name === 'content' && !META.test(t)) return m;
      if (!/\p{L}/u.test(value) || SKIP_TEXT.has(value)) return m;
      return `${name}="${translate(value).replace(/"/g, '&quot;')}"`;
    });
  }
  flush();
  return out;
}
