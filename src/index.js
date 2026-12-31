import {LANG_CODES, acceptLanguages, cookieLanguage, homePath, pickLanguage} from '../assets/home/lang-core.mjs';
// Local canonical redirects must keep campaign tags and other query parameters intact.
function canonicalRedirect(path, incoming, status) {
    const destination = new URL(path, incoming);
    destination.search = incoming.search;
    return Response.redirect(destination, status);
}
// Keep these bounded enums in sync with assets/home/attribution-core.mjs.
const ATTR_SOURCES = ['instagram','reddit','google','bing','duckduckgo','chatgpt','perplexity','claude','gemini','copilot','other_referral','direct_or_unknown','other_campaign'];
const ATTR_CAMPAIGNS = ['bio','story','community','website','launch','qa','other','none'];
const ATTR_PAGES = [...LANG_CODES.map(l => `home_${l}`),'guides','android','other'];
export function attributedPlayURL(url) {
    const source = url.searchParams.get('source'); const campaign = url.searchParams.get('campaign');
    if (!ATTR_SOURCES.includes(source) || !ATTR_CAMPAIGNS.includes(campaign)) return PLAY_URL;
    const target = new URL(PLAY_URL);
    const referrer = {utm_source:source,utm_campaign:campaign,utm_medium:'website'};
    const arm = url.searchParams.get('arm'); if (arm === 'a' || arm === 'b') referrer.utm_content = `home_v2_${arm}`;
    target.searchParams.set('referrer',new URLSearchParams(referrer).toString());
    return target.href;
}
export async function attributionEvent(request, env) {
    const headers = {'Cache-Control':'no-store'};
    const reply = status => new Response(null,{status,headers});
    if (request.method !== 'POST') return new Response(null,{status:405,headers:{...headers,Allow:'POST'}});
    const origin = new URL(request.url).origin;
    const supplied = request.headers.get('Origin');
    let referOrigin; try { referOrigin = new URL(request.headers.get('Referer')).origin; } catch {}
    if ((supplied && supplied !== origin) || (!supplied && referOrigin !== origin) || (referOrigin && referOrigin !== origin) || request.headers.get('Sec-Fetch-Site') === 'cross-site') return reply(403);
    if (request.headers.get('Sec-GPC') === '1' || request.headers.get('DNT') === '1' || /bot|crawler|spider|headless|slurp|facebookexternalhit|preview/i.test(request.headers.get('User-Agent') || '')) return reply(204);
    if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('Content-Type') || '')) return reply(415);
    if (Number(request.headers.get('Content-Length')) > 2048) return reply(413);
    // Read a bounded stream, not an unbounded request.text().
    const reader = request.body?.getReader(); if (!reader) return reply(400);
    let length = 0; const parts = [];
    while (true) { const {done,value} = await reader.read(); if(done) break; length += value.byteLength; if(length > 2048) { await reader.cancel(); return reply(413); } parts.push(value); }
    const bytes = new Uint8Array(length); let offset=0; for(const part of parts) { bytes.set(part,offset); offset += part.length; }
    let data; try { data = JSON.parse(new TextDecoder().decode(bytes)); } catch { return reply(400); }
    const v1Fields = ['v','event','source','campaign','method','page','target','placement'];
    const v2Fields = [...v1Fields,'exp','arm','platform'];
    if (!data || typeof data !== 'object' || Array.isArray(data) || ![1,2].includes(data.v)) return reply(400);
    const fields = data.v === 2 ? v2Fields : v1Fields;
    const events = data.v === 2 ? ['pageview','click','cta_view','scroll'] : ['pageview','click'];
    const clickPlacements = data.v === 2 ? ['hero','nav','final','community','footer','dialog','sticky','zoom'] : ['hero','nav','final','community','footer','dialog'];
    if (Object.keys(data).length !== fields.length || Object.keys(data).some(k => !fields.includes(k)) || !events.includes(data.event) || !ATTR_SOURCES.includes(data.source) || !ATTR_CAMPAIGNS.includes(data.campaign) || !['utm','referrer','none'].includes(data.method) || !ATTR_PAGES.includes(data.page) || !['none','appstore','googleplay'].includes(data.target)) return reply(400);
    if (data.v === 2 && (!['none','home_v2'].includes(data.exp) || !['none','a','b'].includes(data.arm) || (data.exp === 'none') !== (data.arm === 'none') || !['ios','android','desktop','other'].includes(data.platform))) return reply(400);
    const placementOk = data.event === 'pageview' ? data.target === 'none' && data.placement === 'none'
        : data.event === 'click' ? data.target !== 'none' && clickPlacements.includes(data.placement)
        : data.event === 'cta_view' ? data.target === 'none' && ['hero','zoom','final'].includes(data.placement)
        : data.target === 'none' && ['d25','d50','d75','d100'].includes(data.placement);
    if (!placementOk) return reply(400);
    if (!env.WEB_ANALYTICS || typeof env.WEB_ANALYTICS.writeDataPoint !== 'function') return reply(503);
    try {
        if (data.v === 2) env.WEB_ANALYTICS.writeDataPoint({indexes:['web_v2'],blobs:['v2',data.event,data.source,data.method,data.campaign,data.page,data.target,data.placement,data.exp,data.arm,data.platform],doubles:[1]});
        else env.WEB_ANALYTICS.writeDataPoint({indexes:['web_v1'],blobs:['v1',data.event,data.source,data.method,data.campaign,data.page,data.target,data.placement],doubles:[1]});
        return reply(204);
    } catch { return reply(503); }
}
const PLAY_PACKAGE = "com.threepointlab.cruxcut";
const PLAY_URL = `https://play.google.com/store/apps/details?id=${PLAY_PACKAGE}`;
const STATUS_TTL = 120;

// Public Play HTML is not a stable release API. Only explicit install evidence opens the gate.
export function inspectPlayListing(html, finalUrl, releaseVerified = false) {
    let url;
    try { url = new URL(finalUrl); } catch { return false; }
    if (url.hostname !== "play.google.com" || url.pathname !== "/store/apps/details" || url.searchParams.get("id") !== PLAY_PACKAGE) return false;
    const blocks = [...html.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)];
    const apps = blocks.flatMap(([, text]) => {
        try { const data = JSON.parse(text); return Array.isArray(data) ? data : data["@graph"] || [data]; } catch { return []; }
    });
    const canonical = [...html.matchAll(/<link\b[^>]*rel=["']canonical["'][^>]*href=["']([^"']+)["'][^>]*>/gi)].some(([, value]) => {
        try { const u = new URL(value.replace(/&amp;/g, "&")); return u.hostname === "play.google.com" && u.pathname === "/store/apps/details" && u.searchParams.get("id") === PLAY_PACKAGE; } catch { return false; }
    });
    const identified = apps.some(app => app["@type"] === "SoftwareApplication" && /(?:^|[\s:])CruxCut(?=$|[\s:])/i.test(app.name || "") && (canonical || (app.url || app["@id"] || "").includes(`/store/apps/details?id=${PLAY_PACKAGE}`)));
    if (!identified || /pre[-\s]?register|pre[-\s]?registration|coming soon/i.test(html.replace(/<script\b[\s\S]*?<\/script>/gi, ""))) return false;
    const installButton = [...html.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/gi)].some(([, attrs, text]) => {
        if (/\bdisabled\b|aria-disabled=["']true["']/i.test(attrs)) return false;
        return /^\s*Install\s*$/i.test(text.replace(/<[^>]*>/g, "")) || /aria-label=["']Install["']/i.test(attrs);
    });
    return identified && (installButton || releaseVerified);
}

export async function probePlayAvailability(lang, env = {}, fetcher = fetch) {
    const region = lang === "ko" ? "KR" : "US";
    try {
        const response = await fetcher(`${PLAY_URL}&hl=en&gl=${region}`, {headers: {"Accept-Language": "en-US,en;q=0.9"}, signal: AbortSignal.timeout(5000)});
        if (!response.ok) return {available: false, reason: "not_available", region};
        const available = inspectPlayListing(await response.text(), response.url, env.PLAY_RELEASE_VERIFIED === "true");
        return {available, reason: available ? "verified_listing" : "unconfirmed", region};
    } catch { return {available: false, reason: "probe_failed", region}; }
}

async function playStatus(request, env) {
    const url = new URL(request.url);
    const lang = url.searchParams.get("lang") === "ko" ? "ko" : "en";
    const key = new Request(new URL(`/api/play-availability?lang=${lang}`, url));
    const cache = typeof caches !== "undefined" ? caches.default : null;
    const cached = cache ? await cache.match(key).catch(() => null) : null;
    if (cached) { try { return await cached.json(); } catch { /* Ignore corrupt cache entries. */ } }
    const status = await probePlayAvailability(lang, env);
    if (cache) await cache.put(key, Response.json(status, {headers: {"Cache-Control": `public, max-age=${STATUS_TTL}`}})).catch(() => {});
    return status;
}

function comingSoonPage(ko) {
    return `<!doctype html><html lang="${ko ? "ko" : "en"}"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${ko ? "Google Play 이용 가능 여부" : "Google Play availability"} · CruxCut</title><link rel="stylesheet" href="/assets/home/home.css?v=play-entry-1"><script src="/assets/home/attribution.js" defer></script><main class="android-fallback section-shell"><p class="eyebrow">CruxCut · Android</p><h1>${ko ? "Google Play에서 확인해 주세요" : "Check availability on Google Play"}</h1><p>${ko ? "지금은 스토어 연결을 확인할 수 없어요. 지원 기기와 지역을 Google Play에서 직접 확인하세요." : "We could not verify the store connection right now. Check Google Play for supported devices and regions."}</p><a class="button" href="${PLAY_URL}">${ko ? "Google Play 확인하기" : "View on Google Play"}</a><p><a href="${ko ? "/ko/" : "/"}">${ko ? "홈으로 돌아가기" : "Back to home"}</a></p></main></html>`;
}


// Crawler visits (GEO / search visibility). Server-side because most AI crawlers never run JS.
// Bounded aggregate only: crawler family, group, page bucket, path and status. No IP, no query string.
const CRAWLERS = [
    ["chatgpt_user", "ai_user", /ChatGPT-User/i], ["claude_user", "ai_user", /Claude-User/i], ["perplexity_user", "ai_user", /Perplexity-User/i], ["mistral_user", "ai_user", /MistralAI-User/i],
    ["oai_searchbot", "ai_search", /OAI-SearchBot/i], ["claude_searchbot", "ai_search", /Claude-SearchBot/i], ["perplexitybot", "ai_search", /PerplexityBot/i], ["duckassistbot", "ai_search", /DuckAssistBot/i],
    ["gptbot", "ai_training", /GPTBot/i], ["claudebot", "ai_training", /ClaudeBot|anthropic-ai/i], ["ccbot", "ai_training", /CCBot/i], ["bytespider", "ai_training", /Bytespider/i],
    ["meta_ai", "ai_training", /meta-external(agent|fetcher)/i], ["amazonbot", "ai_training", /Amazonbot/i], ["googleother", "ai_training", /GoogleOther|Google-CloudVertexBot/i],
    ["googlebot", "search", /Googlebot|Google-InspectionTool|Storebot-Google|AdsBot-Google/i], ["bingbot", "search", /bingbot|BingPreview|msnbot/i], ["applebot", "search", /Applebot/i],
    ["naver", "search", /Yeti\/|NaverBot/i], ["yandex", "search", /YandexBot/i], ["duckduckbot", "search", /DuckDuckBot/i], ["baidu", "search", /Baiduspider/i],
    ["facebook", "social", /facebookexternalhit|facebookcatalog/i], ["kakao", "social", /kakaotalk-scrap/i], ["slack", "social", /Slackbot/i], ["discord", "social", /Discordbot/i],
    ["twitter", "social", /Twitterbot/i], ["linkedin", "social", /LinkedInBot/i], ["telegram", "social", /TelegramBot/i],
    ["seo_tool", "seo", /AhrefsBot|SemrushBot|MJ12bot|DotBot|DataForSeoBot|Screaming Frog/i],
    ["headless", "automation", /HeadlessChrome|Lighthouse|PhantomJS/i],
    ["other_bot", "other", /bot\b|bot\/|crawl|spider|slurp|preview/i],
];
export function crawlerOf(ua) {
    for (const [name, group, re] of CRAWLERS) if (re.test(ua || "")) return {name, group};
    return null;
}
const LOCALES = "ko|ja|es|zh-Hans|fr|de|it|pt|ru|uk|pl|cs|sk|hu|nl|tr|he|th|id|zh-Hant|zh-HK";
export function crawlPage(path) {
    if (path === "/" ) return "home_en";
    const home = new RegExp(`^/(${LOCALES})/?$`).exec(path);
    if (home) return `home_${home[1]}`;
    if (path === "/llms.txt") return "llms";
    if (path === "/robots.txt") return "robots";
    if (path === "/sitemap.xml") return "sitemap";
    if (path === "/guides" || path === "/guides/" || path.startsWith("/guides/")) return "guides_en";
    if (new RegExp(`^/(${LOCALES})/guides(/|$)`).test(path)) return "guides_localized";
    if (new RegExp(`^/(${LOCALES})(/|$)`).test(path)) return "localized_other";
    return "other";
}
function recordCrawl(request, env, status) {
    try {
        if (!["GET", "HEAD"].includes(request.method) || !env.WEB_ANALYTICS?.writeDataPoint) return;
        const bot = crawlerOf(request.headers.get("User-Agent"));
        if (!bot) return;
        const path = new URL(request.url).pathname;
        if (/^\/(assets|hls|api)\//.test(path) || /\.(png|jpe?g|webp|gif|svg|ico|css|js|mjs|mp4|webm|woff2?|ttf|m3u8|ts|json)$/i.test(path)) return;
        env.WEB_ANALYTICS.writeDataPoint({indexes: ["crawl"], blobs: ["crawl", bot.name, bot.group, crawlPage(path), path.slice(0, 120), String(status)], doubles: [1]});
    } catch { /* Logging must never affect the response. */ }
}

const NOINDEX_PATHS = /^\/(404(\.html)?|admin(\/.*)?|mindmap|loading|download\/android|api\/.*)$/;

const SECURITY_HEADERS = {
    "Strict-Transport-Security": "max-age=31536000",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "SAMEORIGIN",
    "Referrer-Policy": "strict-origin-when-cross-origin",
};

function finalize(response, noindex) {
    if (response.status === 101) return response;
    const headers = new Headers(response.headers);
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) if (!headers.has(name)) headers.set(name, value);
    if (noindex) headers.set("X-Robots-Tag", "noindex, nofollow");
    return new Response(response.body, {status: response.status, statusText: response.statusText, headers});
}

async function notFoundPage(request, env, response) {
    if (response.status !== 404 || !["GET", "HEAD"].includes(request.method) || !(request.headers.get("Accept") || "").includes("text/html")) return response;
    const page = await env.ASSETS.fetch(new Request(new URL("/404", request.url), {method: "GET"}));
    if (!page.ok) return response;
    const headers = new Headers(page.headers);
    headers.set("Content-Type", "text/html; charset=utf-8");
    headers.set("X-Robots-Tag", "noindex");
    headers.set("Cache-Control", "no-store");
    return new Response(request.method === "HEAD" ? null : page.body, {status: 404, headers});
}

export default {
    async fetch(request, env) {
        const response = await notFoundPage(request, env, await route(request, env));
        recordCrawl(request, env, response.status);
        return finalize(response, NOINDEX_PATHS.test(new URL(request.url).pathname));
    },
};

const HLS_PATH = /^\/hls\/[a-z0-9_-]+\/[a-z0-9_.-]+\.(m3u8|ts)$/;
const HLS_TYPES = {m3u8: "application/vnd.apple.mpegurl", ts: "video/mp2t"};

// Homepage HLS renditions live in the R2 bucket "cruxcut" (public at cdn.cruxcut.com).
// Proxy them same-origin through the edge cache so hls.js needs no CORS and native players stay fast.
const HLS_ORIGIN = "https://cdn.cruxcut.com";
async function hlsMedia(request, env, url) {
    if (request.method !== "GET" && request.method !== "HEAD") return new Response("Method not allowed", {status: 405, headers: {Allow: "GET, HEAD"}});
    const match = HLS_PATH.exec(url.pathname);
    if (!match) return new Response("Not found", {status: 404});
    const upstream = await fetch(HLS_ORIGIN + url.pathname, {method: request.method, cf: {cacheEverything: true, cacheTtl: 86400}});
    if (!upstream.ok) return new Response("Not found", {status: 404});
    const headers = new Headers({"Content-Type": HLS_TYPES[match[1]], "Cache-Control": "public, max-age=86400", "Access-Control-Allow-Origin": "*"});
    for (const name of ["Content-Length", "ETag", "Last-Modified"]) if (upstream.headers.get(name)) headers.set(name, upstream.headers.get(name));
    return new Response(request.method === "HEAD" ? null : upstream.body, {headers});
}

// Only the bare homepage adapts. A choice made in the language menu wins, then the browser's own order.
// Crawlers always get English at "/" and find the other languages through hreflang. Direct links such as /ja/ never move.
export function homeLanguage(request) {
    if (!["GET", "HEAD"].includes(request.method) || crawlerOf(request.headers.get("User-Agent")) || !(request.headers.get("Accept") || "").includes("text/html")) return "en";
    return cookieLanguage(request.headers.get("Cookie")) || pickLanguage(acceptLanguages(request.headers.get("Accept-Language")));
}

async function route(request, env) {
        const url = new URL(request.url);
        if (url.pathname.startsWith("/hls/")) return hlsMedia(request, env, url);
        if (url.pathname === '/api/attribution-event') return attributionEvent(request, env);

        if (url.pathname === "/api/play-availability" || url.pathname === "/download/android") {
            if (request.method !== "GET" && request.method !== "HEAD") return new Response("Method not allowed", {status:405, headers:{Allow:"GET, HEAD"}});
            const status = await playStatus(request, env);
            if (url.pathname === "/api/play-availability") return Response.json({...status, url: status.available ? PLAY_URL : null}, {headers:{"Cache-Control":"no-store"}});
            if (status.available) return new Response(null, {status:302, headers:{Location:request.headers.get("Sec-GPC") === "1" || request.headers.get("DNT") === "1" ? PLAY_URL : attributedPlayURL(url), "Cache-Control":"no-store"}});
            return new Response(comingSoonPage(url.searchParams.get("lang") === "ko"), {headers:{"Content-Type":"text/html; charset=utf-8", "Cache-Control":"no-store"}});
        }

        if (url.pathname === "/") {
            const lang = homeLanguage(request);
            if (lang !== "en") {
                const target = new URL(homePath(lang), url); target.search = url.search;
                return new Response(null, {status: 302, headers: {Location: target.href, "Cache-Control": "private, no-store", Vary: "Accept-Language, Cookie"}});
            }
            const page = await env.ASSETS.fetch(request);
            const headers = new Headers(page.headers); headers.append("Vary", "Accept-Language, Cookie");
            return new Response(page.body, {status: page.status, statusText: page.statusText, headers});
        }

        if (url.pathname === "/ko" || url.pathname === "/ko/") {
            return env.ASSETS.fetch(new Request(new URL("/ko/", url), request));
        }

        if (url.pathname === "/en") {
            return canonicalRedirect("/en/privacy", url, 302);
        }

        if (url.pathname === "/privacy") {
            return env.ASSETS.fetch(request);
        }

        if (url.pathname === "/terms") {
            return env.ASSETS.fetch(request);
        }

        if (url.pathname === "/en/privacy") {
            return env.ASSETS.fetch(request);
        }

        if (url.pathname === "/en/terms") {
            return env.ASSETS.fetch(request);
        }

        if (url.pathname === "/loading") {
            return env.ASSETS.fetch(request);
        }

        if (url.pathname === "/guides" || url.pathname === "/guides/") {
            return env.ASSETS.fetch(new Request(new URL("/guides/", url), request));
        }

        const climbingVideoGuide = "/guides/how-to-film-and-edit-climbing-videos";
        if (url.pathname === `${climbingVideoGuide}.html`) {
            return canonicalRedirect(climbingVideoGuide, url, 301);
        }

        if (url.pathname === climbingVideoGuide) {
            return env.ASSETS.fetch(request);
        }

        const highlightsGuide = "/guides/automatic-climbing-highlights";
        if (url.pathname === `${highlightsGuide}.html`) {
            return canonicalRedirect(highlightsGuide, url, 301);
        }

        if (url.pathname === highlightsGuide) {
            return env.ASSETS.fetch(request);
        }

        const betaReviewGuide = "/guides/how-to-review-climbing-videos-for-beta";
        if (url.pathname === `${betaReviewGuide}.html`) return canonicalRedirect(betaReviewGuide, url, 301);
        if (url.pathname === betaReviewGuide) return env.ASSETS.fetch(request);

        const trackingGuide = "/guides/climbing-video-tracking-problems";
        if (url.pathname === `${trackingGuide}.html`) {
            return canonicalRedirect(trackingGuide, url, 301);
        }
        if (url.pathname === trackingGuide) {
            return env.ASSETS.fetch(request);
        }

        const comparisonGuide = "/guides/climbing-video-editor-comparison";
        if (url.pathname === `${comparisonGuide}.html`) {
            return canonicalRedirect(comparisonGuide, url, 301);
        }

        if (url.pathname === comparisonGuide) {
            return env.ASSETS.fetch(request);
        }

        if (url.pathname === "/admin" || url.pathname === "/admin/") {
            return env.ASSETS.fetch(new Request(new URL("/admin/", url), request));
        }

        if (url.pathname === "/mindmap" || url.pathname === "/admin/mindmap") {
            return env.ASSETS.fetch(new Request(new URL("/admin/mindmap", url), request));
        }

        return env.ASSETS.fetch(request);
}
