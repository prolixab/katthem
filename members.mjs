import {canonicalShelterName} from './shelter.mjs';
export function createMembers(db){
 db.exec("CREATE TABLE IF NOT EXISTS member_profiles(id INTEGER PRIMARY KEY,name TEXT NOT NULL,email TEXT NOT NULL DEFAULT '',phone TEXT NOT NULL DEFAULT '',status TEXT NOT NULL DEFAULT 'active',board_role TEXT NOT NULL DEFAULT 'none',board_title TEXT NOT NULL DEFAULT '',responsibilities TEXT NOT NULL DEFAULT '',note TEXT NOT NULL DEFAULT '',revision INTEGER NOT NULL DEFAULT 0,updated_at INTEGER NOT NULL);");
 if(!db.prepare('PRAGMA table_info(member_profiles)').all().some(c=>c.name==='user_id'))db.exec('ALTER TABLE member_profiles ADD COLUMN user_id INTEGER REFERENCES users(id)');
 if(!db.prepare('PRAGMA table_info(member_profiles)').all().some(c=>c.name==='birth_date'))db.exec("ALTER TABLE member_profiles ADD COLUMN birth_date TEXT NOT NULL DEFAULT ''");
 for(const [name,type] of [['adult_confirmed_at','INTEGER NOT NULL DEFAULT 0'],['adult_confirmed_by',"TEXT NOT NULL DEFAULT ''"]])if(!db.prepare('PRAGMA table_info(member_profiles)').all().some(c=>c.name===name))db.exec('ALTER TABLE member_profiles ADD COLUMN '+name+' '+type);
 if(!db.prepare('PRAGMA table_info(member_profiles)').all().some(c=>c.name==='hide_birthday'))db.exec('ALTER TABLE member_profiles ADD COLUMN hide_birthday INTEGER NOT NULL DEFAULT 0');
 // Membership is not part of the volunteer module. Remove legacy data, not just UI fields.
 const removed=['address','member_number','member_since','is_member'],columns=new Set(db.prepare('PRAGMA table_info(member_profiles)').all().map(c=>c.name));
 if(removed.some(c=>columns.has(c))){db.exec('PRAGMA secure_delete=ON;BEGIN IMMEDIATE');try{db.exec('DROP INDEX IF EXISTS member_number_unique');for(const field of removed)if(columns.has(field))db.exec('ALTER TABLE member_profiles DROP COLUMN '+field);db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}db.exec('VACUUM')}
 if(!db.prepare('PRAGMA table_info(member_profiles)').all().some(c=>c.name==='shelter'))db.exec("ALTER TABLE member_profiles ADD COLUMN shelter TEXT NOT NULL DEFAULT ''");
 if(!db.prepare('PRAGMA table_info(member_profiles)').all().some(c=>c.name==='animal_care_trained'))db.exec('ALTER TABLE member_profiles ADD COLUMN animal_care_trained INTEGER NOT NULL DEFAULT 0');
 if(!db.prepare('PRAGMA table_info(member_profiles)').all().some(c=>c.name==='email_reminders'))db.exec('ALTER TABLE member_profiles ADD COLUMN email_reminders INTEGER NOT NULL DEFAULT 1');
 if(!db.prepare('PRAGMA table_info(member_profiles)').all().some(c=>c.name==='messenger_url'))db.exec("ALTER TABLE member_profiles ADD COLUMN messenger_url TEXT NOT NULL DEFAULT ''");
 if(!db.prepare('PRAGMA table_info(member_profiles)').all().some(c=>c.name==='volunteer_bag'))db.exec('ALTER TABLE member_profiles ADD COLUMN volunteer_bag INTEGER NOT NULL DEFAULT 0');
 if(!db.prepare('PRAGMA table_info(member_profiles)').all().some(c=>c.name==='contact_focus'))db.exec("ALTER TABLE member_profiles ADD COLUMN contact_focus TEXT NOT NULL DEFAULT ''");
 for(const row of db.prepare('SELECT id,shelter FROM member_profiles').all()){const name=canonicalShelterName(row.shelter);if(name!==row.shelter)db.prepare('UPDATE member_profiles SET shelter=?,revision=revision+1,updated_at=? WHERE id=?').run(name,Date.now(),row.id)}
 db.exec('CREATE UNIQUE INDEX IF NOT EXISTS member_account_unique ON member_profiles(user_id) WHERE user_id IS NOT NULL');
 function syncAccounts(){
  db.exec('BEGIN IMMEDIATE');try{
   const lifecycle=Boolean(db.prepare("SELECT 1 FROM sqlite_master WHERE name='engagements'").get());
   for(const u of db.prepare("SELECT id,name,email FROM users"+(lifecycle?" WHERE id NOT IN (SELECT user_id FROM engagements WHERE status='purged')":"")).all()){
    const linked=db.prepare('SELECT id,name,email FROM member_profiles WHERE user_id=?').get(u.id);
    if(linked){if(linked.name!==u.name||linked.email!==u.email)db.prepare('UPDATE member_profiles SET name=?,email=?,revision=revision+1,updated_at=? WHERE id=?').run(u.name,u.email,Date.now(),linked.id);continue}
    const matches=db.prepare('SELECT id,user_id FROM member_profiles WHERE lower(trim(email))=lower(trim(?))').all(u.email);
    if(matches.length===1&&matches[0].user_id===null)db.prepare('UPDATE member_profiles SET user_id=?,name=?,email=?,revision=revision+1,updated_at=? WHERE id=?').run(u.id,u.name,u.email,Date.now(),matches[0].id);
    else if(!matches.length)db.prepare('INSERT INTO member_profiles(name,email,user_id,updated_at) VALUES(?,?,?,?)').run(u.name,u.email,u.id,Date.now());
   }
   db.exec('COMMIT');
  }catch(e){db.exec('ROLLBACK');throw e}
 }
 const list=()=>db.prepare('SELECT * FROM member_profiles ORDER BY name COLLATE NOCASE,id').all().map(m=>({...m,volunteer_bag:Boolean(m.volunteer_bag),animal_care_trained:Boolean(m.animal_care_trained),email_reminders:Boolean(m.email_reminders),hide_birthday:Boolean(m.hide_birthday)}));
 function save(id,p,{transaction=true,validateOnly=false}={}){
  const fail=(message,status=400)=>{throw Object.assign(new Error(message),{status})};
  if(!p||typeof p!=='object')fail('Kontrollera volontärsuppgifterna.');
  const limits={name:100,email:254,phone:100,status:30,board_role:30,board_title:100,responsibilities:2000,note:3000,birth_date:10,shelter:150,messenger_url:500,contact_focus:20},data={};
  const previousDetails=id===null?null:db.prepare('SELECT shelter,animal_care_trained,messenger_url,volunteer_bag,contact_focus,hide_birthday,email_reminders FROM member_profiles WHERE id=?').get(id);if(p.shelter===undefined)p={...p,shelter:previousDetails?.shelter||''};if(p.messenger_url===undefined)p={...p,messenger_url:previousDetails?.messenger_url||''};
  if(p.contact_focus===undefined)p={...p,contact_focus:previousDetails?.contact_focus||''};
  for(const [key,limit] of Object.entries(limits)){if(key==='birth_date'&&p[key]===undefined)p={...p,birth_date:''};if(typeof p[key]!=='string'||p[key].length>limit)fail('Kontrollera volontärsuppgifterna och textlängderna.');data[key]=p[key].trim()}
  if(data.messenger_url&&!/^https?:/i.test(data.messenger_url)){if(!/^[A-Za-z0-9._-]{1,150}$/.test(data.messenger_url))fail('Ange ditt Messenger-användarnamn eller en giltig länk.');data.messenger_url='https://m.me/'+data.messenger_url}
  if(data.messenger_url){try{const url=new URL(data.messenger_url);if(url.protocol!=='https:'||url.username||url.password||url.port||!(['m.me','messenger.com','www.messenger.com'].includes(url.hostname)&&url.pathname!=='/'||['facebook.com','www.facebook.com','m.facebook.com'].includes(url.hostname)&&url.pathname.startsWith('/messages/t/')))throw Error();data.messenger_url=url.href}catch{fail('Ange en giltig HTTPS-länk till Messenger (m.me, messenger.com eller facebook.com/messages/t/), eller lämna fältet tomt.')}}
  if(!['','jonkoping','varnamo','both'].includes(data.contact_focus))fail('Välj giltigt kontaktansvar.');
  data.shelter=canonicalShelterName(data.shelter);
  if(!data.name)fail('Ange volontärens namn.');
  if(data.email&&!/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(data.email))fail('Ange giltig e-postadress eller lämna fältet tomt.');
  if(!['active','supporting','paused','ended'].includes(data.status)||!['none','chair','vice_chair','treasurer','secretary','member','deputy','other'].includes(data.board_role))fail('Kontrollera volontärstatus och styrelseroll.');
  if(data.board_role==='other'&&!data.board_title)fail('Ange den övriga styrelserollens namn.');
  if(data.board_role!=='other')data.board_title='';
  if(id!==null&&(!Number.isInteger(id)||!db.prepare('SELECT id FROM member_profiles WHERE id=?').get(id)))fail('Volontären finns inte.',404);
  if(id!==null&&!Number.isInteger(p.revision))fail('Ladda om volontärprofilen innan du sparar.');
  if(data.birth_date&&(!/^\d{4}-\d{2}-\d{2}$/.test(data.birth_date)||!Number.isFinite(new Date(data.birth_date+'T12:00:00Z').getTime())||new Date(data.birth_date+'T12:00:00Z').toISOString().slice(0,10)!==data.birth_date||data.birth_date>new Date().toISOString().slice(0,10)))fail('Ange ett giltigt födelsedatum som inte ligger i framtiden.');
  const previous=id===null?null:db.prepare('SELECT user_id FROM member_profiles WHERE id=?').get(id);
  if(previous?.user_id&&p.user_id!==undefined&&p.user_id!==previous.user_id)fail('En befintlig kontokoppling kan inte bytas eller tas bort här.');
  if(id===null&&data.email&&db.prepare('SELECT id FROM member_profiles WHERE lower(trim(email))=lower(trim(?))').get(data.email))fail('En volontärprofil med denna e-post finns redan. Öppna den befintliga profilen.');
  data.user_id=p.user_id===undefined?(previous?.user_id??null):p.user_id;
  if(data.user_id!==null){
   if(db.prepare("SELECT 1 FROM sqlite_master WHERE name='engagements'").get()){const current=id===null?null:db.prepare('SELECT status FROM member_profiles WHERE id=?').get(id);if(current&&current.status!==data.status)fail('Ändra paus och avslut under Engagemang, introduktion och gallring.');}
   if(!Number.isInteger(data.user_id)||!db.prepare('SELECT id FROM users WHERE id=?').get(data.user_id))fail('Välj ett befintligt konto.');
   if(db.prepare('SELECT id FROM member_profiles WHERE user_id=? AND id<>?').get(data.user_id,id??-1))fail('Kontot är redan kopplat till en annan volontärprofil.');
   if(!data.email)fail('E-post krävs för en volontär med inloggningskonto.');
   if(db.prepare('SELECT id FROM users WHERE lower(email)=lower(?) AND id<>?').get(data.email,data.user_id))fail('E-postadressen används av ett annat konto.');
  }
  if(p.animal_care_trained!==undefined&&typeof p.animal_care_trained!=='boolean')fail('Välj om djurvårdsutbildningen är genomgången.');data.animal_care_trained=p.animal_care_trained===undefined?Number(previousDetails?.animal_care_trained||0):Number(p.animal_care_trained);
  if(p.volunteer_bag!==undefined&&typeof p.volunteer_bag!=='boolean')fail('Välj om volontärspåsen har delats ut.');data.volunteer_bag=p.volunteer_bag===undefined?Number(previousDetails?.volunteer_bag||0):Number(p.volunteer_bag);
  if(p.hide_birthday!==undefined&&typeof p.hide_birthday!=='boolean')fail('Välj om födelsedagen ska döljas.');data.hide_birthday=p.hide_birthday===undefined?Number(previousDetails?.hide_birthday||0):Number(p.hide_birthday);
  if(p.email_reminders!==undefined&&typeof p.email_reminders!=='boolean')fail('Välj om du vill få påminnelsemejl.');data.email_reminders=p.email_reminders===undefined?Number(previousDetails?.email_reminders??1):Number(p.email_reminders);
  if(validateOnly)return data;
  const fields=[...Object.keys(limits),'user_id','animal_care_trained','volunteer_bag','hide_birthday','email_reminders'],values=fields.map(key=>data[key]);
  if(transaction)db.exec('BEGIN IMMEDIATE');try{
  if(data.user_id!==null)db.prepare('UPDATE users SET name=?,email=? WHERE id=?').run(data.name,data.email.toLowerCase(),data.user_id);
  if(id===null){const result=db.prepare('INSERT INTO member_profiles('+fields.join(',')+',updated_at) VALUES('+fields.map(()=>'?').join(',')+',?)').run(...values,Date.now());if(transaction)db.exec('COMMIT');return Number(result.lastInsertRowid)}
  const result=db.prepare('UPDATE member_profiles SET '+fields.map(key=>key+'=?').join(',')+',revision=revision+1,updated_at=? WHERE id=? AND revision=?').run(...values,Date.now(),id,p.revision);
  if(!result.changes)fail('Profilen har ändrats. Öppna den igen innan du sparar.',409);if(transaction)db.exec('COMMIT');return id;
  }catch(e){if(transaction)db.exec('ROLLBACK');throw e}
 }
 return {list,save,syncAccounts};
}
