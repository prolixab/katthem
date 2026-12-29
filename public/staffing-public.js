const home=new URLSearchParams(location.search).get('shelter')||'',key=location.hash.slice(1);
const $=id=>document.getElementById(id),esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const rolling=new URLSearchParams(location.search).get('range')==='7days';
let renderedSignature='',offset=0,data=null,pending=false,filter='needs',view='week',selectedDay='',requestedWeek=new URLSearchParams(location.search).get('week')||'';
const label=date=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Stockholm',weekday:'long',day:'numeric',month:'short'}).format(new Date(date+'T12:00:00Z'));
const weekday=date=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Stockholm',weekday:'long'}).format(new Date(date+'T12:00:00Z'));
const needs=s=>s.booked<s.minimum_staff||s.requires_green&&!s.green_booked;
function weekNumber(date){const d=new Date(date+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+4-(d.getUTCDay()||7));return Math.ceil((((d-new Date(Date.UTC(d.getUTCFullYear(),0,1)))/86400000)+1)/7)}
function render(){
 if(!data)return;
 window.PortalTheme?.apply(data.branding);
 $('home').textContent=data.shelter_name+' · Bemanningsöversikt';$('period').textContent=label(data.start)+' – '+label(data.end);$('week-label').textContent=rolling?'7 dagar':'Vecka '+weekNumber(data.start);
 $('prev').disabled=offset===0||pending;$('next').disabled=offset===28||pending;
 for(const [id,active] of [['filter-all',filter==='all'],['filter-needs',filter==='needs'],['view-week',view==='week'],['view-list',view==='list']]){$(id).className=active?'selected':'';$(id).setAttribute('aria-pressed',String(active))}
 const all=data.slots.filter(s=>!s.cancelled),slots=all.filter(s=>filter==='all'||needs(s));
 $('summary').textContent=all.filter(needs).length+' av '+all.length+' pass behöver bemanning';
 const days=Array.from({length:7},(_,i)=>{const d=new Date(data.start+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+i);return d.toISOString().slice(0,10)});
 const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Stockholm',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 if(!days.includes(selectedDay))selectedDay=days.includes(today)?today:days[0];
 const signature=JSON.stringify([data,filter,view,selectedDay,today]);if(signature===renderedSignature)return;renderedSignature=signature;const focusedDay=document.activeElement?.dataset?.day;
 $('day-picker').hidden=view==='list';$('day-picker').innerHTML=days.map(day=>`<button data-day="${day}" aria-pressed="${day===selectedDay}" class="${day===selectedDay?'selected':''}"><span>${esc(weekday(day).slice(0,2))}</span><strong>${Number(day.slice(-2))}</strong></button>`).join('');
 $('day-picker').querySelectorAll('[data-day]').forEach(button=>button.onclick=()=>{selectedDay=button.dataset.day;render()});
 $('schedule').className='week-grid'+(view==='list'?' calendar-list':'');
 $('schedule').innerHTML=days.map(day=>`<section class="day ${day===selectedDay?'selected-day':''}" data-day-date="${day}"><div class="day-head ${day===today?'today':''}"><span>${esc(weekday(day))}</span><strong>${Number(day.slice(-2))}</strong><span class="month">${esc(new Intl.DateTimeFormat('sv-SE',{month:'short',timeZone:'Europe/Stockholm'}).format(new Date(day+'T12:00:00Z')))}</span></div><div class="day-slots">${slots.filter(s=>s.date===day).map(s=>`<article class="slot ${needs(s)?'understaffed':'staffed'}"><p class="time">${esc(s.start)}–${esc(s.end)}</p><h3>${esc(s.title)}</h3><p class="spots">${esc(s.booked)} anmälda · ${s.booked<s.minimum_staff?esc(s.minimum_staff-s.booked)+' till behövs':'Bemanningsantal uppnått'}</p>${s.requires_green?`<p class="experience ${s.green_booked?'has-experience':'missing-experience'}">${s.green_booked?'✓ Grönmarkerad volontär bokad':'Saknar grönmarkerad volontär'}</p>`:''}${s.names?.length?`<ul class="booked-names" aria-label="Bokade volontärer">${s.names.map(name=>`<li>${esc(name)}</li>`).join('')}</ul>`:`<p class="no-bookings">${s.booked?'Inga namn att visa':'Ingen bokad ännu'}</p>`}</article>`).join('')||'<p class="empty-day">'+(filter==='needs'&&all.some(s=>s.date===day)?'Inga pass behöver fler':'Inga pass för detta filter')+'</p>'}</div></section>`).join('');
 if(focusedDay)$('day-picker').querySelector('[data-day="'+focusedDay+'"]')?.focus({preventScroll:true});
}
async function refresh(){
 if(pending)return;const requestWeek=requestedWeek,requestOffset=offset,isCurrent=()=>requestedWeek===requestWeek&&(requestWeek||offset===requestOffset);pending=true;$('prev').disabled=true;$('next').disabled=true;
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
 try{
  const response=await fetch('/api/public-staffing?'+new URLSearchParams({shelter:home,...(rolling?{range:'7days'}:{}),...(requestWeek?{week:requestWeek}:{offset:String(requestOffset)})}),{headers:{'X-Staffing-Key':key},cache:'no-store',credentials:'omit',signal:controller.signal});
  if(!response.ok){if(requestedWeek&&[400,410].includes(response.status))throw Error((await response.json()).error||'Den valda veckan kan inte visas. Välj Idag.');throw Error([403,404].includes(response.status)?'Länken är ogiltig eller stängd. Be admin om en aktuell bemanningslänk.':'Schemat kunde inte hämtas. Försöker igen automatiskt.')}
  const received=await response.json();if(!isCurrent())return;data=received;if(requestedWeek){const now=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Stockholm',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()),monday=new Date(now+'T12:00:00Z');monday.setUTCDate(monday.getUTCDate()-(monday.getUTCDay()+6)%7);offset=Math.round((new Date(data.start+'T12:00:00Z')-monday)/86400000)}$('status').textContent='Uppdaterat '+new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Stockholm',hour:'2-digit',minute:'2-digit'}).format(new Date());
 }catch(error){if(!isCurrent())return;data=null;renderedSignature='';$('schedule').replaceChildren();$('summary').textContent='';$('period').textContent='';$('week-label').textContent='';$('day-picker').replaceChildren();$('status').textContent=error.name==='AbortError'?'Svaret dröjer. Försöker igen automatiskt.':error.message}
 finally{clearTimeout(timer);pending=false;if(!isCurrent()){void refresh();return}$('prev').disabled=offset===0;$('next').disabled=offset===28;render()}
}
$('portal-link').href='/?'+new URLSearchParams({shelter:home});
$('prev').onclick=()=>{requestedWeek='';offset=Math.max(0,offset-7);data=null;renderedSignature='';$('schedule').replaceChildren();void refresh()};$('next').onclick=()=>{requestedWeek='';offset=Math.min(28,offset+7);data=null;renderedSignature='';$('schedule').replaceChildren();void refresh()};$('filter-all').onclick=()=>{filter='all';render()};$('filter-needs').onclick=()=>{filter='needs';render()};$('view-week').onclick=()=>{view='week';render()};$('view-list').onclick=()=>{view='list';render()};$('today').onclick=()=>{requestedWeek='';offset=0;selectedDay='';data=null;renderedSignature='';$('schedule').replaceChildren();void refresh()};$('refresh').onclick=()=>void refresh();
void refresh();setInterval(()=>{if(!document.hidden)void refresh()},30000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)void refresh()});window.addEventListener('online',()=>void refresh());
