import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const source=await readFile(new URL('../src/index.js',import.meta.url),'utf8');
const {default:worker,crawlerOf,crawlPage}=await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
const base='https://www.cruxcut.com';
const assets={fetch:async()=>new Response('<html></html>',{status:200,headers:{'Content-Type':'text/html'}})};

test('crawler families and groups',()=>{
 const cases={'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ChatGPT-User/1.0; +https://openai.com/bot':'chatgpt_user/ai_user',
  'Mozilla/5.0 (compatible; OAI-SearchBot/1.0; +https://openai.com/searchbot)':'oai_searchbot/ai_search',
  'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.1; +https://openai.com/gptbot)':'gptbot/ai_training',
  'Mozilla/5.0 (compatible; ClaudeBot/1.0; +claudebot@anthropic.com)':'claudebot/ai_training',
  'Mozilla/5.0 (compatible; PerplexityBot/1.0)':'perplexitybot/ai_search',
  'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)':'googlebot/search',
  'Mozilla/5.0 (compatible; bingbot/2.0)':'bingbot/search',
  'facebookexternalhit/1.1':'facebook/social','Mozilla/5.0 HeadlessChrome/120':'headless/automation','SomeRandomBot/1.0':'other_bot/other'};
 for(const [ua,exp] of Object.entries(cases)){const b=crawlerOf(ua);assert.equal(`${b.name}/${b.group}`,exp,ua);}
 for(const ua of ['Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Instagram 350.0','Mozilla/5.0 (Linux; Android 14) Chrome/131 Mobile Safari/537.36','',null])assert.equal(crawlerOf(ua),null);
});
test('page buckets',()=>{
 assert.equal(crawlPage('/'),'home_en');assert.equal(crawlPage('/ko/'),'home_ko');assert.equal(crawlPage('/llms.txt'),'llms');
 assert.equal(crawlPage('/guides/climbing-video-tracking-problems'),'guides_en');assert.equal(crawlPage('/ja/guides/x'),'guides_localized');
 assert.equal(crawlPage('/de/'),'localized_other');assert.equal(crawlPage('/about'),'other');
});
test('crawler page hits are recorded server-side without query strings; humans and assets are not',async()=>{
 const points=[];const env={ASSETS:assets,WEB_ANALYTICS:{writeDataPoint:p=>points.push(p)}};
 await worker.fetch(new Request(base+'/guides/climbing-video-tracking-problems?utm_source=x&email=a@b.c',{headers:{'User-Agent':'ChatGPT-User/1.0'}}),env);
 assert.deepEqual(points,[{indexes:['crawl'],blobs:['crawl','chatgpt_user','ai_user','guides_en','/guides/climbing-video-tracking-problems','200'],doubles:[1]}]);
 await worker.fetch(new Request(base+'/',{headers:{'User-Agent':'Mozilla/5.0 (iPhone) Safari'}}),env);
 await worker.fetch(new Request(base+'/assets/home/app.png',{headers:{'User-Agent':'Googlebot/2.1'}}),env);
 await worker.fetch(new Request(base+'/',{method:'POST',headers:{'User-Agent':'Googlebot/2.1'}}),env);
 assert.equal(points.length,1);
 const failing={ASSETS:assets,WEB_ANALYTICS:{writeDataPoint(){throw Error('down')}}};
 assert.equal((await worker.fetch(new Request(base+'/',{headers:{'User-Agent':'Googlebot/2.1'}}),failing)).status,200);
});
test('homepage keeps crawlers outside the A/B and splits storage failures randomly',async()=>{
 for(const file of ['../index.html','../ko/index.html']){const html=await readFile(new URL(file,import.meta.url),'utf8');
  assert.match(html,/lighthouse\|headless\/i\.test\(u\)\)\{arm='none';\}/);assert.match(html,/catch\(e\)\{if\(arm!=='a'&&arm!=='b'&&arm!=='none'\)arm=Math\.random\(\)<0\.5\?'a':'b';\}/);assert.doesNotMatch(html,/arm='a'[;,]/);}
 const cfg=await readFile(new URL('../wrangler.toml',import.meta.url),'utf8');for(const p of ['/llms.txt','/robots.txt','/sitemap.xml','/ja/*','/zh-HK/*'])assert.ok(cfg.includes(`"${p}"`),p);
});
