import {staffingDisplayNames} from './display.mjs';
import {createGreenCancellationAlerts} from './green-cancellation-alerts.mjs';
import {externalEventCount} from './community.mjs';
import {createCancellationStats} from './cancellation-stats.mjs';
import {createAcademy} from './academy.mjs';
import {setAdultConfirmation} from './adult-confirmation.mjs';
import {createLocalHistoryRetention,retainedCredits} from './history-retention.mjs';
import {createSlideshow} from './slideshow.mjs';
import {createVolunteerRegistration} from './registration.mjs';
import {sharedEventStats} from './shared-event-stats.mjs';
import {eventStaffing,assertEventCapacity} from './event-staffing.mjs';
import {createRoutineReminders} from './routine-reminders.mjs';
import {createAgePolicy} from './age-policy.mjs';
import {createPresence} from './presence.mjs';
import {createBookingSettings} from './booking-settings.mjs';
import {scheduleData as baseScheduleData,scheduleRange} from './schedule-data.mjs';
import {initPasswordPolicy,requiresPasswordChange,setPasswordChange,temporaryPassword} from './password-policy.mjs';
import {createBranding} from './branding.mjs';
import {createEngagement} from './engagement.mjs';
import {resolveShelter} from './shelter.mjs';
import {createRecurringBookings} from './recurring.mjs';
import {createNews} from './news.mjs';
import {createCsvExports} from './csv-exports.mjs';
import {createVolunteers} from './volunteers.mjs';
import {checklistGroups,createChecklist} from './checklist.mjs';
import {createSchedule,createAutomaticScheduleSettings,socialOnDate,applyHuskvarnaSocialFinish,createVolunteerIntroductionSchedule,meetingDate,migrateMeetingTime} from './schedule.mjs';
import {createNotifications} from './notifications.mjs';
import {createPasswordReset} from './password-reset.mjs';
import {calendarEvent,calendarEvents} from './calendar.mjs';
import http from 'node:http';
import {createMembers} from './members.mjs';
import { isAdmin,isSuperAdmin,isCoordinator,canManageBookings,canManageAccount,isGreen,summarizeVolunteerStatus,hasIntroductionStarted,manualParticipants } from './roles.mjs';
import { upgradeDefaultShifts } from './schedule-upgrade.mjs';
import {createBulkMail} from './bulk-mail.mjs';
import { createEmailSettings, emailSettingsStore } from './email-settings.mjs';
import { isInactive,createActivitySettings,createActivityFollowup } from './activity.mjs';
import { createReminders } from './reminders.mjs';
import { parseVolunteersCsv } from './csv-import.mjs';
import { DatabaseSync } from 'node:sqlite';
import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { readFileSync, mkdirSync, existsSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const root=path.dirname(fileURLToPath(import.meta.url));
if(process.env.NODE_ENV==='production'&&!process.env.PORTAL_SHELTER_ID)throw Error('Starta portal.mjs för isolerad drift med flera katthem.');
const production=process.env.NODE_ENV==='production';
const host=process.env.HOST||'127.0.0.1';
const appOrigin=process.env.APP_URL?new URL(process.env.APP_URL).origin:null;
if(production&&(!appOrigin||!appOrigin.startsWith('https://')))throw new Error('Production requires APP_URL with an HTTPS origin.');
const cookieOptions=`HttpOnly; SameSite=Strict; Path=/${production?'; Secure':''}`;
// Keep SQLite on a local disk when the Windows checkout is on a network share.
const networkCheckout=process.platform==='win32'&&root.startsWith('\\');
const defaultDataDir=networkCheckout&&process.env.LOCALAPPDATA?path.join(process.env.LOCALAPPDATA,'Katthem','data'):path.join(root,'data');
const dataDir=process.env.DATA_DIR||defaultDataDir;
if(!process.env.DATA_DIR&&dataDir!==path.join(root,'data')&&!existsSync(path.join(dataDir,'katthem.sqlite'))&&existsSync(path.join(root,'data','katthem.sqlite')))throw new Error('Stoppa appen och kopiera den befintliga data-mappen till '+dataDir+' innan du startar igen.');
mkdirSync(dataDir,{recursive:true});
const db=new DatabaseSync(path.join(dataDir,'katthem.sqlite'));
db.exec(`PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,name TEXT NOT NULL,email TEXT UNIQUE NOT NULL,password TEXT NOT NULL,role TEXT NOT NULL DEFAULT 'volunteer',active INTEGER NOT NULL DEFAULT 1); CREATE TABLE IF NOT EXISTS slots(id INTEGER PRIMARY KEY,date TEXT NOT NULL,start TEXT NOT NULL,end TEXT NOT NULL,title TEXT NOT NULL,capacity INTEGER NOT NULL,note TEXT NOT NULL DEFAULT ''); CREATE TABLE IF NOT EXISTS bookings(id INTEGER PRIMARY KEY,user_id INTEGER NOT NULL REFERENCES users(id),slot_id INTEGER NOT NULL REFERENCES slots(id) ON DELETE CASCADE,UNIQUE(user_id,slot_id)); CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,user_id INTEGER REFERENCES users(id),expires INTEGER);`);
if(!db.prepare('PRAGMA table_info(users)').all().some(c=>c.name==='last_login_at'))db.exec('ALTER TABLE users ADD COLUMN last_login_at INTEGER');
const portalRegistry=process.env.PORTAL_REGISTRY_PATH?new DatabaseSync(process.env.PORTAL_REGISTRY_PATH,{readOnly:true}):null;
portalRegistry?.exec('PRAGMA busy_timeout=5000');
const currentShelterName=()=>portalRegistry?.prepare('SELECT name FROM shelters WHERE id=?').get(process.env.PORTAL_SHELTER_ID)?.name||process.env.PORTAL_SHELTER_NAME||'Katthemmet';
const members=createMembers(db);
const academy=createAcademy(db);
const slideshow=createSlideshow(db,dataDir);
if(!db.prepare('PRAGMA table_info(slots)').all().some(c=>c.name==='manual_names'))db.exec("ALTER TABLE slots ADD COLUMN manual_names TEXT NOT NULL DEFAULT ''");
const volunteers=createVolunteers(db,members,hash,{onCreated:id=>passwordReset.enqueueWelcome(id)});
const news=createNews(db);
const bookingSettings=createBookingSettings(db);
function sharedIdentity(uid){const home=process.env.PORTAL_SHELTER_ID;return portalRegistry?.prepare('SELECT source,user_id FROM shadows WHERE target=? AND local_id=?').get(home,uid)||{source:home,user_id:uid}}
function sharedOverlap(uid,slot){if(!portalRegistry?.prepare("SELECT 1 FROM sqlite_master WHERE name='shared_events'").get())return false;const person=sharedIdentity(uid);return Boolean(portalRegistry.prepare('SELECT 1 FROM shared_event_bookings b JOIN shared_events e ON e.id=b.event_id WHERE b.source=? AND b.user_id=? AND e.cancelled=0 AND e.date=? AND e.start<? AND e.end>?').get(person.source,person.user_id,slot.date,slot.end,slot.start));}
function assertSharedOverlap(uid,slot,confirmed){if(!confirmed&&sharedOverlap(uid,slot))fail('Passet överlappar ett gemensamt event. Vill du boka ändå?',409,'OVERLAPPING_BOOKING');}
const recurring=createRecurringBookings(db,{recommendedLimit:()=>bookingSettings.get().recommended_limit,extraOverlap:sharedOverlap});
db.exec('CREATE TABLE IF NOT EXISTS calendar_subscriptions(user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,token TEXT NOT NULL UNIQUE)');
db.exec("CREATE TABLE IF NOT EXISTS door_access(id INTEGER PRIMARY KEY CHECK(id=1),code TEXT NOT NULL DEFAULT '',revision INTEGER NOT NULL DEFAULT 0,updated_at INTEGER);INSERT OR IGNORE INTO door_access(id) VALUES(1);");
if(!db.prepare('PRAGMA table_info(users)').all().some(c=>c.name==='carried_shifts'))db.exec('ALTER TABLE users ADD COLUMN carried_shifts INTEGER NOT NULL DEFAULT 0');
if(!db.prepare('PRAGMA table_info(users)').all().some(c=>c.name==='carried_green_shifts'))db.exec('ALTER TABLE users ADD COLUMN carried_green_shifts INTEGER');
if(!db.prepare('PRAGMA table_info(users)').all().some(c=>c.name==='green_manual'))db.exec('ALTER TABLE users ADD COLUMN green_manual INTEGER NOT NULL DEFAULT 0');
if(!db.prepare('PRAGMA table_info(users)').all().some(c=>c.name==='created_at')){
 db.exec('ALTER TABLE users ADD COLUMN created_at INTEGER NOT NULL DEFAULT 0');db.prepare('UPDATE users SET created_at=?').run(Date.now());
}
if(!db.prepare('PRAGMA table_info(slots)').all().some(c=>c.name==='archived_at'))db.exec('ALTER TABLE slots ADD COLUMN archived_at INTEGER');
if(!db.prepare('PRAGMA table_info(slots)').all().some(c=>c.name==='kind'))db.exec("ALTER TABLE slots ADD COLUMN kind TEXT NOT NULL DEFAULT 'regular'");
if(!db.prepare('PRAGMA table_info(slots)').all().some(c=>c.name==='extra_info'))db.exec("ALTER TABLE slots ADD COLUMN extra_info TEXT NOT NULL DEFAULT ''");
if(!db.prepare('PRAGMA table_info(slots)').all().some(c=>c.name==='event_required'))db.exec('ALTER TABLE slots ADD COLUMN event_required INTEGER NOT NULL DEFAULT 2');
// capacity=0 means unlimited; regular shifts need at least two volunteers.
const automaticSchedule=createAutomaticScheduleSettings(db);
function sundayRules(date,start,end,title,note=''){
 if(!socialOnDate(automaticSchedule.get(),date))return {title,note,cancelled:0};
 const day=new Date(date+'T12:00:00');
 const sunday=day.getDay()===0;
 if(sunday&&start==='16:00'&&(end==='18:00'||end==='20:00'))return {title:'Socialiseringsgruppen',note:'Ordinarie uppgifter och en stunds socialiseringsträning med katterna. Anmäl dig gärna till passet.',cancelled:0,start:'16:00',end:'18:00'};
 if(sunday&&start==='18:00'&&end==='20:00')return {title:'Socialiseringsgruppen',note:'Ordinarie uppgifter och en stunds socialiseringsträning med katterna. Anmäl dig gärna till passet.',cancelled:0};
 return {title,note,cancelled:0};
}
if(!db.prepare('PRAGMA table_info(slots)').all().some(c=>c.name==='cancelled')){
 if(db.prepare('SELECT COUNT(*) n FROM slots').get().n&&!existsSync(path.join(dataDir,'schema-v1-backup.sqlite')))db.prepare('VACUUM INTO ?').run(path.join(dataDir,'schema-v1-backup.sqlite'));
 db.exec('BEGIN IMMEDIATE');
 try{
 db.exec('ALTER TABLE slots ADD COLUMN cancelled INTEGER NOT NULL DEFAULT 0; UPDATE slots SET capacity=0;');
 const update=db.prepare('UPDATE slots SET title=?,note=?,cancelled=? WHERE id=?');
 for(const slot of db.prepare('SELECT * FROM slots').all()){
  const rule=sundayRules(slot.date,slot.start,slot.end,slot.title,slot.note);
  update.run(rule.title,rule.note,rule.cancelled,slot.id);
 }
 db.exec('COMMIT');
 }catch(e){db.exec('ROLLBACK');throw e}
}
function hash(p){const salt=randomBytes(16).toString('hex');return salt+':'+scryptSync(p,salt,64).toString('hex')}
function verify(p,h){const [s,k]=h.split(':');return timingSafeEqual(scryptSync(p,s,64),Buffer.from(k,'hex'))}
function localDate(d){return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`}
if(!process.env.EMPTY_SHELTER&&!db.prepare('SELECT id FROM users LIMIT 1').get()){
 const admin=randomBytes(9).toString('base64url'), volunteer=randomBytes(9).toString('base64url');
 db.prepare('INSERT INTO users(name,email,password,role) VALUES(?,?,?,?)').run('Administratör','admin@katthem.local',hash(admin),'superadmin');
 db.prepare('INSERT INTO users(name,email,password,role) VALUES(?,?,?,?)').run('Alex Volontär','alex@katthem.local',hash(volunteer),'volunteer');
 writeFileSync(path.join(dataDir,'lokala-konton.txt'),`Startkonton\n\nAdministratör: admin@katthem.local\nLösenord: ${admin}\n\nVolontär: alex@katthem.local\nLösenord: ${volunteer}\n\nÄndra lösenorden i appen innan verklig användning.\n`,{mode:0o600});
 const monday=new Date();monday.setHours(12,0,0,0);monday.setDate(monday.getDate()-(monday.getDay()+6)%7);
 const insert=db.prepare('INSERT INTO slots(date,start,end,title,capacity,note,cancelled) VALUES(?,?,?,?,?,?,?)');
 for(let d=0;d<42;d++){const date=new Date(monday);date.setDate(date.getDate()+d);for(const [start,end,title] of [['08:00','12:00','Morgonpass'],['16:00','18:00','Eftermiddagspass'],['18:00','20:00','Kvällspass']]){const rule=sundayRules(localDate(date),start,end,title,title==='Morgonpass'?'Mat, rent vatten och en lugn start för katterna.':'Mat, städning och en stunds sällskap.');insert.run(localDate(date),rule.start||start,rule.end||end,rule.title,0,rule.note,rule.cancelled);}}
}
db.prepare('UPDATE users SET created_at=? WHERE created_at=0').run(Date.now());
// Explicit bootstrap for existing installations; never choose a person's account automatically.
if(process.env.BOOTSTRAP_SUPERADMIN_EMAIL&&!db.prepare("SELECT id FROM users WHERE role='superadmin' AND active=1").get()){
 const selected=db.prepare('SELECT id FROM users WHERE email=? AND active=1').get(process.env.BOOTSTRAP_SUPERADMIN_EMAIL.trim().toLowerCase());
 if(!selected)throw Error('BOOTSTRAP_SUPERADMIN_EMAIL måste matcha ett befintligt aktivt konto.');
 db.prepare("UPDATE users SET role='superadmin' WHERE id=?").run(selected.id);db.prepare('DELETE FROM sessions WHERE user_id=?').run(selected.id);
}

// Add open house once for each first Sunday already present in the schedule.
const cancellationStats=createCancellationStats(db);
const greenCancellationAlerts=createGreenCancellationAlerts(db,{read:key=>db.prepare('SELECT * FROM slots WHERE id=?').get(Number(key))});
function slotHasGreen(slot,greenIds){return db.prepare("SELECT b.user_id FROM bookings b JOIN users u ON u.id=b.user_id LEFT JOIN engagements e ON e.user_id=u.id WHERE b.slot_id=? AND u.active=1 AND (e.status IS NULL OR e.status='active')").all(slot.id).some(row=>greenIds.has(row.user_id))}

db.exec('CREATE TABLE IF NOT EXISTS migrations(name TEXT PRIMARY KEY)');
if(!db.prepare('SELECT name FROM migrations WHERE name=?').get('default-shifts-08-12-16-18-18-20-v1')&&db.prepare("SELECT id FROM slots WHERE (start='08:00' AND end='10:00') OR (start='17:00' AND end='19:00') LIMIT 1").get()&&!existsSync(path.join(dataDir,'before-shift-times-upgrade.sqlite')))db.prepare('VACUUM INTO ?').run(path.join(dataDir,'before-shift-times-upgrade.sqlite'));
upgradeDefaultShifts(db,sundayRules);
if(!db.prepare('SELECT name FROM migrations WHERE name=?').get('open-house-11-15')){
 db.exec('BEGIN IMMEDIATE');try{
 const add=db.prepare("INSERT INTO slots(date,start,end,title,capacity,note,cancelled,kind) SELECT ?,'11:00','15:00','Öppet hus',0,'Hjälp till under öppet hus. Volontärer kan anmäla sig själva.',0,'open_house' WHERE NOT EXISTS(SELECT 1 FROM slots WHERE date=? AND kind='open_house')");
 for(const {date} of db.prepare('SELECT DISTINCT date FROM slots').all()){const d=new Date(date+'T12:00');if(d.getDay()===0&&d.getDate()<=7)add.run(date,date)}
 db.prepare('INSERT INTO migrations VALUES(?)').run('open-house-11-15');db.exec('COMMIT');
 }catch(e){db.exec('ROLLBACK');throw e}
}
const volunteerIntroductions=createVolunteerIntroductionSchedule(db,{home:process.env.PORTAL_SHELTER_ID,organization:portalRegistry?.prepare('SELECT organization_id FROM shelters WHERE id=?').get(process.env.PORTAL_SHELTER_ID)?.organization_id});
db.exec('CREATE TABLE IF NOT EXISTS volunteer_meeting_origins(date TEXT PRIMARY KEY,slot_id INTEGER NOT NULL REFERENCES slots(id))');
function ensureOpenHouse(){
 volunteerIntroductions.ensure();
 const now=new Date(),insert=db.prepare("INSERT INTO slots(date,start,end,title,capacity,note,cancelled,kind) SELECT ?,'11:00','15:00','Öppet hus',0,'Hjälp till under öppet hus. Volontärer kan anmäla sig själva.',0,'open_house' WHERE NOT EXISTS(SELECT 1 FROM slots WHERE date=? AND kind='open_house')");
 for(let month=0;month<12;month++){const d=new Date(now.getFullYear(),now.getMonth()+month,1,12);d.setDate(1+(7-d.getDay())%7);const date=localDate(d);insert.run(date,date)}
 if(!automaticSchedule.get().meeting)return;
 // Keep the original occurrence so moved or cancelled meetings are not recreated.
 db.exec('BEGIN IMMEDIATE');try{
 for(const {date} of db.prepare("SELECT DISTINCT date FROM slots WHERE kind='open_house' AND date>=?").all(localDate(now))){
  if(db.prepare('SELECT 1 FROM volunteer_meeting_origins WHERE date=?').get(date))continue;
  const existing=db.prepare("SELECT id FROM slots WHERE date=? AND start='15:00' AND end='16:00' AND title='Volontärsträff' AND kind='event' ORDER BY id LIMIT 1").get(date);
  const rule=automaticSchedule.get().meeting_rule,target=meetingDate(date,rule);if(new Date(target+'T'+rule.start)<=now)continue;
 const id=existing?.id||Number(db.prepare("INSERT INTO slots(date,start,end,title,capacity,note,cancelled,kind,extra_info) VALUES(?,?,?,?,0,?,0,'event','')").run(target,rule.start,rule.end,rule.title,rule.note).lastInsertRowid);
  db.prepare('INSERT INTO volunteer_meeting_origins(date,slot_id) VALUES(?,?)').run(date,id);
 }
 db.exec('COMMIT');}catch(e){db.exec('ROLLBACK');throw e}
}
ensureOpenHouse();
db.exec('CREATE TABLE IF NOT EXISTS gmail_settings(id INTEGER PRIMARY KEY CHECK(id=1),value TEXT NOT NULL,revision INTEGER NOT NULL)');
const emailStore=emailSettingsStore(db);
const emailSettings=createEmailSettings({store:emailStore,dataDir,defaultUrl:appOrigin||process.env.PORTAL_PUBLIC_URL||'http://127.0.0.1:'+String(process.env.PORT||3080),production,fallback:{apiKey:process.env.RESEND_API_KEY,from:process.env.EMAIL_FROM,appUrl:appOrigin}});
if(process.env.PORTAL_SHELTER_ID){const baseAppUrl=emailSettings.appUrl;emailSettings.appUrl=()=>{const u=new URL(baseAppUrl());u.searchParams.set('shelter',process.env.PORTAL_SHELTER_ID);return u.href.replace(/\/$/,'')}}
const reminders=createReminders(db,{mailProvider:emailSettings,recipient:mailRecipient});
const csvExports=createCsvExports(db,emailSettings,{shelterName:currentShelterName});
const schedule=createSchedule(db,sundayRules);schedule.ensure();
function assertPortalIntroduction(uid,options={}){engagements.assertBook(uid,options);}
const notifications=createNotifications(db,emailSettings,{recipient:mailRecipient,shelterName:currentShelterName,location:()=>shelterFor(null).location});
applyHuskvarnaSocialFinish(automaticSchedule,{home:process.env.PORTAL_SHELTER_ID,organization:portalRegistry?.prepare('SELECT organization_id FROM shelters WHERE id=?').get(process.env.PORTAL_SHELTER_ID)?.organization_id,queue:notifications.queue});
migrateMeetingTime(db,{queue:notifications.queue});
const passwordReset=createPasswordReset(db,emailSettings,hash,{verifyPassword:verify,shelterId:process.env.PORTAL_SHELTER_ID});
const volunteerRegistration=createVolunteerRegistration(db,{members,configured:()=>emailSettings.status().configured,passwordHash:()=>hash(temporaryPassword()),enqueueWelcome:passwordReset.enqueueWelcome,shelterName:currentShelterName});
db.exec("CREATE TABLE IF NOT EXISTS volunteer_info(id INTEGER PRIMARY KEY CHECK(id=1),location TEXT NOT NULL DEFAULT '',access TEXT NOT NULL DEFAULT '',introduction TEXT NOT NULL DEFAULT '',routines TEXT NOT NULL DEFAULT ''); INSERT OR IGNORE INTO volunteer_info(id) VALUES(1)");
// Apply the confirmed address once; future admin edits remain intact.
if(!db.prepare('SELECT name FROM migrations WHERE name=?').get('shelter-address-thulevagen-2-v1')){
 db.exec('BEGIN');try{db.prepare('UPDATE volunteer_info SET location=? WHERE id=1').run(process.env.EMPTY_SHELTER?'':'Thulevägen 2, 561 32 Huskvarna');db.prepare('INSERT INTO migrations VALUES(?)').run('shelter-address-thulevagen-2-v1');db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}
}
initPasswordPolicy(db);const branding=createBranding(db);
db.exec("CREATE TABLE IF NOT EXISTS shift_routines(id INTEGER PRIMARY KEY CHECK(id=1),revision INTEGER NOT NULL DEFAULT 0,daily TEXT NOT NULL,weekly_json TEXT NOT NULL)");
if(!db.prepare('PRAGMA table_info(shift_routines)').all().some(c=>c.name==='temporary_json'))db.exec('ALTER TABLE shift_routines ADD COLUMN temporary_json TEXT');
if(!db.prepare('PRAGMA table_info(shift_routines)').all().some(c=>c.name==='types_json'))db.exec('ALTER TABLE shift_routines ADD COLUMN types_json TEXT');
const defaultShiftRoutines=['Storstäda köket och se över karantänen.','Storstäda rum 1 och 2.','Storstäda rum 4 och 5.','Storstäda entrén, tvättrum/toalett och städskrubbar.','Storstäda kontoret, valvet, gången genom katthemmet samt omklädningsrum.','Storstäda rum 6.','Storstäda rum 3 och 7.'];
db.prepare('INSERT OR IGNORE INTO shift_routines(id,daily,weekly_json) VALUES(1,?,?)').run('Se över om något behöver städas. Töm återvinningen.',JSON.stringify(defaultShiftRoutines));
function shiftRoutines(){const row=db.prepare('SELECT * FROM shift_routines WHERE id=1').get();return {revision:row.revision,daily:row.daily,weekly:JSON.parse(row.weekly_json),types:row.types_json?JSON.parse(row.types_json):null,temporary:row.temporary_json?JSON.parse(row.temporary_json):null}}
const routineReminders=createRoutineReminders(db);
const ageSourceDatabases=new Map();
function mailRecipient(uid){
 const local=db.prepare('SELECT id,name,email,active FROM users WHERE id=?').get(uid);if(!local?.active)return null;let source=db,id=uid;
 const link=portalRegistry?.prepare('SELECT source,user_id FROM shadows WHERE target=? AND local_id=?').get(process.env.PORTAL_SHELTER_ID,uid);
 if(link){if(!portalRegistry.prepare('SELECT 1 FROM shelters WHERE id=?').get(link.source))return null;source=ageSourceDatabases.get(link.source);if(!source){const rootData=path.dirname(process.env.PORTAL_REGISTRY_PATH),folder=link.source==='huskvarna'?rootData:path.join(rootData,'shelters',link.source);source=new DatabaseSync(path.join(folder,'katthem.sqlite'),{readOnly:true});ageSourceDatabases.set(link.source,source)}id=link.user_id;}
 const u=source.prepare('SELECT id,name,email,active FROM users WHERE id=?').get(id),preference=source.prepare('SELECT email_reminders FROM member_profiles WHERE user_id=?').get(id);return u?{...u,email_reminders:preference?.email_reminders!==0}:null;
}
function ageProfile(uid){
 const local=db.prepare('SELECT birth_date,adult_confirmed_at FROM member_profiles WHERE user_id=?').get(uid)||{};
 const link=portalRegistry?.prepare('SELECT source,user_id FROM shadows WHERE target=? AND local_id=?').get(process.env.PORTAL_SHELTER_ID,uid);if(!link)return local;
 if(!portalRegistry.prepare('SELECT 1 FROM shelters WHERE id=?').get(link.source))return local;
 let source=ageSourceDatabases.get(link.source);if(!source){const rootData=path.dirname(process.env.PORTAL_REGISTRY_PATH),folder=link.source==='huskvarna'?rootData:path.join(rootData,'shelters',link.source);source=new DatabaseSync(path.join(folder,'katthem.sqlite'),{readOnly:true});source.exec('PRAGMA busy_timeout=5000');ageSourceDatabases.set(link.source,source)}
 return source.prepare('SELECT birth_date,adult_confirmed_at FROM member_profiles WHERE user_id=?').get(link.user_id)||local;
}
const activitySettings=createActivitySettings(db);
const activityFollowup=createActivityFollowup(db,{mailProvider:emailSettings,lastCompleted:()=>completedCounts().last,shelterName:currentShelterName});
const agePolicy=createAgePolicy(db,{getProfile:ageProfile});
const checklist=createChecklist(db);
const checklistIds=new Set(checklistGroups.flatMap(group=>group.items.map(item=>item.id)));
const engagements=createEngagement(db,{extraIntroBookings:(uid,since)=>sharedEventStats(portalRegistry,process.env.PORTAL_SHELTER_ID,uid,{introStartedAt:since}).introBookings});engagements.setChecklistIds(checklistIds);engagements.setChecklistSource(checklist);
const presence=createPresence(db,{canConfirm:uid=>{const e=engagements.get(uid);return Boolean(e?.account_active&&e.status==='active')}});
db.exec('CREATE TABLE IF NOT EXISTS checklist_progress(user_id INTEGER NOT NULL REFERENCES users(id),item_id TEXT NOT NULL,PRIMARY KEY(user_id,item_id))');
const fail=(message,status=400,code)=>{throw Object.assign(new Error(message),{status,code})};
db.exec('CREATE INDEX IF NOT EXISTS slots_date_start ON slots(date,start); CREATE INDEX IF NOT EXISTS bookings_slot_id ON bookings(slot_id)');
const sessions=db.prepare('SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE token=? AND expires>? AND active=1');
const historyRetention=createLocalHistoryRetention(db,{groupForUser:uid=>{const row=portalRegistry?.prepare("SELECT 1 FROM sqlite_master WHERE name='volunteer_lineage'").get()?portalRegistry.prepare('SELECT person FROM volunteer_lineage WHERE home=? AND user_id=?').get(process.env.PORTAL_SHELTER_ID,uid):null;return row?.person||'user:'+uid}});
function completedCounts(userId){
 const counts=new Map(),now=Date.now();counts.last=new Map();counts.green=new Map();for(const u of db.prepare('SELECT id,carried_shifts,carried_green_shifts FROM users').all()){const saved=retainedCredits(db,u.id);counts.set(u.id,u.carried_shifts+saved.completed);counts.green.set(u.id,(u.carried_green_shifts??u.carried_shifts)+saved.green);if(saved.last_completed_at)counts.last.set(u.id,saved.last_completed_at);}
 const rows=userId===undefined?db.prepare('SELECT b.user_id,s.date,s.end,s.kind FROM bookings b JOIN slots s ON s.id=b.slot_id WHERE s.cancelled=0').all():db.prepare('SELECT b.user_id,s.date,s.end,s.kind FROM bookings b JOIN slots s ON s.id=b.slot_id WHERE s.cancelled=0 AND b.user_id=?').all(userId);
 for(const b of rows){const ended=new Date(b.date+'T'+b.end+':00').getTime();if(ended<=now){counts.set(b.user_id,(counts.get(b.user_id)||0)+1);if(b.kind!=='event')counts.green.set(b.user_id,(counts.green.get(b.user_id)||0)+1);counts.last.set(b.user_id,Math.max(counts.last.get(b.user_id)||0,ended))}}
 for(const uid of counts.keys()){if(userId!==undefined&&uid!==userId)continue;const event=sharedEventStats(portalRegistry,process.env.PORTAL_SHELTER_ID,uid,{now});counts.set(uid,(counts.get(uid)||0)+event.completed);if(event.lastCompleted)counts.last.set(uid,Math.max(counts.last.get(uid)||0,event.lastCompleted));}
 return counts;
}
function checklistComplete(uid){const checked=checklist.effectiveIds(uid);return checklist.idsFor(uid).every(id=>checked.has(id))}
function checklistProgress(uid){const ids=checklist.idsFor(uid),checked=new Set(db.prepare('SELECT item_id FROM checklist_progress WHERE user_id=?').all(uid).map(r=>r.item_id));const effective=checklist.effectiveIds(uid),actual=ids.filter(id=>checked.has(id)).length;return {completed:ids.filter(id=>effective.has(id)).length,actual_completed:actual,temporarily_approved:ids.filter(id=>!checked.has(id)&&effective.has(id)).length,total:ids.length}}
function publicUser(u,counts){const completed=counts.get(u.id)||0,engagement=engagements.get(u.id),progress=checklistProgress(u.id);return {introduction_started:hasIntroductionStarted({engagement,checklist_progress:progress}),checklist_progress:progress,beta_tester:academy.beta(u.id),academy_training:academy.summary(u.id),last_login_at:u.last_login_at??null,welcome_email:passwordReset.welcomeStatus(u.id),last_presence_day:presence.last(u.id),engagement,id:u.id,name:u.name,email:u.email,role:u.role,active:u.active,completed_shifts:completed,green_qualifying_shifts:counts.green.get(u.id)||0,carried_shifts:u.carried_shifts||0,last_completed_at:counts.last.get(u.id)||null,inactive_month:engagements.get(u.id)?.status==='active'&&isInactive(u,counts.last.get(u.id),new Date(),activitySettings.get().inactive_days),green_manual:Boolean(u.green_manual),checklist_complete:checklistComplete(u.id),green:isGreen(u,counts.green.get(u.id)||0,checklistComplete(u.id))}}
function shelterFor(uid){const shelter=resolveShelter(process.env.PORTAL_SHELTER_ID?'Huskvarna':db.prepare('SELECT shelter FROM member_profiles WHERE user_id=?').get(uid)?.shelter,db.prepare('SELECT location FROM volunteer_info WHERE id=1').get().location,db.prepare('SELECT code,revision,updated_at FROM door_access WHERE id=1').get());if(process.env.PORTAL_SHELTER_ID)shelter.name=currentShelterName();return shelter}
function pendingIntroduction(user,engagement){
 return user.active&&(engagement?.awaiting_approval||engagement?.awaiting_practical_review)
  ?{id:user.id,name:user.name,routine_current:engagement.routine_current,practical_completed:Boolean(engagement.practical_completed),checklist_complete:Boolean(engagement.checklist_complete),practical_passes:engagement.practical_passes||0}
  :null;
}
function pendingIntroductions(user){
 if(!isAdmin(user))return undefined;
 return db.prepare("SELECT id,name,active FROM users WHERE active=1 AND role IN ('volunteer','coordinator') ORDER BY name").all().map(u=>pendingIntroduction(u,engagements.get(u.id))).filter(Boolean);
}
function scheduleGreenIds(counts){
 return new Set(db.prepare('SELECT id,role,green_manual FROM users').all().filter(u=>isGreen(u,counts.green.get(u.id)||0,checklistComplete(u.id))).map(u=>u.id));
}
function volunteerStatusRows(counts=completedCounts()){
 return db.prepare("SELECT u.id,u.role,u.green_manual,EXISTS(SELECT 1 FROM member_profiles m WHERE m.user_id=u.id AND m.board_role<>'none' AND m.status NOT IN ('ended','paused')) board_member FROM users u WHERE u.active=1").all().flatMap(u=>{const e=engagements.get(u.id);if(e?.status!=='active')return [];return [{id:u.id,administrative:Boolean(isAdmin(u)||u.board_member),green:isGreen(u,counts.green.get(u.id)||0,e.checklist_complete),introduction_completed:Boolean(e.introduction_completed),introduction_started:hasIntroductionStarted({engagement:e,checklist_progress:checklistProgress(u.id)})}]});
}
function bulkMailRecipients(id){
 const sql="SELECT u.id,u.name,u.email,u.role,u.green_manual,m.board_role,m.animal_care_trained FROM users u JOIN engagements e ON e.user_id=u.id LEFT JOIN member_profiles m ON m.user_id=u.id WHERE u.active=1 AND e.status='active'";
 const rows=id===undefined?db.prepare(sql+' ORDER BY u.name,u.id').all():db.prepare(sql+' AND u.id=?').all(id);
 const counts=id===undefined?completedCounts():null;
 return rows.flatMap(u=>{
  const email=u.email.trim();
  if(Buffer.byteLength(email)>254||!/^[^\s<>@,;()\x22\x5c]+@[^\s<>@,;()\x22\x5c]+\.[^\s<>@,;()\x22\x5c]+$/.test(email)||/\.(local|invalid)$/i.test(email))return [];
  if(id!==undefined)return [{id:u.id,email}];
  const engagement=engagements.get(u.id),board=Boolean(u.board_role&&u.board_role!=='none'),volunteer=!isAdmin(u)&&!board;
  const green=isGreen(u,counts.green.get(u.id)||0,engagement.checklist_complete);
  const categories=[...(board?['board']:[]),...(isAdmin(u)?['admin']:[]),...(volunteer?['volunteer']:[]),...(u.role==='coordinator'?['coordinator']:[]),...(u.animal_care_trained?['trained']:[]),...(volunteer&&green?['green']:[]),...(volunteer&&!green?[engagement.introduction_completed?'introduced':'intro']:[])];
  return [{id:u.id,name:u.name,email,categories}];
 });
}
const bulkMail=createBulkMail(db,{provider:emailSettings,recipients:bulkMailRecipients});
const volunteerStatusTotals=summarizeVolunteerStatus;
function registrationFollowup(user){
 const boardMember=db.prepare("SELECT 1 FROM member_profiles WHERE user_id=? AND board_role<>'none' AND status='active'").get(user.id);
 return isAdmin(user)||boardMember?passwordReset.incompleteRegistrations():undefined;
}
function externalCount(id){return externalEventCount(portalRegistry,'local:'+process.env.PORTAL_SHELTER_ID+':'+id)}
function scheduleData(...args){const result=baseScheduleData(...args),seen=new Set();for(const list of [result.slots,result.upcoming_events])for(const s of list||[])if(s.kind==='event'&&!s.cancelled&&!seen.has(s)){seen.add(s);s.external_count=externalCount(s.id);s.booked+=s.external_count}return result}
function cancellationSummary(){const data=cancellationStats.summary(),rows=new Map(data.rows.map(r=>[r.user_id,r]));if(portalRegistry?.prepare("SELECT 1 FROM sqlite_master WHERE name='cancellation_records'").get()){for(const u of db.prepare("SELECT id FROM users WHERE id NOT IN (SELECT user_id FROM engagements WHERE status='purged')").all()){const person=sharedIdentity(u.id),r=portalRegistry.prepare("SELECT SUM(category='self') self,SUM(category='late') late,SUM(category='other') other FROM cancellation_records WHERE home=? AND source=? AND user_id=? AND cancelled_at>=?").get(process.env.PORTAL_SHELTER_ID,person.source,person.user_id,data.from),local=rows.get(u.id)||{user_id:u.id,self:0,late:0,other:0};for(const key of ['self','late','other'])local[key]+=r[key]||0;rows.set(u.id,local)}}return {...data,rows:[...rows.values()]}}
function snapshot(user){
 if(requiresPasswordChange(user))return {password_change_required:true,user:{id:user.id,name:user.name,email:user.email,role:user.role,must_change_password:true},branding:branding.get()};
 ensureOpenHouse();schedule.ensure();members.syncAccounts();
 const shelter=shelterFor(user.id);
 const counts=completedCounts();
 const greenIds=scheduleGreenIds(counts);
 const greenAlerts=greenCancellationAlerts.list(slot=>slotHasGreen(slot,greenIds));

 const memberRows=members.list().map(m=>process.env.PORTAL_SHELTER_ID?{...m,shelter:currentShelterName()}:m);
 const contactRows=memberRows.filter(m=>['active','supporting'].includes(m.status)&&(!m.user_id||db.prepare("SELECT u.id FROM users u LEFT JOIN engagements e ON e.user_id=u.id WHERE u.id=? AND u.active=1 AND (e.status IS NULL OR e.status='active')").get(m.user_id)));
 const directory=contactRows.flatMap(m=>{const account=m.user_id?db.prepare('SELECT role,active FROM users WHERE id=?').get(m.user_id):null;const board=m.board_role!=='none'&&m.status!=='ended';const trained=m.animal_care_trained&&['active','supporting'].includes(m.status);if(account&&!account.active||!board&&!isAdmin(account)&&!trained)return [];return [{id:m.id,name:m.name,board_role:board?m.board_role:'none',board_title:board?m.board_title:'',contact_focus:m.contact_focus,role:account?.role||'volunteer',animal_care_trained:Boolean(m.animal_care_trained),phone:m.phone,messenger_url:m.messenger_url}]}).sort((a,b)=>Number(b.board_role!=='none')-Number(a.board_role!=='none')||a.name.localeCompare(b.name,'sv'));
 const contacts=contactRows.filter(m=>['active','supporting'].includes(m.status)&&(m.board_role!=='none'||m.animal_care_trained)&&(!m.user_id||db.prepare('SELECT active FROM users WHERE id=?').get(m.user_id)?.active)).map(m=>({id:m.id,name:m.name,phone:m.phone,messenger_url:m.messenger_url,board_role:m.board_role,board_title:m.board_title,contact_focus:m.contact_focus,responsibilities:m.responsibilities,shelter:m.shelter,animal_care_trained:m.animal_care_trained})).sort((a,b)=>Number(b.board_role!=='none')-Number(a.board_role!=='none')||a.name.localeCompare(b.name,'sv'));
 return {green_cancellation_alerts:isAdmin(user)?greenAlerts:undefined,cancellation_statistics:isAdmin(user)?cancellationSummary():undefined,academy:academy.metadata(user),history_retention:isAdmin(user)?historyRetention.status():undefined,volunteer_status:isAdmin(user)?volunteerStatusTotals(volunteerStatusRows(counts)):undefined,activity_followup:activityFollowup.own(user.id),modules:{presence:presence.snapshot(user.id,{manage:isSuperAdmin(user)})},activity_settings:activitySettings.get(),age_warnings:isAdmin(user)?agePolicy.issues():undefined,introduction_pending:pendingIntroductions(user),registration_pending_count:isAdmin(user)?volunteerRegistration.pendingCount():undefined,registration_followup:registrationFollowup(user),slideshow:slideshow.list(),shift_routines:shiftRoutines(),routine_reminders:routineReminders.list(),automatic_schedule:automaticSchedule.get(),booking_settings:bookingSettings.get(),branding:branding.get(),my_profile:db.prepare('SELECT name,email,phone,messenger_url,birth_date,hide_birthday,email_reminders,revision FROM member_profiles WHERE user_id=?').get(user.id),routine:engagements.routine(),engagement_admin:isAdmin(user)?engagements.list():undefined,contacts,bulletin_board:news.board(),news:news.visible(user.id),news_admin:isAdmin(user)?news.all():undefined,members_enabled:true,leadership:directory,members:isAdmin(user)?memberRows:undefined,shelter:{name:shelter.name,configured:shelter.configured},shelter_admin:isAdmin(user)?shelterFor(null):undefined,door_code:shelter.door,checklist:{...checklist.forUser(user.id),checked_items:db.prepare('SELECT item_id FROM checklist_progress WHERE user_id=? ORDER BY item_id').all(user.id).map(row=>row.item_id)},volunteer_info:{location:shelter.location,...(volunteerIntroductions.info()?{introduction_schedule:volunteerIntroductions.info()}:{})},change_notifications:isAdmin(user)?notifications.status():undefined,email_reminders:isAdmin(user)?reminders.status():undefined,user:publicUser(user,counts),...scheduleData(db,user,greenIds),users:isAdmin(user)?db.prepare('SELECT id,name,email,role,active,green_manual,created_at,carried_shifts,last_login_at FROM users WHERE id NOT IN (SELECT user_id FROM engagements WHERE status=\'purged\') ORDER BY name').all().map(u=>publicUser(u,counts)):isCoordinator(user)?db.prepare("SELECT id,name,active,role FROM users WHERE id NOT IN (SELECT user_id FROM engagements WHERE status='purged') ORDER BY name").all().map(u=>({...u,green:isGreen(db.prepare('SELECT role,green_manual FROM users WHERE id=?').get(u.id),counts.green.get(u.id)||0,checklistComplete(u.id))})):[]};
}
async function body(req,maxLength=20000){const chunks=[];let size=0;for await(const c of req){size+=c.length;if(size>maxLength)fail('För stor begäran.',413);chunks.push(c)}try{return JSON.parse(Buffer.concat(chunks).toString('utf8')||'{}')}catch{fail('Ogiltiga uppgifter.')}}
function importEntries(p){
 if(typeof p.green!=='boolean')fail('Välj om importen ska grönmarkeras.');
 let entries;try{entries=parseVolunteersCsv(p.csv)}catch(e){fail(e.message)}
 if(entries.some(entry=>entry.shelter!==undefined))fail('Import med kolumnen Katthem ska förhandsgranskas via portalens importfunktion.');
 for(const entry of entries)entry.green=p.green||entry.green;
 return entries;
}
function selectImportEntries(entries){
 const existing=new Set(db.prepare('SELECT email FROM users').all().map(u=>u.email.trim().toLowerCase())),seen=new Set(),users=[],skipped=[];
 entries.forEach((entry,index)=>{const reason=existing.has(entry.email)?'existing':seen.has(entry.email)?'duplicate':null;seen.add(entry.email);if(reason)skipped.push({row:index+2,name:entry.name,email:entry.email,reason});else users.push(entry)});
 return {users,skipped,total:entries.length};
}
function validateExtraInfo(value){if(typeof value!=='string'||value.length>1000)fail('Extra information får innehålla högst 1000 tecken.');}
function validateSlot(p){
 if(p.extra_info!==undefined)validateExtraInfo(p.extra_info);
 if(typeof p.date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(p.date)||typeof p.start!=='string'||!/^([01]\d|2[0-3]):[0-5]\d$/.test(p.start)||typeof p.end!=='string'||!/^([01]\d|2[0-3]):[0-5]\d$/.test(p.end)||p.start>=p.end||typeof p.title!=='string'||!p.title.trim()||p.title.length>100||localDate(new Date(p.date+'T12:00'))!==p.date||typeof(p.note??'')!=='string'||(p.note||'').length>1000)fail('Kontrollera datum, tider, namn och information.');
}
function extraSlotPlan(p){
 validateSlot(p);if(![1,2,4].includes(p.interval)||typeof p.until!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(p.until))fail('Välj intervall och slutdatum.');
 if(new Date(p.date+'T'+p.start+':00')<=new Date())fail('Välj en framtida starttid.');
 const start=new Date(p.date+'T12:00:00Z'),end=new Date(p.until+'T12:00:00Z');
 if(!Number.isFinite(end.getTime())||end.toISOString().slice(0,10)!==p.until||end<start||end-start>364*86400000)fail('Välj ett giltigt slutdatum högst ett år efter startdatum.');
 const rows=[];for(let d=new Date(start);d<=end;d.setUTCDate(d.getUTCDate()+p.interval*7)){
 const date=d.toISOString().slice(0,10),rule=sundayRules(date,p.start,p.end,p.title.trim(),p.note||'');
 const exists=db.prepare("SELECT id FROM slots WHERE date=? AND start=? AND end=? AND kind='regular' LIMIT 1").get(date,rule.start||p.start,rule.end||p.end);
 rows.push({date,start:rule.start||p.start,end:rule.end||p.end,title:rule.title,note:rule.note,extra_info:(p.extra_info||'').trim(),status:rule.cancelled?'cancelled':exists?'exists':'new'});
 }
 return {rows,key:createHash('sha256').update(JSON.stringify(rows)).digest('hex')};
}
const attempts=new Map(),resetAttempts=new Map();
function resetRateLimit(req){
 const key=req.socket.remoteAddress,now=Date.now();
 for(const [ip,value] of resetAttempts)if(value.until<=now)resetAttempts.delete(ip);
 let value=resetAttempts.get(key);if(!value){value={count:0,until:now+60000};resetAttempts.set(key,value)}
 if(++value.count>10)fail('För många försök. Vänta en minut.',429);
}
const staticValidators=new Map();
const server=http.createServer(async(req,res)=>{
 res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','same-origin');res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'");
 const send=(data,status=200)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(data))};
 try{
 if(process.env.GATEWAY_SECRET&&req.headers['x-portal-secret']!==process.env.GATEWAY_SECRET)fail('Åtkomst nekad.',403);
 const url=new URL(req.url,'http://localhost');
 if(/^\/calendar\/[a-f0-9]{64}\.ics$/.test(url.pathname)&&req.method==='GET'){
  const owner=db.prepare('SELECT u.id FROM calendar_subscriptions c JOIN users u ON u.id=c.user_id WHERE c.token=? AND u.active=1').get(url.pathname.slice(10,-4));
  if(!owner)fail('Kalenderlänken är ogiltig eller återkallad.',404);
  schedule.ensure();ensureOpenHouse();
  const slots=db.prepare('SELECT s.* FROM bookings b JOIN slots s ON s.id=b.slot_id WHERE b.user_id=? AND s.cancelled=0 ORDER BY s.date,s.start,s.id').all(owner.id);
  res.writeHead(200,{'Content-Type':'text/calendar; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow, noarchive'});
  return res.end(calendarEvents(slots,{shelterId:process.env.PORTAL_SHELTER_ID==='huskvarna'?'':process.env.PORTAL_SHELTER_ID,appUrl:emailSettings.appUrl(),location:shelterFor(owner.id).location}));
 }
 if(url.pathname==='/api/_screen/staffing'&&req.method==='GET'){
  if(!process.env.GATEWAY_SECRET)fail('Funktionen finns inte.',404);
  const range=scheduleRange(url.searchParams);schedule.ensure();ensureOpenHouse();
  const {slots}=scheduleData(db,{id:-1,role:'volunteer'},scheduleGreenIds(completedCounts()),range);
  const visible=slots.filter(s=>!s.cancelled&&s.date>=range.start&&s.date<=range.end),names=staffingDisplayNames(db,visible);
  return send({slots:visible.map(s=>({date:s.date,start:s.start,end:s.end,title:s.title,booked:s.booked+(s.kind==='event'?externalEventCount(portalRegistry,'local:'+process.env.PORTAL_SHELTER_ID+':'+s.id):0),minimum_staff:s.minimum_staff,green_booked:s.green_booked,requires_green:s.kind!=='event',names:names.get(s.id)||[]}))});
 }
 if(url.pathname==='/api/_screen/booked'&&req.method==='POST'){
  if(!process.env.GATEWAY_SECRET)fail('Funktionen finns inte.',404);const p=await body(req);
  if(!p||Object.keys(p).some(k=>!['booking_id','booking_ids'].includes(k))||p.booking_id!==undefined&&p.booking_ids!==undefined)fail('Välj bokningar från dagens lista.');
  presence.confirmMany(p.booking_ids??[p.booking_id]);return send({ok:true});
 }
 if(url.pathname==='/api/_event/booking-confirmation'&&req.method==='POST'){
  if(!process.env.GATEWAY_SECRET||req.headers['x-event-actor']!==process.env.GATEWAY_SECRET)fail('Funktionen finns inte.',404);const p=await body(req);if(!p||typeof p.id!=='string'||!/^[a-f0-9]{48}$/.test(p.id)||!Number.isInteger(p.user_id)||typeof p.actor!=='string'||!p.slot||['title','date','start','end'].some(k=>typeof p.slot[k]!=='string'))fail('Ogiltig bokningsbekräftelse.');notifications.queueBookings(p.user_id,[p.slot],{name:p.actor},{id:'shared-booking/'+p.id,shelter:typeof p.shelter_name==='string'?p.shelter_name:currentShelterName(),address:''});notifications.run().catch(()=>console.error('Bokningsbekräftelse väntar på nytt försök.'));return send({ok:true});
 }
 if(url.pathname==='/api/_event/green'&&req.method==='GET'){
  if(!process.env.GATEWAY_SECRET||req.headers['x-event-actor']!==process.env.GATEWAY_SECRET)fail('Funktionen finns inte.',404);const ids=scheduleGreenIds(completedCounts());return send({ids:db.prepare("SELECT u.id FROM users u LEFT JOIN engagements e ON e.user_id=u.id WHERE u.active=1 AND (e.status IS NULL OR e.status='active')").all().filter(u=>ids.has(u.id)).map(u=>u.id)});
 }
 if(url.pathname==='/api/_event/eligibility'&&req.method==='POST'){
  if(!process.env.GATEWAY_SECRET||req.headers['x-event-actor']!==process.env.GATEWAY_SECRET)fail('Funktionen finns inte.',404);const fields=await body(req),uid=Number(fields.user_id);engagements.assertBook(uid,{admin:fields.admin===true});const status=engagements.get(uid);return send({intro_budget:fields.admin||!status.intro_pending?null:status.intro_remaining+sharedEventStats(portalRegistry,process.env.PORTAL_SHELTER_ID,uid,{introStartedAt:status.intro_started_at}).introBookings,intro_started_at:status.intro_started_at});
 }
 if(url.pathname==='/api/_registration'&&req.method==='POST'){
  if(!process.env.GATEWAY_SECRET||req.headers['x-registration-proof']!==process.env.GATEWAY_SECRET)fail('Funktionen finns inte.',404);
  return send(volunteerRegistration.submit(await body(req)));
 }
 if(url.pathname==='/api/branding'&&req.method==='GET')return send(branding.get());
 if(url.pathname==='/healthz'&&req.method==='GET'){db.prepare('SELECT 1').get();return send({ok:true})}
 if(url.pathname.startsWith('/api/')){
 if(!process.env.GATEWAY_SECRET&&!['GET','HEAD'].includes(req.method)&&req.headers.origin&&req.headers.origin!==(appOrigin||`http://${req.headers.host}`))fail('Begäran blockerades.',403);
 const token=(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('session='))?.slice(8);
 let user=token?sessions.get(token,Date.now()):null;
 if(url.pathname==='/api/login'&&req.method==='POST'){
 const key=req.socket.remoteAddress;let a=attempts.get(key);if(!a||a.until<Date.now()){a={count:0,until:Date.now()+60000};attempts.set(key,a)}if(++a.count>15)fail('För många försök. Vänta en minut.',429);
 const p=await body(req);user=db.prepare('SELECT * FROM users WHERE email=? AND active=1').get(String(p.email).trim().toLowerCase());
 if(!user||typeof p.password!=='string'||!verify(p.password,user.password))fail('Fel e-post eller lösenord.',401);
 const loggedInAt=Date.now();db.prepare('UPDATE users SET last_login_at=? WHERE id=?').run(loggedInAt,user.id);user.last_login_at=loggedInAt;
 const t=randomBytes(32).toString('hex');db.prepare('DELETE FROM sessions WHERE expires<?').run(Date.now());db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(t,user.id,Date.now()+86400000);
 res.setHeader('Set-Cookie',`session=${t}; ${cookieOptions}; Max-Age=86400`);return send(snapshot(user));}
 if(url.pathname==='/api/password-reset/request'&&req.method==='POST'){resetRateLimit(req);const p=await body(req);return send(await passwordReset.request(p?.email))}
 if(url.pathname==='/api/password-reset/confirm'&&req.method==='POST'){resetRateLimit(req);const p=await body(req);return send(passwordReset.reset(p?.token,p?.password))}
 if(!user)fail('Logga in för att fortsätta.',401);
 if(requiresPasswordChange(user)&&!['/api/state','/api/password','/api/logout'].includes(url.pathname))fail('Byt lösenord innan du fortsätter.',403,'PASSWORD_CHANGE_REQUIRED');
 if(url.pathname==='/api/statistics'&&req.method==='GET'){if(!isAdmin(user))fail('Adminbehörighet krävs.',403);const counts=completedCounts(),cancellations=cancellationSummary(),bookingActivity=cancellationStats.bookingSummary(),rows=db.prepare("SELECT id,name FROM users WHERE id NOT IN (SELECT user_id FROM engagements WHERE status='purged') ORDER BY name").all().map(u=>{const c=cancellations.rows.find(c=>c.user_id===u.id)||{},person=sharedIdentity(u.id),local=db.prepare('SELECT s.date,s.end FROM bookings b JOIN slots s ON s.id=b.slot_id WHERE b.user_id=? AND s.cancelled=0').all(u.id).filter(s=>new Date(s.date+'T'+s.end)>Date.now()).length,shared=portalRegistry?.prepare("SELECT 1 FROM sqlite_master WHERE name='shared_events'").get()?portalRegistry.prepare('SELECT e.date,e.end FROM shared_event_bookings b JOIN shared_events e ON e.id=b.event_id WHERE b.source=? AND b.user_id=? AND e.cancelled=0').all(person.source,person.user_id).filter(s=>new Date(s.date+'T'+s.end)>Date.now()).length:0;const ownBooked=bookingActivity.rows.find(b=>b.user_id===u.id)?.booked||0,sharedBooked=portalRegistry?.prepare("SELECT 1 FROM sqlite_master WHERE name='booking_records'").get()?portalRegistry.prepare('SELECT count(*) n FROM booking_records WHERE home=? AND source=? AND user_id=? AND booked_at>=?').get(process.env.PORTAL_SHELTER_ID,person.source,person.user_id,bookingActivity.from).n:0;return {id:u.id,name:u.name,completed:counts.get(u.id)||0,bookings_created:ownBooked+sharedBooked,booked:local+shared,self:c.self||0,admin:(c.late||0)+(c.other||0)}});return send({shelter:currentShelterName(),booking_started_at:bookingActivity.started_at,started_at:cancellations.started_at,rows})}
 if(url.pathname.startsWith('/api/presence'))return send(await presence.route({pathname:url.pathname,method:req.method,uid:user.id,manage:isSuperAdmin(user),admin:isAdmin(user),payload:['GET','HEAD'].includes(req.method)?undefined:await body(req),baseUrl:appOrigin||req.headers['x-portal-origin']||'http://'+req.headers.host,home:process.env.PORTAL_SHELTER_ID||'huskvarna',authorized:Boolean(process.env.GATEWAY_SECRET&&req.headers['x-presence-proof']===process.env.GATEWAY_SECRET)}));
 if(url.pathname==='/api/calendar/subscription'){
  if(req.method==='DELETE'){db.prepare('DELETE FROM calendar_subscriptions WHERE user_id=?').run(user.id);return send({revoked:true})}
  if(req.method==='POST'){
   let subscription=db.prepare('SELECT token FROM calendar_subscriptions WHERE user_id=?').get(user.id);
   if(!subscription){subscription={token:randomBytes(32).toString('hex')};db.prepare('INSERT INTO calendar_subscriptions(user_id,token) VALUES(?,?)').run(user.id,subscription.token)}
   const origin=appOrigin||(process.env.GATEWAY_SECRET?req.headers['x-portal-origin']:null)||`http://${req.headers.host}`;
   return send({url:new URL('/calendar/'+subscription.token+'.ics',origin).href});
  }
 }
 if(url.pathname==='/api/state'&&req.method==='GET')return send(snapshot(user));
 if(url.pathname.startsWith('/api/academy/images/')&&req.method==='GET'){if(!academy.access(user))fail('Du saknar tillgång till Kattakademin.',403);const file=url.pathname.split('/').pop();if(!['ears-eyes-v1.jpg','posture-v1.jpg','give-space-v1.jpg'].includes(file))fail('Bilden finns inte.',404);const bytes=readFileSync(path.join(root,'public','academy',file));res.writeHead(200,{'Content-Type':'image/jpeg','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'});return res.end(bytes)}
 if(url.pathname==='/api/academy/report'&&req.method==='GET')return send(academy.report(user,url.searchParams.get('course')||undefined));
 if(url.pathname==='/api/academy'&&req.method==='GET'){if(!academy.access(user))fail('Kattakademin är endast öppen för styrelsen, superadmin och tilldelade Beta-testare.',403);return send(academy.catalog(user.id))}
 if(/^\/api\/academy\/courses\/[a-z-]+$/.test(url.pathname)&&req.method==='PATCH'){if(!academy.access(user))fail('Du saknar tillgång till Kattakademin.',403);return send(academy.save(user.id,url.pathname.split('/')[4],await body(req)))}
 if(/^\/api\/academy\/beta\/\d+$/.test(url.pathname)&&req.method==='PUT')return send(academy.setBeta(user,Number(url.pathname.split('/')[4]),await body(req)));

 if(url.pathname==='/api/staffing'&&req.method==='GET'){
  if(!canManageBookings(user))fail('Du saknar bemanningsbehörighet för katthemmet.',403);
  const range=scheduleRange(url.searchParams);
  ensureOpenHouse();schedule.ensure();
  const greenIds=scheduleGreenIds(completedCounts());
  const {slots,bookings}=scheduleData(db,user,greenIds,range);
  const peopleBySlot=new Map();
  for(const booking of bookings){
   if(!peopleBySlot.has(booking.slot_id))peopleBySlot.set(booking.slot_id,[]);
   peopleBySlot.get(booking.slot_id).push({name:booking.name,green:greenIds.has(booking.user_id)});
  }
  return send({slots:slots.filter(slot=>!slot.cancelled&&slot.date>=range.start&&slot.date<=range.end).map(slot=>({
   id:slot.id,date:slot.date,start:slot.start,end:slot.end,title:slot.title,booked:slot.booked,minimum_staff:slot.minimum_staff,
   manual_count:slot.manual_count,green_booked:slot.green_booked,people:[...(peopleBySlot.get(slot.id)||[]),...manualParticipants(slot.manual_names).map(name=>({name,green:false,manual:true}))]
  })),recommended_limit:bookingSettings.get().recommended_limit});
 }
 if(url.pathname==='/api/schedule'&&req.method==='GET'){
  const range=scheduleRange(url.searchParams);ensureOpenHouse();schedule.ensure();
  const counts=completedCounts(),greenIds=scheduleGreenIds(counts);
  if(url.searchParams.get('compact')==='week')return send({...scheduleData(db,user,greenIds,range,true),schedule_range:range,booking_settings:bookingSettings.get()});
  const greenAlerts=greenCancellationAlerts.list(slot=>slotHasGreen(slot,greenIds));
  return send({...scheduleData(db,user,greenIds,range,true),green_cancellation_alerts:isAdmin(user)?greenAlerts:undefined,volunteer_status:isAdmin(user)?volunteerStatusTotals(volunteerStatusRows(counts)):undefined,schedule_range:range,modules:{presence:presence.snapshot(user.id,{manage:isSuperAdmin(user)})},activity_settings:activitySettings.get(),age_warnings:isAdmin(user)?agePolicy.issues():undefined,introduction_pending:pendingIntroductions(user),registration_pending_count:isAdmin(user)?volunteerRegistration.pendingCount():undefined,registration_followup:registrationFollowup(user),slideshow:slideshow.list(),shift_routines:shiftRoutines(),routine_reminders:routineReminders.list(),automatic_schedule:automaticSchedule.get(),booking_settings:bookingSettings.get(),user:publicUser(user,counts),branding:branding.get(),door_code:shelterFor(user.id).door,routine:engagements.routine(),checklist:{...checklist.forUser(user.id),checked_items:db.prepare('SELECT item_id FROM checklist_progress WHERE user_id=?').all(user.id).map(r=>r.item_id)},news:news.visible(user.id),bulletin_board:news.board()});
 }
 if(url.pathname==='/api/activity-followup/me'){
  if(req.method==='GET')return send({followup:activityFollowup.own(user.id)});
  if(req.method==='POST'){const p=await body(req);return send({followup:activityFollowup.confirm(user.id,p?.sent_at)});}
  fail('Metoden stöds inte.',405);
 }
 if(url.pathname==='/api/activity-followup'){
 if(!isAdmin(user))fail('Du saknar administratörsbehörighet.',403);

  if(req.method==='GET')return send(activityFollowup.status());
  if(req.method==='PUT')return send(activityFollowup.save(await body(req)));
  fail('Metoden stöds inte.',405);
 }
 if(url.pathname==='/api/profile'&&req.method==='PATCH'){
  const p=await body(req),allowed=['name','email','phone','messenger_url','birth_date','hide_birthday','email_reminders','revision'];if(!p||Object.keys(p).some(k=>!allowed.includes(k))||!Number.isInteger(p.revision))fail('Endast egna kontaktuppgifter kan ändras här.');
  const profile=db.prepare('SELECT * FROM member_profiles WHERE user_id=?').get(user.id);if(!profile)fail('Profilen finns inte.',404);if(engagements.get(user.id)?.status==='purged')fail('Engagemanget har gallrats.',403);
  if(!isAdmin(user)&&profile.birth_date&&p.birth_date!==undefined&&p.birth_date!==profile.birth_date)fail('Födelsedatum är redan registrerat. Kontakta admin om det behöver rättas.',403);
  const fields={...profile,...p,animal_care_trained:Boolean(profile.animal_care_trained),volunteer_bag:Boolean(profile.volunteer_bag),email_reminders:p.email_reminders===undefined?Boolean(profile.email_reminders):p.email_reminders,hide_birthday:p.hide_birthday===undefined?Boolean(profile.hide_birthday):p.hide_birthday};members.save(profile.id,fields);return send(snapshot(db.prepare('SELECT * FROM users WHERE id=?').get(user.id)));
 }
 if(url.pathname==='/api/engagement'&&req.method==='PATCH'){const p=await body(req);db.exec('BEGIN IMMEDIATE');try{engagements.setStatus(user.id,p,{self:true});db.exec('COMMIT')}catch(error){db.exec('ROLLBACK');throw error}return send(snapshot(user))}
 if(url.pathname==='/api/routines/accept'&&req.method==='POST'){const p=await body(req);engagements.accept(user.id,p.version);return send(snapshot(user))}
 if(url.pathname==='/api/logout'&&req.method==='POST'){db.prepare('DELETE FROM sessions WHERE token=?').run(token);res.setHeader('Set-Cookie',`session=; ${cookieOptions}; Max-Age=0`);return send({ok:true})}
 if(url.pathname==='/api/password'&&req.method==='POST'){const p=await body(req);if(typeof p.current!=='string'||!verify(p.current,user.password))fail('Nuvarande lösenord stämmer inte.');if(typeof p.password!=='string'||p.password.length<10||p.password.length>200)fail('Använd 10–200 tecken.');if(verify(p.password,user.password))fail('Välj ett nytt lösenord som skiljer sig från det nuvarande.');db.prepare('UPDATE users SET password=? WHERE id=?').run(hash(p.password),user.id);setPasswordChange(db,user.id,false);db.prepare('DELETE FROM password_resets WHERE user_id=?').run(user.id);db.prepare('DELETE FROM sessions WHERE user_id=? AND token<>?').run(user.id,token);return send({ok:true})}
 if(url.pathname==='/api/bookings/recurring'&&req.method==='POST'){
 const p=await body(req),uid=canManageBookings(user)&&p.userId?Number(p.userId):user.id; assertPortalIntroduction(uid,{admin:canManageBookings(user)&&uid!==user.id,count:0});
 schedule.ensure();ensureOpenHouse();
 if(p.preview===true){const plan=recurring.preview(uid,p);for(const row of plan.rows.filter(r=>r.status==='new'))agePolicy.assertBook(uid,db.prepare('SELECT * FROM slots WHERE id=?').get(row.slot_id));assertPortalIntroduction(uid,{admin:canManageBookings(user)&&uid!==user.id,count:plan.rows.filter(r=>r.status==='new').length});return send(plan)}
 recurring.book(uid,p,{validate:(count,rows)=>{assertPortalIntroduction(uid,{admin:canManageBookings(user)&&uid!==user.id,count});for(const row of rows)agePolicy.assertBook(uid,db.prepare('SELECT * FROM slots WHERE id=?').get(row.slot_id))},onBooked:rows=>{for(const row of rows)cancellationStats.recordBooking({userId:uid});if(uid!==user.id)notifications.queueBookings(uid,rows.map(r=>db.prepare('SELECT * FROM slots WHERE id=?').get(r.slot_id)),user)}});notifications.run().catch(()=>console.error('Bokningsbekräftelse kunde inte skickas.'));return send(snapshot(user));
 }
 if(url.pathname==='/api/bookings'&&req.method==='POST'){

 const p=await body(req);if(p.confirmAdultPresence!==undefined&&typeof p.confirmAdultPresence!=='boolean')fail('Bekräfta myndig närvaro.');if(p.confirmAdultPresence&&!isAdmin(user))fail('Endast admin och superadmin får bekräfta myndig närvaro.',403);const uid=canManageBookings(user)&&p.userId?Number(p.userId):user.id;assertPortalIntroduction(uid,{admin:canManageBookings(user)&&uid!==user.id});
 db.exec('BEGIN IMMEDIATE');try{
 assertPortalIntroduction(uid,{admin:canManageBookings(user)&&uid!==user.id});
 const slot=db.prepare('SELECT * FROM slots WHERE id=?').get(Number(p.slotId));if(!slot)fail('Passet finns inte.',404);
 if(isCoordinator(user)&&slot.kind==='event'&&uid!==user.id)fail('Lokala event hanteras av admin. Tilldelade gemensamma event hanteras i eventvyn.',403);
 if(slot.cancelled)fail(slot.kind==='event'?'Händelsen är inställd.':'Passet är inställt.',409);
 if(new Date(slot.date+'T'+slot.start+':00')<=new Date())fail('Passet har redan börjat.');
 if(!db.prepare('SELECT id FROM users WHERE id=? AND active=1').get(uid))fail('Volontären är inte aktiv.');
 if(db.prepare('SELECT id FROM bookings WHERE user_id=? AND slot_id=?').get(uid,slot.id))fail('Passet är redan bokat.',409);
 const ageOverride=agePolicy.assertBook(uid,slot,{confirmedAdult:p.confirmAdultPresence===true});assertSharedOverlap(uid,slot,p.confirmOverlap===true);
 const bookedCount=db.prepare('SELECT COUNT(*) n FROM bookings WHERE slot_id=?').get(slot.id).n+manualParticipants(slot.manual_names).length+externalCount(slot.id);assertEventCapacity(slot,bookedCount);
 const recommendedLimit=bookingSettings.get().recommended_limit;
 if(slot.kind!=='event'&&bookedCount>=recommendedLimit&&p.confirmOverLimit!==true)fail('Det är redan minst '+recommendedLimit+' anmälda. Vill du boka ändå?',409,'RECOMMENDED_LIMIT');
 const overlaps=db.prepare('SELECT s.title,s.start,s.end FROM bookings b JOIN slots s ON s.id=b.slot_id WHERE s.cancelled=0 AND b.user_id=? AND s.date=? AND s.start<? AND s.end>?').all(uid,slot.date,slot.end,slot.start);
 if(overlaps.length&&p.confirmOverlap!==true)fail('Bokningen överlappar '+overlaps.map(s=>s.title+' '+s.start+'–'+s.end).join(', ')+' den '+slot.date+'. Vill du boka ändå?',409,'OVERLAPPING_BOOKING');
 const booking=db.prepare('INSERT INTO bookings(user_id,slot_id) VALUES(?,?)').run(uid,slot.id);cancellationStats.recordBooking({userId:uid});if(ageOverride)agePolicy.recordOverride(Number(booking.lastInsertRowid),user.id,slot);if(uid!==user.id)notifications.queueBookings(uid,[slot],user);db.exec('COMMIT');
 }catch(e){db.exec('ROLLBACK');throw e}notifications.run().catch(()=>console.error('Bokningsbekräftelse kunde inte skickas.'));return send(snapshot(user));}
 if(url.pathname.startsWith('/api/bookings/')&&req.method==='DELETE'){
 db.exec('BEGIN IMMEDIATE');try{
 const b=db.prepare('SELECT b.*,s.date,s.start,s.end,s.kind,s.title,s.cancelled,s.manual_names FROM bookings b JOIN slots s ON s.id=b.slot_id WHERE b.id=?').get(Number(url.pathname.split('/').pop()));if(!b)fail('Bokningen finns inte.',404);
 if(isCoordinator(user)&&(b.kind==='event'&&b.user_id!==user.id||new Date(b.date+'T'+b.end)<=Date.now()))fail('Samordnare kan bara avboka pågående och kommande arbetspass.',403);
 if(isCoordinator(user)&&b.kind==='event'&&new Date(b.date+'T'+b.start)-Date.now()<86400000)fail('Kontakta eventansvarig vid sen avbokning.',409);
 if(!canManageBookings(user)){if(b.user_id!==user.id)fail('Du saknar behörighet.',403);if(new Date(b.date+'T'+b.start+':00')-Date.now()<86400000)fail('Mindre än 24 timmar kvar. Kontakta katthemmets bemanningsgrupp i Messenger.');}
 agePolicy.assertRemove(b.user_id,db.prepare('SELECT * FROM slots WHERE id=?').get(b.slot_id));
 const greenBefore=scheduleGreenIds(completedCounts());cancellationStats.record({userId:b.user_id,slot:b,actorId:user.id,assisted:canManageBookings(user)});db.prepare('DELETE FROM bookings WHERE id=?').run(b.id);greenCancellationAlerts.lost(String(b.slot_id),greenBefore.has(b.user_id),slot=>slotHasGreen(slot,greenBefore));db.exec('COMMIT');const result=snapshot(user),slot=result.slots.find(s=>s.id===b.slot_id);if(slot&&!slot.cancelled&&slot.booked===1&&new Date(slot.date+'T'+slot.start)>Date.now()&&new Date(slot.date+'T'+slot.start)-Date.now()<=7*86400000)result.cancellation_notice={date:slot.date,start:slot.start,end:slot.end,title:slot.title};return send(result);}catch(error){if(db.isTransaction)db.exec('ROLLBACK');throw error}}

 if(url.pathname==='/api/calendar/week'&&req.method==='GET'){
  const start=url.searchParams.get('start')||'';
  if(!/^\d{4}-\d{2}-\d{2}$/.test(start))fail('Välj en giltig vecka.');
  const monday=new Date(start+'T12:00:00Z');
  if(!Number.isFinite(monday.getTime())||monday.toISOString().slice(0,10)!==start||monday.getUTCDay()!==1)fail('Välj en giltig vecka.');
  const end=new Date(monday);end.setUTCDate(end.getUTCDate()+6);
  const slots=db.prepare('SELECT s.* FROM bookings b JOIN slots s ON s.id=b.slot_id WHERE b.user_id=? AND s.cancelled=0 AND s.date>=? AND s.date<=? ORDER BY s.date,s.start,s.id').all(user.id,start,end.toISOString().slice(0,10));
  if(!slots.length)fail('Du har inga bokade pass denna vecka.',404);
  res.writeHead(200,{'Content-Type':'text/calendar; charset=utf-8','Content-Disposition':'attachment; filename="katthem-vecka-'+start+'.ics"','Cache-Control':'no-store'});
  return res.end(calendarEvents(slots,{shelterId:process.env.PORTAL_SHELTER_ID==='huskvarna'?'':process.env.PORTAL_SHELTER_ID,appUrl:emailSettings.appUrl(),location:shelterFor(user.id).location}));
 }
 if(/^\/api\/bookings\/\d+\/calendar$/.test(url.pathname)&&req.method==='GET'){
  const booking=db.prepare('SELECT b.user_id,s.* FROM bookings b JOIN slots s ON s.id=b.slot_id WHERE b.id=?').get(Number(url.pathname.split('/')[3]));
  if(!booking)fail('Bokningen finns inte.',404);if(booking.user_id!==user.id&&!isAdmin(user))fail('Du saknar behörighet.',403);if(booking.cancelled)fail('Passet är inställt.',409);
  res.writeHead(200,{'Content-Type':'text/calendar; charset=utf-8','Content-Disposition':'attachment; filename="katthem-pass.ics"','Cache-Control':'no-store'});return res.end(calendarEvent(booking,{shelterId:process.env.PORTAL_SHELTER_ID==='huskvarna'?'':process.env.PORTAL_SHELTER_ID,appUrl:emailSettings.appUrl(),location:shelterFor(booking.user_id).location}));
 }
 if(url.pathname==='/api/checklist/template'){
  if(!isAdmin(user))fail('Endast admin och superadmin kan redigera checklistan.',403);
  if(req.method==='GET')return send(checklist.get());
  if(req.method!=='PUT')fail('Metoden stöds inte.',405);checklist.save(await body(req));return send(snapshot(user));
 }
 if(url.pathname==='/api/checklist'&&req.method==='PATCH'){
  const p=await body(req);
  if(!p||Object.keys(p).some(key=>!['item_id','checked'].includes(key))||!checklist.idsFor(user.id).includes(p.item_id)||typeof p.checked!=='boolean')fail('Välj en giltig punkt och om den ska vara ikryssad.');
  if(p.checked)db.prepare('INSERT OR IGNORE INTO checklist_progress(user_id,item_id) VALUES(?,?)').run(user.id,p.item_id);
  else db.prepare('DELETE FROM checklist_progress WHERE user_id=? AND item_id=?').run(user.id,p.item_id);
  return send({item_id:p.item_id,checked:p.checked});
 }
 if(/^\/api\/news\/\d+\/dismiss$/.test(url.pathname)&&req.method==='POST'){const p=await body(req);news.dismiss(user.id,Number(url.pathname.split('/')[3]),p.revision);return send(snapshot(user))}
  if(/^\/api\/slideshow\/images\/[a-f0-9-]{36}$/.test(url.pathname)&&req.method==='GET'){const img=slideshow.image(url.pathname.split('/').pop());res.writeHead(200,{'Content-Type':img.mime,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'});return res.end(img.bytes)}
 if(!isAdmin(user))fail('Du saknar administratörsbehörighet.',403);
 if(url.pathname==='/api/history-retention'&&req.method==='GET')return send(historyRetention.status());
 if(url.pathname==='/api/slideshow'&&req.method==='POST'){slideshow.add(await body(req,500000));return send(snapshot(user))}
 if(/^\/api\/slideshow\/images\/[a-f0-9-]{36}$/.test(url.pathname)&&['PATCH','DELETE'].includes(req.method)){const id=url.pathname.split('/').pop();if(req.method==='DELETE')slideshow.remove(id);else slideshow.update(id,await body(req));return send(snapshot(user))}
 if(/^\/api\/slots\/\d+\/manual-names$/.test(url.pathname)&&req.method==='PUT'){
  const id=Number(url.pathname.split('/')[3]),p=await body(req);if(!p||typeof p.names!=='string'||p.names.length>500||/[\r\n\0]/.test(p.names)||typeof p.previous!=='string'||Object.keys(p).some(k=>!['names','previous'].includes(k)))fail('Ange namn på en rad, högst 500 tecken.');
  const slot=db.prepare('SELECT * FROM slots WHERE id=?').get(id);if(!slot||slot.archived_at||slot.kind==='converted_event')fail('Passet finns inte längre i det här schemat.',404);
  if(slot.manual_names!==p.previous)fail('Namnen har ändrats. Öppna passet igen innan du sparar.',409);
  const accounts=db.prepare('SELECT COUNT(*) n FROM bookings WHERE slot_id=?').get(id).n;if(slot.kind==='event'&&slot.capacity>0&&accounts+manualParticipants(p.names).length+externalCount(id)>slot.capacity)fail('De manuella namnen ryms inte inom händelsens deltagartak.');
  db.prepare('UPDATE slots SET manual_names=? WHERE id=?').run(p.names.trim(),id);return send(snapshot(user));
 }
 if(url.pathname==='/api/volunteer-status'&&req.method==='GET')return send({users:volunteerStatusRows()});
 if(/^\/api\/engagements\/\d+\/checklist\/temporary$/.test(url.pathname)&&req.method==='PATCH'){
  const id=Number(url.pathname.split('/')[3]),target=db.prepare('SELECT id,role FROM users WHERE id=?').get(id);if(!target||engagements.get(id)?.status==='purged')fail('Volontären finns inte.',404);if(!canManageAccount(user,target))fail('Du saknar behörighet att godkänna denna checklista.',403);checklist.setTemporary(id,await body(req),user.id);return send(snapshot(user));
 }
 if(/^\/api\/engagements\/\d+\/checklist$/.test(url.pathname)){
  if(!['GET','PATCH'].includes(req.method))fail('Metoden stöds inte.',405);
  const id=Number(url.pathname.split('/')[3]),target=db.prepare('SELECT id,name,role FROM users WHERE id=?').get(id);
  if(!target||engagements.get(id)?.status==='purged')fail('Volontären finns inte.',404);
  const review=()=>{const template=checklist.forUser(id),ids=new Set(template.groups.flatMap(g=>g.items.map(i=>i.id)));return {user_id:id,name:target.name,...template,can_edit:canManageAccount(user,target),checked_items:db.prepare('SELECT item_id FROM checklist_progress WHERE user_id=?').all(id).map(r=>r.item_id).filter(id=>ids.has(id)).sort()}};
  if(req.method==='PATCH'){
   if(!canManageAccount(user,target))fail('Du saknar behörighet att godkänna denna checklista.',403);
   const p=await body(req);if(!p||Object.keys(p).some(k=>!['revision','checked_items','previous_checked_items','confirmed'].includes(k))||!Number.isInteger(p.revision)||p.confirmed!==true||![p.checked_items,p.previous_checked_items].every(a=>Array.isArray(a)&&a.length<=200&&a.every(i=>typeof i==='string')&&new Set(a).size===a.length))fail('Kontrollera punkterna och bekräfta genomgången innan du sparar.');
   db.exec('BEGIN IMMEDIATE');try{const current=review(),ids=new Set(current.groups.flatMap(g=>g.items.map(i=>i.id)));if(p.revision!==current.revision||JSON.stringify([...p.previous_checked_items].sort())!==JSON.stringify(current.checked_items))fail('Checklistan har ändrats. Öppna den igen innan du sparar.',409);if(p.checked_items.some(i=>!ids.has(i)))fail('En checklistpunkt finns inte längre.',400);
    const desired=new Set(p.checked_items);for(const item of ids){if(desired.has(item))db.prepare('INSERT OR IGNORE INTO checklist_progress(user_id,item_id) VALUES(?,?)').run(id,item);else db.prepare('DELETE FROM checklist_progress WHERE user_id=? AND item_id=?').run(id,item)}db.exec('COMMIT');
   }catch(error){db.exec('ROLLBACK');throw error}
  }
  return send(review());
 }
 if(/^\/api\/engagements\/\d+\/pending-bookings$/.test(url.pathname)&&req.method==='GET'){
  const id=Number(url.pathname.split('/')[3]),target=db.prepare('SELECT * FROM users WHERE id=?').get(id);if(!target||!canManageAccount(user,target))fail('Du saknar behörighet att ändra detta engagemang.',403);
  return send({bookings:engagements.pending([id]),shelter_name:currentShelterName()});
 }
 if(url.pathname==='/api/activity-settings'&&req.method==='PUT'){activitySettings.save(await body(req));return send(snapshot(user))}
 if(url.pathname==='/api/automatic-schedule'&&req.method==='PUT'){automaticSchedule.save(await body(req),{queue:notifications.queue});notifications.run().catch(()=>console.error('Ändringsutskick misslyckades.'));return send(snapshot(user))}
 if(url.pathname==='/api/booking-settings'&&req.method==='PUT'){bookingSettings.save(await body(req));return send(snapshot(user))}
 if(/^\/api\/members\/\d+\/phone$/.test(url.pathname)&&req.method==='PATCH'){
  const id=Number(url.pathname.split('/')[3]),p=await body(req);if(typeof p.phone!=='string'||p.phone.length>100||/[\r\n\0]/.test(p.phone)||!Number.isInteger(p.revision)||Object.keys(p).some(k=>!['phone','revision'].includes(k)))fail('Ange telefonnummer med högst 100 tecken och öppna formuläret igen vid behov.');
  if(!db.prepare('SELECT id FROM member_profiles WHERE id=?').get(id))fail('Volontärprofilen finns inte.',404);
  const saved=db.prepare('UPDATE member_profiles SET phone=?,revision=revision+1,updated_at=? WHERE id=? AND revision=?').run(p.phone.trim(),Date.now(),id,p.revision);if(!saved.changes)fail('Profilen har ändrats. Uppdatera sidan och öppna formuläret igen.',409);return send(snapshot(user));
 }
 if(url.pathname==='/api/branding'&&req.method==='PUT'){branding.save(await body(req,400000));return send(snapshot(user))}
 if(url.pathname==='/api/routine-reminders'&&req.method==='POST'){routineReminders.save(null,await body(req));return send(snapshot(user))}
 if(/^\/api\/routine-reminders\/\d+$/.test(url.pathname)&&['PUT','DELETE'].includes(req.method)){const id=Number(url.pathname.split('/')[3]),p=await body(req);if(req.method==='DELETE')routineReminders.remove(id,p);else routineReminders.save(id,p);return send(snapshot(user))}
 if(url.pathname==='/api/shift-routines'&&req.method==='PUT'){
  const p=await body(req);if(!p||Object.keys(p).some(k=>!['revision','daily','weekly','mode','start','end','types'].includes(k))||!Number.isInteger(p.revision)||!['permanent','temporary','remove'].includes(p.mode||'permanent'))fail('Välj permanent eller tillfällig ändring och öppna redigeraren igen vid behov.');
  const mode=p.mode||'permanent';let result;
  if(mode==='remove')result=db.prepare('UPDATE shift_routines SET temporary_json=NULL,revision=revision+1 WHERE id=1 AND revision=?').run(p.revision);
  else{
   if(typeof p.daily!=='string'||!p.daily.trim()||p.daily.length>2000||!Array.isArray(p.weekly)||p.weekly.length!==7||p.weekly.some(text=>typeof text!=='string'||!text.trim()||text.length>2000))fail('Ange gemensamma rutiner och en text för varje veckodag, högst 2000 tecken per text.');
   const daily=p.daily.trim(),weekly=p.weekly.map(text=>text.trim());
   const types=p.types??null;if(types!==null&&(!types||typeof types!=='object'||Array.isArray(types)||Object.keys(types).length!==3||['morning','afternoon','evening'].some(key=>typeof types[key]!=='string'||!types[key].trim()||types[key].length>2000)))fail('Ange en rutin för morgon, eftermiddag och kväll, högst 2000 tecken vardera.');
   if(mode==='temporary'){
    const validDate=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&value>='2000-01-01'&&value<='2100-12-31'&&Number.isFinite(Date.parse(value+'T12:00:00Z'))&&new Date(value+'T12:00:00Z').toISOString().slice(0,10)===value;
    if(!validDate(p.start)||!validDate(p.end)||p.start>p.end)fail('Ange ett giltigt datumintervall för den tillfälliga ändringen.');
    result=db.prepare('UPDATE shift_routines SET temporary_json=?,revision=revision+1 WHERE id=1 AND revision=?').run(JSON.stringify({start:p.start,end:p.end,daily,weekly,types}),p.revision);
   }else result=db.prepare('UPDATE shift_routines SET daily=?,weekly_json=?,types_json=?,revision=revision+1 WHERE id=1 AND revision=?').run(daily,JSON.stringify(weekly),types?JSON.stringify(types):null,p.revision);
  }
  if(!result.changes)fail('Passrutinerna har ändrats av någon annan. Öppna redigeraren igen.',409);return send(snapshot(user));
 }
 if(url.pathname==='/api/routines'&&req.method==='PUT'){engagements.publish(await body(req));return send(snapshot(user))}
 if(/^\/api\/engagements\/\d+\/introduction-status$/.test(url.pathname)&&req.method==='PATCH'){
  if(!isSuperAdmin(user))fail('Endast superadmin kan ändra introduktionsrutan i profilen.',403);
  const id=Number(url.pathname.split('/')[3]),target=db.prepare('SELECT * FROM users WHERE id=?').get(id);if(!target||!['volunteer','coordinator'].includes(target.role))fail('Välj en volontärprofil.',400);
  const engagement=engagements.setIntroductionStatus(id,await body(req));
  if(url.searchParams.get('response')==='compact')return send({id,engagement,introduction_pending:pendingIntroduction(target,engagement)});
  return send(snapshot(user));
 }
 if(/^\/api\/engagements\/\d+(?:\/(hold|introduction))?$/.test(url.pathname)&&req.method==='PATCH'){const id=Number(url.pathname.split('/')[3]),target=db.prepare('SELECT * FROM users WHERE id=?').get(id);if(!target||!canManageAccount(user,target))fail('Du saknar behörighet att ändra detta engagemang.',403);const p=await body(req),action=url.pathname.split('/')[4];let cancelledBookings=0;if(action==='hold')engagements.hold(id,p);else if(action==='introduction')engagements.approve(id,p);else{db.exec('BEGIN IMMEDIATE');try{
  if(p.cancel_bookings!==undefined&&typeof p.cancel_bookings!=='boolean')fail('Bekräfta automatisk avbokning med kryssrutan.');
  if(['paused','inactive','ended'].includes(p.status)&&p.cancel_bookings===true){const pending=engagements.pending([id]);for(const booking of pending)agePolicy.assertRemove(id,db.prepare('SELECT * FROM slots WHERE id=?').get(booking.slot_id));for(const booking of pending)db.prepare('DELETE FROM bookings WHERE id=?').run(booking.booking_id);cancelledBookings=pending.length}
  engagements.setStatus(id,p);db.exec('COMMIT')
 }catch(error){db.exec('ROLLBACK');throw error}}return send({...snapshot(user),...(!action?{status_change:{cancelled_bookings:cancelledBookings}}:{})})}
 if((url.pathname==='/api/news'&&req.method==='POST')||(/^\/api\/news\/\d+$/.test(url.pathname)&&req.method==='PUT')){const p=await body(req);news.save(req.method==='POST'?null:Number(url.pathname.split('/').pop()),p);return send(snapshot(user))}
 if(/^\/api\/news\/\d+$/.test(url.pathname)&&req.method==='DELETE'){const p=await body(req);news.remove(Number(url.pathname.split('/').pop()),p.revision);return send(snapshot(user))}
 if(url.pathname==='/api/door-code'&&req.method==='PUT'){
  const p=await body(req);if(!p||typeof p.code!=='string'||p.code.length>80||/[\r\n\0]/.test(p.code)||!Number.isInteger(p.revision))fail('Ange en dörrkod med högst 80 tecken och ladda om vid behov.');
  const result=db.prepare('UPDATE door_access SET code=?,revision=revision+1,updated_at=? WHERE id=1 AND revision=?').run(p.code.trim(),Date.now(),p.revision);
  if(!result.changes)fail('Dörrkoden har ändrats av någon annan. Ladda om sidan innan du sparar.',409);return send(snapshot(user));
 }
 if(/^\/api\/members\/\d+\/adult-confirmation$/.test(url.pathname)&&req.method==='PATCH'){const id=Number(url.pathname.split('/')[3]),profile=db.prepare('SELECT * FROM member_profiles WHERE id=?').get(id);if(!profile)fail('Profilen finns inte.',404);const target=db.prepare('SELECT * FROM users WHERE id=?').get(profile.user_id);if(!target||!canManageAccount(user,target)||profile.board_role!=='none'&&!isSuperAdmin(user))fail('Du saknar behörighet att bekräfta att personen är myndig för denna profil.',403);setAdultConfirmation(db,id,await body(req),user.name);return send(snapshot(user));}
 if((url.pathname==='/api/volunteers'&&req.method==='POST')||(/^\/api\/volunteers\/\d+$/.test(url.pathname)&&req.method==='PUT')){const p=await body(req);if(process.env.PORTAL_SHELTER_ID)p.shelter=currentShelterName();volunteers.save(req.method==='POST'?null:Number(url.pathname.split('/').pop()),p,user);void passwordReset.runWelcome().catch(()=>{});return send(snapshot(db.prepare('SELECT * FROM users WHERE id=?').get(user.id)))}
 if((url.pathname==='/api/members'&&req.method==='POST')||(/^\/api\/members\/\d+$/.test(url.pathname)&&req.method==='PUT')){const p=await body(req),id=req.method==='POST'?null:Number(url.pathname.split('/').pop()),existing=id===null?null:members.list().find(m=>m.id===id);
 const accountIds=new Set([existing?.user_id,p.user_id].filter(id=>id!==null&&id!==undefined));
 for(const accountId of accountIds){const target=db.prepare('SELECT * FROM users WHERE id=?').get(accountId);if(target&&!canManageAccount(user,target)&&(p.name!==target.name||p.email?.toLowerCase()!==target.email.toLowerCase()||p.user_id!==undefined&&p.user_id!==existing?.user_id))fail('Endast superadmin får ändra eller koppla om administratörers kontouppgifter.',403)}
 if(process.env.PORTAL_SHELTER_ID)p.shelter=currentShelterName();members.save(id,p);return send(snapshot(user))}

 if(url.pathname==='/api/volunteer-info'&&req.method==='PUT'){
  const p=await body(req),fields=['location'];
  if(fields.some(k=>typeof p?.[k]!=='string'||p[k].length>4000))fail('Varje informationsfält får innehålla högst 4000 tecken.');
  db.prepare('UPDATE volunteer_info SET location=? WHERE id=1').run(...fields.map(k=>p[k].trim()));return send(snapshot(user));
 }
 if(url.pathname.startsWith('/api/email-settings')&&!isSuperAdmin(user))fail('Endast superadmin får hantera e-postinställningar.',403);
 if(url.pathname==='/api/registration-requests'&&req.method==='GET')return send({requests:volunteerRegistration.list()});
 if(/^\/api\/registration-requests\/[a-f0-9-]+$/.test(url.pathname)&&['POST','DELETE'].includes(req.method)){
  const id=url.pathname.split('/').pop();
  if(req.method==='DELETE')return send(volunteerRegistration.remove(id));
  const result=volunteerRegistration.approve(id);
  void passwordReset.runWelcome().catch(()=>{});
  return send(result);
 }
 if(url.pathname==='/api/bulk-mail'&&req.method==='GET')return send({recipients:bulkMailRecipients(),configured:emailSettings.status().configured});
 if(url.pathname==='/api/bulk-mail'&&req.method==='POST'){
  const result=bulkMail.enqueue(await body(req,350000));
  void bulkMail.run().catch(()=>console.error('Massutskicket kunde inte behandlas i bakgrunden.'));
  return send(result,202);
 }
 if(/^\/api\/bulk-mail\/[0-9a-f-]+$/.test(url.pathname)&&req.method==='GET')return send(bulkMail.status(url.pathname.split('/').pop()));
 if(url.pathname==='/api/email-settings'&&req.method==='GET')return send({...emailSettings.settings(),revision:emailStore.revision(),csv_export_status:csvExports.status()});
 if(url.pathname==='/api/email-settings'&&req.method==='PUT'){const p=await body(req);emailSettings.save(p);csvExports.configure();return send({...emailSettings.settings(),revision:emailStore.revision(),csv_export_status:csvExports.status()})}
 if(url.pathname==='/api/email-settings/csv-send'&&req.method==='POST')return send(await csvExports.run({force:true}));
 if(url.pathname==='/api/email-settings/test'&&req.method==='POST'){const p=await body(req);return send(await emailSettings.test(p.to))}
 if(url.pathname==='/api/reminders/send'&&req.method==='POST'){if(!reminders.status().configured)fail('E-post är inte konfigurerad. Öppna E-postinställningar i Administration.',503);const result=await reminders.run();return send({...snapshot(user),reminder_result:result})}
 if(url.pathname==='/api/export'&&req.method==='GET'){
 const rows=db.prepare("SELECT s.date,s.start,s.end,s.title,CASE WHEN s.cancelled=1 THEN 'Inställt' ELSE 'Aktivt' END status,u.name,u.email FROM slots s LEFT JOIN bookings b ON b.slot_id=s.id LEFT JOIN users u ON u.id=b.user_id ORDER BY s.date,s.start").all();
 const cell=v=>'"'+String(v??'').replace(/^[=+@-]/,"'$&").replaceAll('"','""')+'"';res.writeHead(200,{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="katthem-schema.csv"','Cache-Control':'no-store'});return res.end('\uFEFF'+[['Datum','Start','Slut','Pass','Status','Namn','E-post'],...rows.map(Object.values)].map(r=>r.map(cell).join(';')).join('\r\n'));}
 if(/^\/api\/users\/\d+\/welcome$/.test(url.pathname)&&req.method==='POST'){const id=Number(url.pathname.split('/')[3]),target=db.prepare('SELECT id,role FROM users WHERE id=?').get(id);if(!target)fail('Kontot finns inte.',404);if(!canManageAccount(user,target))fail('Endast superadmin får hantera administratörers inbjudningar.',403);passwordReset.retryWelcome(id);void passwordReset.runWelcome().catch(()=>{});return send(snapshot(user))}
 if(/^\/api\/users\/\d+\/password$/.test(url.pathname)&&req.method==='POST'){
  const id=Number(url.pathname.split('/')[3]),p=await body(req);
  if(id===user.id)fail('Byt ditt eget lösenord under Mitt konto.');
  const target=db.prepare('SELECT id,role FROM users WHERE id=?').get(id);if(!target)fail('Kontot finns inte.',404);if(!canManageAccount(user,target))fail('Endast superadmin får byta administratörers lösenord.',403);
  if(typeof p.password!=='string'||p.password.length<10||p.password.length>200)fail('Använd 10–200 tecken.');
  const passwordHash=hash(p.password);
  db.exec('BEGIN IMMEDIATE');try{db.prepare('UPDATE users SET password=? WHERE id=?').run(passwordHash,id);setPasswordChange(db,id,true);db.prepare('DELETE FROM password_resets WHERE user_id=?').run(id);db.prepare('DELETE FROM sessions WHERE user_id=?').run(id);db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}
  return send(snapshot(user));
 }
 if(url.pathname==='/api/users'&&req.method==='POST'){const p=await body(req);if(!p.name?.trim()||!/^\S+@\S+\.\S+$/.test(p.email||'')||typeof p.password!=='string'||p.password.length<10||p.password.length>200)fail('Ange namn, giltig e-post och lösenord med 10–200 tecken.');if(db.prepare('SELECT id FROM users WHERE email=?').get(p.email.trim().toLowerCase()))fail('E-postadressen finns redan.');if(p.role!==undefined&&!['superadmin','admin','coordinator','volunteer'].includes(p.role))fail('Ogiltig roll.');if((p.role||'volunteer')!=='volunteer'&&!isSuperAdmin(user))fail('Endast superadmin får skapa administratörskonton.',403);if(p.member_id!==undefined){if(!Number.isInteger(p.member_id)||!Number.isInteger(p.member_revision))fail('Öppna medlemsprofilen igen.');const profile=db.prepare('SELECT user_id,revision FROM member_profiles WHERE id=?').get(p.member_id);if(!profile)fail('Medlemmen finns inte.',404);if(profile.user_id!==null||profile.revision!==p.member_revision)fail('Medlemsprofilen har ändrats. Öppna den igen.',409);if(db.prepare('SELECT id FROM member_profiles WHERE lower(trim(email))=lower(trim(?)) AND id<>?').get(p.email,p.member_id))fail('E-postadressen finns på en annan medlemsprofil.');}
 const passwordHash=hash(p.password);db.exec('BEGIN IMMEDIATE');try{const result=db.prepare('INSERT INTO users(name,email,password,role,created_at) VALUES(?,?,?,?,?)').run(p.name.trim(),p.email.trim().toLowerCase(),passwordHash,p.role||'volunteer',Date.now());if(p.member_id!==undefined){const updated=db.prepare('UPDATE member_profiles SET user_id=?,name=?,email=?,revision=revision+1,updated_at=? WHERE id=? AND user_id IS NULL AND revision=?').run(Number(result.lastInsertRowid),p.name.trim(),p.email.trim().toLowerCase(),Date.now(),p.member_id,p.member_revision);if(updated.changes!==1)fail('Medlemsprofilen har ändrats. Öppna den igen.',409)}passwordReset.enqueueWelcome(Number(result.lastInsertRowid));db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}void passwordReset.runWelcome().catch(()=>{});return send(snapshot(user));}

 if(['/api/users/import-preview','/api/users/import'].includes(url.pathname)&&req.method==='POST'){
  const p=await body(req,1000000),entries=importEntries(p),selection=selectImportEntries(entries);
  if(url.pathname.endsWith('import-preview'))return send({users:selection.users.map(({name,email,green})=>({name,email,green})),skipped:selection.skipped,total:selection.total});
  const hashes=new Map(selection.users.map(e=>[e.email,hash(e.password||temporaryPassword())]));let imported=0,finalSelection;
  db.exec('BEGIN IMMEDIATE');try{finalSelection=selectImportEntries(entries);const insert=db.prepare('INSERT INTO users(name,email,password,green_manual,created_at) VALUES(?,?,?,?,?)');for(const e of finalSelection.users){const result=insert.run(e.name,e.email,hashes.get(e.email)||hash(e.password||temporaryPassword()),e.green?1:0,Date.now());passwordReset.enqueueWelcome(Number(result.lastInsertRowid));imported++}db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}
  if(imported)void passwordReset.runWelcome().catch(()=>{});return send({...snapshot(user),import_result:{imported,skipped:finalSelection.skipped,total:finalSelection.total}});
 }
 if(/^\/api\/users\/\d+$/.test(url.pathname)&&req.method==='DELETE'){
  const id=Number(url.pathname.split('/')[3]),p=await body(req),target=db.prepare('SELECT * FROM users WHERE id=?').get(id);
  if(!target||engagements.get(id)?.status==='purged')fail('Kontot finns inte.',404);
  const board=db.prepare("SELECT 1 FROM member_profiles WHERE user_id=? AND board_role<>'none'").get(id);
  if(id===user.id||!canManageAccount(user,target)||board&&!isSuperAdmin(user))fail('Du saknar behörighet att radera detta konto.',403);
  if(typeof p.confirm_email!=='string'||p.confirm_email.trim().toLowerCase()!==target.email.toLowerCase())fail('Skriv personens e-postadress för att bekräfta raderingen.');
  db.exec('BEGIN IMMEDIATE');try{for(const table of ['presence_confirmations','presence_last'])if(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(table))db.prepare('DELETE FROM '+table+' WHERE user_id=?').run(id);engagements.erase([id]);db.exec('COMMIT')}catch(error){db.exec('ROLLBACK');throw error}
  return send(snapshot(user));
 }
 if(url.pathname.startsWith('/api/users/')&&req.method==='PATCH'){
  const id=Number(url.pathname.split('/').pop()),p=await body(req),target=db.prepare('SELECT * FROM users WHERE id=?').get(id);
  if(!target)fail('Kontot finns inte.',404);
  if(!canManageAccount(user,target))fail('Endast superadmin får hantera administratörskonton.',403);
  const hasActive=Object.hasOwn(p,'active'),hasGreen=Object.hasOwn(p,'green'),hasRole=Object.hasOwn(p,'role');
  if(!hasActive&&!hasGreen&&!hasRole)fail('Ange en ändring.');
  if(hasActive&&(id===user.id||![true,false,0,1].includes(p.active)))fail('Ogiltig aktivering eller försök att ändra eget konto.');
  if(hasGreen&&(!['volunteer','coordinator'].includes(target.role)||typeof p.green!=='boolean'))fail('Grönmarkering gäller endast volontärer.');
  if(hasGreen&&!hasActive&&!hasRole&&url.searchParams.get('response')==='compact'){
   const completed=completedCounts(id).green.get(id)||0,checklist=checklistComplete(id);
   const green=isGreen({...target,green_manual:Number(p.green)},completed,checklist);
   const affected=[];
   db.prepare('UPDATE users SET green_manual=? WHERE id=?').run(Number(p.green),id);
   if(green!==isGreen(target,completed,checklist)){
    const greenIds=scheduleGreenIds(completedCounts()),bySlot=new Map();
    for(const booking of db.prepare('SELECT slot_id,user_id FROM bookings WHERE slot_id IN (SELECT slot_id FROM bookings WHERE user_id=?)').all(id)){
     bySlot.set(booking.slot_id,(bySlot.get(booking.slot_id)||0)+Number(greenIds.has(booking.user_id)));
    }
    for(const [slotId,green_booked] of bySlot)affected.push({id:slotId,green_booked});
   }
   return send({id,green_manual:p.green,green,slots:affected});
  }
  if(hasRole&&!isSuperAdmin(user))fail('Endast superadmin får ändra behörigheter.',403);if(hasRole&&(!['superadmin','admin','coordinator','volunteer'].includes(p.role)||id===user.id))fail('Ogiltig roll eller försök att ändra egen roll.');db.prepare('UPDATE users SET active=?,green_manual=?,role=? WHERE id=?').run(hasActive?Number(p.active):target.active,hasGreen?Number(p.green):target.green_manual,hasRole?p.role:target.role,id);return send(snapshot(user));
 }

 if(url.pathname==='/api/slots/series'&&req.method==='POST'){
 const p=await body(req);schedule.ensure();ensureOpenHouse();
 if(p.preview===true)return send(extraSlotPlan(p));
 db.exec('BEGIN IMMEDIATE');try{const plan=extraSlotPlan(p);if(p.key!==plan.key)fail('Schemat har ändrats. Förhandsgranska serien igen.',409);const pending=plan.rows.filter(r=>r.status==='new');if(!pending.length)fail('Inga nya pass att skapa.');
 const insert=db.prepare("INSERT INTO slots(date,start,end,title,capacity,note,cancelled,kind,extra_info) VALUES(?,?,?,?,0,?,0,'regular',?)");for(const row of pending)insert.run(row.date,row.start,row.end,row.title,row.note,row.extra_info);db.exec('COMMIT');}catch(e){db.exec('ROLLBACK');throw e}return send(snapshot(user));
 }
 if(url.pathname==='/api/slots'&&req.method==='POST'){

  const p=await body(req);validateSlot(p);const kind=p.kind||'regular';if(!['regular','event'].includes(kind))fail('Öppet hus skapas automatiskt första söndagen i månaden.');
  if(kind==='event'&&new Date(p.date+'T'+p.start)<=new Date())fail('Välj en framtida tid för händelsen.');
  const rule=kind==='event'?{title:p.title.trim(),note:String(p.note||''),cancelled:0}:sundayRules(p.date,p.start,p.end,p.title.trim(),String(p.note||''));if(rule.cancelled)fail('Passet 16–18 är inställt första söndagen i månaden på grund av öppet hus.');
  const staffing=kind==='event'?eventStaffing(p):{required:2,capacity:0};db.prepare('INSERT INTO slots(date,start,end,title,capacity,note,cancelled,kind,extra_info,event_required) VALUES(?,?,?,?,?,?,?,?,?,?)').run(p.date,rule.start||p.start,rule.end||p.end,rule.title,staffing.capacity,rule.note,0,kind,(p.extra_info||'').trim(),staffing.required);return send(snapshot(user));
 }
 if(/^\/api\/slots\/\d+\/archive$/.test(url.pathname)&&req.method==='POST'){
  const id=Number(url.pathname.split('/')[3]);db.exec('BEGIN IMMEDIATE');try{const slot=db.prepare('SELECT * FROM slots WHERE id=?').get(id);if(!slot||slot.archived_at||slot.kind==='converted_event')fail('Passet finns inte längre i schemat.',404);if(!slot.cancelled)fail('Ställ in passet innan det raderas från schemat.',409);db.prepare('UPDATE slots SET archived_at=? WHERE id=? AND cancelled=1').run(Date.now(),id);db.exec('COMMIT');}catch(error){db.exec('ROLLBACK');throw error}return send(snapshot(user));
 }
 if(/^\/api\/slots\/\d+$/.test(url.pathname)&&['PATCH','DELETE'].includes(req.method)){
  const id=Number(url.pathname.split('/').pop());let p=req.method==='DELETE'?{cancelled:true}:await body(req);
  db.exec('BEGIN IMMEDIATE');try{
   const slot=db.prepare('SELECT * FROM slots WHERE id=?').get(id);if(!slot||slot.archived_at||slot.kind==='converted_event')fail('Passet finns inte längre i det här schemat.',404);
   if(new Date(slot.date+'T'+slot.end)<=new Date())fail('Ett avslutat pass kan inte ändras.');
   const openHouseStatusOnly=typeof p.cancelled==='boolean'&&Object.keys(p).every(k=>['cancelled','confirmOverlap'].includes(k));
   if(p.cancelled===false){if(Object.keys(p).some(k=>!['cancelled','confirmOverlap'].includes(k)))fail('Återaktivera passet separat från andra ändringar.');if(!slot.cancelled)fail('Passet är redan aktivt.',409);p={...slot,cancelled:false,confirmOverlap:p.confirmOverlap};}
   const extraOnly=req.method==='PATCH'&&Object.keys(p).length===1&&Object.hasOwn(p,'extra_info');
   if(slot.kind==='open_house'&&!extraOnly&&!openHouseStatusOnly)fail('Öppet hus har fasta tider. Du kan ställa in eller återaktivera ett enskilt tillfälle.');
   if(extraOnly){validateExtraInfo(p.extra_info);db.prepare('UPDATE slots SET extra_info=? WHERE id=?').run(p.extra_info.trim(),id)}
   else if(p.cancelled===true){db.prepare('UPDATE slots SET cancelled=1 WHERE id=?').run(id)}else{
    validateSlot(p);if(new Date(p.date+'T'+p.start)<=new Date())fail('Välj en framtida tid.');
    const rule=slot.kind==='regular'?sundayRules(p.date,p.start,p.end,p.title.trim(),p.note||''):{title:p.title.trim(),note:p.note||'',cancelled:0};
    if(rule.cancelled)fail('Passet 16–18 är inställt första söndagen i månaden på grund av öppet hus.');
    const conflicts=db.prepare('SELECT DISTINCT u.name,s.title,s.start,s.end FROM bookings current JOIN users u ON u.id=current.user_id JOIN bookings other ON other.user_id=current.user_id JOIN slots s ON s.id=other.slot_id WHERE current.slot_id=? AND other.slot_id<>? AND s.cancelled=0 AND s.date=? AND s.start<? AND s.end>?').all(id,id,p.date,p.end,p.start);
    if(conflicts.length&&p.confirmOverlap!==true)fail('Den nya tiden överlappar andra bokningar:\n'+conflicts.map(c=>c.name+': '+c.title+' '+c.start+'–'+c.end).join('\n')+'\nVill du spara ändringen ändå?',409,'OVERLAPPING_BOOKING');
    if(slot.kind==='event'){const staffing=eventStaffing(p,slot),booked=db.prepare('SELECT COUNT(*) n FROM bookings WHERE slot_id=?').get(id).n+manualParticipants(slot.manual_names).length+externalCount(slot.id);if(staffing.capacity>0&&staffing.capacity<booked)fail('Deltagartaket får inte vara lägre än antalet befintliga bokningar.');db.prepare('UPDATE slots SET event_required=?,capacity=? WHERE id=?').run(staffing.required,staffing.capacity,id)}
    db.prepare('UPDATE slots SET date=?,start=?,end=?,title=?,note=?,extra_info=?,cancelled=0 WHERE id=?').run(p.date,p.start,p.end,p.title.trim(),p.note||'',(p.extra_info??slot.extra_info).trim(),id);
    if(slot.cancelled||p.date!==slot.date||p.start!==slot.start||p.end!==slot.end)db.prepare('DELETE FROM reminder_delivery WHERE booking_id IN (SELECT id FROM bookings WHERE slot_id=?)').run(id);
   }
   if(p.date!==undefined&&(p.date!==slot.date||p.start!==slot.start||p.end!==slot.end||slot.cancelled))agePolicy.assertSupported(db.prepare('SELECT * FROM slots WHERE id=?').get(id));
   if(slot.cancelled&&!db.prepare('SELECT cancelled FROM slots WHERE id=?').get(id).cancelled)db.prepare('DELETE FROM suppressed_meetings WHERE slot_id=?').run(id);
   notifications.queue(slot,db.prepare('SELECT * FROM slots WHERE id=?').get(id));
   db.exec('COMMIT');
  }catch(e){db.exec('ROLLBACK');throw e}
  notifications.run().catch(()=>console.error('Ändringsutskick misslyckades.'));
  return send(snapshot(user));
 }
 fail('Sidan finns inte.',404);
 }
 const files={'/':'index.html','/app.js':'app.js','/schedule-view.js':'schedule-view.js','/presence.js':'presence.js','/style.css':'style.css','/theme.js':'theme.js','/short-links.js':'short-links.js','/portal-cat.png':'portal-cat.png','/portal-cat-480.webp':'portal-cat-480.webp','/portal-cat-960.webp':'portal-cat-960.webp'};const file=files[url.pathname];if(!file){res.writeHead(404);return res.end('Not found')}
 const isAsset=file.endsWith('.js')||file.endsWith('.css');
 const conditional=['GET','HEAD'].includes(req.method)&&isAsset;
 let content;
 if(conditional){
  let etag=production?staticValidators.get(file):null;
  if(!etag){
   content=readFileSync(path.join(root,'public',file));
   etag='"'+createHash('sha256').update(content).digest('hex')+'"';
   if(production)staticValidators.set(file,etag);
  }
  res.setHeader('ETag',etag);
  res.setHeader('Cache-Control','public, no-cache');
  if(req.headers['if-none-match']?.split(',').some(value=>['*',etag].includes(value.trim().replace(/^W\//,'')))){
   res.writeHead(304);
   return res.end();
  }
 }else res.setHeader('Cache-Control',file.startsWith('portal-cat')?'public, max-age=86400':'no-store');
 res.setHeader('Content-Type',file.endsWith('.html')?'text/html; charset=utf-8':file.endsWith('.css')?'text/css; charset=utf-8':file.endsWith('.png')?'image/png':file.endsWith('.webp')?'image/webp':'text/javascript; charset=utf-8');res.end(req.method==='HEAD'?undefined:content??readFileSync(path.join(root,'public',file)));
 }catch(e){if(!e.status)console.error(e);send({error:e.status?e.message:'Ett oväntat fel inträffade.',code:e.status?e.code:undefined},e.status||500)}
});
async function maintenance(){cancellationStats.purge();presence.purge();historyRetention.run();schedule.ensure();ensureOpenHouse();await Promise.all([reminders.run(),notifications.run(),csvExports.run(),passwordReset.runWelcome(),activityFollowup.run(),bulkMail.run()])}
const reminderTimer=setInterval(()=>maintenance().catch(()=>console.error('Bakgrundskörning misslyckades.')),60000);reminderTimer.unref();
maintenance().catch(()=>console.error('Bakgrundskörning misslyckades.'));
server.listen(Number(process.env.PORT||3080),host,()=>console.log(`Katthemmet: http://${host}:${server.address().port}`));
for(const signal of ['SIGTERM','SIGINT'])process.on(signal,()=>{
 clearInterval(reminderTimer);server.close(async()=>{await Promise.all([reminders.drain(),notifications.drain(),csvExports.drain(),passwordReset.drainWelcome(),activityFollowup.drain()]);for(const source of ageSourceDatabases.values())source.close();portalRegistry?.close();db.close();process.exit(0)});
 setTimeout(()=>process.exit(1),10000).unref();
});
