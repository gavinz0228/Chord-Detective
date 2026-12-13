import fs from 'node:fs';
import vm from 'node:vm';
import {dirname} from 'node:path';

const read = file => fs.readFileSync(file,'utf8');
const write = (name,data) => {
  fs.mkdirSync(dirname('dist/'+name),{recursive:true});
  fs.writeFileSync('dist/'+name,data);
};
const origin='https://detect.chord.cafe';
const prefixes={'zh-CN':'','zh-TW':'/zh-tw',en:'/en'};
const pages=['song','live','separation','melody','transpose'];
const path=(lang,page)=>prefixes[lang]+(page==='song'?'':'/'+page)||'/';
const url=(lang,page)=>origin+path(lang,page);
const esc=s=>s.replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;');
const langs=Object.keys(prefixes);
const localized=Object.fromEntries(langs.map(lang=>[lang,JSON.parse(read('seo/'+lang+'.json'))]));

// Render existing UI strings as well as the guide before any client scripts run.
function translate(html,template,lang){
  const context=vm.createContext({window:{},document:{addEventListener(){},documentElement:{},querySelectorAll:()=>[]},navigator:{language:lang}});
  vm.runInContext(read('i18n.js'),context);
  const api=context.window.ChordI18n;
  const source=template==='melody'?read('melody.js'):html;
  const block=source.match(/(?:ChordI18n|i18n)\.register\(([\s\S]*?)\n\}\);/);
  if(!block)throw Error('Translation block missing: '+template);
  api.register(vm.runInNewContext('('+block[1]+'})'));
  return html.replace('🎤 开始监听</button>',api.t('startListening')+'</button>')
    .replace('>0 段</span>','>'+api.t('segments',{count:0})+'</span>')
    .replace(/(<[\w-]+ [^<>]*?data-i18n="([^"]+)"[^<>]*>)[^<>]*(?=<\/)/g,
    (all,tag,key)=>tag+esc(api.t(key)));
}
function content(lang,page){
  const copy=localized[lang], [heading,title,desc,questions]=copy[page];
  const canonical=url(lang,page);
  const crumbs=[['song',copy.home],[page,heading]].slice(0,page==='song'?1:2);
  const schema={'@context':'https://schema.org','@graph':[
    {'@type':'Organization','@id':origin+'/#publisher',name:'Chord.Cafe',url:'https://chord.cafe/'},
    {'@type':'WebApplication',name:heading,url:canonical,inLanguage:lang,description:desc,
      applicationCategory:'MultimediaApplication',operatingSystem:'Any',publisher:{'@id':origin+'/#publisher'},
      offers:{'@type':'Offer',price:0,priceCurrency:'USD'}},
    ...(page==='song'?[]:[{'@type':'BreadcrumbList',itemListElement:crumbs.map(([id,name],i)=>({
      '@type':'ListItem',position:i+1,name,item:url(lang,id)}))}])
  ]};
  const head=`<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${canonical}">
${[...langs,'x-default'].map(l=>`<link rel="alternate" hreflang="${l}" href="${url(l==='x-default'?'zh-CN':l,page)}">`).join('\n')}
<meta property="og:type" content="website">
<meta property="og:site_name" content="ChordDetective">
<meta property="og:locale" content="${lang==='en'?'en_US':lang.replace('-','_')}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${canonical}">
<meta property="og:image" content="${origin}/share.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<script type="application/ld+json">${JSON.stringify(schema)}</script>`;
  const guide=`<nav>${crumbs.map(([id,name])=>`<a href="${path(lang,id)}">${name}</a>`).join(' / ')}</nav>
<h2>${heading} · ${copy.guide}</h2><p>${esc(desc)}</p>
${questions.map(([q,a])=>`<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('\n')}
<h3>${copy.nav}</h3><nav>${pages.filter(id=>id!==page).map(id=>`<a href="${path(lang,id)}">${copy[id][0]}</a>`).join(' ')}
<a href="https://chord.cafe/">${copy.cafe} ↗</a></nav>`;
  return {head,heading,guide};
}
fs.rmSync('dist',{recursive:true,force:true});
for(const file of ['_headers','favicon.svg','cafe-theme.css','melody.css','melody-core.mjs','melody.js','tool-core.js','i18n.js','precision.js','result-editor.js','chord-playback.js'])write(file,fs.readFileSync(file));
for(const file of ['share.png','guide.css','routes.js'])write(file,fs.readFileSync('seo/'+file));
const entries=[];
for(const lang of langs)for(const page of pages){
  const template=['melody','transpose'].includes(page)?page:'index';
  const data=content(lang,page);
  let html=read(template+'.html').replace(/<title.*?<\/title>|<meta name="description".*?>/g,'')
    .replace('<html lang="zh-CN">',`<html lang="${lang}" data-page="${page}" data-locale="${lang}">`)
    .replace('<head>', '<head><base href="/">')
    .replace(/<h1([^>]*)>(.*?)<\/h1>/,(_,attrs,body)=>`<h1${attrs.replace(/ data-i18n="[^"]*"/,'')}>${body.match(/<img[^>]*>/)?.[0]||''}<span id="toolHeading">${data.heading}</span></h1>`)
    .replace(/href="(index|melody|transpose)\.html(\?mode=(mic|file))?"/g,(_,id,q,mode)=>{
      const target=id==='index'?(mode==='mic'?'live':'song'):id;
      return `data-tool="${target}" href="${path(lang,target)}"`;
    });
  if(page==='song'||page==='separation'){
    html=html.replace('tab on" type="button" data-mode="mic"', 'tab" type="button" data-mode="mic"')
      .replace('tab" type="button" data-mode="file"', 'tab on" type="button" data-mode="file"')
      .replace('id="fileSection" style="display:none"', 'id="fileSection" style="display:block"')
      .replace('mic-zone show" id="micSection"', 'mic-zone" id="micSection"');
    if(page==='separation')html=html.replace('class="app"','class="app precise"')
      .replace('id="quickMode" type="button" aria-pressed="true"','id="quickMode" type="button" aria-pressed="false"')
      .replace('id="preciseMode" type="button" aria-pressed="false"','id="preciseMode" type="button" aria-pressed="true"');
  }
  html=translate(html,template,lang)
    .replace('</head>',`<link rel="stylesheet" href="/guide.css"><script defer src="/routes.js"></script>\n${data.head}\n</head>`)
    .replace('</body>',`<section id="toolGuide">${data.guide}</section></body>`);
  const route=path(lang,page);
  write((route==='/'?'index':route.slice(1))+'.html',html);
  write('guides/'+lang+'-'+page+'.json',JSON.stringify(data));
  entries.push('<url><loc>'+origin+route+'</loc></url>');
}
write('sitemap.xml','<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+entries.join('\n')+'\n</urlset>');
write('robots.txt','User-agent: *\nAllow: /\nSitemap: '+origin+'/sitemap.xml\n');
write('_redirects','/index_demucs.html /separation 301\n/index_demucs /separation 301\n/index_demucs/ /separation 301\n');
