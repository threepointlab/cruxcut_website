import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
// Discord inflow was removed on 2026-12-31. Discordbot in src/index.js is crawler classification, not a link.
const read = file => readFile(new URL(`../${file}`, import.meta.url), 'utf8');
for (const file of ['index.html','ko/index.html','llms.txt','privacy.html','en/privacy.html','assets/home/home.css','assets/home/attribution.js','assets/home/analytics.js'])
 test(`${file} has no Discord entry`, async () => assert.doesNotMatch(await read(file), /discord/i));
for (const file of ['index.html','ko/index.html'])
 test(`${file} has no dangling community anchor and keeps its attribution hook`, async () => {
  const html = await read(file);
  assert.doesNotMatch(html, /#community|id="community"|community-(?:button|nav-link)/);
  assert.equal((html.match(/src="\/assets\/home\/attribution.js\?v=\d+"/g) || []).length, 1);
  assert.match(html, /home.css\?v=languages-2/);
 });
test('worker pages link to no Discord invite', async () => assert.doesNotMatch(await read('src/index.js'), /discord\.(?:gg|com)|Join the Discord|Discord 참여/));
