import {test} from 'node:test';import assert from 'node:assert/strict';import {DatabaseSync} from 'node:sqlite';import {createScheduleDisplay,displaySchedule,displayWeek,displayNames,staffingDisplayNames,createPresenceTickets,createPresenceGrants} from './display.mjs';import {readFileSync,mkdtempSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import path from 'node:path';import vm from 'node:vm';
function fixture(filename=':memory:'){const db=new DatabaseSync(filename);db.exec("PRAGMA foreign_keys=ON;CREATE TABLE shelters(id TEXT PRIMARY KEY);INSERT INTO shelters VALUES('a'),('b');CREATE TABLE users(id INTEGER PRIMARY KEY,name TEXT,email TEXT);CREATE TABLE slots(id INTEGER PRIMARY KEY,date TEXT,start TEXT,end TEXT,title TEXT,cancelled INTEGER,extra_info TEXT);CREATE TABLE bookings(id INTEGER PRIMARY KEY,slot_id INTEGER,user_id INTEGER);INSERT INTO users VALUES(1,'Anna <test>','private@example.se'),(2,'Bo','bo@example.se');INSERT INTO slots VALUES(1,'2030-01-01','08:00','12:00','Morgon',0,'Private note'),(2,'2030-01-02','16:00','18:00','Inställt',1,'Secret'),(3,'2030-01-09','08:00','12:00','Utanför',0,'');INSERT INTO bookings VALUES(1,1,1),(2,1,2),(3,2,1)");return db}
test('Visningslänk: hashas, avgränsas till katthem och roteras eller återkallas',()=>{const db=fixture();try{const m=createScheduleDisplay(db);assert.deepEqual(m.status('a'),{security_enabled:false,enabled:false,show_names:false,allow_checkin:false,revision:0,device_revision:0,device_registered:false,device_label:'',devices:[]});const first=m.configure('a',{revision:0,show_names:false},true);assert.match(first.key,/^[a-f0-9]{64}$/);assert.notEqual(db.prepare('SELECT key_hash FROM schedule_displays').get().key_hash,first.key);assert.ok(!JSON.stringify(m.status('a')).includes(first.key));assert.deepEqual(m.authorize('a',first.key),{security_enabled:false,show_names:false,allow_checkin:false,revision:1,device_revision:0});assert.throws(()=>m.authorize('b',first.key),e=>e.status===404);assert.throws(()=>m.configure('a',{revision:0,show_names:true},true),e=>e.status===409);assert.throws(()=>m.configure('a',{revision:1,show_names:true,role:'admin'},true),e=>e.status===400);const second=m.configure('a',{revision:1,show_names:true},true);assert.throws(()=>m.authorize('a',first.key),e=>e.status===404);assert.equal(m.authorize('a',second.key).show_names,true);m.configure('a',{revision:2},false);assert.throws(()=>m.authorize('a',second.key),e=>e.status===404)}finally{db.close()}});
test('Skärmschema: sju rullande dagar i svensk tid, minimerade uppgifter och namn som tillval',()=>{const db=fixture();try{const data=displaySchedule(db,{name:'A',now:new Date('2030-01-01T12:00Z')});assert.equal(data.days.length,7);assert.equal(data.days[0].date,'2030-01-01');assert.equal(data.days[6].date,'2030-01-07');const slot=data.days[0].slots[0];assert.deepEqual(slot,{title:'Morgon',start:'08:00',end:'12:00',cancelled:false,manual_count:0,booked:2});assert.ok(!JSON.stringify(data).includes('Anna'));assert.ok(!JSON.stringify(data).includes('private'));assert.ok(!JSON.stringify(data).includes('Secret'));const named=displaySchedule(db,{name:'A',show_names:true,now:new Date('2030-01-01T12:00Z')});assert.deepEqual(named.days[0].slots[0].names,['Anna','Bo']);assert.deepEqual(named.days[1].slots[0].names,[]);assert.equal(named.days[1].slots[0].booked,0);const monday=displaySchedule(db,{name:'A',now:new Date('2030-01-06T23:30Z')});assert.equal(monday.today,'2030-01-07');assert.equal(monday.days[0].date,'2030-01-07')}finally{db.close()}});
function browser(){let clock=100000,lastInterval,mode='ok';const elements=new Map();for(const id of ['schedule','status','shelter','period','updated','fullscreen','presence','registration','register-device','display-logo'])elements.set(id,{innerHTML:'',textContent:'',className:'',replaceChildren(){this.innerHTML=''}});const timers=new Map();let timerId=0;const requests=[],data={security_enabled:true,device_registered:true,shelter_name:'A',today:'2030-01-01',show_names:true,presence:{png:'data:image/png;base64,test',link:'https://example.se/?shelter=a#narvaro',remaining_ms:60000},days:Array.from({length:7},(_,i)=>({date:'2030-01-0'+(i+1),week:{year:2030,number:i<6?1:2},slots:i?[]:[{title:'<img src=x>',start:'08:00',end:'12:00',cancelled:false,booked:1,names:['<script>bad</script>']}]}))};const colors=new Map();elements.get('display-logo').removeAttribute=function(name){delete this[name]};const style={setProperty:(name,value)=>colors.set(name,value),removeProperty:name=>colors.delete(name)};const context=vm.createContext({document:{documentElement:{style},getElementById:id=>elements.get(id)},location:{search:'?shelter=a',hash:'#'+'a'.repeat(64)},URLSearchParams,Intl,Date:class extends Date{static now(){return clock}},AbortController,setTimeout:(fn,ms)=>{timers.set(++timerId,{fn,ms});return timerId},clearTimeout:id=>timers.delete(id),setInterval:fn=>lastInterval=fn,fetch:async(url,options)=>{requests.push({url,options});if(mode==='network')throw Error('offline');return {status:mode==='revoked'?404:200,ok:mode==='ok',json:async()=>url.includes('/enroll')?{approved:true}:data}}});vm.runInContext(readFileSync(new URL('./public/display.js',import.meta.url),'utf8'),context);return {context,elements,requests,timers,data,colors,refresh:async()=>{lastInterval();await new Promise(setImmediate)},clock:value=>clock=value,mode:value=>mode=value}}
test('Visningsklient: egna läsanrop, escaping och tömning vid gamla data eller återkallande',async()=>{const b=browser();await new Promise(setImmediate);assert.equal(b.requests[0].options.credentials,'same-origin');assert.match(b.elements.get('schedule').innerHTML,/week-start/);assert.match(b.elements.get('schedule').innerHTML,/Vecka 2/);assert.equal(b.requests[0].options.cache,'no-store');assert.equal(b.elements.get('presence').hidden,false);assert.match(b.elements.get('presence').innerHTML,/Frivilligt/);assert.ok(b.elements.get('schedule').innerHTML.includes('&lt;script&gt;'));assert.ok(!b.elements.get('schedule').innerHTML.includes('<script>'));b.mode('network');b.clock(130000);await b.refresh();assert.ok(b.elements.get('schedule').innerHTML);assert.match(b.elements.get('status').textContent,/Anslutningen/);b.clock(221000);await b.refresh();assert.equal(b.elements.get('schedule').innerHTML,'');b.mode('ok');await b.refresh();assert.ok(b.elements.get('schedule').innerHTML);b.mode('revoked');await b.refresh();assert.equal(b.elements.get('schedule').innerHTML,'');assert.equal(b.elements.get('updated').textContent,'');assert.equal(b.elements.get('presence').hidden,true);assert.ok(b.requests.every(r=>(r.url==='/api/display?shelter=a'&&!r.options.method)||r.url==='/api/display/enroll?shelter=a'&&r.options.method==='POST'))});

test('Visningsveckor: ISO-veckor vid årsskifte och rullande datum vid tidsomställning',()=>{assert.deepEqual(displayWeek('2021-01-03'),{year:2020,number:53});assert.deepEqual(displayWeek('2021-01-04'),{year:2021,number:1});const db=fixture();try{for(const instant of ['2026-03-28T23:30Z','2026-10-24T22:30Z']){const data=displaySchedule(db,{now:new Date(instant)});assert.equal(data.days[0].date,data.today);assert.equal((Date.parse(data.days[6].date)-Date.parse(data.today))/86400000,6);assert.ok(data.days.slice(1).some((d,i)=>d.week.number!==data.days[i].week.number));}}finally{db.close()}});

test('Skärmnamn: bara förnamn, bindestreck bevaras och lika förnamn slås inte ihop',()=>{const db=fixture();try{db.exec("INSERT INTO users VALUES(3,'Anna Andersson','a@example.se'),(4,'Ann-Marie Svensson','am@example.se');INSERT INTO bookings VALUES(4,1,3),(5,1,4)");const data=displaySchedule(db,{name:'A',show_names:true,now:new Date('2030-01-01T12:00Z')});assert.deepEqual(data.days[0].slots[0].names,['Ann-Marie','Anna <.','Anna A.','Bo']);assert.ok(!JSON.stringify(data).includes('Andersson'));assert.ok(!JSON.stringify(data).includes('Svensson'));}finally{db.close()}});

test('Namn i skärmens lista: minsta särskiljande efternamn, identiska namn och bindestreck',()=>{const labels=displayNames([{user_id:1,name:'Anna Andersson'},{user_id:2,name:'Anna Alm'},{user_id:3,name:'Anna Anders'},{user_id:4,name:'Bo Borg'},{user_id:5,name:'Ann-Marie Svensson'},{user_id:6,name:'Kim Lund'},{user_id:7,name:'Kim Lund'}]);assert.deepEqual(labels.get(1),{label:'Anna Anderss.',ambiguous:false});assert.deepEqual(labels.get(2),{label:'Anna Al.',ambiguous:false});assert.deepEqual(labels.get(3),{label:'Anna Anders',ambiguous:false});assert.deepEqual(labels.get(4),{label:'Bo',ambiguous:false});assert.deepEqual(labels.get(5),{label:'Ann-Marie',ambiguous:false});assert.equal(labels.get(6).ambiguous,true);assert.equal(labels.get(7).ambiguous,true);assert.equal(displayNames([{user_id:1,name:'Bo Borg'},{user_id:1,name:'Bo Borg'}]).get(1).label,'Bo')});

test('Passknappar: bara dagens aktiva pass och escape av namn i formuläret',()=>{const b=browser();const html=vm.runInContext(`checkinControl({today:'2030-01-01',checkin:{options:[]}},{date:'2030-01-01'},{key:'pass-a',cancelled:false})`,b.context);assert.match(html,/data-checkin-pass="pass-a"/);const future=vm.runInContext(`checkinControl({today:'2030-01-01',checkin:{options:[]}},{date:'2030-01-02'},{key:'pass-b',cancelled:false})`,b.context);assert.match(future,/<button[^>]+disabled/);assert.doesNotMatch(future,/data-checkin-pass=/);assert.equal(vm.runInContext(`checkinControl({today:'2030-01-01'},{date:'2030-01-01'},{key:'pass-a',cancelled:false})`,b.context),'');assert.equal(vm.runInContext(`checkinControl({today:'2030-01-01',checkin:{options:[]}},{date:'2030-01-01'},{key:'pass-a',cancelled:true})`,b.context),'');const form=vm.runInContext(`checkinFormMarkup([{choice:'abc',label:'<Anna>'}],{title:'<Pass>',start:'08:00',end:'12:00'})`,b.context);assert.match(form,/&lt;Anna&gt;/);assert.match(form,/&lt;Pass&gt;/)});

test('Visningsdator: kopierad länk räcker inte, koder går ut och SA-godkännande kan ersättas och återkallas',()=>{
 const db=fixture();let now=1900000000000;try{const m=createScheduleDisplay(db,{now:()=>now}),link=m.configure('a',{revision:0,show_names:true},true);
 assert.throws(()=>m.authorizeDevice('a',link.key),{code:'DEVICE_REQUIRED'});const first=m.enroll('a',link.key);assert.equal(first.approved,false);assert.match(first.pairing_code,/^[A-F0-9]{10}$/);assert.ok(!JSON.stringify(db.prepare('SELECT * FROM display_devices').get()).includes(first.token));assert.ok(!JSON.stringify(db.prepare('SELECT * FROM display_devices').get()).includes(first.pairing_code));
 assert.equal(first.pairing_remaining_ms,600000);now+=60000;const reopened=m.enroll('a',link.key,first.token);assert.equal(reopened.pairing_remaining_ms,540000);
 assert.equal(reopened.pairing_code,first.pairing_code);
 assert.equal(reopened.pairing_expires,first.pairing_expires);
 assert.equal(m.bind('a',{revision:1,device_revision:0,pairing_code:first.pairing_code,label:'  Värnamo – schemadator  '}).device_label,'Värnamo – schemadator');
 assert.throws(()=>m.renameDevice('a',{revision:1,device_revision:1,previous_label:'',label:'Inaktuellt'}),{status:409});
 const renamed=m.renameDevice('a',{revision:1,device_revision:1,previous_label:'Värnamo – schemadator',label:'Skärmen i entrén'});
 assert.equal(renamed.device_label,'Skärmen i entrén');assert.equal(renamed.device_revision,1);
 const approved=m.authorizeDevice('a',link.key,first.token);assert.equal(approved.device_revision,1);assert.equal(m.enroll('a',link.key,first.token).approved,true);
 const second=m.enroll('a',link.key);assert.throws(()=>m.authorizeDevice('a',link.key,second.token),{code:'DEVICE_REQUIRED'});now+=600000;assert.throws(()=>m.bind('a',{revision:1,device_revision:1,pairing_code:second.pairing_code}),{status:409});const renewed=m.enroll('a',link.key,second.token);m.bind('a',{revision:1,device_revision:1,pairing_code:renewed.pairing_code});assert.ok(m.authorizeDevice('a',link.key,first.token));assert.ok(m.authorizeDevice('a',link.key,renewed.token));assert.throws(()=>m.bind('a',{revision:1,device_revision:1},true),{status:409});m.bind('a',{revision:1,device_revision:2},true);assert.throws(()=>m.authorizeDevice('a',link.key,renewed.token),{code:'DEVICE_REQUIRED'});
 }finally{db.close()}
});
test('QR: exakt minutgräns, manipulerad kod, fel katthem, moduländring och återkallad visningsdator',()=>{
 const db=fixture();let now=1900000020000;try{const m=createScheduleDisplay(db,{now:()=>now}),link=m.configure('a',{revision:0,show_names:true},true),device=m.enroll('a',link.key);m.bind('a',{revision:1,device_revision:0,pairing_code:device.pairing_code});const c=m.authorizeDevice('a',link.key,device.token),t=createPresenceTickets({secret:'test-secret',now:()=>now,validBinding:m.validBinding}),qr=t.issue('a',c.device_hash,c.device_revision,1);
 assert.equal(t.verify(qr.token,'a',1).home,'a');assert.equal(qr.expires_at%60000,0);assert.throws(()=>t.verify(qr.token+'x','a',1),{status:403});assert.throws(()=>t.verify(qr.token,'b',1),{status:403});assert.throws(()=>t.verify(qr.token,'a',2),{status:403});now=qr.expires_at-1;assert.ok(t.verify(qr.token,'a',1));now++;assert.throws(()=>t.verify(qr.token,'a',1),{status:403});const next=t.issue('a',c.device_hash,c.device_revision,1);assert.notEqual(next.token,qr.token);assert.ok(t.verify(next.token,'a',1));m.bind('a',{revision:1,device_revision:1},true);assert.throws(()=>t.verify(next.token,'a',1),{status:403});
 }finally{db.close()}
});

test('Mobilbehörighet: fem minuter, bunden till session och katthem, återkallas med modul och enhet',()=>{const db=fixture();let now=1900000020000;try{const m=createScheduleDisplay(db,{now:()=>now}),link=m.configure('a',{revision:0,show_names:true},true),device=m.enroll('a',link.key);m.bind('a',{revision:1,device_revision:0,pairing_code:device.pairing_code});const config=m.authorizeDevice('a',link.key,device.token),tickets=createPresenceTickets({secret:'test',now:()=>now,validBinding:m.validBinding}),grants=createPresenceGrants({tickets,validBinding:m.validBinding,now:()=>now}),module={enabled:1,revision:1};const qr=tickets.issue('a',config.device_hash,config.device_revision,1),expiry=grants.grant('session-a','a',qr.token,module);assert.equal(expiry,now+300000);assert.equal(grants.expires('session-a','a',module),expiry);assert.equal(grants.expires('session-b','a',module),0);assert.equal(grants.expires('session-a','b',module),0);assert.equal(grants.expires('session-a','a',{enabled:0,revision:1}),0);assert.equal(grants.expires('session-a','a',{enabled:1,revision:2}),0);now=expiry-1;assert.equal(grants.expires('session-a','a',module),expiry);assert.throws(()=>grants.grant('session-b','a',qr.token,module),{status:403});now++;assert.equal(grants.expires('session-a','a',module),0);const fresh=tickets.issue('a',config.device_hash,config.device_revision,1);grants.grant('session-a','a',fresh.token,module);m.bind('a',{revision:1,device_revision:1},true);assert.equal(grants.expires('session-a','a',module),0)}finally{db.close()}});

test('Utgången QR döljs även när nätverket inte kan hämta nästa kod',async()=>{const b=browser();await new Promise(setImmediate);const expiry=[...b.timers.values()].find(timer=>timer.ms===60000);assert.ok(expiry);b.mode('network');expiry.fn();assert.equal(b.elements.get('presence').hidden,true);assert.equal(b.elements.get('presence').innerHTML,'');await new Promise(setImmediate)});

test('SA kan aktivera publikt läslås; avstängt läslås ger aldrig incheckningsbehörighet',()=>{const db=fixture();try{const m=createScheduleDisplay(db),link=m.configure('a',{revision:0,show_names:true},true);assert.equal(m.status('a').security_enabled,false);assert.equal(m.authorizeRead('a',link.key).device_hash,null);assert.throws(()=>m.authorizeDevice('a',link.key),{code:'DEVICE_REQUIRED'});m.security('a',{enabled:true,revision:1,device_revision:0});assert.throws(()=>m.authorizeRead('a',link.key),{code:'DEVICE_REQUIRED'});assert.throws(()=>m.security('a',{enabled:false,revision:1,device_revision:0}),{status:409});m.security('a',{enabled:false,revision:1,device_revision:1});assert.equal(m.authorizeRead('a',link.key).security_enabled,false);assert.throws(()=>m.authorizeDevice('a',link.key),{code:'DEVICE_REQUIRED'})}finally{db.close()}});


test('Visningsprofil: färger och logotyp uppdateras och rensas vid återkallande',async()=>{
 const b=browser();
 await new Promise(setImmediate);
 const logo=b.elements.get('display-logo');
 b.data.branding={primary:'#012a5e',background:'#f7f9fc',text:'#233143',accent:'#012a5e',on_primary:'#ffffff',logo:'data:image/png;base64,test',revision:3};
 await b.refresh();
 assert.equal(b.colors.get('--primary'),'#012a5e');
 assert.equal(logo.src,b.data.branding.logo);
 assert.equal(logo.hidden,false);
 b.data.branding={...b.data.branding,primary:'#244e43',logo:'',revision:4};
 await b.refresh();
 assert.equal(b.requests.at(-1).url,'/api/display?shelter=a&profile=3');
 assert.equal(b.colors.get('--primary'),'#244e43');
 assert.equal(logo.src,undefined);
 assert.equal(logo.hidden,true);
 b.mode('revoked');
 await b.refresh();
 assert.equal(b.colors.size,0);
});

test('Visningsklient: ritar om passkorten vid ändring eller efter återanslutning',async()=>{
 const b=browser();
 await new Promise(setImmediate);
 const schedule=b.elements.get('schedule');
 let markup=schedule.innerHTML,writes=0;
 Object.defineProperty(schedule,'innerHTML',{
  get:()=>markup,
  set:value=>{markup=value;writes++}
 });
 await b.refresh();
 assert.equal(writes,0);
 b.data.days[0].slots[0].booked=2;
 await b.refresh();
 assert.equal(writes,1);
 assert.match(markup,/2 bokade/);
 b.mode('revoked');
 await b.refresh();
 assert.equal(markup,'');
 const clearedWrites=writes;
 b.mode('ok');
 await b.refresh();
 assert.match(markup,/2 bokade/);
 assert.equal(writes,clearedWrites+1);
});

test('Visningsklient: behåller passkorten när servern utelämnar en oförändrad vecka',async()=>{
 const b=browser();
 await new Promise(setImmediate);
 const schedule=b.elements.get('schedule'),original=schedule.innerHTML;
 b.data.schedule_revision='stable';
 await b.refresh();
 const days=b.data.days;
 delete b.data.days;
 await b.refresh();
 assert.match(b.requests.at(-1).url,/schedule_revision=stable/);
 assert.equal(schedule.innerHTML,original);
 b.data.days=days;
 b.data.schedule_revision='updated';
 b.data.days[0].slots[0].booked=2;
 await b.refresh();
 assert.match(schedule.innerHTML,/2 bokade/);
});

test('Skärmens bemanning inkluderar manuella personer utan att visa namn när namnvisning är av',()=>{const db=fixture();try{db.exec("ALTER TABLE slots ADD COLUMN manual_names TEXT NOT NULL DEFAULT '';UPDATE slots SET manual_names='Kim, Sam' WHERE id=1");const plain=displaySchedule(db,{now:new Date('2030-01-01T12:00Z')});assert.equal(plain.days[0].slots[0].booked,4);assert.equal(plain.days[0].slots[0].manual_count,2);assert.ok(!JSON.stringify(plain).includes('Kim'));const named=displaySchedule(db,{show_names:true,now:new Date('2030-01-01T12:00Z')});assert.equal(named.days[0].slots[0].manual_names,'Kim, Sam');assert.equal(named.days[0].slots[0].booked,4)}finally{db.close()}});

test('Registreringskod: återstående tid visas och utgången kod förnyas automatiskt',async()=>{
 const b=browser();await new Promise(setImmediate);
 for(const id of ['pairing-code','pairing-time','renew-pairing'])b.elements.set(id,{textContent:''});
 let enrolls=0,resolveRenew;
 b.context.fetch=async url=>url.includes('/enroll')?{ok:true,json:async()=>{enrolls++;if(enrolls===2)await new Promise(resolve=>resolveRenew=resolve);return {approved:false,pairing_code:enrolls===1?'AAAAAAAAAA':'BBBBBBBBBB',pairing_remaining_ms:600000,pairing_expires:1,shelter_name:'Testhem'}}}:{ok:false,status:403,json:async()=>({code:'DEVICE_REQUIRED'})};
 await vm.runInContext('registerDevice()',b.context);
 assert.match(b.elements.get('registration').innerHTML,/AAAAAAAAAA/);
 assert.match(b.elements.get('pairing-time').textContent,/10 min 00 sek/);
 b.elements.get('pairing-code').textContent='AAAAAAAAAA';b.clock(700000);
 vm.runInContext('pairingTick()',b.context);await new Promise(setImmediate);
 assert.equal(b.elements.get('pairing-code').textContent,'');assert.equal(enrolls,2);
 resolveRenew();await new Promise(setImmediate);
 assert.match(b.elements.get('registration').innerHTML,/BBBBBBBBBB/);
 assert.match(b.elements.get('pairing-time').textContent,/10 min 00 sek/);
 b.context.fetch=async()=>({ok:true,json:async()=>({approved:true})});await vm.runInContext('registerDevice()',b.context);
 assert.equal(b.elements.get('registration').hidden,true);assert.equal(vm.runInContext('pairingEndsAt',b.context),0);
});

test('Flera visningsdatorer: separat namn och återkallelse, isolerade katthem och beständig registrering',()=>{
 const db=fixture();let now=1900000000000;try{
 let m=createScheduleDisplay(db,{now:()=>now});const link=m.configure('a',{revision:0,show_names:true},true),other=m.configure('b',{revision:0,show_names:false},true);
 const first=m.enroll('a',link.key),second=m.enroll('a',link.key);
 m.bind('a',{revision:1,device_revision:0,pairing_code:first.pairing_code,label:'Entrén'});
 m.bind('a',{revision:1,device_revision:1,pairing_code:second.pairing_code,label:'Entrén'});
 let list=m.status('a').devices;assert.equal(list.length,2);assert.notEqual(list[0].id,list[1].id);assert.ok(!JSON.stringify(list).includes(first.token));
 const firstId=db.prepare('SELECT id FROM display_devices WHERE token_hash=?').get(m.authorizeDevice('a',link.key,first.token).device_hash).id;
 m.renameDevice('a',{revision:1,device_revision:2,device_id:firstId,previous_label:'Entrén',label:'Köket'});
 assert.equal(m.status('a').devices.find(d=>d.id===firstId).label,'Köket');assert.equal(m.status('a').devices.filter(d=>d.label==='Entrén').length,1);
 assert.throws(()=>m.bind('b',{revision:1,device_revision:0,device_id:firstId},true),{status:409});
 m=createScheduleDisplay(db,{now:()=>now});now+=300*86400000;
 assert.ok(m.authorizeDevice('a',link.key,first.token));assert.ok(m.authorizeDevice('a',link.key,second.token));
 now+=100*86400000;assert.ok(m.authorizeDevice('a',link.key,first.token));assert.ok(m.authorizeDevice('a',link.key,second.token));
 m.bind('a',{revision:1,device_revision:2,device_id:firstId},true);
 assert.throws(()=>m.authorizeDevice('a',link.key,first.token),{code:'DEVICE_REQUIRED'});assert.ok(m.authorizeDevice('a',link.key,second.token));
 assert.throws(()=>m.authorizeDevice('b',other.key,second.token),{code:'DEVICE_REQUIRED'});
 m.configure('a',{revision:1,show_names:false},true);assert.equal(m.status('a').devices.length,0);
 }finally{db.close()}
});

test('Visningsgodkännande överlever stängd databas och ny serverinstans',()=>{
 const dir=mkdtempSync(path.join(tmpdir(),'display-restart-')),file=path.join(dir,'registry.sqlite');let db;
 try{db=fixture(file);let m=createScheduleDisplay(db);const link=m.configure('a',{revision:0,show_names:false},true),device=m.enroll('a',link.key);
 m.bind('a',{revision:1,device_revision:0,pairing_code:device.pairing_code,label:'Schemadator'});const id=m.status('a').devices[0].id;db.close();db=new DatabaseSync(file);m=createScheduleDisplay(db);
 assert.equal(m.enroll('a',link.key,device.token).approved,true);assert.ok(m.authorizeDevice('a',link.key,device.token));assert.equal(m.status('a').devices[0].id,id);
 assert.throws(()=>m.authorizeDevice('a',link.key),{code:'DEVICE_REQUIRED'});
 }finally{db?.close();rmSync(dir,{recursive:true,force:true})}
});

test('Bemanningsnamn: samma förkortningsprincip, särskiljning mellan pass och manuella namn',()=>{const db=fixture();try{db.prepare('UPDATE users SET name=? WHERE id=1').run('Anna Andersson');db.prepare('UPDATE users SET name=? WHERE id=2').run('Anna Alm');let queries=0;const countedDb={prepare(sql){queries++;return db.prepare(sql)}};const names=staffingDisplayNames(countedDb,[{id:1,manual_names:'Anna Ahlgren; Karin Hemligsson'},{id:2,manual_names:''}]);assert.deepEqual(names.get(1),['Anna Al.','Anna An.','Anna Ah. (manuellt)','Karin (manuellt)']);assert.deepEqual(names.get(2),['Anna An.']);assert.equal(queries,1);assert.equal(staffingDisplayNames(countedDb,[]).size,0);assert.equal(queries,1);assert.ok(!JSON.stringify([...names]).includes('Hemligsson'));assert.ok(!JSON.stringify([...names]).includes('@'))}finally{db.close()}});
