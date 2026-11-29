import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createPortalEvents} from './portal-events.mjs';
function fixture(){const db=new DatabaseSync(':memory:');db.exec('PRAGMA foreign_keys=ON');const users=new Map([['a:1',{name:'SA',role:'superadmin',active:1,status:'active',birth_date:'1980-01-01'}],['a:2',{name:'Anna Andersson',role:'volunteer',active:1,status:'active',birth_date:'1990-01-01'}],['b:2',{name:'Anna Berg',role:'volunteer',active:1,status:'active',birth_date:''}],['b:3',{name:'Ung',role:'volunteer',active:1,status:'active',birth_date:'2020-01-01'}]]),service=createPortalEvents(db,{houses:()=>[{id:'a',name:'Hem A'},{id:'b',name:'Hem B'},{id:'c',name:'Hem C'}],account:(home,id)=>users.get(home+':'+id),admin:p=>p.global||p.admin,access:(p,h)=>p.global||p.source===h,overlaps:()=>false,now:()=>new Date('2030-01-01T12:00').getTime()});return {db,users,service,sa:{source:'a',user_id:1,global:true},vol:{source:'a',user_id:2},b:{source:'b',user_id:2},young:{source:'b',user_id:3},fields:{title:'Gemensamt event',note:'Samling vid entrén',date:'2030-02-01',start:'13:00',end:'15:00',event_required:2,capacity:2,targets:['a','b'],organizers:[{source:'a',user_id:2}],goals:{a:1,b:1}}};}
test('Gemensamma event: behörigheter, gemensamt tak, unik identitet och minimerade deltagaruppgifter',()=>{const {db,service,sa,vol,b,fields}=fixture();try{assert.throws(()=>service.save(b,null,fields),e=>e.status===403);const id=service.save(sa,null,fields),other=service.save(sa,null,{...fields,organizers:[]});assert.equal(service.list(vol,'a').length,2);assert.equal(service.list(b,'b').length,2);assert.equal(service.list({source:'c',user_id:1},'c').length,0);assert.equal(service.detail(vol,id).can_manage,true);assert.equal(service.detail(vol,other).can_manage,false);assert.throws(()=>service.save(vol,other,{...fields,revision:0}),e=>e.status===403);assert.throws(()=>service.save(vol,id,{...fields,targets:['a'],goals:{},revision:0}),e=>e.status===403);service.save(vol,id,{...fields,title:'Ny rubrik',revision:0});assert.throws(()=>service.save(sa,id,{...fields,revision:0}),e=>e.status===409);service.book(vol,id);assert.throws(()=>service.book(vol,id),e=>e.status===409);service.book(b,id);const aView=service.detail(vol,id),bView=service.detail(b,id);assert.equal(aView.booked,2);assert.equal(bView.booked,2);assert.equal(aView.mine,1);assert.equal(bView.mine,1);assert.ok(bView.participants.every(p=>p.source===undefined&&p.user_id===undefined));assert.deepEqual(bView.names,['Anna A.','Anna B.']);assert.throws(()=>service.book(sa,id),e=>e.code==='EVENT_FULL');assert.throws(()=>service.save(sa,id,{...fields,event_required:1,capacity:1,goals:{},revision:1}),/lägre/);service.cancelBooking(vol,id,b);assert.equal(service.detail(b,id).mine,0);service.cancel(sa,id,1);assert.equal(service.detail(b,id).cancelled,1);assert.throws(()=>service.book(b,id),e=>e.status===409);}finally{db.close()}});
test('Gemensamma event: myndig deltagare, okänd ålder, sista vuxen och spärrat konto',()=>{const {db,service,users,sa,vol,b,young,fields}=fixture();try{const id=service.save(sa,null,{...fields,capacity:0});assert.throws(()=>service.book(young,id),e=>e.code==='ADULT_REQUIRED');service.book(b,id);assert.throws(()=>service.book(young,id),e=>e.code==='ADULT_REQUIRED');service.book(vol,id);service.book(young,id);assert.throws(()=>service.cancelBooking(vol,id),e=>e.code==='ADULT_REQUIRED');service.book(sa,id);service.cancelBooking(vol,id);users.get('a:2').status='paused';assert.equal(service.detail(vol,id).can_manage,false);assert.throws(()=>service.book(vol,id),e=>e.status===409);assert.throws(()=>service.cancelBooking(b,id,sa),e=>e.status===403);}finally{db.close()}});
test('Gemensamma event: introduktionsbudget gäller även samtidiga anmälningar till olika event',()=>{const {db,service,sa,vol,fields}=fixture();try{const ids=[service.save(sa,null,fields),service.save(sa,null,fields)];service.book(vol,ids[0],{intro_budget:1});assert.throws(()=>service.book(vol,ids[1],{intro_budget:1,confirmOverlap:true}),e=>e.code==='INTRODUCTION_LIMIT');assert.equal(service.detail(vol,ids[1]).booked,0);}finally{db.close()}});

import {createPortal} from './portal.mjs';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {randomBytes,scryptSync} from 'node:crypto';
test('Gemensamma event via portalen: båda hemmen ser samma bokningar, eventansvar ger ingen adminroll', {timeout:60000},async()=>{
 const dir=mkdtempSync(path.join(tmpdir(),'shared-events-')),password=randomBytes(12).toString('hex'),hash='salt:'+scryptSync(password,'salt',64).toString('hex'),seed=new DatabaseSync(path.join(dir,'katthem.sqlite'));seed.exec("CREATE TABLE users(id INTEGER PRIMARY KEY,name TEXT,email TEXT UNIQUE,password TEXT,role TEXT,active INTEGER DEFAULT 1)");for(const [id,name,role] of [[1,'SA','superadmin'],[2,'Eventansvarig','volunteer']])seed.prepare('INSERT INTO users VALUES(?,?,?,?,?,1)').run(id,name,'user'+id+'@test.local',hash,role);seed.close();let portal;
 try{portal=await createPortal({dataDir:dir,port:0,env:{...process.env,NODE_ENV:'test',APP_URL:'',RESEND_API_KEY:'',EMAIL_FROM:'',BOOTSTRAP_SUPERADMIN_EMAIL:''}});const base='http://127.0.0.1:'+portal.server.address().port;
 const call=(route,method='GET',body,cookie,home)=>fetch(base+'/api/'+route,{method,headers:{...(cookie?{cookie}:{}),...(home?{'X-Katthem':home}:{}),...(body?{'content-type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});
 const login=async(email,home='huskvarna')=>{const response=await call('login','POST',{email,password,portal_shelter:home});assert.equal(response.status,200);const cookie=response.headers.get('set-cookie').split(';')[0],data=await response.json();if(data.password_change_required)assert.equal((await call('password','POST',{current:password,password:password+'New'},cookie)).status,200);return cookie};
 const sa=await login('user1@test.local'),vol=await login('user2@test.local'),b=(await(await call('portal/manage/shelters','POST',{name:'Hem B',address:'B-gatan'},sa)).json()).id;
 const createB=await call('users','POST',{name:'Person B',email:'personb@test.local',password,role:'admin'},sa,b);assert.equal(createB.status,200);const personB=(await createB.json()).users.find(u=>u.email==='personb@test.local'),bc=await login('personb@test.local',b);
 const fields={title:'Båda hemmen',note:'Gemensam samling',date:'2099-02-01',start:'13:00',end:'15:00',event_required:2,capacity:2,targets:['huskvarna',b],organizers:[{source:'huskvarna',user_id:2}],goals:{huskvarna:1,[b]:1}};
 assert.equal((await call('portal/events','POST',fields,vol)).status,403);const created=await call('portal/events','POST',fields,sa);assert.equal(created.status,200,await created.clone().text());const id=(await created.json()).id;
 assert.equal((await call('portal/events/'+id,'PUT',{...fields,title:'Ändrat av ansvarig',revision:0},vol)).status,200);
 assert.equal((await call('users','POST',{name:'Otillåten',email:'no@test.local',password},vol)).status,403);
 assert.equal((await call('portal/events/'+id+'/people','GET',null,vol)).status,200);
 const bookings=await Promise.all([{source:'huskvarna',user_id:2},{source:b,user_id:personB.id}].map(person=>call('portal/events/'+id+'/bookings','POST',{person},sa)));for(const r of bookings)assert.equal(r.status,200,await r.clone().text());
 const aState=await(await call('state','GET',null,vol)).json(),bState=await(await call('state','GET',null,bc,b)).json();assert.equal(aState.user.role,'volunteer');assert.equal(aState.slots.find(e=>e.id==='shared-'+id).booked,2);assert.equal(bState.slots.find(e=>e.id==='shared-'+id).booked,2);assert.equal(bState.slots.find(e=>e.id==='shared-'+id).mine,1);assert.equal((await call('portal/events/'+id+'/bookings','POST',{},sa)).status,409);
 assert.equal((await call('portal/events/'+id+'/bookings','POST',{},bc,b)).status,409);
 assert.equal((await call('engagements/2','PATCH',{status:'inactive',revision:aState.user.engagement.revision,cancel_bookings:true},sa)).status,409);
 const guard=await call('portal/engagement','PATCH',{status:'ended',scope:'all',revision:aState.user.engagement.revision},vol);assert.equal(guard.status,409);assert.equal((await guard.json()).code,'SHARED_EVENT_BOOKINGS');
 const slotResponse=await call('slots','POST',{kind:'regular',date:fields.date,start:'13:00',end:'15:00',title:'Överlappande arbetspass'},sa);assert.equal(slotResponse.status,200);const slot=(await slotResponse.json()).slots.find(s=>s.title==='Överlappande arbetspass');const overlap=await call('bookings','POST',{slotId:slot.id,userId:2},sa);assert.equal(overlap.status,409);assert.equal((await overlap.json()).code,'OVERLAPPING_BOOKING');

 assert.equal((await(await call('portal/my-bookings','GET',null,vol)).json()).bookings.filter(e=>e.id==='shared-'+id).length,1);
 assert.equal((await call('portal/events/'+id+'/bookings','DELETE',{person:{source:b,user_id:personB.id}},vol)).status,200);
 const second=(await(await call('portal/events','POST',{...fields,organizers:[]},sa)).json()).id;assert.equal((await call('portal/events/'+second,'PUT',{...fields,revision:0},vol)).status,403);
 const convert={...fields,title:'Lokalt till gemensamt',date:'2099-02-03',extra_info:'Ta med en mössa'};
 const localEvent=await call('slots','POST',{...convert,kind:'event'},sa);
 assert.equal(localEvent.status,200);const localEventId=(await localEvent.json()).slots.find(s=>s.title===convert.title).id;
 assert.equal((await call('bookings','POST',{slotId:localEventId,userId:2},sa)).status,200);
 const input={...convert,local_event_id:localEventId};
 assert.equal((await call('portal/events','POST',input,vol)).status,403);
 assert.equal((await call('portal/events','POST',{...input,targets:[b],goals:{}},sa)).status,400);
 const converted=await call('portal/events','POST',input,sa);
 assert.equal(converted.status,200,await converted.clone().text());const convertedId=(await converted.json()).id;
 const convertedHome=await(await call('state','GET',null,vol)).json();
 assert.ok(!convertedHome.slots.some(s=>s.id===localEventId));
 assert.equal(convertedHome.slots.find(s=>s.event_id===convertedId).mine,1);
 const otherHome=await(await call('state','GET',null,bc,b)).json();
 assert.equal(otherHome.slots.find(s=>s.event_id===convertedId).extra_info,convert.extra_info);
 assert.equal(otherHome.slots.find(s=>s.event_id===convertedId).booked,1);
 assert.equal((await call('portal/events','POST',input,sa)).status,409);
 assert.equal((await call('slots/'+localEventId,'PATCH',convert,sa)).status,404);
 assert.equal((await call('portal/events/'+convertedId+'/bookings','DELETE',{person:{source:'huskvarna',user_id:2}},sa)).status,200);

 // Event and meeting activity is credited exactly once, without granting work experience.
 const registry=new DatabaseSync(path.join(dir,'shelters.sqlite')),local=new DatabaseSync(path.join(dir,'katthem.sqlite'));
 const yesterday=new Date();yesterday.setDate(yesterday.getDate()-1);const recent=yesterday.toLocaleDateString('sv-SE');registry.prepare('UPDATE shared_events SET date=? WHERE id=?').run(recent,id);
 local.prepare('UPDATE users SET created_at=1,green_manual=0 WHERE id=2').run();
 for(const group of aState.checklist.groups)for(const item of group.items)local.prepare('INSERT OR IGNORE INTO checklist_progress VALUES(2,?)').run(item.id);
 const addHistorical=(title,kind,cancelled=0)=>{const result=local.prepare('INSERT INTO slots(date,start,end,title,capacity,note,cancelled,kind) VALUES(?,?,?,?,0,?,?,?)').run('2001-01-01','08:00','09:00',title,'',cancelled,kind);local.prepare('INSERT INTO bookings(user_id,slot_id) VALUES(2,?)').run(result.lastInsertRowid);return Number(result.lastInsertRowid);};
 for(let i=0;i<9;i++)addHistorical('Arbetspass '+i,'regular');addHistorical('Lokalt event','event');addHistorical('Volontärsträff','event');addHistorical('Inställt event','event',1);
 const credited=(await(await call('state','GET',null,vol)).json()).user;assert.equal(credited.completed_shifts,12);assert.equal(credited.green_qualifying_shifts,9);assert.equal(credited.green,false);assert.equal(credited.inactive_month,false);assert.equal(credited.last_completed_at,new Date(recent+'T15:00:00').getTime());
 registry.prepare('UPDATE shared_events SET cancelled=1 WHERE id=?').run(id);const noShared=(await(await call('state','GET',null,vol)).json()).user;assert.equal(noShared.completed_shifts,11);assert.equal(noShared.inactive_month,true);registry.prepare('UPDATE shared_events SET cancelled=0 WHERE id=?').run(id);
 const tenth=addHistorical('Tionde arbetspasset','regular'),qualified=(await(await call('state','GET',null,vol)).json()).user;assert.equal(qualified.green_qualifying_shifts,10);assert.equal(qualified.green,true);local.prepare('DELETE FROM bookings WHERE slot_id=?').run(tenth);local.prepare('DELETE FROM slots WHERE id=?').run(tenth);
 const moving={source:'huskvarna',target:b,user_id:2},movePlan=await(await call('portal/manage/transfers/preview','POST',moving,sa)).json();assert.equal(movePlan.can_move,true);
 const moved=await call('portal/manage/transfers','POST',{...moving,key:movePlan.key},sa);assert.equal(moved.status,200,await moved.clone().text());const movedInfo=await moved.json();assert.equal(movedInfo.completed_shifts,12);
 const movedCookie=await login('user2@test.local',b),movedUser=(await(await call('state','GET',null,movedCookie,b)).json()).user;assert.equal(movedUser.completed_shifts,12);assert.equal(movedUser.green_qualifying_shifts,9);assert.equal(movedUser.green,false);assert.equal(registry.prepare('SELECT COUNT(*) n FROM shared_event_bookings WHERE event_id=?').get(id).n,1);
 local.close();registry.close();
 }finally{await portal?.close();rmSync(dir,{recursive:true,force:true})}
});
