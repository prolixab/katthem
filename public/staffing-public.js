const home=new URLSearchParams(location.search).get('shelter')||'',key=location.hash.slice(1);
const $=id=>document.getElementById(id),esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let offset=0,data=null,pending=false;
const label=date=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Stockholm',weekday:'long',day:'numeric',month:'short'}).format(new Date(date+'T12:00:00Z'));
const needs=s=>s.booked<s.minimum_staff||s.requires_green&&!s.green_booked;
function render(){
 if(!data)return;
 $('home').textContent=data.shelter_name+' · Bemanningsschema';$('period').textContent=label(data.start)+' – '+label(data.end);
 $('prev').disabled=offset===0||pending;$('next').disabled=offset===28||pending;
 const all=data.slots.filter(s=>!s.cancelled),slots=all.filter(s=>$('filter').value==='all'||needs(s));
 $('summary').textContent=all.filter(needs).length+' av '+all.length+' pass behöver bemanning';
 const days=[...new Set(slots.map(s=>s.date))];
 $('schedule').innerHTML=days.length?days.map(day=>`<section class="day"><h2>${esc(label(day))}</h2><div class="cards">${slots.filter(s=>s.date===day).map(s=>`<article class="card ${needs(s)?'needs':'ready'}"><p class="time">${esc(s.start)}–${esc(s.end)}</p><h3>${esc(s.title)}</h3><p class="count">${esc(s.booked)} bokade · ${s.booked<s.minimum_staff?esc(s.minimum_staff-s.booked)+' till behövs':'Bemanningsantal uppnått'}</p>${s.requires_green?`<p class="green-status">${s.green_booked?'✓ Grönmarkerad volontär bokad':'Saknar grönmarkerad volontär'}</p>`:''}</article>`).join('')}</div></section>`).join(''):'<p class="empty">'+(all.length?'Alla planerade pass i perioden har bemanning.':'Inga planerade pass i perioden.')+'</p>';
}
async function refresh(){
 if(pending)return;pending=true;$('prev').disabled=true;$('next').disabled=true;
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
 try{
  const response=await fetch('/api/public-staffing?'+new URLSearchParams({shelter:home,offset:String(offset)}),{headers:{'X-Staffing-Key':key},cache:'no-store',credentials:'omit',signal:controller.signal});
  if(!response.ok)throw Error([403,404].includes(response.status)?'Länken är ogiltig eller stängd. Be admin om en aktuell bemanningslänk.':'Schemat kunde inte hämtas. Försöker igen automatiskt.');
  data=await response.json();$('status').textContent='Uppdaterat '+new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Stockholm',hour:'2-digit',minute:'2-digit'}).format(new Date());
 }catch(error){data=null;$('schedule').replaceChildren();$('summary').textContent='';$('period').textContent='';$('status').textContent=error.name==='AbortError'?'Svaret dröjer. Försöker igen automatiskt.':error.message}
 finally{clearTimeout(timer);pending=false;$('prev').disabled=offset===0;$('next').disabled=offset===28;render()}
}
$('portal-link').href='/?'+new URLSearchParams({shelter:home});
$('prev').onclick=()=>{offset=Math.max(0,offset-7);data=null;$('schedule').replaceChildren();void refresh()};$('next').onclick=()=>{offset=Math.min(28,offset+7);data=null;$('schedule').replaceChildren();void refresh()};$('filter').onchange=render;
void refresh();setInterval(()=>void refresh(),30000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)void refresh()});window.addEventListener('online',()=>void refresh());
