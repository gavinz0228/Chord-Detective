(()=>{
  const root=document.documentElement;
  const prefix={'zh-CN':'','zh-TW':'/zh-tw',en:'/en'};
  const path=(lang,page)=>prefix[lang]+(page==='song'?'':'/'+page)||'/';
  let request;
  async function sync(){
    const lang=ChordI18n.getLanguage();
    const page=['transpose','melody'].includes(root.dataset.page)?root.dataset.page:
      S.mode==='mic'?'live':precise?'separation':'song';
    const url=new URL(location.href);
    url.pathname=path(lang,page);
    url.searchParams.delete('mode');
    url.searchParams.delete('quality');
    history.replaceState(null,'',url);
    request?.abort();
    if(page===root.dataset.page&&lang===root.dataset.locale)return;
    document.querySelectorAll('[data-tool]').forEach(a=>a.href=path(lang,a.dataset.tool));
    request=new AbortController();
    const {signal}=request;
    try{
      const response=await fetch('/guides/'+lang+'-'+page+'.json',{signal});
      if(!response.ok)throw Error(response.status);
      const data=await response.json();
      if(signal.aborted)return;
      const fragment=new DOMParser().parseFromString(data.head,'text/html');
      document.head.querySelectorAll('title,meta[name="description"],link[rel="canonical"],link[hreflang],meta[property^="og:"],meta[name="twitter:card"],script[type="application/ld+json"]').forEach(el=>el.remove());
      document.head.append(...fragment.head.children);
      document.getElementById('toolHeading').textContent=data.heading;
      document.getElementById('toolGuide').innerHTML=data.guide;
      root.dataset.page=page;
      root.dataset.locale=lang;
    }catch(error){if(!signal.aborted)console.warn('Guide unavailable',error)}
  }
  window.addEventListener('chorddetective:languagechange',sync);
  window.addEventListener('chorddetective:mode',sync);
  window.addEventListener('load',sync);
})();
