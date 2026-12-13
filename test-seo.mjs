import assert from 'node:assert/strict';
import fs from 'node:fs';
import './seo/build.mjs';
const read=name=>fs.readFileSync('dist/'+name,'utf8');
const root='https://detect.chord.cafe';
const urls=[...read('sitemap.xml').matchAll(/<loc>(.*?)<\/loc>/g)].map(m=>m[1]);
assert.equal(new Set(urls).size,15);
assert.ok(read('robots.txt').includes(root+'/sitemap.xml'));
assert.ok(read('_redirects').includes('/index_demucs.html /separation 301'));
assert.ok(fs.statSync('dist/share.png').size>1000);
const titles=new Set();
for(const url of urls){
  const route=new URL(url).pathname;
  const html=read((route==='/'?'index':route.slice(1))+'.html');
  assert.ok(html.includes('rel="canonical" href="'+url+'"'));
  assert.ok(html.includes('property="og:url" content="'+url+'"'));
  assert.equal(html.match(/<h1\b/g).length,1);
  assert.equal(html.match(/<title>/g).length,1);
  titles.add(html.match(/<title>(.*?)<\/title>/)[1]);
  const links=[...html.matchAll(/hreflang="[^"]+" href="([^"]+)"/g)];
  assert.equal(links.length,4);
  for(const [,link] of links)assert.ok(urls.includes(link));
  const schema=JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/)[1]);
  assert.equal(schema['@graph'].find(item=>item['@type']==='WebApplication').url,url);
  assert.ok(html.includes('id="toolGuide"'));
  assert.ok(!html.includes('data-i18n="pageTitle"'));
}
assert.equal(titles.size,15);
console.log('PASS: 15 localized pages, guides, search metadata, canonical URLs, social image and sitemap');
