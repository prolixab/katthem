import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createMembers} from './members.mjs';
import {createVolunteerRegistration} from './registration.mjs';
import {createPasswordReset} from './password-reset.mjs';
test('Självregistrering: väntar på godkännande innan konto och välkomstmejl skapas',()=>{
 const db=new DatabaseSync(':memory:');
 db.exec("CREATE TABLE users(id INTEGER PRIMARY KEY,name TEXT,email TEXT UNIQUE,password TEXT,role TEXT DEFAULT 'volunteer',green_manual INTEGER DEFAULT 0,created_at INTEGER,must_change_password INTEGER DEFAULT 1)");
 const members=createMembers(db),queued=[];
 let configured=true;
 const registration=createVolunteerRegistration(db,{members,configured:()=>configured,passwordHash:()=> 'genererad hash',enqueueWelcome:(id,options)=>{assert.equal(options.registration,true);queued.push(id)},shelterName:()=> 'Huskvarna'});
 const p={name:'Åsa Exempel',email:'ASA@example.se',phone:'0701234567',messenger_url:'https://m.me/asa.exempel',birth_date:'1990-02-03'};
 try{
  assert.deepEqual(registration.submit(p),{ok:true});assert.equal(registration.pendingCount(),1);
  assert.equal(db.prepare('SELECT count(*) n FROM users').get().n,0);
  assert.equal(members.list().length,0);assert.deepEqual(queued,[]);
  registration.submit({...p,name:'Skriv inte över'});
  const [pending]=registration.list();assert.equal(registration.list().length,1);assert.equal(pending.name,p.name);
  for(const extra of [{role:'superadmin'},{green:true},{board_role:'chair'}])assert.throws(()=>registration.submit({...p,...extra}),{status:400});
  for(const invalid of [{email:'temp@katthem.local'},{messenger_url:'https://example.se/fel'},{birth_date:'2999-01-01'},{birth_date:'2000-02-31'},{phone:'x'.repeat(101)}])assert.throws(()=>registration.submit({...p,email:'annan@example.se',...invalid}),{status:400});
  configured=false;
  assert.throws(()=>registration.approve(pending.id),{status:409});
  assert.throws(()=>registration.submit({...p,email:'stangd@example.se'}),{status:503});
  assert.equal(registration.list().length,1);
  configured=true;
  assert.deepEqual(registration.approve(pending.id),{ok:true});assert.equal(registration.pendingCount(),0);
  const user=db.prepare('SELECT * FROM users').get(),profile=members.list()[0];
  assert.equal(user.role,'volunteer');assert.equal(user.green_manual,0);assert.equal(user.must_change_password,1);assert.equal(user.email,'asa@example.se');
  for(const key of ['name','phone','messenger_url','birth_date'])assert.equal(profile[key],p[key]);
  assert.equal(profile.board_role,'none');assert.equal(profile.shelter,'Huskvarna');assert.deepEqual(queued,[user.id]);
  assert.throws(()=>registration.approve(pending.id),{status:404});
  registration.submit({...p,name:'Skriv inte över'});
  assert.equal(registration.list().length,0);assert.equal(members.list()[0].name,p.name);
  registration.submit({name:'Ny',email:'ny@example.se',phone:'',messenger_url:'',birth_date:''});
  registration.remove(registration.list()[0].id);assert.equal(registration.pendingCount(),0);
  assert.equal(registration.list().length,0);assert.equal(members.list().length,1);
 }finally{db.close()}
});
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {randomBytes,scryptSync} from 'node:crypto';
import {createPortal} from './portal.mjs';
test('Registreringslänk: adminstyrning, hemlig nyckel, rotation, avstängning och e-postkrav',{timeout:90000},async()=>{
 const dir=mkdtempSync(path.join(tmpdir(),'registration-')),password=randomBytes(12).toString('hex'),db=new DatabaseSync(path.join(dir,'katthem.sqlite'));db.exec('CREATE TABLE users(id INTEGER PRIMARY KEY,name TEXT,email TEXT UNIQUE,password TEXT,role TEXT,active INTEGER DEFAULT 1)');for(const [id,role] of [[1,'superadmin'],[2,'volunteer']])db.prepare('INSERT INTO users VALUES(?,?,?,?,?,1)').run(id,'Test '+id,'test'+id+'@test.local','salt:'+scryptSync(password,'salt',64).toString('hex'),role);db.close();let portal;
 try{portal=await createPortal({dataDir:dir,port:0,env:{...process.env,NODE_ENV:'test',BACKUP_ENABLED:'0',APP_URL:'',RESEND_API_KEY:'',EMAIL_FROM:'',BOOTSTRAP_SUPERADMIN_EMAIL:''}});const base='http://127.0.0.1:'+portal.server.address().port,call=(route,method='GET',data,cookie,key)=>fetch(base+route,{method,headers:{...(cookie?{cookie}:{}),...(key?{'x-registration-key':key}:{}),...(data?{'content-type':'application/json'}:{})},body:data?JSON.stringify(data):undefined}),login=async id=>(await call('/api/login','POST',{email:'test'+id+'@test.local',password})).headers.get('set-cookie').split(';')[0],sa=await login(1),vol=await login(2);
 assert.equal((await call('/api/portal/registration','POST',{},vol)).status,403);assert.equal((await call('/api/portal/registration','POST',{})).status,403);
 const before=await(await call('/api/state','GET',null,sa)).json(),slot=before.slots.find(s=>!s.cancelled&&s.kind==='regular'&&new Date(s.date+'T'+s.start)>new Date());assert.ok(slot);const namesRoute='/api/slots/'+slot.id+'/manual-names';
 assert.equal((await call(namesRoute,'PUT',{names:'Anna, Erik',previous:''},vol)).status,403);
 const savedResponse=await call(namesRoute,'PUT',{names:'Anna, Erik',previous:''},sa);assert.equal(savedResponse.status,200);const saved=await savedResponse.json(),updated=saved.slots.find(s=>s.id===slot.id);assert.equal(updated.manual_names,'Anna, Erik');assert.equal(updated.booked,slot.booked+2);assert.equal(updated.manual_count,2);assert.equal(updated.green_booked,slot.green_booked);assert.equal(saved.bookings.length,before.bookings.length);
 assert.equal((await call(namesRoute,'PUT',{names:'Överskriv inte',previous:''},sa)).status,409);
 assert.equal((await call(namesRoute,'PUT',{names:'x'.repeat(501),previous:'Anna, Erik'},sa)).status,400);
 const publicState=await(await call('/api/state','GET',null,vol)).json();assert.equal(publicState.slots.find(s=>s.id===slot.id).manual_names,'Anna, Erik');
 assert.equal((await call(namesRoute,'PUT',{names:'A, B, C, D, E',previous:'Anna, Erik'},sa)).status,200);
 const crowded=await call('/api/bookings','POST',{slotId:slot.id},sa);assert.equal(crowded.status,409);assert.equal((await crowded.json()).code,'RECOMMENDED_LIMIT');
 assert.equal((await call(namesRoute,'PUT',{names:'',previous:'A, B, C, D, E'},sa)).status,200);

 const followupDb=new DatabaseSync(path.join(dir,'katthem.sqlite'));
 let unfinished;
 try{
  unfinished=Number(followupDb.prepare("INSERT INTO users(name,email,password,role,must_change_password) VALUES(?,?,?,'volunteer',1)").run('Ej aktiverad','unfinished@example.se','unused').lastInsertRowid);
  followupDb.prepare('INSERT INTO welcome_emails(user_id,created_at,registration_followup) VALUES(?,?,1)').run(unfinished,Date.now()-6*86400000);
 }finally{followupDb.close()}
 const pendingDb=new DatabaseSync(path.join(dir,'katthem.sqlite'));try{pendingDb.prepare('INSERT INTO volunteer_registration_requests VALUES(?,?,?,?,?,?,?)').run('11111111-1111-4111-8111-111111111111','pending@example.se','Väntande testperson','','','',Date.now());}finally{pendingDb.close()}
 const adminPending=await(await call('/api/state','GET',null,sa)).json();assert.equal(adminPending.registration_pending_count,1);assert.ok(!JSON.stringify(adminPending).includes('pending@example.se'));
 const range='/api/schedule?start='+slot.date+'&end='+slot.date;assert.equal((await(await call(range,'GET',null,sa)).json()).registration_pending_count,1);assert.equal((await(await call('/api/state','GET',null,vol)).json()).registration_pending_count,undefined);assert.equal((await(await call(range,'GET',null,vol)).json()).registration_pending_count,undefined);
 const other=(await(await call('/api/portal/manage/shelters','POST',{organization_id:'varnamo-huskvarna',name:'Annat testhem',address:'Testadress'},sa)).json()).id;const otherState=await(await fetch(base+'/api/state',{headers:{cookie:sa,'X-Katthem':other}})).json();assert.equal(otherState.registration_pending_count,0);
 assert.deepEqual(adminPending.registration_followup,[{id:unfinished,name:'Ej aktiverad'}]);
 assert.deepEqual((await(await call(range,'GET',null,sa)).json()).registration_followup,adminPending.registration_followup);
 assert.equal((await(await call('/api/state','GET',null,vol)).json()).registration_followup,undefined);
 assert.equal((await(await call(range,'GET',null,vol)).json()).registration_followup,undefined);
 assert.deepEqual(otherState.registration_followup,[]);
 assert.equal((await call('/api/registration-requests/11111111-1111-4111-8111-111111111111','DELETE',null,sa)).status,200);assert.equal((await(await call('/api/state','GET',null,sa)).json()).registration_pending_count,0);
 const first=await(await call('/api/portal/registration','POST',{},sa)).json();assert.ok(first.png.startsWith('data:image/png;'));const shortLink=new URL(first.url),key=shortLink.hash.slice(1);assert.equal(shortLink.pathname,'/r');assert.equal(shortLink.search,'');assert.equal(key.length,43);
 assert.equal((await call('/api/registration?shelter=huskvarna')).status,403);assert.equal((await call('/api/registration','GET',null,null,key)).status,200);
 assert.equal((await call('/api/registration?shelter=huskvarna','GET',null,null,Buffer.from(key,'base64url').toString('hex'))).status,200);
 assert.equal((await call('/api/registration?shelter=wrong','GET',null,null,key)).status,403);
 assert.equal((await call('/r')).status,200);
 const html=await(await call('/registrera')).text();assert.ok(html.includes('Messenger-länk'));assert.ok(html.includes('Födelsedatum'));assert.ok(!(await(await call('/')).text()).includes('/registrera'));
 assert.equal((await call('/api/_registration','POST',{})).status,404);
 assert.match(html,/godkänna din anmälan/);
 assert.equal((await call('/api/registration-requests','GET',null,vol)).status,403);
 assert.deepEqual(await(await call('/api/registration-requests','GET',null,sa)).json(),{requests:[]});
 assert.equal((await call('/api/registration?shelter=huskvarna','POST',{name:'Ny',email:'ny@example.se',phone:'',messenger_url:'',birth_date:''},null,key)).status,503);
 const next=await(await call('/api/portal/registration','POST',{},sa)).json();assert.notEqual(next.url,first.url);assert.equal((await call('/api/registration?shelter=huskvarna','GET',null,null,key)).status,403);
 assert.equal((await call('/api/portal/registration','DELETE',{},sa)).status,200);assert.equal((await call('/api/registration?shelter=huskvarna','GET',null,null,new URL(next.url).hash.slice(1))).status,403);
 }finally{await portal?.close();rmSync(dir,{recursive:true,force:true,maxRetries:10,retryDelay:100})}
});

test('Startsidenotis för registrering: endast admin/SA, antal och tomt läge',()=>{const code=readFileSync(new URL('./public/schedule-view.js',import.meta.url),'utf8'),fn=code.slice(code.indexOf('function registrationPendingPanel('),code.indexOf('function homePage(')),context=vm.createContext({state:{user:{role:'admin'},registration_pending_count:2},isAdmin:u=>['admin','superadmin'].includes(u.role)});const render=()=>vm.runInContext(fn+';registrationPendingPanel()',context);assert.match(render(),/Nya volontäranmälningar \(2\)/);assert.match(render(),/data-registration-review/);assert.match(render(),/separat från introduktionsgodkännandet/);context.state.user.role='superadmin';assert.match(render(),/Granska volontäranmälningar/);for(const role of ['volunteer','coordinator']){context.state.user.role=role;assert.equal(render(),'')}context.state.user.role='admin';for(const value of [0,undefined,-1,'<script>']){context.state.registration_pending_count=value;assert.equal(render(),'')}});

test('Registrering med katthemsval: avgränsning, adminrättigheter och anmälan till valt hem',{timeout:90000},async()=>{
 const dir=mkdtempSync(path.join(tmpdir(),'registration-homes-')),password=randomBytes(12).toString('hex'),db=new DatabaseSync(path.join(dir,'katthem.sqlite'));db.exec('CREATE TABLE users(id INTEGER PRIMARY KEY,name TEXT,email TEXT UNIQUE,password TEXT,role TEXT,active INTEGER DEFAULT 1)');for(const [id,role] of [[1,'superadmin'],[2,'admin']])db.prepare('INSERT INTO users VALUES(?,?,?,?,?,1)').run(id,'Test '+id,'person'+id+'@test.local','salt:'+scryptSync(password,'salt',64).toString('hex'),role);db.close();let portal;
 try{portal=await createPortal({dataDir:dir,port:0,env:{...process.env,NODE_ENV:'test',BACKUP_ENABLED:'0',APP_URL:'http://127.0.0.1',RESEND_API_KEY:'unused-test-key',EMAIL_FROM:'sender@example.se',BOOTSTRAP_SUPERADMIN_EMAIL:''}});const base='http://127.0.0.1:'+portal.server.address().port,call=(route,method='GET',body,cookie,key,home)=>fetch(base+'/api/'+route,{method,headers:{...(cookie?{cookie}:{}),...(key?{'x-registration-key':key}:{}),...(home?{'X-Katthem':home}:{}),...(body?{'content-type':'application/json'}:{})},body:body?JSON.stringify(body):undefined}),login=async id=>(await call('login','POST',{email:'person'+id+'@test.local',password})).headers.get('set-cookie').split(';')[0],sa=await login(1),admin=await login(2),other=(await(await call('portal/manage/shelters','POST',{organization_id:'varnamo-huskvarna',name:'Värnamo',address:'Testadress'},sa)).json()).id;
 assert.equal((await call('portal/registration','POST',{allowed_homes:['huskvarna',other]},admin)).status,403);
 assert.equal((await call('portal/registration','POST',{allowed_homes:[]},sa)).status,403);
 const mail=await(await call('email-settings','GET',null,sa,null,other)).json();assert.equal((await call('email-settings','PUT',{gmail_address:'test@example.se',app_url:'http://127.0.0.1',app_password:'abcdefghijklmnop',enabled:true,revision:mail.revision},sa,null,other)).status,200);
 const multi=await(await call('portal/registration','POST',{allowed_homes:['huskvarna',other]},sa)).json(),key=new URL(multi.url).hash.slice(1),info=await(await call('registration','GET',null,null,key)).json();assert.deepEqual(info.shelters.map(h=>h.id),['huskvarna',other]);assert.equal(info.selected_shelter,null);
 const fields={name:'Ny volontär',email:'ny@example.se',phone:'',messenger_url:'',birth_date:''};
 assert.equal((await call('registration','POST',fields,null,key)).status,400);
 assert.equal((await call('registration?shelter=fel','POST',fields,null,key)).status,403);
 assert.equal((await call('registration?shelter='+other,'POST',fields,null,key)).status,200);
 const pending=await(await call('registration-requests','GET',null,sa,null,other)).json();assert.equal(pending.requests.length,1);assert.equal(pending.requests[0].email,fields.email);assert.equal((await(await call('registration-requests','GET',null,sa,null,'huskvarna')).json()).requests.length,0);
 const fixed=await(await call('portal/registration','POST',{allowed_homes:[other]},sa)).json(),fixedKey=new URL(fixed.url).hash.slice(1),fixedInfo=await(await call('registration','GET',null,null,fixedKey)).json();assert.equal(fixedInfo.selected_shelter,other);assert.equal(fixedInfo.shelters.length,1);assert.equal((await call('registration?shelter=huskvarna','GET',null,null,fixedKey)).status,403);assert.equal((await call('registration','GET',null,null,key)).status,403);
 }finally{await portal?.close();rmSync(dir,{recursive:true,force:true,maxRetries:10,retryDelay:100})}
});

test('Registreringsuppföljning: fem utskick, stopp efter lösenordsval och försenad notis',async()=>{
 const db=new DatabaseSync(':memory:'),day=86400000,start=Date.UTC(2030,0,1),messages=[];
 let time=start;
 const provider={status:()=>({configured:true}),appUrl:()=> 'https://portal.example.se',send:async message=>messages.push(message)};
 try{
  db.exec(`CREATE TABLE users(id INTEGER PRIMARY KEY,name TEXT,email TEXT,active INTEGER,password TEXT,must_change_password INTEGER);
   CREATE TABLE sessions(user_id INTEGER);
   INSERT INTO users VALUES (1,'Ada','ada@example.se',1,'old',1),(2,'Bea','bea@example.se',1,'old',1),(3,'Cia','cia@example.se',1,'old',1);`);
  let service=createPasswordReset(db,provider,p=>p,{now:()=>time,shelterId:'testhem'});
  service.enqueueWelcome(1,{registration:true});
  service.enqueueWelcome(2,{registration:true});
  service.enqueueWelcome(3);
  await Promise.all([service.runWelcome(),service.runWelcome()]);
  assert.equal(messages.length,3);
  const token=message=>message.text.match(/#reset=([a-f0-9]+)/)[1];
  service.reset(token(messages.find(m=>m.to==='bea@example.se')),'Eget lösenord Bea');
  service=createPasswordReset(db,provider,p=>p,{now:()=>time,shelterId:'testhem'});
  const ada=()=>messages.filter(m=>m.to==='ada@example.se');
  for(let offset=1;offset<=4;offset++){
   time=start+offset*day-1;
   await service.runWelcome();
   assert.equal(ada().length,offset);
   time++;
   await service.runWelcome();
   assert.equal(ada().length,offset+1);
   assert.match(ada().at(-1).subject,/Påminnelse/);
   assert.match(ada().at(-1).text,/shelter=testhem/);
   assert.equal(service.incompleteRegistrations().length,0);
  }
  assert.equal(messages.filter(m=>m.to==='bea@example.se').length,1);
  assert.equal(messages.filter(m=>m.to==='cia@example.se').length,1);
  time=start+5*day;
  await service.runWelcome();
  assert.equal(ada().length,5);
  assert.deepEqual(service.incompleteRegistrations().map(({id,name})=>({id,name})),[{id:1,name:'Ada'}]);
  service.retryWelcome(1);
  await service.runWelcome();
  service.reset(token(ada().at(-1)),'Eget lösenord Ada');
  assert.equal(service.incompleteRegistrations().length,0);
 }finally{db.close()}
});

test('Startsidenotis vid ej fullföljd registrering visar namnet som text',()=>{
 const code=readFileSync(new URL('./public/schedule-view.js',import.meta.url),'utf8');
 const fn=code.slice(code.indexOf('function registrationFollowupPanel('),code.indexOf('function volunteerCompletionReminder('));
 const render=role=>vm.runInNewContext(fn+'\nregistrationFollowupPanel()',{
  state:{user:{role},registration_followup:[{id:7,name:'<Anna>'}]},
  esc:value=>value.replace('<','&lt;').replace('>','&gt;'),isAdmin:user=>user.role==='admin'
 });
 assert.match(render('volunteer'),/&lt;Anna&gt;/);
 assert.doesNotMatch(render('volunteer'),/Öppna profil/);
 assert.match(render('admin'),/data-volunteer-account="7"/);
});
