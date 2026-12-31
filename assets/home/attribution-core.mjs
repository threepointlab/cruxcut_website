export const SOURCES = ['instagram','reddit','google','bing','duckduckgo','chatgpt','perplexity','claude','gemini','copilot','other_referral','direct_or_unknown','other_campaign'];
export const CAMPAIGNS = ['bio','story','community','website','launch','qa','other','none'];
export const TTL = 30 * 60 * 1000;
const aliases = {ig:'instagram',instagram:'instagram',reddit:'reddit',google:'google',bing:'bing',duckduckgo:'duckduckgo',chatgpt:'chatgpt',openai:'chatgpt',perplexity:'perplexity',claude:'claude',gemini:'gemini',copilot:'copilot'};
export function safeURL(value) { try { const u = new URL(value); return /^https?:$/.test(u.protocol) && !u.username && !u.password ? u : null; } catch { return null; } }
export function referrerSource(value) {
 const u = safeURL(value); if (!u) return 'direct_or_unknown';
 const h = u.hostname.toLowerCase().replace(/\.$/, '');
 const domains = [['gemini',['gemini.google.com']],['copilot',['copilot.microsoft.com']],['chatgpt',['chatgpt.com','chat.openai.com']],['perplexity',['perplexity.ai']],['claude',['claude.ai']],['instagram',['instagram.com']],['reddit',['reddit.com','redd.it']],['google',['google.com','google.co.kr','google.co.uk','google.co.jp','google.de','google.fr','google.ca','google.com.au']],['bing',['bing.com']],['duckduckgo',['duckduckgo.com']]];
 for (const [source, list] of domains) if (list.some(d => h === d || h.endsWith('.'+d))) return source;
 return 'other_referral';
}
export function validContext(c, now) { return c && SOURCES.includes(c.source) && CAMPAIGNS.includes(c.campaign) && ['utm','referrer','none'].includes(c.method) && Number.isFinite(c.expires) && c.expires > now && c.expires <= now + TTL; }
export function classify(href, referrer, previous, now = Date.now()) {
 const u = new URL(href); const raw = u.searchParams.get('utm_source');
 if (raw !== null || u.searchParams.has('utm_campaign') || u.searchParams.has('utm_medium')) {
  const campaign = (u.searchParams.get('utm_campaign') || '').toLowerCase();
  return {source:aliases[(raw || '').toLowerCase()] || 'other_campaign',campaign:CAMPAIGNS.includes(campaign) && campaign !== 'none' ? campaign : 'other',method:'utm',expires:now+TTL};
 }
 if (u.pathname === '/download/android' && SOURCES.includes(u.searchParams.get('source')) && CAMPAIGNS.includes(u.searchParams.get('campaign'))) return {source:u.searchParams.get('source'),campaign:u.searchParams.get('campaign'),method:['utm','referrer','none'].includes(u.searchParams.get('attr_method')) ? u.searchParams.get('attr_method') : 'none',expires:now+TTL};
 const r = safeURL(referrer);
 if ((!r || r.origin === u.origin) && validContext(previous,now)) return previous;
 const source = r && r.origin !== u.origin ? referrerSource(referrer) : 'direct_or_unknown';
 return {source,campaign:'none',method:source === 'direct_or_unknown' ? 'none' : 'referrer',expires:now+TTL};
}
export const ARMS = ['a','b'];
// Home A/B install attribution: iOS gets one App Store campaign token per arm (ct=website_home_v2_a|b,
// kept short so each arm clears App Store Connect's campaign display threshold sooner); Android carries
// the arm as utm_content in the Play install referrer, which the app stores as install_content.
const armOf = arm => ARMS.includes(arm) ? arm : null;
export function decorate(href, context, origin, arm) {
 const u = new URL(href,origin); const a = armOf(arm);
 if(u.hostname === 'apps.apple.com' && /\/id6771268613$/.test(u.pathname) && !u.searchParams.has('pt')) { u.searchParams.set('pt','127608181'); u.searchParams.set('mt','8'); } // ct is only counted by App Store Connect with our provider token
 if(u.hostname === 'apps.apple.com') u.searchParams.set('ct',a ? `website_home_v2_${a}` : `website_${context.source}_${context.campaign}`);
 else if(u.origin === origin && u.pathname === '/download/android') {
  u.searchParams.set('source',context.source); u.searchParams.set('campaign',context.campaign); u.searchParams.set('attr_method',context.method);
  if (a) u.searchParams.set('arm',a); else u.searchParams.delete('arm');
 }
 else if(u.hostname === 'play.google.com' && u.pathname === '/store/apps/details' && u.searchParams.get('id') === 'com.threepointlab.cruxcut') return playURL(context,a);
 return u.href;
}
export function playURL(context, arm) {
 const u = new URL('https://play.google.com/store/apps/details?id=com.threepointlab.cruxcut');
 const r = {utm_source:context.source,utm_campaign:context.campaign,utm_medium:'website'}; const a = armOf(arm);
 if (a) r.utm_content = `home_v2_${a}`;
 u.searchParams.set('referrer',new URLSearchParams(r).toString());
 return u.href;
}
const HOME_PATH = /^\/(ko|ja|es|zh-Hans|fr|de|it|pt|ru|uk|pl|cs|sk|hu|nl|tr|he|th|id|zh-Hant|zh-HK)\/?$/;
export function pageBucket(path) { return (path.startsWith('/guides') || /^\/(ko|ja|es|zh-Hans|fr|de|it|pt|ru|uk|pl|cs|sk|hu|nl|tr|he|th|id|zh-Hant|zh-HK)\/guides(\/|$)/.test(path)) ? 'guides' : path.startsWith('/download/android') ? 'android' : path === '/' ? 'home_en' : HOME_PATH.test(path) ? `home_${HOME_PATH.exec(path)[1]}` : 'other'; }
