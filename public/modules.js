/* Load optional portal features only when the corresponding view is opened. */
(()=>{
 const pending=new Map(),modules={manual:{src:'/manual.js',ready:()=>typeof window.portalManualContent==='function'},community:{src:'/community.js',ready:()=>typeof window.mountCommunity==='function'}};
 function load(name){const module=modules[name];if(!module)return Promise.reject(Error('Den delen av portalen finns inte.'));if(module.ready())return Promise.resolve();if(pending.has(name))return pending.get(name);
  const promise=new Promise((resolve,reject)=>{const script=document.createElement('script');script.src=module.src;script.async=true;script.onload=()=>{if(module.ready())resolve();else{pending.delete(name);script.remove();reject(Error('Sidan kunde inte laddas. Försök igen.'))}};script.onerror=()=>{pending.delete(name);script.remove();reject(Error('Sidan kunde inte laddas. Kontrollera anslutningen och försök igen.'))};document.head.append(script)});pending.set(name,promise);return promise;
 }
 window.PortalModules={load};
})();
