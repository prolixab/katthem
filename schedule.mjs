const dateKey=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const shifts=[['08:00','12:00','Morgonpass'],['16:00','18:00','Eftermiddagspass'],['18:00','20:00','Kvällspass']];
export function createSchedule(db,sundayRules){
 // Remember the original position even when an administrator moves a shift.
 const existingTable=db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='schedule_origins'").get();
 db.exec('CREATE TABLE IF NOT EXISTS schedule_origins(date TEXT NOT NULL,start TEXT NOT NULL,slot_id INTEGER NOT NULL REFERENCES slots(id),PRIMARY KEY(date,start))');
 if(!existingTable)db.exec("INSERT OR IGNORE INTO schedule_origins SELECT date,start,MIN(id) FROM slots WHERE kind='regular' AND start IN ('08:00','16:00','18:00') GROUP BY date,start");
 function ensure(now=new Date()){
  const first=new Date(now);first.setHours(12,0,0,0);
  upgradeSundayShifts(db,first);
  db.exec('BEGIN IMMEDIATE');
  try{
   for(let day=0;day<42;day++){
    const d=new Date(first);d.setDate(d.getDate()+day);const date=dateKey(d);
    for(const [start,end,title] of shifts){
     if(db.prepare('SELECT 1 FROM schedule_origins WHERE date=? AND start=?').get(date,start))continue;
     const existing=db.prepare("SELECT id FROM slots WHERE date=? AND start=? AND kind='regular' AND id NOT IN (SELECT slot_id FROM schedule_origins) ORDER BY id LIMIT 1").get(date,start);
     let id=existing?.id;
     if(!id){const rule=sundayRules(date,start,end,title,start==='08:00'?'Mat, rent vatten och en lugn start för katterna.':'Mat, städning och en stunds sällskap.');id=db.prepare("INSERT INTO slots(date,start,end,title,capacity,note,cancelled,kind) VALUES(?,?,?,?,0,?,?,'regular')").run(date,rule.start||start,rule.end||end,rule.title,rule.note,rule.cancelled).lastInsertRowid}
     db.prepare('INSERT INTO schedule_origins(date,start,slot_id) VALUES(?,?,?)').run(date,start,id);
    }
   }
   db.exec('COMMIT');
  }catch(e){db.exec('ROLLBACK');throw e}
 }
 return {ensure};
}

// Split future generated 16–20 Sunday shifts once. Keep historical/custom shifts intact.
export function upgradeSundayShifts(db,now=new Date()){
 db.exec('CREATE TABLE IF NOT EXISTS schedule_migrations(name TEXT PRIMARY KEY)');const migration='split-social-sunday-16-18-18-20-v1';if(db.prepare('SELECT 1 FROM schedule_migrations WHERE name=?').get(migration))return;
 db.exec('BEGIN IMMEDIATE');try{
  const extra=db.prepare('PRAGMA table_info(slots)').all().some(c=>c.name==='extra_info');
  const candidates=db.prepare("SELECT DISTINCT s.* FROM slots s JOIN schedule_origins o ON o.slot_id=s.id AND o.date=s.date AND o.start='16:00' WHERE s.kind='regular' AND s.date>=? AND s.start='16:00' AND s.end='20:00' AND s.title='Socialiseringsgruppen'").all(dateKey(now)).filter(s=>new Date(s.date+'T12:00').getDay()===0&&new Date(s.date+'T16:00')>now);
  for(const slot of candidates){
   let evening=db.prepare("SELECT s.id FROM schedule_origins o JOIN slots s ON s.id=o.slot_id WHERE o.date=? AND o.start='18:00' AND s.id<>? AND s.date=? AND s.start='18:00' AND s.end='20:00' AND s.title='Socialiseringsgruppen'").get(slot.date,slot.id,slot.date)?.id;
   if(!evening){const fields=['date','start','end','title','capacity','note','cancelled','kind',...(extra?['extra_info']:[])],values=[slot.date,'18:00','20:00',slot.title,0,slot.note,slot.cancelled,'regular',...(extra?[slot.extra_info]:[])];evening=Number(db.prepare('INSERT INTO slots('+fields.join(',')+') VALUES('+fields.map(()=>'?').join(',')+')').run(...values).lastInsertRowid)}
   db.prepare("UPDATE slots SET end='18:00' WHERE id=?").run(slot.id);
   db.prepare('INSERT INTO schedule_origins(date,start,slot_id) VALUES(?,?,?) ON CONFLICT(date,start) DO UPDATE SET slot_id=excluded.slot_id').run(slot.date,'18:00',evening);
   for(const booking of db.prepare('SELECT user_id FROM bookings WHERE slot_id=?').all(slot.id))if(!db.prepare('SELECT 1 FROM bookings WHERE user_id=? AND slot_id=?').get(booking.user_id,evening))db.prepare('INSERT INTO bookings(user_id,slot_id) VALUES(?,?)').run(booking.user_id,evening);
  }
  db.prepare('INSERT INTO schedule_migrations(name) VALUES(?)').run(migration);db.exec('COMMIT');
 }catch(error){db.exec('ROLLBACK');throw error}
}

// Stored in each shelter database; disabling never deletes bookings or history.
export const defaultMeetingRule={title:'Volontärsträff',start:'15:30',end:'16:30',note:'Gemensam volontärsträff efter öppet hus. Träffen pågår i en timme.',weekday:0,week:1};
export function meetingDate(anchor,rule){const d=new Date(anchor.slice(0,7)+'-01T12:00:00Z');d.setUTCDate(1+(rule.weekday-d.getUTCDay()+7)%7+(rule.week-1)*7);return d.toISOString().slice(0,10)}
export function socialOnDate(settings,date){return Boolean(settings.social&&(!settings.social_until||date<=settings.social_until)&&!(settings.social_excluded||[]).includes(date))}
export function createAutomaticScheduleSettings(db){
 db.exec('CREATE TABLE IF NOT EXISTS automatic_schedule_settings(id INTEGER PRIMARY KEY CHECK(id=1),social INTEGER NOT NULL DEFAULT 1,meeting INTEGER NOT NULL DEFAULT 1,revision INTEGER NOT NULL DEFAULT 0);INSERT OR IGNORE INTO automatic_schedule_settings(id) VALUES(1);CREATE TABLE IF NOT EXISTS suppressed_meetings(slot_id INTEGER PRIMARY KEY REFERENCES slots(id))');
 if(!db.prepare('PRAGMA table_info(automatic_schedule_settings)').all().some(c=>c.name==='meeting_rule'))db.exec('ALTER TABLE automatic_schedule_settings ADD COLUMN meeting_rule TEXT');
 for(const [name,type] of [['social_until','TEXT'],['social_excluded',"TEXT NOT NULL DEFAULT '[]'"]])if(!db.prepare('PRAGMA table_info(automatic_schedule_settings)').all().some(c=>c.name===name))db.exec('ALTER TABLE automatic_schedule_settings ADD COLUMN '+name+' '+type);
 const get=()=>{const r=db.prepare('SELECT * FROM automatic_schedule_settings WHERE id=1').get();return {social:Boolean(r.social),social_until:r.social_until||'',social_excluded:JSON.parse(r.social_excluded||'[]'),meeting:Boolean(r.meeting),revision:r.revision,meeting_rule:r.meeting_rule?JSON.parse(r.meeting_rule):{...defaultMeetingRule}}};
 function save(p,{now=new Date(),queue=()=>{},migrationKey=null}={}){
  const fail=(message,status=400)=>{throw Object.assign(Error(message),{status})};
  if(!p||Object.keys(p).some(k=>!['social','meeting','revision','meeting_rule','social_until','social_excluded'].includes(k))||typeof p.social!=='boolean'||typeof p.meeting!=='boolean'||!Number.isInteger(p.revision))fail('Välj vilka automatiska pass som ska användas.');
  let rule=p.meeting_rule;
  if(rule){const validTime=t=>typeof t==='string'&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(t);if(typeof rule!=='object'||Array.isArray(rule)||Object.keys(rule).some(k=>!['title','start','end','note','weekday','week'].includes(k))||typeof rule.title!=='string'||!rule.title.trim()||rule.title.length>100||typeof rule.note!=='string'||rule.note.length>1000||!validTime(rule.start)||!validTime(rule.end)||rule.end<=rule.start||!Number.isInteger(rule.weekday)||rule.weekday<0||rule.weekday>6||!Number.isInteger(rule.week)||rule.week<1||rule.week>4)fail('Ange namn, beskrivning, giltig tid och vilken veckodag i månaden träffen ska ske.');rule={...rule,title:rule.title.trim(),note:rule.note.trim()};}
  db.exec('CREATE TABLE IF NOT EXISTS schedule_migrations(name TEXT PRIMARY KEY)');
  db.exec('BEGIN IMMEDIATE');try{
   if(migrationKey&&db.prepare('SELECT 1 FROM schedule_migrations WHERE name=?').get(migrationKey)){db.exec('COMMIT');return get()}
   const old=get();if(old.revision!==p.revision)fail('Inställningen har ändrats. Öppna den igen.',409);
   const validDate=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d+'T12:00:00Z'))&&new Date(d+'T12:00:00Z').toISOString().slice(0,10)===d;
   const until=p.social_until===undefined?old.social_until:p.social_until,excluded=p.social_excluded===undefined?old.social_excluded:p.social_excluded;
   if(typeof until!=='string'||until&&!validDate(until)||!Array.isArray(excluded)||excluded.length>100||excluded.some(d=>!validDate(d)))fail('Ange giltigt slutdatum och datumundantag.');
   const next={social:p.social,social_until:until,social_excluded:[...new Set(excluded)].sort()};
   if(old.social!==next.social||old.social_until!==next.social_until||JSON.stringify(old.social_excluded)!==JSON.stringify(next.social_excluded)){
    for(const s of db.prepare("SELECT s.* FROM slots s JOIN schedule_origins o ON o.slot_id=s.id AND o.date=s.date AND o.start=s.start WHERE s.kind='regular' AND s.date>=? AND s.start IN ('16:00','18:00')").all(dateKey(now))){
     if(new Date(s.date+'T'+s.start)<=now||new Date(s.date+'T12:00').getDay()!==0)continue;
     if(s.cancelled)continue;const regular=s.start==='16:00'?'Eftermiddagspass':'Kvällspass',social=socialOnDate(next,s.date),expected=social?regular:'Socialiseringsgruppen';
     if(s.title!==expected)continue;
     db.prepare('UPDATE slots SET title=?,note=? WHERE id=?').run(social?'Socialiseringsgruppen':regular,social?'Ordinarie uppgifter och en stunds socialiseringsträning med katterna. Anmäl dig gärna till passet.':'Mat, städning och en stunds sällskap.',s.id);
     queue(s,db.prepare('SELECT * FROM slots WHERE id=?').get(s.id));
    }
   }
   if(old.meeting&&!p.meeting){
    for(const s of db.prepare('SELECT s.* FROM slots s JOIN volunteer_meeting_origins v ON v.slot_id=s.id WHERE s.date>=?').all(dateKey(now))){
     if(new Date(s.date+'T'+s.start)<=now||s.cancelled)continue;
     db.prepare('UPDATE slots SET cancelled=1 WHERE id=?').run(s.id);db.prepare('INSERT OR IGNORE INTO suppressed_meetings VALUES(?)').run(s.id);queue(s,db.prepare('SELECT * FROM slots WHERE id=?').get(s.id));
    }
   }
   if(rule&&JSON.stringify(rule)!==JSON.stringify(old.meeting_rule)){
    for(const s of db.prepare('SELECT s.*,v.date anchor FROM slots s JOIN volunteer_meeting_origins v ON v.slot_id=s.id').all()){
     if(s.cancelled||new Date(s.date+'T'+s.start)<=now)continue;
     const date=meetingDate(s.anchor,rule);if(new Date(date+'T'+rule.start)<=now)fail('Det nya upplägget skulle flytta en kommande träff bakåt i tiden. Ändra det tillfället separat först.');
     const conflict=db.prepare('SELECT 1 FROM bookings b JOIN bookings other ON other.user_id=b.user_id JOIN slots x ON x.id=other.slot_id WHERE b.slot_id=? AND other.slot_id<>? AND x.cancelled=0 AND x.date=? AND x.start<? AND x.end>? LIMIT 1').get(s.id,s.id,date,rule.end,rule.start);if(conflict)fail('En bokad deltagare har ett annat pass som överlappar den nya träfftiden. Ändra bokningen först.',409);
     db.prepare('UPDATE slots SET date=?,start=?,end=?,title=?,note=? WHERE id=?').run(date,rule.start,rule.end,rule.title,rule.note,s.id);
     if((date!==s.date||rule.start!==s.start||rule.end!==s.end)&&db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='reminder_delivery'").get())db.prepare('DELETE FROM reminder_delivery WHERE booking_id IN (SELECT id FROM bookings WHERE slot_id=?)').run(s.id);
     queue(s,db.prepare('SELECT * FROM slots WHERE id=?').get(s.id));
    }
    db.prepare('UPDATE automatic_schedule_settings SET meeting_rule=? WHERE id=1').run(JSON.stringify(rule));
   }
   if(!old.meeting&&p.meeting)db.exec('DELETE FROM suppressed_meetings');
   db.prepare('UPDATE automatic_schedule_settings SET social=?,social_until=?,social_excluded=?,meeting=?,revision=revision+1 WHERE id=1').run(Number(p.social),next.social_until,JSON.stringify(next.social_excluded),Number(p.meeting));if(migrationKey)db.prepare('INSERT INTO schedule_migrations VALUES(?)').run(migrationKey);db.exec('COMMIT');return get();
  }catch(e){db.exec('ROLLBACK');throw e}
 }
 return {get,save};
}

// Confirmed one-time time change. Keep occurrence IDs, participants and individually moved dates.
export function migrateMeetingTime(db,{now=new Date(),queue=()=>{}}={}){
 db.exec('CREATE TABLE IF NOT EXISTS migrations(name TEXT PRIMARY KEY)');const key='volunteer-meeting-1530-1630';if(db.prepare('SELECT 1 FROM migrations WHERE name=?').get(key))return;
 db.exec('BEGIN IMMEDIATE');try{
  const old=db.prepare('SELECT meeting_rule FROM automatic_schedule_settings WHERE id=1').get(),rule=old.meeting_rule?JSON.parse(old.meeting_rule):{...defaultMeetingRule};
  rule.start='15:30';rule.end='16:30';db.prepare('UPDATE automatic_schedule_settings SET meeting_rule=?,revision=revision+1 WHERE id=1').run(JSON.stringify(rule));
  for(const slot of db.prepare('SELECT s.* FROM slots s JOIN volunteer_meeting_origins v ON v.slot_id=s.id WHERE s.cancelled=0').all()){
   if(new Date(slot.date+'T'+slot.start)<=now||slot.start==='15:30'&&slot.end==='16:30')continue;
   db.prepare("UPDATE slots SET start='15:30',end='16:30' WHERE id=?").run(slot.id);
   if(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='reminder_delivery'").get())db.prepare('DELETE FROM reminder_delivery WHERE booking_id IN (SELECT id FROM bookings WHERE slot_id=?)').run(slot.id);
   queue(slot,db.prepare('SELECT * FROM slots WHERE id=?').get(slot.id));
  }
  db.prepare('INSERT INTO migrations VALUES(?)').run(key);db.exec('COMMIT');
 }catch(error){db.exec('ROLLBACK');throw error}
}

// Requested change is specific to the original Huskvarna shelter, never other homes.
export function applyHuskvarnaSocialFinish(settings,{home,organization,now=new Date(),queue=()=>{}}={}){
 if(home!=='huskvarna'||organization!=='varnamo-huskvarna')return false;
 const old=settings.get();settings.save({...old,social:true,social_until:'2026-12-27',social_excluded:[...new Set([...old.social_excluded,'2026-12-20'])]},{now,queue,migrationKey:'huskvarna-social-finish-2026-12-v1'});return true;
}

export function createVolunteerIntroductionSchedule(db,{home,organization}={}){
 const enabled=home==='huskvarna'&&organization==='varnamo-huskvarna';
 const info=()=>enabled?{weekday:3,week:2,start:'18:30',end:'19:30',title:'Introduktion för nya volontärer'}:null;
 function ensure(now=new Date()){
  if(!enabled)return;
  // Retain the origin even when an occurrence is moved, cancelled, archived or purged.
  db.exec('CREATE TABLE IF NOT EXISTS volunteer_introduction_origins(date TEXT PRIMARY KEY,slot_id INTEGER REFERENCES slots(id) ON DELETE SET NULL)');
  db.exec('BEGIN IMMEDIATE');try{
   for(let month=0;month<12;month++){
    const first=new Date(now.getFullYear(),now.getMonth()+month,1,12),anchor=dateKey(first),date=meetingDate(anchor,{week:2,weekday:3});
    if(new Date(date+'T18:30')<=now||db.prepare('SELECT 1 FROM volunteer_introduction_origins WHERE date=?').get(date))continue;
    const existing=db.prepare("SELECT id FROM slots WHERE date=? AND start='18:30' AND end='19:30' AND title='Introduktion för nya volontärer' AND kind='event' ORDER BY id LIMIT 1").get(date);
    const id=existing?.id||Number(db.prepare("INSERT INTO slots(date,start,end,title,capacity,note,cancelled,kind,event_required) VALUES(?,'18:30','19:30','Introduktion för nya volontärer',0,?,0,'event',1)").run(date,'Stående introduktionstillfälle för nya volontärer i Huskvarna. Andra onsdagen varje månad kl. 18.30–19.30. Deltagande stäms av med ansvarig på katthemmet.').lastInsertRowid);
    db.prepare('INSERT INTO volunteer_introduction_origins VALUES(?,?)').run(date,id);
   }
   db.exec('COMMIT');
  }catch(error){db.exec('ROLLBACK');throw error}
 }
 return {ensure,info};
}
