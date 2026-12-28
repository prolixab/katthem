import {randomBytes} from 'node:crypto';
import {test} from 'node:test';
import {createMembers} from './members.mjs';
import {checklistGroups} from './checklist.mjs';
import {isAdmin,isSuperAdmin,canManageAccount,isGreen} from './roles.mjs';
import {upgradeDefaultShifts} from './schedule-upgrade.mjs';
import {createEmailSettings} from './email-settings.mjs';
import {monthAgo,isInactive,createActivitySettings} from './activity.mjs';
import {createReminders} from './reminders.mjs';
import vm from 'node:vm';
import {parseVolunteersCsv} from './csv-import.mjs';
import {DatabaseSync} from 'node:sqlite';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';

const historyStartPassword=randomBytes(12).toString('hex');
const fixturePassword=randomBytes(12).toString('hex');
const adminChosenPassword=randomBytes(12).toString('hex');
const deniedPassword=randomBytes(12).toString('hex');
const resetOriginalPassword=randomBytes(12).toString('hex');
const resetReplacementPassword=randomBytes(12).toString('hex');
const volunteerReplacementPassword=randomBytes(12).toString('hex');
const importPassword=randomBytes(12).toString('hex');
const importChosenPassword=randomBytes(12).toString('hex');
const localImportPassword=randomBytes(12).toString('hex');
const autoCancelPassword=randomBytes(12).toString('hex');
const historyChosenPassword=randomBytes(12).toString('hex');
const invalidResetPassword=randomBytes(12).toString('hex');
const combinedProfilePassword=randomBytes(12).toString('hex');
const ageFixturePassword=randomBytes(12).toString('hex');
const minorChosenPassword=randomBytes(12).toString('hex');
const smtpFixture=randomBytes(8).toString('hex');
const dir=mkdtempSync(path.join(tmpdir(),'katthem-test-'));
let child,base;
async function start(env={}){child=spawn(process.execPath,['server.mjs'],{cwd:import.meta.dirname,env:{...process.env,NODE_ENV:'test',HOST:'127.0.0.1',APP_URL:'',RESEND_API_KEY:'',EMAIL_FROM:'',...env,DATA_DIR:dir,PORT:'0'},stdio:['ignore','pipe','pipe']});base=await new Promise((resolve,reject)=>{child.stdout.on('data',b=>{const m=b.toString().match(/http:\/\/[^\s:]+:\d+/);if(m)resolve(m[0].replace('0.0.0.0','127.0.0.1'))});child.on('error',reject);child.on('exit',code=>reject(Error('Server exit '+code)))});}
async function stop(){if(!child||child.exitCode!==null)return;await new Promise(r=>{child.once('exit',r);child.kill()})}
async function call(route,method='GET',data,cookie){return fetch(base+'/api/'+route,{method,headers:{...(cookie?{cookie}:{}),...(data?{'Content-Type':'application/json'}:{})},body:data?JSON.stringify(data):undefined})}
test('Lokal bokning: inloggning, behörighet, samtidighet och beständighet',async()=>{
 try{
 await start();assert.equal((await call('state')).status,401);const photo=await fetch(base+'/portal-cat.png');assert.equal(photo.status,200);assert.equal(photo.headers.get('content-type'),'image/png');assert.equal(photo.headers.get('cache-control'),'public, max-age=86400');await photo.arrayBuffer();assert.equal((await fetch(base+'/')).headers.get('cache-control'),'no-store');
 const passwords=[...readFileSync(path.join(dir,'lokala-konton.txt'),'utf8').matchAll(/Lösenord: (.+)/g)].map(m=>m[1]);
 const loginDb=new DatabaseSync(path.join(dir,'katthem.sqlite'));
 assert.equal(loginDb.prepare('SELECT last_login_at FROM users WHERE id=1').get().last_login_at,null);
 assert.equal((await call('login','POST',{email:'admin@katthem.local',password:'fel'})).status,401);
 assert.equal(loginDb.prepare('SELECT last_login_at FROM users WHERE id=1').get().last_login_at,null);
 const a=await call('login','POST',{email:'admin@katthem.local',password:passwords[0]});assert.equal(a.status,200);const ac=a.headers.get('set-cookie').split(';')[0];
 const loginTime=(await a.clone().json()).user.last_login_at;assert.ok(Number.isInteger(loginTime)&&Math.abs(Date.now()-loginTime)<10000);
 const loggedState=await(await call('state','GET',null,ac)).json();assert.equal(loggedState.user.last_login_at,loginTime);assert.equal(loggedState.users.find(u=>u.id===1).last_login_at,loginTime);
 await call('login','POST',{email:'admin@katthem.local',password:'fel'});assert.equal(loginDb.prepare('SELECT last_login_at FROM users WHERE id=1').get().last_login_at,loginTime);
 const secondLogin=await call('login','POST',{email:'admin@katthem.local',password:passwords[0]});assert.ok((await secondLogin.json()).user.last_login_at>loginTime);loginDb.close();
 const v=await call('login','POST',{email:'alex@katthem.local',password:passwords[1]});const vc=v.headers.get('set-cookie').split(';')[0];
 // A short write lock from the gateway/another connection must not turn a request into HTTP 500.
 const lockedDb=new DatabaseSync(path.join(dir,'katthem.sqlite')),lockErrors=[],captureLockError=chunk=>lockErrors.push(chunk.toString());child.stderr.on('data',captureLockError);
 let waitingState;try{lockedDb.exec('BEGIN IMMEDIATE');waitingState=call('state','GET',undefined,ac);await new Promise(resolve=>setTimeout(resolve,100));lockedDb.exec('ROLLBACK');const response=await waitingState;assert.equal(response.status,200,lockErrors.join(''));}finally{if(lockedDb.isTransaction)lockedDb.exec('ROLLBACK');lockedDb.close();child.stderr.off('data',captureLockError)}
 assert.equal((await call('users','POST',{name:'Test',email:'test@example.se',password:historyStartPassword},vc)).status,403);
 assert.equal((await call('export','GET',null,vc)).status,403);
 const day=new Date();day.setDate(day.getDate()+10);const date=day.toISOString().slice(0,10);
 let r=await call('slots','POST',{date,start:'12:00',end:'13:00',title:'Testpass',capacity:1},ac);assert.equal(r.status,200);const slot=(await r.json()).slots.find(s=>s.title==='Testpass');
 r=await call('users','POST',{name:'Testvolontär',email:'test@example.se',password:historyStartPassword},ac);assert.equal(r.status,200);const uid=(await r.json()).users.find(u=>u.email==='test@example.se').id;
 { // Event staffing survives edits; the hard cap also holds for simultaneous admin bookings.
 const eventPayload={kind:'event',date,start:'21:00',end:'22:00',title:'Gummifabriken test',note:'Samling vid entrén',event_required:1,capacity:1};
 assert.equal((await call('slots','POST',{...eventPayload,event_required:8,capacity:7},ac)).status,400);
 const createdEvent=await call('slots','POST',eventPayload,ac);assert.equal(createdEvent.status,200);const eventSlot=(await createdEvent.json()).slots.find(s=>s.title===eventPayload.title);assert.equal(eventSlot.minimum_staff,1);assert.equal(eventSlot.capacity,1);assert.equal(eventSlot.note,eventPayload.note);
 const eventBookings=await Promise.all([1,uid].map(userId=>call('bookings','POST',{slotId:eventSlot.id,userId,confirmOverlap:true,confirmOverLimit:true},ac)));assert.deepEqual(eventBookings.map(r=>r.status).sort(),[200,409]);assert.equal((await eventBookings.find(r=>r.status===409).json()).code,'EVENT_FULL');
 assert.equal((await call('slots/'+eventSlot.id,'PATCH',{...eventPayload,event_required:8,capacity:''},ac)).status,200);
 const editedEvent=(await(await call('state','GET',null,ac)).json()).slots.find(s=>s.id===eventSlot.id);assert.equal(editedEvent.minimum_staff,8);assert.equal(editedEvent.capacity,0);assert.equal(editedEvent.booked,1);
 await call('slots/'+eventSlot.id,'DELETE',null,ac);
 }
 assert.equal((await call('users','POST',{name:'Ny admin',email:'newadmin@example.se',password:fixturePassword,role:'admin'},ac)).status,200);
 const newAdmin=await call('login','POST',{email:'newadmin@example.se',password:fixturePassword});assert.equal(newAdmin.status,200);const newAdminCookie=newAdmin.headers.get('set-cookie').split(';')[0];assert.equal((await newAdmin.json()).user.role,'admin');assert.equal((await call('password','POST',{current:fixturePassword,password:adminChosenPassword},newAdminCookie)).status,200);
 // Checklist review is read-only, private to admins, and follows saved volunteer progress.
 const reviewState=await(await call('state','GET',null,ac)).json(),reviewUser=reviewState.users.find(u=>u.email==='alex@katthem.local'),reviewRoute='engagements/'+reviewUser.id+'/checklist';
 assert.equal((await call(reviewRoute)).status,401);assert.equal((await call(reviewRoute,'GET',null,vc)).status,403);
 let review=await(await call(reviewRoute,'GET',null,newAdminCookie)).json();const reviewItems=review.groups.flatMap(g=>g.items);assert.ok(reviewItems.length>0);assert.equal(review.user_id,reviewUser.id);assert.equal(reviewUser.checklist_progress.total,reviewItems.length);assert.equal(reviewUser.checklist_progress.completed,review.checked_items.length);
 const reviewItem=reviewItems[0].id,wasChecked=review.checked_items.includes(reviewItem);assert.equal((await call('checklist','PATCH',{item_id:reviewItem,checked:!wasChecked},vc)).status,200);
 review=await(await call(reviewRoute,'GET',null,ac)).json();assert.equal(review.checked_items.includes(reviewItem),!wasChecked);assert.equal((await(await call('state','GET',null,ac)).json()).users.find(u=>u.id===reviewUser.id).checklist_progress.completed,review.checked_items.length);
 assert.equal((await call(reviewRoute,'PATCH',{checked_items:[]},ac)).status,400);assert.equal((await call('engagements/999999/checklist','GET',null,ac)).status,404);assert.equal((await(await call(reviewRoute,'GET',null,ac)).json()).checked_items.includes(reviewItem),!wasChecked);
 await call('checklist','PATCH',{item_id:reviewItem,checked:wasChecked},vc);
 // Admins and SA may fill their own checklist without changing another person's progress or role-based green status.
 for(const cookie of [ac,newAdminCookie]){const selfBefore=await(await call('state','GET',null,cookie)).json(),ownItem=selfBefore.checklist.groups[0].items[0].id,previous=selfBefore.checklist.checked_items.includes(ownItem);assert.equal((await call('checklist','PATCH',{item_id:ownItem,checked:!previous},cookie)).status,200);const selfAfter=await(await call('state','GET',null,cookie)).json();assert.equal(selfAfter.checklist.checked_items.includes(ownItem),!previous);assert.equal(selfAfter.user.green,true);assert.equal((await call('checklist','PATCH',{item_id:ownItem,checked:true,user_id:reviewUser.id},cookie)).status,400);assert.equal((await(await call(reviewRoute,'GET',null,ac)).json()).checked_items.includes(reviewItem),wasChecked);await call('checklist','PATCH',{item_id:ownItem,checked:previous},cookie);}
 const activityConfig=(await(await call('state','GET',null,ac)).json()).activity_settings;assert.equal(activityConfig.inactive_days,30);
 assert.equal((await call('activity-settings','PUT',{inactive_days:60,revision:activityConfig.revision},vc)).status,403);
 const activitySaved=await call('activity-settings','PUT',{inactive_days:60,revision:activityConfig.revision},newAdminCookie);assert.equal(activitySaved.status,200);assert.equal((await activitySaved.json()).activity_settings.inactive_days,60);
 assert.equal((await call('activity-settings','PUT',{inactive_days:60,revision:activityConfig.revision},ac)).status,409);
 assert.equal((await call('activity-settings','PUT',{inactive_days:30,revision:activityConfig.revision+1},ac)).status,200);
 // SA can update and pause board/admin accounts without removing role or board assignment.
 let boardState=await(await call('state','GET',null,ac)).json();const boardAdmin=boardState.users.find(u=>u.email==='newadmin@example.se'),boardProfile=boardState.members.find(m=>m.user_id===boardAdmin.id),originalBoardRole=boardProfile.board_role;
 assert.equal((await call('members/'+boardProfile.id,'PUT',{...boardProfile,board_role:'member'},ac)).status,200);
 let boardContacts=await(await call('state','GET',null,vc)).json();assert.ok(boardContacts.leadership.some(p=>p.id===boardProfile.id));assert.ok(boardContacts.contacts.some(p=>p.id===boardProfile.id));
 const pauseReview=new Date();pauseReview.setDate(pauseReview.getDate()+30);const pauseDate=pauseReview.toISOString().slice(0,10),boardRoute='engagements/'+boardAdmin.id;
 assert.equal((await call(boardRoute,'PATCH',{status:'paused',review_date:pauseDate,revision:boardAdmin.engagement.revision},vc)).status,403);assert.equal((await call(boardRoute,'PATCH',{status:'paused',review_date:pauseDate,revision:boardAdmin.engagement.revision},newAdminCookie)).status,403);
 const pauseResponse=await call(boardRoute,'PATCH',{status:'paused',review_date:pauseDate,revision:boardAdmin.engagement.revision},ac);assert.equal(pauseResponse.status,200);boardState=await pauseResponse.json();let pausedBoard=boardState.users.find(u=>u.id===boardAdmin.id),pausedProfile=boardState.members.find(m=>m.id===boardProfile.id);assert.equal(pausedBoard.engagement.status,'paused');assert.equal(pausedBoard.engagement.can_self_book,false);assert.equal(pausedBoard.role,'admin');assert.equal(pausedBoard.active,1);assert.equal(pausedProfile.board_role,'member');assert.equal((await call('state','GET',null,newAdminCookie)).status,200);
 boardContacts=await(await call('state','GET',null,vc)).json();assert.ok(!boardContacts.leadership.some(p=>p.id===boardProfile.id));assert.ok(!boardContacts.contacts.some(p=>p.id===boardProfile.id));assert.ok(boardState.members.some(p=>p.id===boardProfile.id));
 const updatePaused=await call('volunteers/'+pausedProfile.id,'PUT',{...pausedProfile,phone:'0700000000',account:{role:'admin',active:true,green:false,password:''}},ac);assert.equal(updatePaused.status,200);boardState=await updatePaused.json();assert.equal(boardState.members.find(m=>m.id===boardProfile.id).phone,'0700000000');assert.equal(boardState.users.find(u=>u.id===boardAdmin.id).engagement.status,'paused');
 const resumed=await call(boardRoute,'PATCH',{status:'active',revision:pausedBoard.engagement.revision},ac);assert.equal(resumed.status,200);boardState=await resumed.json();boardContacts=await(await call('state','GET',null,vc)).json();assert.ok(boardContacts.leadership.some(p=>p.id===boardProfile.id));assert.ok(boardContacts.contacts.some(p=>p.id===boardProfile.id));const restoredProfile=boardState.members.find(m=>m.id===boardProfile.id);assert.equal((await call('members/'+restoredProfile.id,'PUT',{...restoredProfile,phone:boardProfile.phone,board_role:originalBoardRole},ac)).status,200);
 // Shift routines are editable by admin and SA; volunteer writes and stale updates fail.
 const shiftState=await (await call('state','GET',null,ac)).json(),shiftRoutines=shiftState.shift_routines;
 assert.equal(shiftRoutines.weekly.length,7);const changedShift={revision:shiftRoutines.revision,daily:'Daglig rutin för test',weekly:shiftRoutines.weekly.map((text,i)=>i===1?'Ny måndagsrutin':text)};
 assert.equal((await call('shift-routines','PUT',changedShift,vc)).status,403);
 const shiftSave=await call('shift-routines','PUT',changedShift,newAdminCookie);assert.equal(shiftSave.status,200);const savedShift=(await shiftSave.json()).shift_routines;assert.equal(savedShift.daily,changedShift.daily);assert.equal(savedShift.weekly[1],'Ny måndagsrutin');
 assert.equal((await call('shift-routines','PUT',changedShift,ac)).status,409);
 assert.equal((await call('shift-routines','PUT',{revision:savedShift.revision,daily:savedShift.daily,weekly:['Ofullständig']},ac)).status,400);
 assert.equal((await call('shift-routines','PUT',{daily:shiftRoutines.daily,weekly:shiftRoutines.weekly,revision:savedShift.revision},ac)).status,200);
 // A temporary period preserves the permanent base and rejects invalid dates and stale writes.
 const baseRoutines=(await (await call('state','GET',null,ac)).json()).shift_routines;
 const temporaryPayload={revision:baseRoutines.revision,mode:'temporary',start:'2030-01-02',end:'2030-01-04',daily:'Tillfällig uppgift',weekly:baseRoutines.weekly};
 for(const [start,end] of [['2030-01-04','2030-01-02'],['2030-02-30','2030-03-01'],['2030-99-01','2030-99-02']])assert.equal((await call('shift-routines','PUT',{...temporaryPayload,start,end},ac)).status,400);
 const temporarySave=await call('shift-routines','PUT',temporaryPayload,newAdminCookie);assert.equal(temporarySave.status,200);const temporaryState=(await temporarySave.json()).shift_routines;assert.equal(temporaryState.daily,baseRoutines.daily);assert.equal(temporaryState.temporary.daily,'Tillfällig uppgift');
 const permanentSave=await call('shift-routines','PUT',{revision:temporaryState.revision,daily:baseRoutines.daily,weekly:baseRoutines.weekly,mode:'permanent'},ac);assert.equal(permanentSave.status,200);const permanentState=(await permanentSave.json()).shift_routines;assert.equal(permanentState.temporary.start,'2030-01-02');
 assert.equal((await call('shift-routines','PUT',{revision:permanentState.revision,mode:'remove'},vc)).status,403);
 const removed=await call('shift-routines','PUT',{revision:permanentState.revision,mode:'remove'},ac);assert.equal(removed.status,200);assert.equal((await removed.json()).shift_routines.temporary,null);
 const typeBase=(await(await call('state','GET',null,ac)).json()).shift_routines,types={morning:'Morgon: mat och vatten.',afternoon:'Eftermiddag: städning.',evening:'Kväll: kontroll och låsning.'};
 const typedSave=await call('shift-routines','PUT',{revision:typeBase.revision,daily:typeBase.daily,weekly:typeBase.weekly,types},ac);assert.equal(typedSave.status,200);const typed=(await typedSave.json()).shift_routines;assert.deepEqual(typed.types,types);assert.equal(typed.temporary,null);
 assert.equal((await call('shift-routines','PUT',{revision:typed.revision,daily:typed.daily,weekly:typed.weekly,types:{morning:'Endast en text'}},ac)).status,400);
 const typedTemporary=await call('shift-routines','PUT',{revision:typed.revision,daily:'Tillfälligt',weekly:typed.weekly,mode:'temporary',start:'2030-01-02',end:'2030-01-04',types:{...types,evening:'Tillfällig kväll'}},ac);assert.equal(typedTemporary.status,200);const typedTemp=(await typedTemporary.json()).shift_routines;assert.equal(typedTemp.temporary.types.evening,'Tillfällig kväll');assert.equal(typedTemp.types.evening,types.evening);
 const typeReset=await call('shift-routines','PUT',{revision:typedTemp.revision,mode:'remove'},ac);const typeResetData=(await typeReset.json()).shift_routines;assert.equal((await call('shift-routines','PUT',{revision:typeResetData.revision,daily:typeBase.daily,weekly:typeBase.weekly,types:null},ac)).status,200);

 // Checklist template access and stale-edit protection apply equally to admin and SA.
 assert.equal((await call('checklist/template','GET',null,vc)).status,403);
 const templateResponse=await call('checklist/template','GET',null,newAdminCookie);assert.equal(templateResponse.status,200);const template=await templateResponse.json();
 assert.equal((await call('checklist/template','PUT',template,vc)).status,403);
 assert.equal((await call('checklist/template','PUT',template,newAdminCookie)).status,200);
 assert.equal((await call('checklist/template','PUT',template,ac)).status,409);
 const updatedTemplate=await (await call('checklist/template','GET',null,ac)).json();assert.equal(updatedTemplate.revision,template.revision+1);
 assert.equal((await call('users/'+uid,'PATCH',{role:'admin'},vc)).status,403);
 let roleChange=await call('users/'+uid,'PATCH',{role:'admin'},ac);assert.equal((await roleChange.json()).users.find(u=>u.id===uid).role,'admin');
 assert.equal((await call('users/'+uid,'PATCH',{role:'volunteer'},newAdminCookie)).status,403);
 roleChange=await call('users/'+uid,'PATCH',{role:'volunteer'},ac);assert.equal((await roleChange.json()).users.find(u=>u.id===uid).role,'volunteer');
 assert.equal((await call('users','POST',{name:'Otillåten admin',email:'forbidden-admin@example.se',password:fixturePassword,role:'admin'},newAdminCookie)).status,403);
 assert.equal((await call('users','POST',{name:'Otillåten superadmin',email:'forbidden-super@example.se',password:fixturePassword,role:'superadmin'},newAdminCookie)).status,403);
 assert.equal((await call('users/'+uid,'PATCH',{role:'superadmin'},newAdminCookie)).status,403);
 assert.equal((await call('users/'+uid,'PATCH',{green:true},newAdminCookie)).status,200);assert.equal((await call('users/'+uid,'PATCH',{green:false},newAdminCookie)).status,200);
 const superState=await(await call('state','GET',null,ac)).json();assert.equal(superState.user.role,'superadmin');
 assert.equal((await call('users/'+superState.user.id,'PATCH',{active:0},newAdminCookie)).status,403);
 assert.equal((await call('users/'+superState.user.id+'/password','POST',{password:deniedPassword},newAdminCookie)).status,403);
 assert.equal((await call('email-settings','GET',null,newAdminCookie)).status,403);
 assert.equal((await call('email-settings','PUT',{},newAdminCookie)).status,403);
 assert.equal((await call('email-settings/test','POST',{to:'test@example.se'},newAdminCookie)).status,403);assert.equal((await call('email-settings/csv-send','POST',{},newAdminCookie)).status,403);assert.equal((await call('email-settings/csv-send','POST',{},vc)).status,403);
 assert.equal((await call('export','GET',null,newAdminCookie)).status,200);
 assert.equal((await call('users','POST',{name:'Adminens volontär',email:'admin-volunteer@example.se',password:fixturePassword},newAdminCookie)).status,200);
 const adminState=await(await call('state','GET',null,ac)).json();assert.equal((await call('users/'+adminState.user.id,'PATCH',{role:'volunteer'},ac)).status,400);
 assert.equal((await call('reminders/send','POST',{},vc)).status,403);assert.equal((await call('reminders/send','POST',{},ac)).status,503);
 assert.equal((await call('email-settings','GET',null,vc)).status,403);
 assert.equal((await call('email-settings','PUT',{gmail_address:'test@gmail.com',app_password:smtpFixture,app_url:'https://katthem.example.se',enabled:false},vc)).status,403);
 assert.equal((await call('email-settings/test','POST',{to:'test@example.se'},vc)).status,403);
 const mailConfig=await call('email-settings','PUT',{gmail_address:'test@gmail.com',app_password:smtpFixture.match(/.{4}/g).join(' '),app_url:'https://katthem.example.se',enabled:false},ac);assert.equal(mailConfig.status,200);const safeConfig=await mailConfig.json();assert.equal(safeConfig.password_saved,true);assert.ok(!JSON.stringify(safeConfig).includes(smtpFixture));assert.ok(!('app_password' in safeConfig));assert.ok(!('secret' in safeConfig));
 const savedConfig=await(await call('email-settings','GET',null,ac)).json();assert.equal(savedConfig.gmail_address,'test@gmail.com');assert.equal(savedConfig.enabled,false);assert.equal(savedConfig.csv_enabled,false);assert.equal(savedConfig.csv_export_status.next_at,null);assert.equal((await call('email-settings/csv-send','POST',{},ac)).status,503);
 assert.equal((await call('email-settings/test','POST',{to:'invalid'},ac)).status,400);
 assert.equal((await call('email-settings','PUT',{gmail_address:'changed@gmail.com',app_password:'',app_url:'https://katthem.example.se',enabled:false},ac)).status,400);
 const resetCreate=await call('users','POST',{name:'Lösenordstest',email:'reset@example.se',password:resetOriginalPassword},ac);assert.equal(resetCreate.status,200);const resetId=(await resetCreate.json()).users.find(u=>u.email==='reset@example.se').id;
 const loginReset=async password=>call('login','POST',{email:'reset@example.se',password});
 const resetLogin1=await loginReset(resetOriginalPassword),resetLogin2=await loginReset(resetOriginalPassword);const resetCookie1=resetLogin1.headers.get('set-cookie').split(';')[0],resetCookie2=resetLogin2.headers.get('set-cookie').split(';')[0];
 assert.equal((await call('users/'+resetId+'/password','POST',{password:resetReplacementPassword})).status,401);
 assert.equal((await call('users/'+resetId+'/password','POST',{password:resetReplacementPassword},vc)).status,403);
 assert.equal((await call('users/'+resetId+'/password','POST',{password:'short'},ac)).status,400);
 assert.equal((await call('state','GET',null,resetCookie1)).status,200);
 assert.equal((await call('users/999999/password','POST',{password:resetReplacementPassword},ac)).status,404);
 assert.equal((await call('users/'+adminState.user.id+'/password','POST',{password:resetReplacementPassword},ac)).status,400);
 const resetDone=await call('users/'+resetId+'/password','POST',{password:resetReplacementPassword},ac);assert.equal(resetDone.status,200);const resetState=await resetDone.json();assert.equal(resetState.users.find(u=>u.id===resetId).active,1);assert.ok(!JSON.stringify(resetState).includes(resetReplacementPassword));
 assert.equal((await call('state','GET',null,resetCookie1)).status,401);assert.equal((await call('state','GET',null,resetCookie2)).status,401);
 assert.equal((await loginReset(resetOriginalPassword)).status,401);assert.equal((await loginReset(resetReplacementPassword)).status,200);
 assert.equal((await call('state','GET',null,ac)).status,200);
 const ordinaryVolunteer=(await(await call('state','GET',null,ac)).json()).users.find(u=>u.email==='admin-volunteer@example.se');
 assert.equal((await call('users/'+ordinaryVolunteer.id+'/password','POST',{password:volunteerReplacementPassword},newAdminCookie)).status,200);
 assert.equal((await call('users/'+ordinaryVolunteer.id,'PATCH',{active:0},newAdminCookie)).status,200);
 // News can be published by either admin role, but hidden separately by each reader.
 const bulletin={title:'Nyheter <test>',body:'Ny uppdatering & information',expires_at:Date.now()+3*86400000,published:true};assert.equal((await call('news','POST',bulletin,vc)).status,403);assert.equal((await call('news','POST',bulletin)).status,401);
 const publishedBulletin=await call('news','POST',bulletin,newAdminCookie);assert.equal(publishedBulletin.status,200);let bulletinItem=(await publishedBulletin.json()).news[0];assert.ok(bulletinItem);
 let readerNews=await(await call('state','GET',null,vc)).json();assert.equal(readerNews.news.length,1);assert.equal(readerNews.bulletin_board.length,1);assert.ok(!('news_admin' in readerNews));
 assert.equal((await call('news/'+bulletinItem.id+'/dismiss','POST',{revision:bulletinItem.revision,user_id:1},vc)).status,200);assert.equal((await(await call('state','GET',null,vc)).json()).news.length,0);assert.equal((await(await call('state','GET',null,vc)).json()).bulletin_board.length,1);assert.equal((await(await call('state','GET',null,ac)).json()).news.length,1);assert.equal((await call('news','POST',{...bulletin,expires_at:null},ac)).status,400);
 assert.equal((await call('news/'+bulletinItem.id,'PUT',{...bulletin,revision:bulletinItem.revision},vc)).status,403);
 const editedBulletin=await call('news/'+bulletinItem.id,'PUT',{...bulletin,title:'Uppdaterad',revision:bulletinItem.revision},ac);assert.equal(editedBulletin.status,200);bulletinItem=(await editedBulletin.json()).news_admin[0];assert.equal((await(await call('state','GET',null,vc)).json()).news.length,1);
 assert.equal((await call('news/'+bulletinItem.id+'/dismiss','POST',{revision:0},vc)).status,409);
 assert.equal((await call('news/'+bulletinItem.id,'PUT',{...bulletin,published:false,revision:bulletinItem.revision},ac)).status,200);assert.equal((await(await call('state','GET',null,vc)).json()).news.length,0);
 const initialDoor=(await(await call('state','GET',null,ac)).json()).door_code;assert.equal(initialDoor.code,'');
 assert.equal((await call('door-code','PUT',{code:'0012#',revision:0},vc)).status,403);assert.equal((await call('door-code','PUT',{code:'0012#',revision:0})).status,401);
 const door=await call('door-code','PUT',{code:'0012#',revision:initialDoor.revision},newAdminCookie);assert.equal(door.status,200);assert.equal((await door.json()).door_code.code,'0012#');assert.equal((await(await call('state','GET',null,vc)).json()).door_code.code,'0012#');assert.equal((await call('door-code','PUT',{code:'stale',revision:0},ac)).status,409);
 const memberPayload={name:'Publiceringstest',email:'member@example.se',phone:'0701234567',address:'Testgatan',member_number:'M001',member_since:'2026-01-01',status:'active',board_role:'secretary',board_title:'',responsibilities:'Inköp',note:'Test'};
 const memberResponse=await call('members','POST',memberPayload,newAdminCookie);assert.equal(memberResponse.status,200);const member=(await memberResponse.json()).members.find(m=>m.email===memberPayload.email);assert.equal(member.board_role,'secretary');
 assert.equal((await call('members','POST',memberPayload,vc)).status,403);const restricted=await(await call('state','GET',null,vc)).json();assert.equal(restricted.members_enabled,true);assert.ok(!('members' in restricted));
 const combined=await(await call('state','GET',null,ac)).json();for(const account of combined.users)assert.equal(combined.members.filter(m=>m.user_id===account.id).length,1);
 const publicDirectory=(await(await call('state','GET',null,vc)).json()).leadership;assert.ok(publicDirectory.some(p=>p.board_role==='secretary'));assert.ok(publicDirectory.some(p=>p.role==='superadmin'));assert.ok(publicDirectory.every(p=>Object.keys(p).every(k=>['id','name','board_role','board_title','contact_focus','role','animal_care_trained','phone','messenger_url'].includes(k))));const firstNonBoard=publicDirectory.findIndex(p=>p.board_role==='none');if(firstNonBoard>=0)assert.ok(publicDirectory.slice(firstNonBoard).every(p=>p.board_role==='none'));
 const linkedAdmin=combined.members.find(m=>m.user_id===combined.user.id);
 assert.equal((await call('members/'+linkedAdmin.id,'PUT',{...linkedAdmin,email:'forbidden@example.se',revision:linkedAdmin.revision},newAdminCookie)).status,403);
 const birthdayChange=await call('members/'+linkedAdmin.id,'PUT',{...linkedAdmin,birth_date:'1990-12-31',revision:linkedAdmin.revision},newAdminCookie);assert.equal(birthdayChange.status,200);assert.equal((await birthdayChange.json()).members.find(m=>m.id===linkedAdmin.id).birth_date,'1990-12-31');
 const privateState=await(await call('state','GET',null,vc)).json();assert.ok(!('members' in privateState));assert.ok(!('birth_date' in privateState.user));
 const trainingProfile=(await(await call('state','GET',null,ac)).json()).members.find(m=>m.user_id===combined.user.id);
 const trainingUpdate=await call('members/'+trainingProfile.id,'PUT',{...trainingProfile,shelter:'Huskvarna',animal_care_trained:true,phone:'0701234567',messenger_url:'https://m.me/katthem.test',responsibilities:'Djurvård och stöd till nya volontärer'},ac);assert.equal(trainingUpdate.status,200);
 const contactView=await(await call('state','GET',null,vc)).json(),trainedContact=contactView.contacts.find(p=>p.id===trainingProfile.id);assert.equal(trainedContact.phone,'0701234567');assert.equal(trainedContact.messenger_url,'https://m.me/katthem.test');assert.equal(trainedContact.shelter,'Huskvarna');assert.equal(trainedContact.animal_care_trained,true);assert.ok(contactView.contacts.some(p=>p.board_role==='secretary'));assert.ok(contactView.contacts.every(p=>Object.keys(p).every(k=>['id','name','phone','board_role','board_title','contact_focus','responsibilities','shelter','animal_care_trained','messenger_url'].includes(k))));assert.ok(!('members' in contactView));
 const untrainedId=combined.members.find(m=>m.email==='alex@katthem.local').id;assert.ok(!contactView.contacts.some(p=>p.id===untrainedId));
 const noEmailResponse=await call('members','POST',{...memberPayload,name:'Utan e-post',email:'',member_number:'NOEMAIL',birth_date:'1995-05-20'},ac);assert.equal(noEmailResponse.status,200);const noEmail=(await noEmailResponse.json()).members.find(m=>m.name==='Utan e-post');
 const newLinkedResponse=await call('users','POST',{name:noEmail.name,email:'linked-new@example.se',password:fixturePassword,role:'volunteer',member_id:noEmail.id,member_revision:noEmail.revision},newAdminCookie);assert.equal(newLinkedResponse.status,200);const newLinkedState=await newLinkedResponse.json();assert.equal(newLinkedState.members.filter(m=>m.email==='linked-new@example.se').length,1);const linkedNew=newLinkedState.members.find(m=>m.id===noEmail.id);assert.ok(linkedNew.user_id);assert.equal(linkedNew.birth_date,'1995-05-20');assert.ok(!('member_number' in linkedNew));
 const trainedVolunteerResponse=await call('members/'+linkedNew.id,'PUT',{...linkedNew,animal_care_trained:true},ac);assert.equal(trainedVolunteerResponse.status,200);const trainedDirectory=(await(await call('state','GET',null,vc)).json()).leadership;const trainedVolunteer=trainedDirectory.find(p=>p.id===linkedNew.id);assert.ok(trainedVolunteer);assert.equal(trainedVolunteer.role,'volunteer');assert.equal(trainedVolunteer.animal_care_trained,true);assert.equal(trainedDirectory.filter(p=>p.id===linkedNew.id).length,1);assert.equal(trainedVolunteer.phone,linkedNew.phone);assert.ok(!('birth_date' in trainedVolunteer));
 assert.equal((await call('users','POST',{name:'Dubblett',email:'linked-other@example.se',password:fixturePassword,member_id:noEmail.id,member_revision:noEmail.revision},ac)).status,409);
 const changedMember=await call('members/'+member.id,'PUT',{...memberPayload,status:'paused',revision:member.revision},ac);assert.equal(changedMember.status,200);assert.equal((await changedMember.json()).members.find(m=>m.id===member.id).status,'paused');assert.equal((await call('members/'+member.id,'PUT',{...memberPayload,revision:0},newAdminCookie)).status,409);
 const volunteerId=(await(await call('state','GET',null,vc)).json()).user.id;
 assert.equal((await call('users/'+volunteerId,'PATCH',{green:true},vc)).status,403);
 let marking=await call('users/'+volunteerId,'PATCH',{green:true},ac);assert.equal(marking.status,200);
 let marked=(await marking.json()).users.find(u=>u.id===volunteerId);assert.equal(marked.green,false);assert.equal(marked.active,1);
 for(const item of checklistGroups.flatMap(g=>g.items))assert.equal((await call('checklist','PATCH',{item_id:item.id,checked:true},vc)).status,200);
 assert.equal((await(await call('state','GET',null,vc)).json()).user.green,true);
 assert.equal((await call('checklist','PATCH',{item_id:'tour',checked:false},vc)).status,200);
 assert.equal((await(await call('state','GET',null,vc)).json()).user.green,false);
 assert.equal((await call('checklist','PATCH',{item_id:'tour',checked:true},vc)).status,200);assert.equal(marked.completed_shifts,0);
 let ownStats=(await(await call('state','GET',null,vc)).json());assert.equal(ownStats.user.green,true);assert.equal(ownStats.user.completed_shifts,0);assert.deepEqual(ownStats.users,[]);
 marking=await call('users/'+volunteerId,'PATCH',{green:false},ac);marked=(await marking.json()).users.find(u=>u.id===volunteerId);assert.equal(marked.green,false);assert.equal(marked.active,1);
 assert.equal((await call('users/'+volunteerId,'PATCH',{green:'true'},ac)).status,400);
 const importCsv='namn;e-post;lösenord;grön\n"Åsa; Kattvän";asa@example.se;'+fixturePassword+';nej\nÖrjan;orjan@example.se;'+importPassword+';ja';
 assert.equal((await call('users/import','POST',{csv:importCsv,green:true},vc)).status,403);
 const preview=await call('users/import-preview','POST',{csv:importCsv,green:true},ac);assert.equal(preview.status,200);
 const previewData=await preview.json();assert.deepEqual(previewData.users.map(u=>u.green),[true,true]);assert.ok(![fixturePassword,importPassword].some(value=>JSON.stringify(previewData).includes(value)));
 assert.equal((await(await call('state','GET',null,ac)).json()).users.some(u=>u.email==='asa@example.se'),false);
 const imported=await call('users/import','POST',{csv:importCsv,green:false},ac);assert.equal(imported.status,200);
 const importedUsers=(await imported.json()).users;assert.equal(importedUsers.find(u=>u.email==='asa@example.se').green,false);assert.equal(importedUsers.find(u=>u.email==='orjan@example.se').green,false);
 assert.equal(importedUsers.find(u=>u.email==='asa@example.se').name,'Åsa; Kattvän');
 const allGreen=await call('users/import','POST',{csv:'namn,e-post\nGrupp,grupp@example.se',green:true},ac);assert.equal(allGreen.status,200);assert.equal((await allGreen.json()).users.find(u=>u.email==='grupp@example.se').green_manual,true);
 const importedLogin=await call('login','POST',{email:'orjan@example.se',password:importPassword});assert.equal(importedLogin.status,200);assert.equal((await importedLogin.json()).password_change_required,true);const importedCookie=importedLogin.headers.get('set-cookie').split(';')[0];assert.equal((await call('password','POST',{current:importPassword,password:importChosenPassword},importedCookie)).status,200);assert.equal((await(await call('state','GET',null,importedCookie)).json()).user.green,false);
 // Re-import is a no-op; mixed and repeated addresses import only genuinely new accounts.
 const importDb=new DatabaseSync(path.join(dir,'katthem.sqlite'));
 try{
 const originals=importDb.prepare("SELECT * FROM users WHERE email IN ('asa@example.se','orjan@example.se') ORDER BY email").all(),welcomeBefore=importDb.prepare('SELECT COUNT(*) n FROM welcome_emails').get().n;
 const repeated=await call('users/import','POST',{csv:importCsv,green:true},ac);assert.equal(repeated.status,200);const repeatedResult=(await repeated.json()).import_result;assert.equal(repeatedResult.imported,0);assert.equal(repeatedResult.skipped.length,2);assert.deepEqual(importDb.prepare("SELECT * FROM users WHERE email IN ('asa@example.se','orjan@example.se') ORDER BY email").all(),originals);assert.equal(importDb.prepare('SELECT COUNT(*) n FROM welcome_emails').get().n,welcomeBefore);
 const mixedCsv='namn;e-post;grön\nÄndrat namn; ASA@EXAMPLE.SE ;ja\nNy person;new@example.se;nej\nDublett;NEW@example.se;ja';
 assert.equal((await call('users/import-preview','POST',{csv:mixedCsv,green:false},vc)).status,403);
 const mixedPreview=await(await call('users/import-preview','POST',{csv:mixedCsv,green:false},ac)).json();assert.deepEqual(mixedPreview.users.map(u=>u.email),['new@example.se']);assert.deepEqual(mixedPreview.skipped.map(r=>r.reason),['existing','duplicate']);assert.equal(mixedPreview.total,3);assert.ok(!JSON.stringify(mixedPreview).includes('password'));
 const mixedResponse=await call('users/import','POST',{csv:mixedCsv,green:false},ac);assert.equal(mixedResponse.status,200);const mixedResult=(await mixedResponse.json()).import_result;assert.equal(mixedResult.imported,1);assert.equal(mixedResult.skipped.length,2);assert.deepEqual(importDb.prepare("SELECT * FROM users WHERE email IN ('asa@example.se','orjan@example.se') ORDER BY email").all(),originals);assert.equal(importDb.prepare("SELECT name,green_manual FROM users WHERE email='new@example.se'").get().name,'Ny person');assert.equal(importDb.prepare("SELECT green_manual FROM users WHERE email='new@example.se'").get().green_manual,0);
 // A newly conflicting address after preview is skipped at confirmation.
 const changedCsv='namn;e-post\nFörhandsvisad;race-preview@example.se\nFortfarande ny;remaining@example.se';const changedPreview=await(await call('users/import-preview','POST',{csv:changedCsv,green:false},ac)).json();assert.equal(changedPreview.users.length,2);
 assert.equal((await call('users','POST',{name:'Skapad under tiden',email:'race-preview@example.se',password:fixturePassword},ac)).status,200);
 const changedResult=(await(await call('users/import','POST',{csv:changedCsv,green:false},ac)).json()).import_result;assert.equal(changedResult.imported,1);assert.equal(changedResult.skipped[0].email,'race-preview@example.se');assert.equal(importDb.prepare("SELECT name FROM users WHERE email='race-preview@example.se'").get().name,'Skapad under tiden');
 // Concurrent submissions must create only one account and one welcome invitation.
 const simultaneous={csv:'namn;e-post\nSamtidig;csv-race@example.se',green:false};const results=await Promise.all([call('users/import','POST',simultaneous,ac),call('users/import','POST',simultaneous,ac)]);assert.ok(results.every(r=>r.status===200));const outcomes=await Promise.all(results.map(r=>r.json()));assert.deepEqual(outcomes.map(r=>r.import_result.imported).sort(),[0,1]);assert.equal(importDb.prepare("SELECT COUNT(*) n FROM users WHERE email='csv-race@example.se'").get().n,1);assert.equal(importDb.prepare("SELECT COUNT(*) n FROM welcome_emails w JOIN users u ON u.id=w.user_id WHERE u.email='csv-race@example.se'").get().n,1);
 // A validation error still prevents all new rows from being created.
 const invalid='namn;e-post;lösenord\nNy;must-not-import@example.se;'+fixturePassword+'\nFel;fel@example.se;kort';assert.equal((await call('users/import','POST',{csv:invalid,green:false},ac)).status,400);assert.equal(importDb.prepare("SELECT COUNT(*) n FROM users WHERE email='must-not-import@example.se'").get().n,0);
 }finally{importDb.close()}
 const localCsv='namn;e-post;lösenord\nTillfällig;temp-import@katthem.local;'+localImportPassword;const localImport=await call('users/import','POST',{csv:localCsv,green:false},ac);assert.equal(localImport.status,200);const localState=await localImport.json(),localUser=localState.users.find(u=>u.email==='temp-import@katthem.local');assert.equal(localState.import_result.imported,1);assert.equal(localUser.welcome_email,null);assert.equal((await(await call('users/import','POST',{csv:localCsv,green:false},ac)).json()).import_result.imported,0);
 // Confirmed administrative status changes cancel only this person's ongoing/upcoming active bookings.
 const autoCreated=await call('users','POST',{name:'Auto avbokning',email:'autocancel@katthem.local',password:autoCancelPassword},ac);assert.equal(autoCreated.status,200);const autoId=(await autoCreated.json()).users.find(u=>u.email==='autocancel@katthem.local').id;
 const cancelDb=new DatabaseSync(path.join(dir,'katthem.sqlite'));try{
 const nowDate=new Date(),todayLocal=[nowDate.getFullYear(),String(nowDate.getMonth()+1).padStart(2,'0'),String(nowDate.getDate()).padStart(2,'0')].join('-'),futureDate=new Date(nowDate);futureDate.setDate(futureDate.getDate()+2);const futureLocal=[futureDate.getFullYear(),String(futureDate.getMonth()+1).padStart(2,'0'),String(futureDate.getDate()).padStart(2,'0')].join('-');
 const addCancelSlot=(date,start,end,cancelled=0)=>Number(cancelDb.prepare("INSERT INTO slots(date,start,end,title,capacity,note,cancelled) VALUES(?,?,?,'Avbokningstest',0,'',?)").run(date,start,end,cancelled).lastInsertRowid),pastSlot=addCancelSlot('2000-01-01','08:00','12:00'),ongoingSlot=addCancelSlot(todayLocal,'00:00','23:59'),futureSlot=addCancelSlot(futureLocal,'08:00','12:00'),cancelledSlot=addCancelSlot(futureLocal,'13:00','14:00',1);
 const addAutoBooking=slot=>cancelDb.prepare('INSERT INTO bookings(user_id,slot_id) VALUES(?,?)').run(autoId,slot);for(const slotId of [pastSlot,ongoingSlot,futureSlot,cancelledSlot])addAutoBooking(slotId);cancelDb.prepare('INSERT INTO bookings(user_id,slot_id) VALUES(?,?)').run(volunteerId,futureSlot);
 const autoRoute='engagements/'+autoId,autoState=()=>cancelDb.prepare('SELECT status,revision FROM engagements WHERE user_id=?').get(autoId),autoBookings=()=>cancelDb.prepare('SELECT slot_id FROM bookings WHERE user_id=? ORDER BY slot_id').all(autoId).map(b=>b.slot_id),originalAuto=autoBookings();
 const preview=await call(autoRoute+'/pending-bookings','GET',null,ac);assert.equal(preview.status,200);assert.deepEqual((await preview.json()).bookings.map(b=>b.slot_id).sort((a,b)=>a-b),[ongoingSlot,futureSlot].sort((a,b)=>a-b));assert.equal((await call(autoRoute+'/pending-bookings','GET',null,vc)).status,403);
 const autoLogin=await call('login','POST',{email:'autocancel@katthem.local',password:autoCancelPassword}),autoCookie=autoLogin.headers.get('set-cookie').split(';')[0];const ownPause=await call('engagement','PATCH',{status:'paused',review_date:futureLocal,revision:autoState().revision,cancel_bookings:true},autoCookie);assert.equal(ownPause.status,409);assert.deepEqual(autoBookings(),originalAuto);
 for(const fields of [{status:'inactive',revision:autoState().revision},{status:'inactive',revision:autoState().revision,cancel_bookings:'yes'},{status:'inactive',revision:999,cancel_bookings:true},{status:'paused',review_date:'2000-01-01',revision:autoState().revision,cancel_bookings:true}]){const result=await call(autoRoute,'PATCH',fields,ac);assert.ok([400,409].includes(result.status));assert.deepEqual(autoBookings(),originalAuto);assert.equal(autoState().status,'active')}
 const result=await call(autoRoute,'PATCH',{status:'inactive',revision:autoState().revision,cancel_bookings:true},ac);assert.equal(result.status,200);assert.equal((await result.json()).status_change.cancelled_bookings,2);assert.deepEqual(autoBookings(),[pastSlot,cancelledSlot].sort((a,b)=>a-b));assert.equal(autoState().status,'inactive');assert.equal(cancelDb.prepare('SELECT COUNT(*) n FROM bookings WHERE slot_id=? AND user_id=?').get(futureSlot,volunteerId).n,1);
 // The last adult's automatic cancellation must roll back both bookings and status.
 assert.equal((await call(autoRoute,'PATCH',{status:'active',revision:autoState().revision},ac)).status,200);cancelDb.prepare("UPDATE member_profiles SET birth_date='1990-01-01' WHERE user_id=?").run(autoId);cancelDb.prepare("UPDATE member_profiles SET birth_date=? WHERE user_id=?").run(todayLocal,volunteerId);addAutoBooking(futureSlot);
 const protectedResponse=await call(autoRoute,'PATCH',{status:'inactive',revision:autoState().revision,cancel_bookings:true},ac);assert.equal(protectedResponse.status,409);assert.equal((await protectedResponse.json()).code,'LAST_ADULT_REQUIRED');assert.equal(autoState().status,'active');assert.ok(autoBookings().includes(futureSlot));cancelDb.prepare("UPDATE member_profiles SET birth_date='1990-01-01' WHERE user_id=1").run();cancelDb.prepare('INSERT INTO bookings(user_id,slot_id) VALUES(1,?)').run(futureSlot);
 assert.equal((await call(autoRoute,'PATCH',{status:'inactive',revision:autoState().revision,cancel_bookings:true},ac)).status,200);assert.ok(!autoBookings().includes(futureSlot));assert.equal(cancelDb.prepare('SELECT COUNT(*) n FROM bookings WHERE slot_id=? AND user_id=?').get(futureSlot,volunteerId).n,1);cancelDb.prepare("UPDATE member_profiles SET birth_date='' WHERE user_id IN (1,?)").run(volunteerId);
 }finally{cancelDb.close()}
 // Completed shift totals: 9/10 boundary, mandatory checklist, cancelled and future shifts.
 const fixtureDb=new DatabaseSync(path.join(dir,'katthem.sqlite'));
 try{
 const insertSlot=fixtureDb.prepare('INSERT INTO slots(date,start,end,title,capacity,note,cancelled) VALUES(?,?,?,?,0,?,?)');
 const insertBooking=fixtureDb.prepare('INSERT INTO bookings(user_id,slot_id) VALUES(?,?)');
 const addHistory=(date,cancelled=0)=>{const row=insertSlot.run(date,'08:00','12:00','Historiktest','',cancelled);insertBooking.run(uid,row.lastInsertRowid)};
 for(let i=1;i<=9;i++)addHistory('2000-01-'+String(i).padStart(2,'0'));
 addHistory('2000-01-20',1);addHistory('2099-01-20');
 let stats=await(await call('state','GET',null,ac)).json();assert.equal(stats.users.find(u=>u.id===uid).completed_shifts,9);assert.equal(stats.users.find(u=>u.id===uid).green,false);assert.equal(stats.users.find(u=>u.id===uid).inactive_month,true);
 assert.equal(stats.users.find(u=>u.id===stats.user.id).completed_shifts,0);
 addHistory('2000-01-10');
 let waiting=await(await call('state','GET',null,ac)).json();assert.equal(waiting.users.find(u=>u.id===uid).green,false);
 for(const item of checklistGroups.flatMap(g=>g.items))fixtureDb.prepare('INSERT OR IGNORE INTO checklist_progress(user_id,item_id) VALUES(?,?)').run(uid,item.id);
 stats=await(await call('state','GET',null,ac)).json();assert.equal(stats.users.find(u=>u.id===uid).completed_shifts,10);assert.equal(stats.users.find(u=>u.id===uid).green,true);
 const automatic=await call('users/'+uid,'PATCH',{green:false},ac);assert.equal((await automatic.json()).users.find(u=>u.id===uid).green,true);
 const historyLogin=await call('login','POST',{email:'test@example.se',password:historyStartPassword});assert.equal(historyLogin.status,200);assert.equal((await historyLogin.json()).password_change_required,true);const historyCookie=historyLogin.headers.get('set-cookie').split(';')[0];assert.equal((await call('password','POST',{current:historyStartPassword,password:historyChosenPassword},historyCookie)).status,200);const historyUser=(await(await call('state','GET',null,historyCookie)).json()).user;assert.equal(historyUser.completed_shifts,10);assert.equal(historyUser.green,true);
 }finally{fixtureDb.close()}
 const results=await Promise.all([call('bookings','POST',{slotId:slot.id},vc),call('bookings','POST',{slotId:slot.id,userId:uid},ac)]);assert.deepEqual(results.map(x=>x.status).sort(),[200,200]);
 let s=await(await call('state','GET',null,ac)).json();assert.equal(s.slots.find(x=>x.id===slot.id).booked,2);const booking=s.bookings.find(b=>b.slot_id===slot.id);
 assert.equal((await call('bookings','POST',{slotId:slot.id,userId:booking.user_id},ac)).status,409);
 assert.equal((await call('bookings','POST',{slotId:slot.id},ac)).status,200);
 s=await(await call('state','GET',null,ac)).json();assert.equal(s.slots.find(x=>x.id===slot.id).booked,3);
 assert.equal((await call('bookings/'+s.bookings.find(b=>b.slot_id===slot.id&&b.user_id===s.user.id).id,'DELETE',null,ac)).status,200);
 // Five is advisory: fifth succeeds, sixth requires explicit confirmation on the server.
 const crowd=await call('slots','POST',{date:'2099-03-10',start:'12:00',end:'13:00',title:'Femtest'},ac);assert.equal(crowd.status,200);const crowdId=(await crowd.json()).slots.find(s=>s.title==='Femtest').id;
 const seedDb=new DatabaseSync(path.join(dir,'katthem.sqlite'));const crowdUsers=[];
 try{const userPassword=seedDb.prepare('SELECT password FROM users WHERE id=?').get(uid).password;for(let i=0;i<5;i++){const row=seedDb.prepare('INSERT INTO users(name,email,password,created_at) VALUES(?,?,?,?)').run('Bemanning '+i,'crowd'+i+'@example.se',userPassword,Date.now());crowdUsers.push(Number(row.lastInsertRowid))}}finally{seedDb.close()}
 for(const userId of crowdUsers)assert.equal((await call('bookings','POST',{slotId:crowdId,userId},ac)).status,200);
 const warning=await call('bookings','POST',{slotId:crowdId},vc);assert.equal(warning.status,409);assert.equal((await warning.json()).code,'RECOMMENDED_LIMIT');
 assert.equal((await call('bookings','POST',{slotId:crowdId,confirmOverLimit:false},vc)).status,409);
 assert.equal((await call('bookings','POST',{slotId:crowdId,confirmOverLimit:true},vc)).status,200);
 assert.equal((await call('bookings','POST',{slotId:crowdId,userId:uid},ac)).status,409);
 assert.equal((await call('bookings','POST',{slotId:crowdId,userId:uid,confirmOverLimit:true},ac)).status,200);
 const originalSettings=(await(await call('state','GET',null,ac)).json()).booking_settings;
 assert.equal((await call('booking-settings','PUT',{recommended_limit:8,revision:originalSettings.revision},ac)).status,200);
 assert.equal((await call('bookings','POST',{slotId:crowdId},ac)).status,200);
 assert.equal((await call('booking-settings','PUT',{recommended_limit:5,revision:originalSettings.revision+1},ac)).status,200);

 const existingOpenHouse=(await(await call('state','GET',null,ac)).json()).slots.filter(s=>s.kind==='open_house');assert.ok(existingOpenHouse.length>0);for(const event of existingOpenHouse){assert.equal(event.start,'11:00');assert.equal(event.end,'15:00');assert.equal(new Date(event.date+'T12:00').getDay(),0);assert.ok(Number(event.date.slice(-2))<=7)}
 assert.equal((await call('slots','POST',{date:'2099-02-01',start:'11:00',end:'15:00',title:'Öppet hus',kind:'open_house'},ac)).status,400);
 const openId=existingOpenHouse.find(s=>new Date(s.date+'T'+s.start)>new Date()).id;
 // Depending on the current date, the generated open house overlaps an earlier test shift.
 const bookOpenHouse=async(cookie,extra={})=>{let response=await call('bookings','POST',{slotId:openId,...extra},cookie);if(response.status===409){assert.equal((await response.clone().json()).code,'OVERLAPPING_BOOKING');response=await call('bookings','POST',{slotId:openId,...extra,confirmOverlap:true},cookie)}assert.equal(response.status,200,await response.clone().text())};
 await bookOpenHouse(vc);await bookOpenHouse(ac,{userId:uid});
 const extraInfo={extra_info:'Volontärsträff kl. 18 – fika och samtal'};
 assert.equal((await call('slots/'+openId,'PATCH',extraInfo,vc)).status,403);
 const extraResponse=await call('slots/'+openId,'PATCH',extraInfo,newAdminCookie);assert.equal(extraResponse.status,200);
 const extraSlot=(await extraResponse.json()).slots.find(s=>s.id===openId);assert.equal(extraSlot.extra_info,extraInfo.extra_info);assert.equal(extraSlot.start,'11:00');
 assert.equal((await call('slots/'+openId,'PATCH',{extra_info:'a'.repeat(1001)},ac)).status,400);
 assert.equal((await call('slots/'+openId,'PATCH',{extra_info:42},ac)).status,400);
 assert.equal((await call('slots/'+openId,'PATCH',{extra_info:''},ac)).status,200);
 assert.equal((await call('slots/'+openId,'DELETE',null,ac)).status,200);assert.equal((await call('slots/'+openId,'PATCH',{cancelled:false,confirmOverlap:true},ac)).status,200);assert.equal((await call('slots/'+openId,'PATCH',{date:'2099-02-01',start:'10:00',end:'12:00',title:'Flyttat'},ac)).status,400);
 // Events can be rescheduled atomically, retaining attendees and checking their other bookings.
 const eventPayload={date:'2099-04-10',start:'13:00',end:'14:00',title:'Veterinärbesök',kind:'event',note:'Vaccination'};
 assert.equal((await call('slots','POST',eventPayload,vc)).status,403);
 const eventResponse=await call('slots','POST',eventPayload,ac);assert.equal(eventResponse.status,200);const eventId=(await eventResponse.json()).slots.find(s=>s.title==='Veterinärbesök').id;
 assert.equal((await call('bookings','POST',{slotId:eventId},vc)).status,200);assert.equal((await call('bookings','POST',{slotId:eventId,userId:uid},ac)).status,200);
 // Information is private, editable by admins, and persisted in the database.
 for(const item of checklistGroups.flatMap(g=>g.items))await call('checklist','PATCH',{item_id:item.id,checked:false},vc);
 // Checklist progress belongs to the signed-in person and persists across restart.
 assert.equal((await call('checklist','PATCH',{item_id:'sanitation',checked:true})).status,401);
 assert.equal((await call('checklist','PATCH',{item_id:'unknown',checked:true},vc)).status,400);
 assert.equal((await call('checklist','PATCH',{item_id:'sanitation',checked:'yes'},vc)).status,400);
 assert.equal((await call('checklist','PATCH',{item_id:'sanitation',checked:true,user_id:uid},vc)).status,400);
 assert.equal((await call('checklist','PATCH',{item_id:'sanitation',checked:true},vc)).status,200);
 assert.equal((await call('checklist','PATCH',{item_id:'sanitation',checked:true},vc)).status,200);
 let progress=(await(await call('state','GET',null,vc)).json()).checklist;assert.deepEqual(progress.checked_items,['sanitation']);assert.ok(progress.groups.flatMap(g=>g.items).some(i=>i.id==='sanitation'&&i.text.includes('sanering')));
 assert.deepEqual((await(await call('state','GET',null,ac)).json()).checklist.checked_items,[]);
 assert.equal((await call('checklist','PATCH',{item_id:'sanitation',checked:false},vc)).status,200);
 assert.deepEqual((await(await call('state','GET',null,vc)).json()).checklist.checked_items,[]);
 assert.equal((await call('checklist','PATCH',{item_id:'sanitation',checked:true},vc)).status,200);
 const info={location:'Testadress 1'};
 assert.equal((await call('volunteer-info','PUT',info,vc)).status,403);
 assert.equal((await call('volunteer-info','PUT',info,newAdminCookie)).status,200);
 assert.deepEqual((await(await call('state','GET',null,vc)).json()).volunteer_info,info);
 // Monthly meetings follow open house, with editable information and durable cancellation/moves.
 const meetingState=await(await call('state','GET',null,ac)).json(),meeting=meetingState.slots.find(s=>s.volunteer_meeting&&!s.cancelled&&new Date(s.date+'T'+s.end)>new Date());
 assert.ok(meeting);assert.equal(meeting.start,'15:30');assert.equal(meeting.end,'16:30');assert.equal(meeting.kind,'event');assert.ok(meetingState.slots.some(s=>s.date===meeting.date&&s.kind==='open_house'&&s.end==='15:00'));
 assert.equal((await call('slots/'+meeting.id,'PATCH',{extra_info:'Nästa träff: välkomna!'},vc)).status,403);
 assert.equal((await call('slots/'+meeting.id,'PATCH',{extra_info:'Nästa träff: välkomna!'},newAdminCookie)).status,200);
 assert.equal((await call('slots/'+meeting.id,'PATCH',{extra_info:'Information från superadmin'},ac)).status,200);
 assert.equal((await call('slots/'+meeting.id,'DELETE',null,newAdminCookie)).status,200);
 let afterMeeting=await(await call('state','GET',null,vc)).json();assert.equal(afterMeeting.slots.find(s=>s.id===meeting.id).cancelled,1);assert.equal(afterMeeting.slots.filter(s=>s.volunteer_meeting&&s.date===meeting.date).length,1);
 const movedMeetingDate=new Date(meeting.date+'T12:00:00Z');movedMeetingDate.setUTCDate(movedMeetingDate.getUTCDate()+1);
 assert.equal((await call('slots/'+meeting.id,'PATCH',{date:movedMeetingDate.toISOString().slice(0,10),start:'15:00',end:'16:00',title:'Volontärsträff',note:'Ny tid'},newAdminCookie)).status,200);
 afterMeeting=await(await call('state','GET',null,vc)).json();assert.equal(afterMeeting.slots.filter(s=>s.volunteer_meeting).length,meetingState.slots.filter(s=>s.volunteer_meeting).length);assert.ok(!afterMeeting.slots.some(s=>s.volunteer_meeting&&s.date===meeting.date));assert.equal(afterMeeting.slots.find(s=>s.id===meeting.id).extra_info,'Information från superadmin');
 // A calendar download requires ownership (or admin) and a live booking.
 const bookedState=await(await call('state','GET',null,vc)).json(),eventBooking=bookedState.bookings.find(b=>b.slot_id===eventId);
 const calendar=await call('bookings/'+eventBooking.id+'/calendar','GET',null,vc);assert.equal(calendar.status,200);assert.match(calendar.headers.get('content-type'),/text\/calendar/);assert.match(await calendar.text(),/TZID=Europe\/Stockholm/);
 assert.equal((await call('bookings/'+eventBooking.id+'/calendar')).status,401);
 const otherLogin=await call('login','POST',{email:'test@example.se',password:historyChosenPassword}),otherCookie=otherLogin.headers.get('set-cookie').split(';')[0];
 assert.equal((await call('bookings/'+eventBooking.id+'/calendar','GET',null,otherCookie)).status,403);
 const eventSlot=bookedState.slots.find(s=>s.id===eventId),weekStart=new Date(eventSlot.date+'T12:00:00Z');weekStart.setUTCDate(weekStart.getUTCDate()-(weekStart.getUTCDay()+6)%7);
 const weekPath='calendar/week?start='+weekStart.toISOString().slice(0,10);
 const weekResponse=await call(weekPath,'GET',null,vc);assert.equal(weekResponse.status,200);const weekIcs=(await weekResponse.text()).replace(/\r\n /g,'');
 const weekEnd=new Date(weekStart);weekEnd.setUTCDate(weekEnd.getUTCDate()+6);
 const expected=bookedState.slots.filter(s=>s.mine&&!s.cancelled&&s.date>=weekStart.toISOString().slice(0,10)&&s.date<=weekEnd.toISOString().slice(0,10));
 assert.equal(weekIcs.split('BEGIN:VEVENT').length-1,expected.length);for(const slot of expected)assert.ok(weekIcs.includes('UID:katthem-slot-'+slot.id+'@'));assert.match(weekIcs,/LOCATION:Testadress 1/);
 assert.equal((await call(weekPath)).status,401);assert.equal((await call('calendar/week?start=2030-02-30','GET',null,vc)).status,400);assert.equal((await call('calendar/week?start=2000-01-03','GET',null,vc)).status,404);
 // The reset endpoints can be used without a session, and never expose account existence.
 const generic=await(await call('password-reset/request','POST',{email:'unknown@example.se'})).json();
 assert.deepEqual(await(await call('password-reset/request','POST',{email:'test@example.se'})).json(),generic);
 assert.equal((await call('password-reset/confirm','POST',{token:'invalid',password:invalidResetPassword})).status,400);
 // Subscription URLs work without cookies, remain private per user and reflect live bookings.
 assert.equal((await call('calendar/subscription','POST')).status,401);
 const subscription=await(await call('calendar/subscription','POST',{},vc)).json();
 const feedPath=new URL(subscription.url).pathname;assert.match(feedPath,/^\/calendar\/[a-f0-9]{64}\.ics$/);
 assert.equal((await(await call('calendar/subscription','POST',{},vc)).json()).url,subscription.url);
 const otherSubscription=await(await call('calendar/subscription','POST',{},otherCookie)).json();assert.notEqual(otherSubscription.url,subscription.url);
 const feed=()=>fetch(base+feedPath);const initialFeed=await feed();assert.equal(initialFeed.status,200);assert.equal(initialFeed.headers.get('cache-control'),'no-store');assert.match(await initialFeed.text(),/LOCATION:Testadress 1/);
 assert.equal((await fetch(base+'/calendar/'+ '0'.repeat(64)+'.ics')).status,404);
 // Standard shifts support the same editing and cancellation flow as events.
 const standardResponse=await call('slots','POST',{date:'2099-04-20',start:'08:00',end:'12:00',title:'Redigerbart pass',note:'Före',extra_info:'Volontärsträff'},ac);
 const standard=(await standardResponse.json()).slots.find(s=>s.title==='Redigerbart pass');
 assert.equal((await call('bookings','POST',{slotId:standard.id},vc)).status,200);
 assert.equal(standard.extra_info,'Volontärsträff');assert.ok((await(await feed()).text()).includes('UID:katthem-slot-'+standard.id+'@'));
 const beforeStandard=await(await call('state','GET',null,vc)).json(),standardBooking=beforeStandard.bookings.find(b=>b.slot_id===standard.id);
 const update={date:'2099-04-21',start:'08:00',end:'11:00',title:'Ändrat pass',note:'Efter'};
 assert.equal((await call('slots/'+standard.id,'PATCH',update,vc)).status,403);
 const updated=await(await call('slots/'+standard.id,'PATCH',update,ac)).json();assert.equal(updated.slots.find(s=>s.id===standard.id).end,'11:00');assert.equal(updated.slots.find(s=>s.id===standard.id).extra_info,'Volontärsträff');assert.ok(updated.bookings.some(b=>b.id===standardBooking.id));
 assert.ok((await(await feed()).text()).includes('SUMMARY:Katthemmet - Ändrat pass'));
 const cancelled=await(await call('slots/'+standard.id,'DELETE',null,ac)).json();assert.equal(cancelled.slots.find(s=>s.id===standard.id).cancelled,1);assert.ok(cancelled.bookings.some(b=>b.id===standardBooking.id));
 assert.ok(!(await(await feed()).text()).includes('UID:katthem-slot-'+standard.id+'@'));
 assert.equal((await call('bookings/'+standardBooking.id+'/calendar','GET',null,vc)).status,409);
 assert.equal((await call('bookings','POST',{slotId:standard.id},vc)).status,409);
 assert.equal((await call('slots/'+standard.id,'PATCH',update,ac)).status,200);
 assert.ok((await(await call('state','GET',null,ac)).json()).change_notifications.pending>=2);
 assert.equal((await call('calendar/subscription','DELETE',null,vc)).status,200);assert.equal((await feed()).status,404);
 const replacement=await(await call('calendar/subscription','POST',{},vc)).json();assert.notEqual(replacement.url,subscription.url);
 assert.equal((await call('users/'+uid,'PATCH',{active:0},ac)).status,200);assert.equal((await fetch(base+new URL(otherSubscription.url).pathname)).status,404);assert.equal((await call('users/'+uid,'PATCH',{active:1},ac)).status,200);

 const beforeEvent=await(await call('state','GET',null,ac)).json(),eventBookings=beforeEvent.bookings.filter(b=>b.slot_id===eventId).map(b=>b.id);
 const otherResponse=await call('slots','POST',{...eventPayload,date:'2099-04-11',title:'Annat besök'},ac);const otherId=(await otherResponse.json()).slots.find(s=>s.title==='Annat besök').id;assert.equal((await call('bookings','POST',{slotId:otherId},vc)).status,200);
 assert.equal((await call('slots/'+eventId,'PATCH',{...eventPayload,date:'2099-04-11'},ac)).status,409);
 const confirmedMove=await call('slots/'+eventId,'PATCH',{...eventPayload,date:'2099-04-11',confirmOverlap:true},ac);assert.equal(confirmedMove.status,200);
 assert.equal((await call('slots/'+eventId,'PATCH',eventPayload,ac)).status,200);

 let eventState=await(await call('state','GET',null,ac)).json();assert.equal(eventState.slots.find(s=>s.id===eventId).date,'2099-04-10');
 assert.equal((await call('slots/'+eventId,'PATCH',{...eventPayload,date:'2099-04-12'},vc)).status,403);
 const deliveryDb=new DatabaseSync(path.join(dir,'katthem.sqlite'));deliveryDb.prepare('INSERT INTO reminder_delivery(booking_id,delivery_key,sent_at) VALUES(?,?,?)').run(eventBookings[0],'event-test-key',Date.now());deliveryDb.close();
 const moved=await call('slots/'+eventId,'PATCH',{...eventPayload,date:'2099-04-12'},ac);assert.equal(moved.status,200);eventState=await moved.json();assert.deepEqual(eventState.bookings.filter(b=>b.slot_id===eventId).map(b=>b.id),eventBookings);
 const checkDelivery=new DatabaseSync(path.join(dir,'katthem.sqlite'));assert.equal(checkDelivery.prepare('SELECT COUNT(*) n FROM reminder_delivery WHERE booking_id=?').get(eventBookings[0]).n,0);checkDelivery.close();
 const cancelledEvent=await call('slots/'+eventId,'PATCH',{cancelled:true},ac);assert.equal(cancelledEvent.status,200);eventState=await cancelledEvent.json();assert.equal(eventState.slots.find(s=>s.id===eventId).cancelled,1);assert.deepEqual(eventState.bookings.filter(b=>b.slot_id===eventId).map(b=>b.id),eventBookings);
 assert.equal((await call('bookings','POST',{slotId:eventId},ac)).status,409);
 const restored=await call('slots/'+eventId,'PATCH',{...eventPayload,date:'2099-04-12'},ac);assert.equal(restored.status,200);assert.equal((await restored.json()).slots.find(s=>s.id===eventId).cancelled,0);
 assert.equal((await call('slots/'+eventId,'PATCH',{...eventPayload,date:'2099-02-30'},ac)).status,400);assert.equal((await call('slots/'+eventId,'DELETE',null,ac)).status,200);
 const firstSunday='2099-02-01',laterSunday='2099-02-08';
 // February 1, 2099 is a Sunday: open house blocks afternoon bookings.
 assert.equal(new Date(firstSunday+'T12:00').getDay(),0);
 assert.equal((await call('slots','POST',{date:firstSunday,start:'16:00',end:'18:00',title:'Eftermiddagspass'},ac)).status,200);
 for(const date of [firstSunday,laterSunday]){
  const response=await call('slots','POST',{date,start:'18:00',end:'20:00',title:'Kvällspass'},ac);assert.equal(response.status,200);
  const social=(await response.json()).slots.find(x=>x.date===date&&x.start==='18:00');assert.equal(social.title,'Socialiseringsgruppen');assert.match(social.note,/socialiseringsträning/);assert.equal(social.minimum_staff,2);
 }
 const seeded=(await(await call('state','GET',null,ac)).json()).slots.filter(x=>x.date!==firstSunday&&x.date!==laterSunday&&x.title!=='Testpass');
 for(const item of seeded){if(new Date(item.date+'T12:00').getDay()===0){if(item.start==='16:00'){assert.equal(item.title,'Socialiseringsgruppen');assert.equal(item.end,'18:00');assert.equal(item.cancelled,0)}if(item.start==='18:00'){assert.equal(item.title,'Socialiseringsgruppen');assert.equal(item.end,'20:00');assert.equal(item.cancelled,0)}}}
 // Recurring booking API only allows booking for self unless actor is admin.
 const seriesPayload={date:'2098-06-03',start:'06:00',end:'07:00',title:'Serietest',kind:'regular'};
 const seriesFirst=(await(await call('slots','POST',seriesPayload,ac)).json()).slots.find(s=>s.title==='Serietest');
 const seriesSecond=(await(await call('slots','POST',{...seriesPayload,date:'2098-06-10',title:'Serietest 2'},ac)).json()).slots.find(s=>s.title==='Serietest 2');
 const seriesRequest={slotId:seriesFirst.id,interval:1,until:'2098-06-10',userId:uid};
 assert.equal((await call('bookings/recurring','POST',{...seriesRequest,preview:true})).status,401);
 const seriesPlan=await(await call('bookings/recurring','POST',{...seriesRequest,preview:true},vc)).json();assert.equal(seriesPlan.rows.length,2);
 const seriesSaved=await call('bookings/recurring','POST',{...seriesRequest,key:seriesPlan.key},vc);assert.equal(seriesSaved.status,200);const seriesState=await seriesSaved.json();
 assert.ok(seriesState.bookings.some(b=>b.slot_id===seriesSecond.id&&b.user_id===seriesState.user.id));assert.ok(!seriesState.bookings.some(b=>b.slot_id===seriesSecond.id&&b.user_id===uid));assert.equal(seriesState.slots.find(s=>s.id===seriesFirst.id).green_booked,0);
 assert.equal((await call('bookings','POST',{slotId:seriesFirst.id},ac)).status,200);const greenState=await(await call('state','GET',null,vc)).json();assert.equal(greenState.slots.find(s=>s.id===seriesFirst.id).green_booked,1);assert.deepEqual(greenState.users,[]);
 // Admins and superadmins create recurring extra slots; volunteers cannot.
 const extraSeries={date:'2097-01-06',start:'13:15',end:'14:15',title:'Extra serie',note:'Gemensamt arbete',extra_info:'Ta med frågor',interval:1,until:'2097-01-20'};
 assert.equal((await call('slots/series','POST',{...extraSeries,preview:true},vc)).status,403);
 assert.equal((await call('slots/series','POST',{...extraSeries,preview:true,until:'2100-01-01'},ac)).status,400);
 const extraPlan=await(await call('slots/series','POST',{...extraSeries,preview:true},newAdminCookie)).json();assert.equal(extraPlan.rows.filter(r=>r.status==='new').length,3);
 assert.equal((await call('slots/series','POST',{...extraSeries,key:extraPlan.key},ac)).status,200);
 const extraState=await(await call('state','GET',null,vc)).json(),createdExtras=extraState.slots.filter(s=>s.title==='Extra serie');assert.equal(createdExtras.length,3);assert.ok(createdExtras.every(s=>s.extra_info==='Ta med frågor'&&s.booked===0));
 assert.equal((await(await call('slots/series','POST',{...extraSeries,preview:true},ac)).json()).rows.filter(r=>r.status==='new').length,0);
 assert.equal((await call('slots/series','POST',{...extraSeries,key:extraPlan.key},newAdminCookie)).status,409);
 const sundaySeries=await(await call('slots/series','POST',{...extraSeries,date:firstSunday,until:firstSunday,start:'16:00',end:'18:00',preview:true},ac)).json();assert.notEqual(sundaySeries.rows[0].status,'cancelled');
 const unified={...memberPayload,name:'Gemensam volontär',email:'unified@example.se',board_role:'none',member_number:'UNIFIED',account:{role:'volunteer',password:combinedProfilePassword,active:true,green:true}};
 assert.equal((await call('volunteers','POST',unified,vc)).status,403);
 assert.equal((await call('volunteers','POST',{...unified,board_role:'member'},newAdminCookie)).status,403);
 const unifiedResponse=await call('volunteers','POST',unified,newAdminCookie);assert.equal(unifiedResponse.status,200);const unifiedState=await unifiedResponse.json(),unifiedProfile=unifiedState.members.find(m=>m.email===unified.email);assert.ok(unifiedProfile.user_id);assert.ok(unifiedState.users.some(u=>u.id===unifiedProfile.user_id&&u.name===unified.name));assert.equal(unifiedState.users.find(u=>u.id===unifiedProfile.user_id).welcome_email.state,'pending');assert.equal((await call('users/'+unifiedProfile.user_id+'/welcome','POST',{},vc)).status,403);assert.equal((await call('users/'+unifiedProfile.user_id+'/welcome','POST',{},newAdminCookie)).status,200);assert.equal((await call('users/'+superState.user.id+'/welcome','POST',{},ac)).status,400);assert.ok(!JSON.stringify(unifiedState).includes(combinedProfilePassword));
 assert.equal((await call('volunteers/'+unifiedProfile.id,'PUT',{...unified,revision:unifiedProfile.revision,phone:'070999',account:{...unified.account,password:''}},newAdminCookie)).status,200);
 assert.equal((await call('news/'+bulletinItem.id,'DELETE',{revision:bulletinItem.revision+1},vc)).status,403);
 assert.equal((await call('news/'+bulletinItem.id,'DELETE',{revision:bulletinItem.revision},ac)).status,409);
 const deletedNews=await call('news/'+bulletinItem.id,'DELETE',{revision:bulletinItem.revision+1},newAdminCookie);assert.equal(deletedNews.status,200);assert.ok(!(await deletedNews.json()).news_admin.some(n=>n.id===bulletinItem.id));
 const beforeShelter=await(await call('state','GET',null,ac)).json(),shelterProfile=beforeShelter.members.find(m=>m.user_id===volunteerId);
 for(const city of ['Huskvarna','Jönköping','Annan ort']){const saved=await call('members/'+shelterProfile.id,'PUT',{...shelterProfile,shelter:city,revision:(await(await call('state','GET',null,ac)).json()).members.find(m=>m.id===shelterProfile.id).revision},ac);assert.equal(saved.status,200);const own=await(await call('state','GET',null,vc)).json();assert.equal(own.shelter.configured,city!=='Annan ort');assert.equal(own.volunteer_info.location,city==='Annan ort'?'':beforeShelter.volunteer_info.location);assert.equal(own.door_code.code,city==='Annan ort'?'':beforeShelter.door_code.code);assert.ok(!own.shelter_admin)}
 assert.equal((await call('members/'+shelterProfile.id,'PUT',{...shelterProfile,revision:(await(await call('state','GET',null,ac)).json()).members.find(m=>m.id===shelterProfile.id).revision},ac)).status,200);
 // Age rules are enforced at the HTTP boundary, including admin/recurring writes and concurrent cancellations.
 const ageAccounts=[];for(const [name,email] of [['Minderårig','minor-age@example.se'],['Myndig','adult-age@example.se'],['Okänd ålder','unknown-age@example.se']]){const created=await call('users','POST',{name,email,password:ageFixturePassword},ac);assert.equal(created.status,200);ageAccounts.push((await created.json()).users.find(u=>u.email===email).id)}
 const [minorId,adultId,unknownId]=ageAccounts,ageDb=new DatabaseSync(path.join(dir,'katthem.sqlite'));
 try{ageDb.prepare('UPDATE member_profiles SET birth_date=? WHERE user_id=?').run(String(new Date().getFullYear()-16)+'-01-01',minorId);ageDb.prepare("UPDATE member_profiles SET birth_date='1980-01-01' WHERE user_id=?").run(adultId);for(const id of ageAccounts)ageDb.prepare('UPDATE engagements SET needs_intro=0,routine_version=(SELECT COALESCE(MAX(version),0) FROM routine_versions) WHERE user_id=?').run(id)}finally{ageDb.close()}
 const minorLogin=await call('login','POST',{email:'minor-age@example.se',password:ageFixturePassword}),minorCookie=minorLogin.headers.get('set-cookie').split(';')[0];assert.equal((await call('password','POST',{current:ageFixturePassword,password:minorChosenPassword},minorCookie)).status,200);
 const minorOwn=(await(await call('state','GET',null,minorCookie)).json()).my_profile;assert.equal((await call('profile','PATCH',{revision:minorOwn.revision,birth_date:''},minorCookie)).status,403);
 const ageDate=new Date();ageDate.setDate(ageDate.getDate()+30);const ageDay=ageDate.toISOString().slice(0,10);
 const ageCreated=await call('slots','POST',{date:ageDay,start:'13:00',end:'14:00',title:'Åldersregel'},ac);assert.equal(ageCreated.status,200);const ageSlot=(await ageCreated.json()).slots.find(s=>s.title==='Åldersregel');
 let blockedAge=await call('bookings','POST',{slotId:ageSlot.id,userId:minorId},ac);assert.equal(blockedAge.status,409);assert.equal((await blockedAge.json()).code,'ADULT_REQUIRED');
 assert.equal((await call('bookings','POST',{slotId:ageSlot.id,userId:unknownId},ac)).status,200);assert.equal((await call('bookings','POST',{slotId:ageSlot.id},minorCookie)).status,409);
 assert.equal((await call('bookings','POST',{slotId:ageSlot.id,userId:adultId},ac)).status,200);assert.equal((await call('bookings','POST',{slotId:ageSlot.id},minorCookie)).status,200);
 let ageState=await(await call('state','GET',null,ac)).json(),adultBooking=ageState.bookings.find(b=>b.slot_id===ageSlot.id&&b.user_id===adultId);assert.equal((await call('bookings/'+adultBooking.id,'DELETE',null,ac)).status,409);
 const repeatSlot=ageState.slots.find(s=>s.date>ageDay&&s.kind==='regular'&&!s.cancelled);assert.ok(repeatSlot);const repeatAge={slotId:repeatSlot.id,interval:1,until:repeatSlot.date,userId:minorId};assert.equal((await call('bookings/recurring','POST',{...repeatAge,preview:true},ac)).status,409);
 const minorBooking=ageState.bookings.find(b=>b.slot_id===ageSlot.id&&b.user_id===minorId);const cancelledAge=await Promise.all([call('bookings/'+minorBooking.id,'DELETE',null,ac),call('bookings/'+adultBooking.id,'DELETE',null,ac)]);assert.equal(cancelledAge[0].status,200);assert.ok([200,409].includes(cancelledAge[1].status));if(cancelledAge[1].status===409)assert.equal((await call('bookings/'+adultBooking.id,'DELETE',null,ac)).status,200);
 const raceDb=new DatabaseSync(path.join(dir,'katthem.sqlite'));try{raceDb.prepare("UPDATE member_profiles SET birth_date='1980-01-01' WHERE user_id=?").run(unknownId)}finally{raceDb.close()}
 assert.equal((await call('bookings','POST',{slotId:ageSlot.id,userId:adultId},ac)).status,200);assert.equal((await call('bookings','POST',{slotId:ageSlot.id,userId:minorId},ac)).status,200);
 ageState=await(await call('state','GET',null,ac)).json();const twoAdults=ageState.bookings.filter(b=>b.slot_id===ageSlot.id&&[adultId,unknownId].includes(b.user_id));assert.equal(twoAdults.length,2);const raceResponses=await Promise.all(twoAdults.map(b=>call('bookings/'+b.id,'DELETE',null,ac)));assert.deepEqual(raceResponses.map(r=>r.status).sort(),[200,409]);
 const csv=await call('export','GET',null,ac);assert.match(await csv.text(),/Testpass/);
 await stop();
 const legacy=new DatabaseSync(path.join(dir,'katthem.sqlite'));legacy.exec("ALTER TABLE slots DROP COLUMN cancelled; UPDATE slots SET capacity=2; UPDATE slots SET title='Kvällspass' WHERE start='18:00';" );legacy.close();
 await start();assert.deepEqual((await(await call('state','GET',null,vc)).json()).checklist.checked_items,['sanitation']);s=await(await call('state','GET',null,ac)).json();assert.equal(s.slots.find(x=>x.id===slot.id).booked,2);assert.equal(s.slots.find(x=>x.id===slot.id).capacity,0);assert.equal(s.users.find(u=>u.email==='grupp@example.se').green_manual,true);assert.ok(readFileSync(path.join(dir,'schema-v1-backup.sqlite')).length>0);
 for(const item of s.bookings.filter(b=>b.slot_id===slot.id))assert.equal((await call('bookings/'+item.id,'DELETE',null,ac)).status,200);
 // The earlier open-house booking can overlap this date after migration.
 r=await call('bookings','POST',{slotId:slot.id,confirmOverlap:true},vc);assert.equal(r.status,200);
 r=await call('slots','POST',{date,start:'12:30',end:'13:30',title:'Överlapp',capacity:2},ac);const overlap=(await r.json()).slots.find(x=>x.title==='Överlapp');assert.equal((await call('bookings','POST',{slotId:overlap.id},vc)).status,409);
 const overlapConfirmed=await call('bookings','POST',{slotId:overlap.id,confirmOverlap:true},vc);assert.equal(overlapConfirmed.status,200);
 assert.equal((await call('bookings','POST',{slotId:overlap.id,confirmOverlap:true},vc)).status,409,'Samma pass får fortfarande inte bokas två gånger');
 const overlapBooking=(await overlapConfirmed.json()).bookings.find(b=>b.slot_id===overlap.id);assert.equal((await call('bookings/'+overlapBooking.id,'DELETE',null,vc)).status,200);

 const own=(await(await call('state','GET',null,vc)).json()).bookings.find(b=>b.slot_id===slot.id);assert.equal((await call('bookings/'+own.id,'DELETE',null,vc)).status,200);
 const vstate=await(await call('state','GET',null,vc)).json();assert.deepEqual(vstate.users,[]);
 assert.equal((await call('users/'+vstate.user.id,'PATCH',{active:0},ac)).status,200);assert.equal((await call('state','GET',null,vc)).status,401);
 const blocked=await fetch(base+'/api/slots',{method:'POST',headers:{cookie:ac,origin:'http://other.invalid','Content-Type':'application/json'},body:'{}'});assert.equal(blocked.status,403);
 await stop();await start({NODE_ENV:'production',HOST:'0.0.0.0',APP_URL:'https://katthem.example.se',PORTAL_SHELTER_ID:'huskvarna'});
 const health=await fetch(base+'/healthz');assert.equal(health.status,200);assert.deepEqual(await health.json(),{ok:true});
 assert.equal((await fetch(base+'/data/lokala-konton.txt')).status,404);
 const loginData=JSON.stringify({email:'admin@katthem.local',password:passwords[0]});
 const productionLogin=await fetch(base+'/api/login',{method:'POST',headers:{origin:'https://katthem.example.se','Content-Type':'application/json'},body:loginData});
 assert.equal(productionLogin.status,200);assert.match(productionLogin.headers.get('set-cookie'),/; Secure/);
 const pc=productionLogin.headers.get('set-cookie').split(';')[0];
 for(const origin of ['https://other.invalid','http://katthem.example.se']){
  assert.equal((await fetch(base+'/api/logout',{method:'POST',headers:{origin,cookie:pc}})).status,403);
 }
 const logout=await fetch(base+'/api/logout',{method:'POST',headers:{origin:'https://katthem.example.se',cookie:pc}});
 assert.equal(logout.status,200);assert.match(logout.headers.get('set-cookie'),/; Secure/);
 assert.equal((await call('state','GET',null,pc)).status,401);
 }finally{await stop();rmSync(dir,{recursive:true,force:true})}
});

test('CSV: BOM, citattecken, radbrytningar och validering',()=>{
 const parsed=parseVolunteersCsv('\uFEFFnamn,e-post,lösenord,grön\r\n"Anna, \"\"Katt\"\"\nVän",anna@example.se,'+fixturePassword+',ja\r\n');
 assert.equal(parsed[0].name,'Anna, "Katt"\nVän');assert.equal(parsed[0].green,true);
 assert.equal(parseVolunteersCsv('namn;e-post\nNy;ny@example.se')[0].password,'');
 assert.equal(parseVolunteersCsv('namn;e-post;lösenord\nNy;ny@example.se;')[0].password,'');
 for(const csv of ['namn;e-post;lösenord\n"Oavslutad;a@example.se;'+fixturePassword,'namn;e-post;lösenord;grön\nNamn;a@example.se;'+fixturePassword+';kanske','namn;e-post;lösenord\nNamn;a@example.se','namn;e-post;lösenord'])assert.throws(()=>parseVolunteersCsv(csv));
 assert.throws(()=>parseVolunteersCsv('namn;e-post;lösenord\n'+Array.from({length:501},(_,i)=>'Namn;a'+i+'@example.se;'+fixturePassword).join('\n')),/500/);
});

test('30 dagars frånvaro: gräns och nya konton',()=>{
 const now=new Date(2030,2,31,12),cutoff=now.getTime()-30*86400000;assert.equal(monthAgo(now),new Date(2030,1,28,12).getTime());
 const user={role:'volunteer',active:1,created_at:cutoff-1};assert.equal(isInactive(user,cutoff,now),true);assert.equal(isInactive(user,cutoff+1,now),false);assert.equal(isInactive({...user,created_at:now.getTime()},undefined,now),false);assert.equal(isInactive(user,undefined,now),true);assert.equal(isInactive({...user,active:0},cutoff-1,now),false);assert.equal(isInactive({...user,role:'admin'},cutoff-1,now),false);
});
test('E-postpåminnelser: filtrering, försök igen och skydd mot dubbla utskick',async()=>{
 const db=new DatabaseSync(':memory:');db.exec("PRAGMA foreign_keys=ON;CREATE TABLE users(id INTEGER PRIMARY KEY,name TEXT,email TEXT,active INTEGER);CREATE TABLE slots(id INTEGER PRIMARY KEY,date TEXT,start TEXT,end TEXT,title TEXT,cancelled INTEGER);CREATE TABLE bookings(id INTEGER PRIMARY KEY,user_id INTEGER REFERENCES users(id),slot_id INTEGER REFERENCES slots(id));INSERT INTO users VALUES(1,'Anna','anna@example.se',1),(2,'Inaktiv','inactive@example.se',0);");
 const now=new Date(2030,4,11,12).getTime(),requests=[];
 const add=(id,date,start,cancelled=0,userId=1)=>{db.prepare('INSERT INTO slots VALUES(?,?,?,?,?,?)').run(id,date,start,'19:00','Testpass',cancelled);db.prepare('INSERT INTO bookings VALUES(?,?,?)').run(id,userId,id)};
 add(1,'2030-05-11','13:00');add(2,'2030-05-11','14:00');add(3,'2030-05-11','15:00',1);add(4,'2030-05-11','11:00');add(5,'2030-05-12','13:00');add(6,'2030-05-11','16:00',0,2);
 let fail=true;const config={apiKey:'test-key',from:'katthem@example.se',appUrl:'https://katthem.example.se',now:()=>now,fetchImpl:async(url,options)=>{requests.push({url,...options});if(fail){fail=false;return {ok:false,status:429}}return {ok:true}}};
 try{
  const reminders=createReminders(db,config);assert.deepEqual(await reminders.run(),{sent:1,failed:1});assert.match(reminders.status().last_error,/429/);
  assert.deepEqual(await reminders.run(),{sent:1,failed:0});assert.equal(requests.length,3);assert.equal(requests[0].headers['Idempotency-Key'],requests[2].headers['Idempotency-Key']);assert.equal(requests[0].headers.Authorization,'Bearer test-key');assert.deepEqual(JSON.parse(requests[0].body).to,['anna@example.se']);assert.match(JSON.parse(requests[0].body).text,/13:00/);
  const restarted=createReminders(db,config);assert.deepEqual(await restarted.run(),{sent:0,failed:0});assert.equal(restarted.status().sent_count,2);
  const disabled=createReminders(db,{});assert.equal(disabled.status().configured,false);assert.deepEqual(await disabled.run(),{sent:0,failed:0});
 }finally{db.close()}
});

test('Gränssnitt: roller, öppet hus, påminnelser och bekräftelse över rekommendationen',async()=>{
 const elements=new Map(),requests=[];
 const element=()=>({innerHTML:'',style:{},querySelectorAll:()=>[],querySelector:()=>({}),showModal(){this.open=true},close(){this.open=false}});
 const document={addEventListener(){},querySelector(s){if(['#password-form','#manual-search'].includes(s))return null;if(!elements.has(s))elements.set(s,element());return elements.get(s)}};
 const fixtureTime=new Date(2026,10,25,12).getTime();
 class FixtureDate extends Date{
  constructor(...args){super(...(args.length?args:[fixtureTime]))}
  static now(){return fixtureTime}
 }
 const future=new Date(fixtureTime+7200000),date=[future.getFullYear(),String(future.getMonth()+1).padStart(2,'0'),String(future.getDate()).padStart(2,'0')].join('-'),start=String(future.getHours()).padStart(2,'0')+':'+String(future.getMinutes()).padStart(2,'0');
 const fixture={user:{id:1,name:'Admin',email:'admin@example.se',role:'superadmin',completed_shifts:0},users:[{id:2,name:'Volontär',email:'volunteer@example.se',role:'volunteer',active:1,completed_shifts:0,inactive_month:true}],slots:[{id:5,date,start,end:'23:59',title:'Öppet hus',kind:'open_house',mine:1,booked:7,minimum_staff:2,cancelled:0}],bookings:[],members_enabled:true,members:[{id:2,user_id:2,name:'Volontär',email:'volunteer@example.se',status:'active',board_role:'none',responsibilities:'',is_member:0}],email_reminders:{configured:false}};
 const context=vm.createContext({document,Date:FixtureDate,setTimeout,setInterval:()=>0,clearInterval:()=>{},URL,URLSearchParams,window:{location:{hash:''},addEventListener(){},scrollTo(){},scrollY:0},FormData:class{},fixture,fetch:async(url,options)=>{if(url==='/api/state')return new Promise(()=>{});requests.push(JSON.parse(options.body));return requests.length===1?{ok:false,status:409,json:async()=>({error:'Redan 7',code:'RECOMMENDED_LIMIT'})}:requests.length===3?{ok:false,status:409,json:async()=>({error:'Morgonpass 08–12 överlappar öppet hus 11–15. Vill du boka ändå?',code:'OVERLAPPING_BOOKING'})}:{ok:true,json:async()=>fixture}}});
 vm.runInContext(readFileSync(new URL('./public/presence.js',import.meta.url),'utf8')+'\n'+readFileSync(new URL('./public/schedule-view.js',import.meta.url),'utf8')+'\n'+readFileSync(new URL('./public/app.js',import.meta.url),'utf8'),context);
 const staffingCases=vm.runInContext(`(()=>{const now=new Date(2030,4,10,12),s={date:'2030-05-11',start:'08:00',booked:1,minimum_staff:2,cancelled:0};return [needsStaffing(s,now),needsStaffing({...s,booked:2},now),needsStaffing({...s,cancelled:1},now),needsStaffing({...s,date:'2030-05-10',start:'11:00'},now),needsStaffing({...s,date:'2030-05-18'},now),needsStaffing({...s,date:'2030-05-17',start:'12:00'},now),needsStaffing({...s,date:'2030-05-17',start:'12:01'},now)]})()`,context);
 assert.deepEqual(Array.from(staffingCases),[true,false,false,false,false,true,false]);

 fixture.booking_settings={recommended_limit:8,revision:0};
 vm.runInContext("state=fixture;view='staffing';render()",context);
 assert.match(elements.get('#app').innerHTML,/Bokningsrekommendation/);
 assert.match(elements.get('#app').innerHTML,/name="recommended_limit"[^>]*value="8"/);
 assert.match(elements.get('#app').innerHTML,/data-action="new-slot"/);
 assert.match(elements.get('#app').innerHTML,/data-action="automatic-schedule"/);
 fixture.user.role='coordinator';vm.runInContext("view='staffing';render()",context);
 assert.doesNotMatch(elements.get('#app').innerHTML,/data-action="new-slot"|data-action="automatic-schedule"/);
 assert.doesNotMatch(vm.runInContext('bulletinBoard()',context),/data-action="new-news"/);
 fixture.user.role='superadmin';
 vm.runInContext("view='members';render()",context);
 const peopleHtml=elements.get('#app').innerHTML;
 assert.match(peopleHtml,/Volontärer att följa upp/);
 assert.match(peopleHtml,/Födelsedagar/);
 assert.match(peopleHtml,/data-action="bulk-mail"/);
 assert.match(peopleHtml,/data-action="import-users"/);
 assert.ok(peopleHtml.indexOf('data-admin-section="engagement"')<peopleHtml.indexOf('data-admin-section="csv"'));
 vm.runInContext("view='board';render()",context);
 assert.match(elements.get('#app').innerHTML,/data-action="new-news"/);
 vm.runInContext("view='admin';render()",context);
 const priorityHtml=elements.get('#app').innerHTML,priorityNav=priorityHtml.match(/<nav[^>]*id="portal-navigation"[^>]*>[\s\S]*?<\/nav>/)[0];
 assert.match(priorityHtml,/<h1>Systeminställningar<\/h1>/);
 assert.doesNotMatch(priorityHtml,/data-admin-section="events"|data-action="bulk-mail"|data-action="import-users"|data-action="new-slot"|data-action="new-news"/);
 assert.match(priorityHtml,/id="email-settings"/);
 assert.match(vm.runInContext('eventList(true)',context),/data-action="new-event"/);
 assert.doesNotMatch(vm.runInContext('eventList()',context),/data-action="new-event"/);
 assert.doesNotMatch(priorityHtml,/Gör till admin/);
 assert.match(vm.runInContext('homePage()',context),/dina pass inom nästa dygn/);
 assert.doesNotMatch(vm.runInContext('schedulePage()',context),/home-heading|home-news-heading|door-code-value|introduction-progress|dina pass inom nästa dygn|Första söndagen i månaden/);
 assert.ok(priorityNav.indexOf('data-view="mine"')<priorityNav.indexOf('data-view="staffing"'));
 for(const group of ['daily','information','administration'])assert.match(priorityNav,new RegExp('id="nav-'+group+'"'));
 const groups=['admin-safety','admin-communication','admin-personalisation'];
 for(let i=1;i<groups.length;i++)assert.ok(priorityHtml.indexOf('id="'+groups[i-1]+'"')<priorityHtml.indexOf('id="'+groups[i]+'"'));
 assert.doesNotMatch(priorityHtml,/data-admin-section="backups"|data-admin-section="shelters"/);
 fixture.slots[0].mine=0;vm.runInContext("view='schedule';render()",context);assert.match(elements.get('#app').innerHTML,/Hantera pass<\/button><button class="self-book-card" data-self-book="5">Boka mig själv/);fixture.slots[0].mine=1;vm.runInContext("view='schedule';render()",context);assert.doesNotMatch(elements.get('#app').innerHTML,/data-self-book=/);vm.runInContext("view='admin';render()",context);
 vm.runInContext('memberForm()',context);assert.match(elements.get('#modal').innerHTML,/option value="admin"/);
 assert.doesNotMatch(elements.get('#app').innerHTML,/Skapa öppet hus/);assert.doesNotMatch(elements.get('#app').innerHTML,/data-admin-section="events"/);assert.doesNotMatch(elements.get('#app').innerHTML,/data-action="bulk-mail"/);assert.doesNotMatch(vm.runInContext('bulletinBoard()',context),/Skapa händelse/);vm.runInContext("view='members';render()",context);assert.doesNotMatch(elements.get('#app').innerHTML,/Lägg till volontärkonto|Skapa adminkonto/);assert.match(elements.get('#app').innerHTML,/Lägg till volontär/);assert.doesNotMatch(elements.get('#app').innerHTML,/data-role-user=|data-reset-password=|data-green-user=|data-user=/);vm.runInContext('memberProfile(2)',context);assert.match(elements.get('#modal').innerHTML,/Gör till admin/);assert.match(elements.get('#modal').innerHTML,/Senast på plats/);
 vm.runInContext("eventForm()",context);assert.match(elements.get('#modal').innerHTML,/Veterinärbesök/);assert.match(elements.get('#modal').innerHTML,/value="event"/);
 vm.runInContext("memberForm(undefined,'admin')",context);assert.match(elements.get('#modal').innerHTML,/value="admin" selected/);
 vm.runInContext('resetUserPassword(2)',context);assert.match(elements.get('#modal').innerHTML,/Byt lösenord för Volontär/);assert.match(elements.get('#modal').innerHTML,/name="confirm"/);assert.match(elements.get('#modal').innerHTML,/Alla inloggningar/);
 await vm.runInContext('bookSlot(5)',context);assert.match(elements.get('#modal').innerHTML,/Är du säker/);assert.equal(requests[0].confirmOverLimit,false);
 await elements.get('#confirm-over-limit').onclick();assert.equal(requests[1].confirmOverLimit,true);assert.equal(elements.get('#modal').open,false);
 await vm.runInContext('bookSlot(5,undefined,true)',context);assert.match(elements.get('#modal').innerHTML,/Passens tider överlappar/);
 assert.equal(requests[2].confirmOverlap,false);await elements.get('#confirm-overlap').onclick();assert.equal(requests[3].confirmOverlap,true);assert.equal(requests[3].confirmOverLimit,true);

 for(const role of ['admin','superadmin']){fixture.user.role=role;vm.runInContext('slotDialog(5)',context);assert.match(elements.get('#modal').innerHTML,/Bekräfta bokning/);assert.match(elements.get('#modal').innerHTML,/compact-slot-dialog/);assert.match(elements.get('#modal').innerHTML,/id="cancel-slot"/);assert.doesNotMatch(elements.get('#modal').innerHTML,/id="edit-slot"/);assert.match(elements.get('#modal').innerHTML,/<details class="compact-pass-section">/);assert.doesNotMatch(elements.get('#modal').innerHTML,/<details[^>]*\bopen\b/);document.querySelector('#book-user').value='2';await elements.get('#book').onclick();const selfRequest=requests.at(-1);assert.equal(selfRequest.slotId,5);assert.equal(selfRequest.userId,undefined);}
 fixture.bookings=[{id:99,slot_id:5,user_id:fixture.user.id}];vm.runInContext('slotDialog(5)',context);assert.match(elements.get('#modal').innerHTML,/Avboka pass/);assert.doesNotMatch(elements.get('#modal').innerHTML,/id="book"/);assert.doesNotMatch(elements.get('#modal').innerHTML,/Din bokning|Boka mig själv/);fixture.bookings=[];
 fixture.user.role='admin';vm.runInContext("view='admin';render()",context);assert.doesNotMatch(vm.runInContext('bulletinBoard()',context),/Skapa händelse/);vm.runInContext("view='members';render()",context);assert.doesNotMatch(elements.get('#app').innerHTML,/data-reset-password=|data-role-user=/);vm.runInContext('memberProfile(2)',context);assert.match(elements.get('#modal').innerHTML,/Byt lösenord/);assert.doesNotMatch(elements.get('#modal').innerHTML,/data-role-user=/);assert.doesNotMatch(elements.get('#app').innerHTML,/data-action="new-admin"/);assert.doesNotMatch(elements.get('#app').innerHTML,/id="email-settings"/);
 vm.runInContext('memberForm()',context);assert.doesNotMatch(elements.get('#modal').innerHTML,/option value="admin"/);
 {const target=fixture.users[0],previousRole=target.role,previousEngagement=target.engagement;target.role='admin';target.engagement={intro_ready:true};vm.runInContext('memberProfile(2)',context);assert.match(elements.get('#modal').innerHTML,/Grönstatusen följer administratörsrollen/);assert.doesNotMatch(elements.get('#modal').innerHTML,/data-profile-intro=/);assert.match(elements.get('#modal').innerHTML,/Visa introduktionschecklista/);target.role=previousRole;target.engagement=previousEngagement;}
 for(const role of ['admin','superadmin']){fixture.user.role=role;const action=vm.runInContext("accountActions({id:999,name:'Test',role:'volunteer',active:1,portal_managed:true})",context);assert.match(action,/data-coordinator-user="999"/);assert.match(action,/Gör till samordnare/);assert.doesNotMatch(action,/data-role-user|data-reset-password/);const removal=vm.runInContext("accountActions({id:999,name:'Test',role:'coordinator',active:1,portal_managed:true})",context);assert.match(removal,/Ta bort samordnarroll/)}
 for(const role of ['volunteer','coordinator']){fixture.user.role=role;assert.equal(vm.runInContext("accountActions({id:999,role:'volunteer',active:1,portal_managed:true})",context),'')}
 fixture.user.role='admin';
 for(const role of ['admin','superadmin','volunteer']){fixture.user.role=role;const guide=vm.runInContext('registrationGuide()',context);if(role==='volunteer')assert.equal(guide,'');else{assert.match(guide,/namn;e-post;katthem;grön/);assert.doesNotMatch(guide,/<code>[^<]*(?:Medlemsnummer|Medlem sedan|;Adress;)/);assert.match(guide,/Importen kräver namn och e-postadress/);assert.match(guide,/Kolumnen grön är valfri/);assert.match(guide,/Dessa uppgifter ingår inte i CSV-importen/)}}fixture.user.role='admin';
 vm.runInContext("view='staffing';render()",context);assert.match(elements.get('#app').innerHTML,/Närmaste 7 dagarna/);assert.match(elements.get('#app').innerHTML,/Saknar grönmarkerad volontär/);assert.match(elements.get('#app').innerHTML,/data-view="staffing"/);
 const filterCases=vm.runInContext(`(()=>{const savedMembers=state.members,savedUsers=state.users,savedQuery=app.querySelectorAll;const cards=[{dataset:{profileId:'10',search:'anna'}},{dataset:{profileId:'11',search:'bo'}}];state.members=[{id:10,user_id:10,animal_care_trained:true},{id:11,user_id:null,animal_care_trained:false}];state.users=[{id:10,active:1,green:true}];app.querySelectorAll=selector=>selector==='[data-member-card]'?cards:[];try{volunteerFilter='trained';filterMembers('');const members=cards.map(c=>c.hidden);volunteerFilter='noaccount';filterMembers('');const noaccount=cards.map(c=>c.hidden);volunteerFilter='all';filterMembers('anna');return [members,noaccount,cards.map(c=>c.hidden)]}finally{app.querySelectorAll=savedQuery;state.members=savedMembers;state.users=savedUsers;volunteerFilter='all';volunteerSearch=''}})()`,context);assert.deepEqual(JSON.parse(JSON.stringify(filterCases)),[[false,true],[true,false],[false,true]]);
 const newsMarkup=vm.runInContext(`(()=>{const original=state.news;state.news=[{id:1,title:'<script>Rubrik</script>',body:'Text <b>hej</b>',expires_at:Date.now()+86400000,revision:0}];try{return newsBanner()}finally{state.news=original}})()`,context);assert.match(newsMarkup,/&lt;script&gt;/);assert.match(newsMarkup,/&lt;b&gt;hej&lt;\/b&gt;/);assert.match(newsMarkup,/data-dismiss-news="1"/);assert.doesNotMatch(newsMarkup,/<script>/);
 const contactsMarkup=vm.runInContext(`(()=>{const original=state.contacts;state.contacts=[{id:1,name:'Ordförande <test>',board_role:'chair',phone:'',animal_care_trained:false,responsibilities:'',shelter:'Huskvarna'},{id:2,name:'Utbildad volontär',board_role:'none',phone:'0701234567',animal_care_trained:true,responsibilities:'Djurvård',shelter:'Annat katthem'}];try{return contactDirectory()}finally{state.contacts=original}})()`,context);assert.match(contactsMarkup,/Kontakta via Messenger/);assert.match(contactsMarkup,/0701234567/);assert.match(contactsMarkup,/Djurvårdsutbildad/);assert.match(contactsMarkup,/Ordförande &lt;test&gt;/);assert.match(contactsMarkup,/Annat katthem/);
 const leadershipMarkup=vm.runInContext(`(()=>{const previous=state.leadership;state.leadership=[{id:1,name:'Utbildad styrelseperson',board_role:'chair',role:'admin',animal_care_trained:true,phone:'0701234567'},{id:2,name:'Övrig admin',board_role:'none',role:'admin',animal_care_trained:false},{id:3,name:'Utbildad volontär',board_role:'none',role:'volunteer',animal_care_trained:true}];try{return leadershipPanel()}finally{state.leadership=previous}})()`,context);assert.match(leadershipMarkup,/Djurvårdsutbildade volontärer/);assert.match(leadershipMarkup,/0701234567/);assert.match(leadershipMarkup,/Kontakta via Messenger/);assert.equal((leadershipMarkup.match(/Utbildad styrelseperson/g)||[]).length,1);assert.equal((leadershipMarkup.match(/Utbildad volontär/g)||[]).length,1);assert.equal((leadershipMarkup.match(/class="badge">Djurvårdsutbildad/g)||[]).length,2);assert.ok(leadershipMarkup.indexOf('Utbildad styrelseperson')<leadershipMarkup.indexOf('Övrig admin'));assert.ok(leadershipMarkup.indexOf('Övrig admin')<leadershipMarkup.indexOf('Utbildad volontär'));
 assert.match(vm.runInContext("messengerContact({messenger_url:'https://m.me/katthem.test'})",context),/href="https:\/\/m.me\/katthem.test"/);assert.equal(vm.runInContext("messengerContact({})",context),'Kontakta via Messenger');assert.equal(vm.runInContext("messengerContact({messenger_url:'javascript:alert(1)'})",context),'Kontakta via Messenger');assert.equal(vm.runInContext("messengerContact({messenger_url:'https://evil.example/m.me/person'})",context),'Kontakta via Messenger');
 const boardMarkup=vm.runInContext(`(()=>{const previous=state.bulletin_board;state.bulletin_board=[{id:77,title:'Dold på startsidan',body:'Finns på anslagstavlan',expires_at:Date.now()+86400000,updated_at:Date.now()},{id:78,title:'Utgången',body:'Ska inte visas',expires_at:Date.now()-1,updated_at:Date.now()}];try{return bulletinBoard()}finally{state.bulletin_board=previous}})()`,context);assert.match(boardMarkup,/Dold på startsidan/);assert.doesNotMatch(boardMarkup,/data-dismiss-news|Ska inte visas/);vm.runInContext('newsForm()',context);assert.match(elements.get('#modal').innerHTML,/Välj visningstid/);assert.doesNotMatch(elements.get('#modal').innerHTML,/value="none"/);
 const birthdays=vm.runInContext(`(()=>{const previous=state.members;state.members=[{id:1,name:'Idag',birth_date:'1990-12-31',status:'active'},{id:2,name:'Nytt år',birth_date:'1980-01-01',status:'supporting'},{id:3,name:'Utanför veckan',birth_date:'1980-01-04',status:'active'},{id:4,name:'Avslutad',birth_date:'1980-01-01',status:'ended'}];try{return birthdayEntries(new Date('2026-12-31T12:00:00'))}finally{state.members=previous}})()`,context);
 assert.equal(birthdays.length,2);assert.equal(birthdays[0].today,true);assert.equal(birthdays[1].date,'2027-01-01');
 const staffingSample=vm.runInContext(`(()=>{const original=state.slots;state.slots=[{id:20,date:'2030-05-12',start:'13:00',end:'15:00',title:'Söndag',booked:0,minimum_staff:2},{id:21,date:'2030-05-13',start:'08:00',end:'12:00',title:'Måndag',booked:0,minimum_staff:2},{id:22,date:'2030-05-18',start:'18:00',end:'20:00',title:'Sista dagen',booked:0,minimum_staff:2},{id:23,date:'2030-05-19',start:'08:00',end:'12:00',title:'Utanför perioden',booked:0,minimum_staff:2}];try{return staffingPage(new Date('2030-05-12T12:00:00'))}finally{state.slots=original}})()`,context);
 assert.match(staffingSample,/Sista dagen/);assert.doesNotMatch(staffingSample,/Utanför perioden/);assert.equal((staffingSample.match(/staffing-week-divider/g)||[]).length,2);assert.match(staffingSample,/Vecka 19/);assert.match(staffingSample,/Vecka 20/);
 vm.runInContext("recurringForm(5)",context);assert.match(elements.get('#modal').innerHTML,/Varannan vecka/);assert.match(elements.get('#modal').innerHTML,/Förhandsgranska/);
 assert.equal(vm.runInContext("experienceLabel({green_booked:1})",context),'✓ Grönmarkerad volontär bokad');
 vm.runInContext('newSlot()',context);assert.match(elements.get('#modal').innerHTML,/Skapa extra eller återkommande pass/);assert.match(elements.get('#modal').innerHTML,/slot-repeat/);assert.match(elements.get('#modal').innerHTML,/Varannan vecka/);
 // Manuals follow the signed-in role, including the shared introduction page.
 // The detailed manual is an optional script, loaded before checking its role-specific text.
 vm.runInContext(readFileSync(new URL('./public/manual.js',import.meta.url),'utf8')+'\nwindow.portalManualContent=portalManualContent;',context);
 vm.runInContext("view='info';render()",context);
 assert.match(elements.get('#app').innerHTML,/Manual för admin/);assert.ok(elements.get('#app').innerHTML.indexOf('Manual för admin')<elements.get('#app').innerHTML.indexOf('Lägga till och importera volontärer'));
 assert.match(elements.get('#app').innerHTML,/Skapa, ändra och ställa in pass/);for(const topic of ['Nyheter: publicera','Hantera volontärprofiler','Administration och bemanning','Prenumerera på mina pass','Lägga till och importera volontärer'])assert.ok(elements.get('#app').innerHTML.includes(topic));assert.equal((elements.get('#app').innerHTML.match(/registration-guide"/g)||[]).length,1);
 assert.doesNotMatch(elements.get('#app').innerHTML,/Superadmin: aktivera och kontrollera e-post/);
 fixture.user.role='superadmin';vm.runInContext('render()',context);
 assert.match(elements.get('#app').innerHTML,/Manual för superadmin/);
 assert.match(elements.get('#app').innerHTML,/Superadmin: aktivera och kontrollera e-post/);
 fixture.user.role='volunteer';vm.runInContext('render()',context);
 assert.match(elements.get('#app').innerHTML,/Manual för volontärer/);
 const volunteerManual=vm.runInContext('portalManual()',context);
 assert.doesNotMatch(volunteerManual,/Ändra rekommenderat antal deltagare|Grafisk profil och logotyp|Volontärspåse|Administration →|CSV-import|superadmin|GitHub|Byt namn på katthem/i);
 for(const topic of ['Introduktion – från första passet till godkännande','Boka ett pass','Min profil','Tillfälliga lösenord','Engagemang, introduktion och gallring'])assert.ok(volunteerManual.includes(topic));
 fixture.user.role='admin';const adminManual=vm.runInContext('portalManual()',context);assert.match(adminManual,/Ändra rekommenderat antal deltagare|Grafisk profil och logotyp/);assert.match(adminManual,/Volontärspåse/);assert.doesNotMatch(adminManual,/GitHub/i);
 fixture.user.role='superadmin';const superManual=vm.runInContext('portalManual()',context);assert.match(superManual,/Superadmin: aktivera och kontrollera e-post/);assert.doesNotMatch(superManual,/GitHub/i);fixture.user.role='volunteer';

 assert.match(elements.get('#app').innerHTML,/Bekräfta bokning/);
 assert.doesNotMatch(elements.get('#app').innerHTML,/Skapa, ändra och ställa in pass|Superadmin:|id="edit-info"|Samla in uppgifter|Nyheter: publicera/);assert.match(elements.get('#app').innerHTML,/Nyheter på startsidan/);
 const previousSlots=fixture.slots;fixture.slots=[{id:91,date:'2099-01-01',start:'13:00',end:'14:00',title:'Veterinärträff',kind:'event',booked:0,cancelled:0,extra_info:'Ta med frågor'}];
 const volunteerBoard=vm.runInContext('bulletinBoard()',context);assert.match(volunteerBoard,/Veterinärträff/);assert.match(volunteerBoard,/Visa och boka/);assert.doesNotMatch(volunteerBoard,/data-edit-event|data-action="new-event"/);
 fixture.user.role='admin';const adminBoard=vm.runInContext('bulletinBoard()',context);assert.doesNotMatch(adminBoard,/data-action="new-event"|data-edit-event/);const activityManagement=vm.runInContext('eventList(true)',context);assert.match(activityManagement,/data-action="new-event"/);assert.match(activityManagement,/data-edit-event="91"/);fixture.user.role='volunteer';fixture.slots=previousSlots;
assert.match(elements.get('#app').innerHTML,/Prenumerera på mina pass/);
 fixture.checklist={groups:[{title:'Lära känna arbetet',items:[{id:'sanitation',text:'Genomgång av sanering'}]}],checked_items:['sanitation']};
 fixture.user.green=false;vm.runInContext('render()',context);assert.match(elements.get('#app').innerHTML,/Min första tid på katthemmet/);
 fixture.user.green=true;vm.runInContext('render()',context);assert.match(elements.get('#app').innerHTML,/onboarding-checklist|data-checklist-item/);assert.match(elements.get('#app').innerHTML,/Manual för volontärer/);
 fixture.user.green=false;vm.runInContext('render()',context);assert.match(elements.get('#app').innerHTML,/data-checklist-item="sanitation" checked/);
 fixture.user.role='superadmin';fixture.portal={selected:'huskvarna',global_superadmin:true,shelters:[{id:'huskvarna',name:'Huskvarna / Jönköping'},{id:'other',name:'Annat katthem'}]};fixture.shelter={name:'Huskvarna / Jönköping'};vm.runInContext("view='admin';render()",context);assert.match(elements.get('#app').innerHTML,/portal-shelter/);assert.match(elements.get('#app').innerHTML,/data-admin-section="shelters"><summary>Hantera katthem och åtkomst<\/summary>/);assert.doesNotMatch(elements.get('#app').innerHTML,/data-admin-section="create"/);assert.match(elements.get('#app').innerHTML,/Annat katthem/);const superPriority=elements.get('#app').innerHTML;assert.ok(superPriority.indexOf('data-admin-section="backups"')<superPriority.indexOf('id="admin-communication"')); assert.ok(superPriority.indexOf('data-admin-section="shelters"')<superPriority.indexOf('id="admin-communication"'));
 fixture.portal.global_superadmin=false;fixture.user.role='admin';vm.runInContext('render()',context);assert.doesNotMatch(elements.get('#app').innerHTML,/data-action="manage-shelters"/);delete fixture.portal;



});

test('Gmail-inställningar: kryptering, beständighet, testmejl och säkra fel',async()=>{
 const dataDir=mkdtempSync(path.join(tmpdir(),'katthem-mail-test-')),password=smtpFixture,messages=[],options=[];
 const fakeTransport=opts=>{options.push(opts);return {sendMail:async message=>{messages.push(message)},close(){}}};
 const config={dataDir,defaultUrl:'https://katthem.example.se',production:true,createTransport:fakeTransport};
 try{
  const service=createEmailSettings(config);assert.equal(service.status().configured,false);
  assert.throws(()=>service.save({gmail_address:'test@gmail.com',app_password:'short',app_url:'https://katthem.example.se',enabled:true}),/16/);
  assert.throws(()=>service.save({gmail_address:'test@gmail.com',app_password:password,app_url:'http://katthem.example.se',enabled:true}),/HTTPS/);
  const saved=service.save({gmail_address:'test@gmail.com',app_password:smtpFixture.match(/.{4}/g).join(' '),app_url:'https://katthem.example.se',enabled:false});assert.equal(saved.password_saved,true);assert.equal(service.status().configured,false);
  assert.ok(!readFileSync(path.join(dataDir,'email-settings.json'),'utf8').includes(password));assert.equal(readFileSync(path.join(dataDir,'email-secret.key')).length,32);
  await service.test('recipient@example.se');assert.equal(messages.length,1);assert.equal(options[0].host,'smtp.gmail.com');assert.equal(options[0].secure,true);assert.equal(options[0].port,465);assert.equal(options[0].auth.pass,password);assert.equal(messages[0].to,'recipient@example.se');
  assert.match(messages[0].text,/No-reply: Det här mejlet kan inte besvaras/);
  const restarted=createEmailSettings(config);restarted.save({gmail_address:'test@gmail.com',app_password:'',app_url:'https://katthem.example.se',enabled:true});assert.equal(restarted.status().configured,true);
  const beforeLocal=messages.length;await restarted.send({to:'TEMP@KATTHEM.LOCAL',subject:'Lokal',text:'Ska inte skickas'});await restarted.test('test@katthem.local');assert.equal(messages.length,beforeLocal);
  await restarted.send({to:'recipient@example.se',subject:'Påminnelse',text:'Ditt pass börjar snart',key:'reminder-test',attachments:[{filename:'test.csv',content:'id;namn',contentType:'text/csv; charset=utf-8'}]});assert.equal(messages.length,2);assert.ok(messages[1].messageId);assert.equal(messages[1].attachments[0].filename,'test.csv');assert.equal(messages[1].attachments[0].content,'id;namn');const csvSettings=restarted.save({gmail_address:'test@gmail.com',app_password:'',app_url:'https://katthem.example.se',enabled:true,csv_enabled:true,csv_interval:'monthly'});assert.equal(csvSettings.csv_enabled,true);assert.equal(csvSettings.csv_interval,'monthly');assert.equal(createEmailSettings(config).settings().csv_enabled,true);assert.throws(()=>restarted.save({gmail_address:'test@gmail.com',app_password:'',app_url:'https://katthem.example.se',enabled:false,csv_enabled:true}),/Aktivera Gmail/);
  assert.throws(()=>restarted.save({gmail_address:'other@gmail.com',app_password:'',app_url:'https://katthem.example.se',enabled:true}),/nytt applösenord/);
  await assert.rejects(()=>restarted.test('invalid'),/mottagaradress/);
  const broken=createEmailSettings({...config,createTransport:()=>({sendMail:async()=>{throw Object.assign(Error('secret '+password),{code:'EAUTH'})},close(){}})});
  await assert.rejects(()=>broken.test('recipient@example.se'),error=>error.status===502&&/nekade inloggningen/.test(error.message)&&!error.message.includes(password));
 }finally{rmSync(dataDir,{recursive:true,force:true})}
});

test('Gmail-formulär: sparat lösenord visas inte och testknapp kräver sparade uppgifter',async()=>{
 const elements=new Map(),settings={gmail_address:'katthem@gmail.com',app_url:'https://katthem.example.se',enabled:false,password_saved:false};
 const makeElement=()=>({innerHTML:'',style:{},querySelectorAll:()=>[],querySelector:()=>({}),showModal(){this.open=true},close(){this.open=false}});
 const document={addEventListener(){},querySelector(selector){if(!elements.has(selector))elements.set(selector,makeElement());return elements.get(selector)}};
 const context=vm.createContext({document,Date,setTimeout,setInterval:()=>0,clearInterval:()=>{},URL,URLSearchParams,window:{location:{hash:''},addEventListener(){},scrollTo(){},scrollY:0},FormData:class{},fetch:async url=>url==='/api/state'?new Promise(()=>{}):{ok:true,json:async()=>settings}});
 vm.runInContext(readFileSync(new URL('./public/presence.js',import.meta.url),'utf8')+'\n'+readFileSync(new URL('./public/schedule-view.js',import.meta.url),'utf8')+'\n'+readFileSync(new URL('./public/app.js',import.meta.url),'utf8'),context);vm.runInContext("state={user:{email:'admin@example.se'}}",context);
 await vm.runInContext('emailSettingsDialog()',context);assert.match(elements.get('#modal').innerHTML,/Gmail-applösenord/);assert.match(elements.get('#modal').innerHTML,/<button disabled>Skicka testmejl/);
 settings.password_saved=true;await vm.runInContext('emailSettingsDialog()',context);assert.match(elements.get('#modal').innerHTML,/Aktivera automatiska CSV-utskick/);assert.match(elements.get('#modal').innerHTML,/Varje månad/);assert.match(elements.get('#modal').innerHTML,/Senast skickat/);assert.match(elements.get('#modal').innerHTML,/Ett applösenord finns sparat/);assert.doesNotMatch(elements.get('#modal').innerHTML,/<button disabled>Skicka testmejl/);assert.doesNotMatch(elements.get('#modal').innerHTML,/name="app_password"[^>]*value=/);
});

test('Uppgradera ursprungligt schema: behåll bokningar och anpassade pass, inga dubbletter',()=>{
 const db=new DatabaseSync(':memory:');
 db.exec("PRAGMA foreign_keys=ON;CREATE TABLE slots(id INTEGER PRIMARY KEY,date TEXT,start TEXT,end TEXT,title TEXT,capacity INTEGER,note TEXT,cancelled INTEGER,kind TEXT);CREATE TABLE bookings(id INTEGER PRIMARY KEY,user_id INTEGER,slot_id INTEGER REFERENCES slots(id));CREATE TABLE migrations(name TEXT PRIMARY KEY);");
 const insert=db.prepare('INSERT INTO slots VALUES(?,?,?,?,?,2,?,?,?)');
 insert.run(1,'2099-02-08','08:00','10:00','Morgonpass','Mat, rent vatten och en lugn start för katterna.',0,'regular');
 insert.run(2,'2099-02-08','17:00','19:00','Kvällspass','Mat, städning och en stunds sällskap.',0,'regular');
 insert.run(3,'2099-02-01','17:00','19:00','Inställt – öppet hus','Öppet hus första söndagen i månaden. Passet 16–18 är inställt.',1,'regular');
 insert.run(4,'2099-02-08','08:00','10:00','Morgonpass','Egen information',0,'regular');
 insert.run(5,'2099-02-08','17:00','19:00','Veterinärbesök','Mat, städning och en stunds sällskap.',0,'event');
 insert.run(6,'2099-02-08','16:00','18:00','Extra eftermiddag','Egen information',0,'regular');
 db.prepare('INSERT INTO bookings VALUES(1,42,2)').run();
 const rules=(date,start,end,title,note)=>start==='18:00'?{title:'Socialiseringsgruppen',note:'Socialiseringsträning',cancelled:0}:date==='2099-02-01'&&start==='16:00'?{title:'Inställt – öppet hus',note:'Öppet hus',cancelled:1}:{title,note,cancelled:0};
 try{
  assert.equal(upgradeDefaultShifts(db,rules),true);assert.equal(db.prepare('SELECT end FROM slots WHERE id=1').get().end,'12:00');assert.equal(db.prepare('SELECT start FROM slots WHERE id=2').get().start,'18:00');assert.equal(db.prepare('SELECT title FROM slots WHERE id=3').get().title,'Socialiseringsgruppen');assert.equal(db.prepare('SELECT cancelled FROM slots WHERE id=3').get().cancelled,0);
  assert.equal(db.prepare('SELECT slot_id FROM bookings WHERE id=1').get().slot_id,2);assert.equal(db.prepare('SELECT end FROM slots WHERE id=4').get().end,'10:00');assert.equal(db.prepare('SELECT start FROM slots WHERE id=5').get().start,'17:00');assert.equal(db.prepare("SELECT COUNT(*) n FROM slots WHERE date='2099-02-08' AND start='16:00'").get().n,1);assert.equal(db.prepare("SELECT cancelled FROM slots WHERE date='2099-02-01' AND start='16:00'").get().cancelled,1);
  const count=db.prepare('SELECT COUNT(*) n FROM slots').get().n;assert.equal(upgradeDefaultShifts(db,rules),false);assert.equal(db.prepare('SELECT COUNT(*) n FROM slots').get().n,count);
 }finally{db.close()}
});

test('Roller: admin och superadmin delar verksamhetsbehörighet men kontoskydd skiljer',()=>{
 const volunteer={role:'volunteer'},admin={role:'admin'},superadmin={role:'superadmin'};
 assert.equal(isAdmin(volunteer),false);assert.equal(isAdmin(admin),true);assert.equal(isAdmin(superadmin),true);assert.equal(isSuperAdmin(admin),false);assert.equal(isSuperAdmin(superadmin),true);
 assert.equal(canManageAccount(admin,volunteer),true);assert.equal(canManageAccount(admin,admin),false);assert.equal(canManageAccount(admin,superadmin),false);assert.equal(canManageAccount(superadmin,admin),true);assert.equal(canManageAccount(superadmin,superadmin),true);
});

test('Admins och superadmins är gröna även utan genomförda pass',()=>{assert.equal(isGreen({role:'admin'},0),true);assert.equal(isGreen({role:'superadmin'},0),true);assert.equal(isGreen({role:'volunteer'},9,true),false);assert.equal(isGreen({role:'volunteer'},10,true),true);assert.equal(isGreen({role:'volunteer'},100,false),false);assert.equal(isGreen({role:'volunteer',green_manual:true},0,false),false);assert.equal(isGreen({role:'volunteer',green_manual:true},0,true),true);assert.equal(isGreen({role:'volunteer',green_manual:1},9,true),true);assert.equal(isGreen({role:'volunteer',green_manual:0},9,true),false)});

test('Volontärer: profiler, status, styrelseansvar, unika e-postadresser och samtidighet',()=>{
 const db=new DatabaseSync(':memory:');db.exec('CREATE TABLE users(id INTEGER PRIMARY KEY,name TEXT,email TEXT UNIQUE)');try{
 const members=createMembers(db),data={name:'Testmedlem',email:'member@example.se',phone:'0701234567',address:'Testgatan 1',member_number:'M001',member_since:'2026-01-01',status:'active',board_role:'chair',board_title:'',responsibilities:'Inköp och volontärsamordning',note:'Övrig information'};
 const id=members.save(null,data);assert.equal(members.list()[0].board_role,'chair');assert.equal(members.list()[0].responsibilities,'Inköp och volontärsamordning');
 members.save(id,{...data,status:'supporting',board_role:'other',board_title:'Arbetsgruppsledare',revision:0});assert.equal(members.list()[0].status,'supporting');assert.equal(members.list()[0].board_title,'Arbetsgruppsledare');
 assert.throws(()=>members.save(id,{...data,revision:0}),error=>error.status===409);assert.throws(()=>members.save(null,data),/profil med denna e-post finns redan/);
 for(const change of [{name:''},{email:'invalid'},{birth_date:'2026-02-30'},{birth_date:'2026-99-99'},{status:'admin'},{board_role:'other',board_title:''}])assert.throws(()=>members.save(null,{...data,member_number:'',...change}),error=>error.status===400);
 assert.throws(()=>members.save(999,{...data,revision:0}),error=>error.status===404);
 }finally{db.close()}
});

test('Medlemssidan: profiler och styrelseroll visas lokalt för admin',()=>{
 const elements=new Map(),element=()=>({innerHTML:'',style:{},querySelectorAll:()=>[],querySelector:()=>({}),showModal(){this.open=true},close(){this.open=false}});
 const document={addEventListener(){},querySelector(selector){if(['#password-form','#send-reminders','#email-settings','#manual-search'].includes(selector))return null;if(!elements.has(selector))elements.set(selector,element());return elements.get(selector)}};
 const fixture={user:{id:1,name:'Admin',email:'admin@example.se',role:'admin'},users:[],slots:[],bookings:[],members_enabled:true,members:[{id:1,name:'Testmedlem',email:'member@example.se',phone:'0701234567',address:'Testgatan 1',member_number:'M001',member_since:'2026-01-01',status:'active',board_role:'secretary',board_title:'',responsibilities:'Inköp <test>',note:'Test',updated_at:Date.now(),revision:0}]};
 const context=vm.createContext({document,Date,setTimeout,setInterval:()=>0,clearInterval:()=>{},URL,URLSearchParams,window:{location:{hash:''},addEventListener(){},scrollTo(){},scrollY:0},fixture,fetch:()=>new Promise(()=>{}),FormData:class{}});vm.runInContext(readFileSync(new URL('./public/presence.js',import.meta.url),'utf8')+'\n'+readFileSync(new URL('./public/schedule-view.js',import.meta.url),'utf8')+'\n'+readFileSync(new URL('./public/app.js',import.meta.url),'utf8'),context);vm.runInContext("state=fixture;view='members';render()",context);
 assert.match(elements.get('#app').innerHTML,/data-view="members"/);assert.match(elements.get('#app').innerHTML,/Sekreterare/);assert.match(elements.get('#app').innerHTML,/Inköp &lt;test&gt;/);
 vm.runInContext('memberProfile(1)',context);assert.doesNotMatch(elements.get('#modal').innerHTML,/Testgatan 1|Medlemsnummer|Medlem sedan/);
 vm.runInContext('memberForm(1)',context);assert.match(elements.get('#modal').innerHTML,/Engagemang, introduktion och gallring/);assert.doesNotMatch(elements.get('#modal').innerHTML,/<select name="status"/);assert.match(elements.get('#modal').innerHTML,/profile-form-grid/);assert.match(elements.get('#modal').innerHTML,/Kontakt, katthem och inloggning/);assert.match(elements.get('#modal').innerHTML,/Uppdrag och övrig volontärsinformation/);for(const field of ['name','email','phone','messenger_url','shelter','birth_date','account_role','account_password','account_active','account_green','status','board_role','board_title','animal_care_trained','responsibilities','note'])assert.ok(elements.get('#modal').innerHTML.includes('name='+JSON.stringify(field))); assert.match(elements.get('#modal').innerHTML,/Ytterligare ansvarsområden/);
 // A transferred account still has a historical profile; hiding its card must not imply a duplicate.
 fixture.users=[{id:7,name:'Flyttad',email:'moved@example.se',transfer_retired:true}];fixture.members.push({id:7,user_id:7,name:'Flyttad',email:'moved@example.se',status:'ended',board_role:'none'});vm.runInContext("view='members';render()",context);assert.doesNotMatch(elements.get('#app').innerHTML,/Konton som saknar kopplad/);
 fixture.users.push({id:8,name:'Saknad <profil>',email:'missing@example.se'});vm.runInContext("render()",context);assert.match(elements.get('#app').innerHTML,/Konton som saknar kopplad volontärsprofil: Saknad &lt;profil&gt; \(missing@example.se\)/);
 fixture.users[1].engagement={status:'purged'};vm.runInContext("render()",context);assert.doesNotMatch(elements.get('#app').innerHTML,/Konton som saknar kopplad/);
 fixture.user.role='volunteer';fixture.members=undefined;fixture.users=[];fixture.leadership=[{id:9,name:'Synlig ordförande',board_role:'chair',board_title:'',role:'admin'}];vm.runInContext("view='members';render()",context);assert.match(elements.get('#app').innerHTML,/Synlig ordförande/);assert.doesNotMatch(elements.get('#app').innerHTML,/member-search|member-card|data-new-member|member@example.se/);
});

test('Städschema: rätt uppgift per veckodag och gemensamma uppgifter på alla pass',()=>{
 const element=()=>({innerHTML:'',style:{}}),document={addEventListener(){},querySelector:()=>element()};const context=vm.createContext({document,Date,setTimeout,setInterval:()=>0,clearInterval:()=>{},URL,URLSearchParams,window:{location:{hash:''},addEventListener(){},scrollTo(){},scrollY:0},fetch:()=>new Promise(()=>{})});vm.runInContext(readFileSync(new URL('./public/presence.js',import.meta.url),'utf8')+'\n'+readFileSync(new URL('./public/schedule-view.js',import.meta.url),'utf8')+'\n'+readFileSync(new URL('./public/app.js',import.meta.url),'utf8'),context);
 const expected=['rum 1 och 2','rum 4 och 5','entrén, tvättrum/toalett och städskrubbar','kontoret, valvet, gången genom katthemmet samt omklädningsrum','rum 6','rum 3 och 7','köket och se över karantänen'];
 for(let day=0;day<7;day++){const date='2026-10-'+String(26+day).padStart(2,'0');const actualDate=day<6?date:'2026-11-01';const task=vm.runInContext('cleaningInfo('+JSON.stringify(actualDate)+')',context);assert.ok(task.weekly.includes(expected[day]));assert.equal(task.daily,'Se över om något behöver städas. Töm återvinningen.');assert.match(vm.runInContext('cleaningNote('+JSON.stringify(actualDate)+')',context),/Dagens städning/)}
 vm.runInContext("state={shift_routines:{daily:'Ny daglig text',weekly:['Sön','Mån','Tis','Ons','Tor','Fre','Lör']}}",context);assert.equal(vm.runInContext("cleaningInfo('2026-10-26').weekly",context),'Mån');assert.equal(vm.runInContext("cleaningInfo('2026-10-26').daily",context),'Ny daglig text');
 vm.runInContext("state.shift_routines.temporary={start:'2026-10-26',end:'2026-10-27',daily:'Tillfällig text',weekly:['TSön','TMån','TTis','TOns','TTor','TFre','TLör']}",context);
 for(const [date,expected] of [['2026-10-25',false],['2026-10-26',true],['2026-10-27',true],['2026-10-28',false]]){assert.equal(vm.runInContext('cleaningInfo('+JSON.stringify(date)+').temporary',context),expected);assert.equal(vm.runInContext('cleaningInfo('+JSON.stringify(date)+').daily',context),expected?'Tillfällig text':'Ny daglig text')}
 assert.match(vm.runInContext("cleaningNote('2026-10-26')",context),/Tillfälliga rutiner/);

});

test('Dörrkod: inloggade ser koden, endast admin och superadmin ser redigering',()=>{
 const elements=new Map(),element=()=>({innerHTML:'',style:{}}),document={addEventListener(){},querySelector(s){if(!elements.has(s))elements.set(s,element());return elements.get(s)}};
 const context=vm.createContext({document,Date,setTimeout,setInterval:()=>0,clearInterval:()=>{},URL,URLSearchParams,window:{location:{hash:''},addEventListener(){},scrollTo(){},scrollY:0},fetch:()=>new Promise(()=>{})});vm.runInContext(readFileSync(new URL('./public/presence.js',import.meta.url),'utf8')+'\n'+readFileSync(new URL('./public/schedule-view.js',import.meta.url),'utf8')+'\n'+readFileSync(new URL('./public/app.js',import.meta.url),'utf8'),context);
 for(const role of ['volunteer','admin','superadmin']){context.fixture={user:{role},door_code:{code:'0042#<test>',revision:0}};vm.runInContext('state=fixture',context);const html=vm.runInContext('doorCodePanel()',context);assert.match(html,/0042#&lt;test&gt;/);assert.equal(html.includes('id="edit-door-code"'),role!=='volunteer')}
});

test('Publicering: Kattinfo saknas, medlemmar och städning finns utan kalendertext',()=>{const source=readFileSync(new URL('./public/app.js',import.meta.url),'utf8');assert.doesNotMatch(source,/function kattinfoPage|kattinfo_enabled|0\.x\.001|LOKALT FÖRSLAG/);assert.match(source,/function membersPage/);assert.doesNotMatch(source,/<h3>\$\{esc\(s.title\)\}<\/h3>\$\{cleaningNote/);assert.match(source,/bemanningsgrupp i Messenger/);assert.doesNotMatch(source,/Kontakta administratören/)});

test('E-postinställningar: atomiskt sparande tål tillfälliga Windows-lås och bevarar gammal fil vid fel',async()=>{
 const {writeEmailSettings}=await import('./email-settings.mjs');let target='old',temp=null,attempts=0,pauses=0;
 const io={write:(file,data,options)=>{assert.equal(options.flag,'wx');temp=data},rename:()=>{if(attempts++<2)throw Object.assign(Error('locked'),{code:'EPERM'});target=temp;temp=null},remove:()=>{temp=null},pause:()=>{pauses++}};
 writeEmailSettings('fake.json','new',io);assert.equal(target,'new');assert.equal(attempts,3);assert.equal(pauses,2);
 target='old';attempts=0;io.rename=()=>{attempts++;throw Object.assign(Error('locked'),{code:'EACCES'})};assert.throws(()=>writeEmailSettings('fake.json','new',io),{code:'EACCES'});assert.equal(attempts,6);assert.equal(target,'old');assert.equal(temp,null);
 attempts=0;io.rename=()=>{attempts++;throw Object.assign(Error('disk'),{code:'ENOSPC'})};assert.throws(()=>writeEmailSettings('fake.json','new',io),{code:'ENOSPC'});assert.equal(attempts,1);assert.equal(target,'old');
});

test('Uppföljningsgräns: standard 30, lokalt sparande, revisionsskydd och omräkning',()=>{
 const db=new DatabaseSync(':memory:'),other=new DatabaseSync(':memory:');try{
 const settings=createActivitySettings(db);assert.equal(settings.get().inactive_days,30);assert.equal(createActivitySettings(other).get().inactive_days,30);
 const now=new Date('2030-01-31T12:00:00Z'),last=now.getTime()-40*86400000,user={role:'volunteer',active:1,created_at:last};assert.equal(isInactive(user,last,now,settings.get().inactive_days),true);
 settings.save({inactive_days:60,revision:0});assert.equal(createActivitySettings(db).get().inactive_days,60);assert.equal(isInactive(user,last,now,settings.get().inactive_days),false);assert.equal(createActivitySettings(other).get().inactive_days,30);
 assert.throws(()=>settings.save({inactive_days:90,revision:0}),{status:409});for(const inactive_days of [0,20,45,91,366,1.5,'30'])assert.throws(()=>settings.save({inactive_days,revision:1}),{status:400});
 }finally{db.close();other.close()}
});


test('Uppföljning: äldre gränser anpassas en gång till fasta alternativ',()=>{const db=new DatabaseSync(':memory:');try{createActivitySettings(db);for(const [before,after] of [[15,30],[45,60],[75,90],[120,90]]){db.prepare('UPDATE activity_settings SET inactive_days=?,revision=0').run(before);assert.deepEqual({...createActivitySettings(db).get()},{inactive_days:after,revision:1});assert.equal(createActivitySettings(db).get().revision,1)}for(const days of [30,60,90]){db.prepare('UPDATE activity_settings SET inactive_days=?,revision=7').run(days);assert.deepEqual({...createActivitySettings(db).get()},{inactive_days:days,revision:7})}}finally{db.close()}});


test('Gemensam mejlleverantör stoppar .local före Resend men skickar till vanliga adresser',async()=>{
 const dataDir=mkdtempSync(path.join(tmpdir(),'katthem-local-mail-'));let requests=0;
 try{const service=createEmailSettings({dataDir,fallback:{apiKey:'test',from:'portal@example.se',appUrl:'https://portal.example.se'},fetchImpl:async()=>{requests++;return {ok:true}}});assert.deepEqual(await service.send({to:' TEMP@HEM.LOCAL ',subject:'Test',text:'Text'}),{skipped:true});assert.equal(requests,0);await service.send({to:'person@example.se',subject:'Test',text:'Text'});assert.equal(requests,1)}finally{rmSync(dataDir,{recursive:true,force:true})}
});


test('Svaradress: Gmail och Resend får Reply-To och svarbar text utan ändrad avsändaradress',async()=>{
 const dataDir=mkdtempSync(path.join(tmpdir(),'katthem-reply-to-')),messages=[];try{
 const service=createEmailSettings({dataDir,production:true,createTransport:()=>({sendMail:async m=>messages.push(m),close(){}})});service.save({gmail_address:'sender@gmail.com',app_password:smtpFixture,app_url:'https://portal.example',enabled:true});
 await service.send({to:'person@example.se',subject:'Intresse',text:'Välkommen',replyTo:'varnamo@djurensvanner.se'});assert.equal(messages[0].replyTo,'varnamo@djurensvanner.se');assert.equal(messages[0].from.address,'sender@gmail.com');assert.ok(!messages[0].from.name.includes('no-reply'));assert.match(messages[0].text,/Svara på detta mejl/);assert.ok(!messages[0].text.includes('kan inte besvaras'));
 await service.send({to:'person@example.se',subject:'Övrigt',text:'Text'});assert.equal(messages[1].replyTo,undefined);assert.match(messages[1].text,/kan inte besvaras/);await assert.rejects(service.send({to:'person@example.se',subject:'Fel',text:'Text',replyTo:'bad\r\nBcc: other@example.se'}),/svaradress/);assert.equal(messages.length,2);
 const otherDir=mkdtempSync(path.join(tmpdir(),'katthem-reply-fallback-'));try{let body;const fallback=createEmailSettings({dataDir:otherDir,fallback:{apiKey:'test',from:'portal@example.se',appUrl:'https://portal.example'},fetchImpl:async(url,options)=>{body=JSON.parse(options.body);return {ok:true}}});await fallback.send({to:'person@example.se',subject:'Intresse',text:'Välkommen',replyTo:'varnamo@djurensvanner.se'});assert.equal(body.reply_to,'varnamo@djurensvanner.se');assert.ok(!body.text.includes('kan inte besvaras'))}finally{rmSync(otherDir,{recursive:true,force:true})}
 }finally{rmSync(dataDir,{recursive:true,force:true})}
});
