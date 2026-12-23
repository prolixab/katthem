import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createCommunity} from './community.mjs';
function fixture(){
 const db=new DatabaseSync(':memory:');let time=Date.parse('2030-01-01T10:00:00Z'),failMail=false,known=false;
 const messages=[],occasions=[2,10,20,30,40].map((day,index)=>({key:'local:a:'+index,title:'Introduktion',date:'2030-01-'+String(day).padStart(2,'0'),start:'18:30',end:'19:30',starts_at:time+day*86400000,ends_at:time+day*86400000+3600000,cancelled:false}));
 const homes=[{id:'a',name:'Hem A',organization_id:'one'},{id:'b',name:'Hem B',organization_id:'two'}];
 const config={house:id=>homes.find(h=>h.id===id),homes:()=>homes,events:async()=>[],meetings:async home=>home==='a'?occasions:[],nextMeeting:async(home,key)=>home==='a'?occasions.find(m=>!m.cancelled&&(key?m.key===key&&m.ends_at>time:m.starts_at>time)):null,isVolunteer:async()=>known,mail:async()=>({status:()=>({configured:true}),send:async m=>{if(failMail)throw Error('offline');messages.push(m)},appUrl:()=> 'https://portal.example'}),now:()=>time};const c=createCommunity(db,config);
 async function add(email='new@example.se'){const csv='namn;telefon;e-post;födelseår\nNy;0701234567;'+email+';1990',preview=await c.previewInterests('a',{csv});await c.importInterests('a',{csv,meeting_stamp:preview.meeting_stamp,confirm_retention:true});return db.prepare('SELECT * FROM volunteer_interests WHERE email=?').get(email)}
 const row=()=>db.prepare('SELECT * FROM volunteer_interests').get();
 return {db,c,config,occasions,messages,add,row,known:v=>known=v,time:t=>time=t,offline:v=>failMail=v,close:()=>db.close()};
}
const tokenFrom=mail=>new URL(mail.text.match(/https:\/\/portal\.example\/intresse#bekrafta=\w+/)[0]).hash.slice(10);
test('Intresse: två tillfällen, aktivt fortsatt intresse en gång och radering efter två ytterligare',async()=>{
 const f=fixture();try{
 const r=await f.add();assert.equal(JSON.parse(r.occasion_plan).length,2);assert.equal(r.expires,f.occasions[1].ends_at+7*86400000);
 await f.c.mailInterests('a',{ids:[r.id],mode:'standard'});const token=tokenFrom(f.messages.at(-1)),info=await f.c.attendanceInfo(token);
 await f.c.declineTime({token,meeting_stamp:info.meeting_stamp,confirm_decline:true});assert.equal(f.row().response_status,'declined_time');assert.equal((await f.c.admin('a')).interest_totals.declined,1);assert.equal((await f.c.admin('b')).interests.length,0);
 f.time(f.occasions[0].ends_at+1);await f.c.maintenance();assert.equal(f.row().event_key,f.occasions[1].key);assert.equal(f.row().response_status,'waiting');assert.equal(f.row().attendance_confirmed_at,null);
 f.time(f.occasions[1].ends_at+1);await Promise.all([f.c.maintenance(),f.c.admin('a')]);const offer=f.row();assert.equal(offer.interest_stage,'awaiting_extension');assert.equal(f.messages.filter(m=>m.subject.includes('Vill du stå kvar')).length,1);await f.c.maintenance();assert.equal(f.messages.filter(m=>m.subject.includes('Vill du stå kvar')).length,1);
 await assert.rejects(f.c.continueInterest({token:offer.continuation_token,confirm_continue:false}));await f.c.continueInterest({token:offer.continuation_token,confirm_continue:true});assert.equal(f.row().interest_stage,'extended');assert.deepEqual(JSON.parse(f.row().occasion_plan).map(m=>m.key),f.occasions.slice(2,4).map(m=>m.key));assert.equal(f.row().expires,f.occasions[3].ends_at);
 await assert.rejects(f.c.continueInterest({token:offer.continuation_token,confirm_continue:true}));
 f.time(f.occasions[2].ends_at+1);await f.c.maintenance();assert.equal(f.row().event_key,f.occasions[3].key);
 f.time(f.occasions[3].ends_at);await f.c.maintenance();assert.equal(f.row(),undefined);assert.equal(f.messages.filter(m=>m.subject.includes('Vill du stå kvar')).length,1);
 }finally{f.close()}
});
test('Intresse: uteblivet svar raderas efter sju dagar, inga nya deadlines vid omstart eller misslyckat mejl',async()=>{
 const f=fixture();try{await f.add();const deadline=f.row().expires;f.offline(true);f.time(f.occasions[1].ends_at+1);await f.c.maintenance();assert.equal(f.row().interest_stage,'awaiting_extension');assert.equal(f.row().expires,deadline);assert.equal(f.row().continuation_sent,null);f.offline(false);await f.c.maintenance();assert.ok(f.row().continuation_sent);assert.equal(f.row().expires,deadline);const token=f.row().continuation_token;f.time(deadline);await f.c.maintenance();assert.equal(f.row(),undefined);assert.throws(()=>f.c.continuationInfo(token),e=>e.status===404);await assert.rejects(f.c.continueInterest({token,confirm_continue:true}));}finally{f.close()}
});
test('Intresse: inställt tillfälle räknas inte, ändrad tid följs och gammalt svar återanvänds inte',async()=>{
 const f=fixture();try{await f.add();f.occasions[0].cancelled=true;await f.c.maintenance();assert.deepEqual(JSON.parse(f.row().occasion_plan).map(m=>m.key),[f.occasions[1].key,f.occasions[2].key]);assert.equal(f.row().event_key,f.occasions[1].key);f.time(f.occasions[1].ends_at+1);await f.c.maintenance();assert.equal(f.row().interest_stage,'initial');assert.equal(f.row().event_key,f.occasions[2].key);assert.equal(f.messages.filter(m=>m.subject.includes('Vill du stå kvar')).length,0);}finally{f.close()}
});
test('Intresse: aktivt bortval raderar omedelbart, GET-länk förlänger inte och för få tillfällen blockerar ny lagring',async()=>{
 const f=fixture();try{const r=await f.add();await f.c.mailInterests('a',{ids:[r.id],mode:'standard'});const token=tokenFrom(f.messages.at(-1));await f.c.cancelAttendance({token,confirm_cancel:true});assert.equal(f.row(),undefined);f.occasions.splice(1);await assert.rejects(f.add(),/två kommande/i);assert.equal(f.row(),undefined);}finally{f.close()}
});

test('Intresse: ändrad tid återställer svaret, gammal länk blir ogiltig och dubbel anmälan förlänger inte',async()=>{
 const f=fixture();try{const r=await f.add();await f.c.mailInterests('a',{ids:[r.id],mode:'standard'});const token=tokenFrom(f.messages.at(-1)),info=await f.c.attendanceInfo(token);await f.c.confirmAttendance({token,meeting_stamp:info.meeting_stamp,confirm_time:true});assert.ok(f.row().attendance_confirmed_at);f.occasions[0].starts_at+=5400000;f.occasions[0].ends_at+=5400000;f.occasions[0].start='20:00';f.occasions[0].end='21:00';await f.c.maintenance();assert.equal(f.row().response_status,'waiting');assert.equal(f.row().attendance_confirmed_at,null);await assert.rejects(f.c.attendanceInfo(token));const deadline=f.row().expires,l=f.c.link('a','interest','*',true);await assert.rejects(f.c.requestInterest({token:l.token,home:'a',name:'Ny',email:'new@example.se',phone:'0701234567',birth_year:1990,confirm_retention:true}),/redan/);assert.equal(f.row().expires,deadline);}finally{f.close()}
});

test('Intresse: omstart flyttar inte svarstiden och två samtidiga förlängningar kan inte ge fler tillfällen',async()=>{
 const f=fixture();try{await f.add();const deadline=f.row().expires;f.time(f.occasions[1].ends_at+1);await f.c.maintenance();const token=f.row().continuation_token;const restarted=createCommunity(f.db,f.config);await restarted.maintenance();assert.equal(f.row().expires,deadline);assert.equal(f.messages.filter(m=>m.subject.includes('Vill du stå kvar')).length,1);const results=await Promise.allSettled([f.c.continueInterest({token,confirm_continue:true}),restarted.continueInterest({token,confirm_continue:true})]);assert.equal(results.filter(r=>r.status==='fulfilled').length,1);assert.equal(JSON.parse(f.row().occasion_plan).length,2);assert.equal(f.row().expires,f.occasions[3].ends_at);}finally{f.close()}
});
test('Intresse: när ett volontärkonto finns tas intresseposten bort före fler inbjudningar',async()=>{
 const f=fixture();try{await f.add();f.known(true);f.time(f.occasions[0].ends_at+1);await f.c.maintenance();assert.equal(f.row(),undefined);assert.equal(f.messages.length,0);}finally{f.close()}
});

test('Intressemejl: välkomstmejl, nästa tillfälle, påminnelse och eget mejl visar rätt steg och personligt raderingsdatum',async()=>{
 const f=fixture(),formatted=t=>new Date(t).toLocaleString('sv-SE',{timeZone:'Europe/Stockholm'});
 const initial=m=>{assert.match(m.text,/två planerade introduktionstillfällen/);assert.match(m.text,/sju dagar/);assert.match(m.text,/inte hur många gånger du deltar/);assert.match(m.text,/Utan förlängning/);assert.ok(m.text.includes(formatted(f.row().expires)));assert.match(m.text,/Ta bort min intresseanmälan/)};
 const extended=m=>{assert.match(m.text,/Du har aktivt valt att stå kvar/);assert.match(m.text,/sammanlagt högst fyra tillfällen/);assert.match(m.text,/utan ytterligare förlängning/);assert.ok(m.text.includes(formatted(f.occasions[3].ends_at)));assert.doesNotMatch(m.text,/Efter det andra tillfället får du mejlet/)};
 try{
 const l=f.c.link('a','interest','*',true),q=await f.c.requestInterest({token:l.token,home:'a',name:'Ny',email:'new@example.se',phone:'0701234567',birth_year:1990,confirm_retention:true});assert.match(f.messages.at(-1).text,/tillfälliga verifieringsuppgifterna sparas i högst 15 minuter/);const code=f.messages.at(-1).text.match(/kod är (\d{6})/)[1];await f.c.verify({...q,code});initial(f.messages.at(-1));assert.match(f.messages.at(-1).text,/Länken till den här träfftiden/);
 const id=f.row().id;await f.c.mailInterests('a',{ids:[id],mode:'manual',subject:'Eget',text:'Personligt meddelande'});initial(f.messages.at(-1));assert.ok(f.messages.at(-1).text.startsWith('Personligt meddelande'));
 f.time(f.occasions[0].starts_at-3600000);await f.c.maintenance();assert.match(f.messages.at(-1).subject,/Påminnelse/);initial(f.messages.at(-1));
 f.time(f.occasions[0].ends_at+1);await f.c.maintenance();assert.match(f.messages.at(-1).subject,/nästa tillfälle/);initial(f.messages.at(-1));
 f.time(f.occasions[1].ends_at+1);await f.c.maintenance();const originalExpiry=f.row().expires;assert.match(f.messages.at(-1).text,/Utan svar raderas dina kontaktuppgifter då/);assert.ok(f.messages.at(-1).text.includes(formatted(originalExpiry)));
 await f.c.mailInterests('a',{ids:[id],mode:'manual',subject:'Påminnelse om intresset',text:'Hej igen'});assert.match(f.messages.at(-1).text,/sju dagar efter det andra tillfällets slut/);assert.match(f.messages.at(-1).text,/#fortsatt=/);assert.equal(f.row().expires,originalExpiry);
 await f.c.continueInterest({token:f.row().continuation_token,confirm_continue:true});extended(f.messages.at(-1));await f.c.mailInterests('a',{ids:[id],mode:'manual',subject:'Eget efter förlängning',text:'Personligt meddelande'});extended(f.messages.at(-1));
 f.time(f.occasions[2].starts_at-3600000);await f.c.maintenance();extended(f.messages.at(-1));assert.match(f.messages.at(-1).subject,/Påminnelse/);
 const preview=(await f.c.admin('a')).standard_interest_mail.text;assert.match(preview,/\[personligt raderingsdatum\]/);assert.doesNotMatch(preview,/1970/);
 }finally{f.close()}
});

test('Manuellt tillagd intressent får två-plus-två-plan, och borttagning spärrar även fortsatt-intresse-länken',async()=>{
 const f=fixture();try{const created=await f.c.addInterest('a',{name:'Enstaka',email:'manual@example.se',phone:'0701234567',birth_year:'1990',confirm_retention:true});assert.equal(JSON.parse(f.row().occasion_plan).length,2);assert.equal(created.expires_at,f.occasions[1].ends_at+7*86400000);assert.equal(f.messages.length,0);f.time(f.occasions[1].ends_at+1);await f.c.maintenance();const token=f.row().continuation_token;assert.equal(f.c.continuationInfo(token).interest_stage,'awaiting_extension');f.c.removeInterest('a',{id:created.id,confirm_delete:true});assert.equal(f.row(),undefined);assert.throws(()=>f.c.continuationInfo(token),e=>e.status===404);await assert.rejects(f.c.continueInterest({token,confirm_continue:true}),e=>e.status===404);}finally{f.close()}
});

test('Adminstatus behåller två-plus-två-plan, återställs för nästa tillfälle och kan inte ersätta aktiv förlängning',async()=>{
 const f=fixture();try{await f.add();const before=f.row(),person=(await f.c.admin('a')).interests[0];await f.c.setInterestStatus('a',{id:person.id,status:'declined_time',meeting_stamp:person.meeting_stamp,response_stamp:person.response_stamp});assert.equal(f.row().expires,before.expires);assert.equal(f.row().occasion_plan,before.occasion_plan);assert.equal(f.row().interest_stage,'initial');f.time(f.occasions[0].ends_at+1);await f.c.maintenance();assert.equal(f.row().response_status,'waiting');assert.equal(f.row().event_key,f.occasions[1].key);await assert.rejects(f.c.setInterestStatus('a',{id:person.id,status:'declined_time',meeting_stamp:person.meeting_stamp,response_stamp:person.response_stamp}),e=>e.status===409);f.time(f.occasions[1].ends_at+1);await f.c.maintenance();const expiry=f.row().expires,waiting=(await f.c.admin('a')).interests[0];assert.equal(waiting.can_set_status,false);await assert.rejects(f.c.setInterestStatus('a',{id:waiting.id,status:'declined_time',meeting_stamp:waiting.meeting_stamp,response_stamp:waiting.response_stamp}),e=>e.status===409);assert.equal(f.row().interest_stage,'awaiting_extension');assert.equal(f.row().expires,expiry);}finally{f.close()}
});
