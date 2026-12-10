import {isLocalAccount} from './password-policy.mjs';
import {randomUUID} from 'node:crypto';
export function createNotifications(db,mailProvider,{recipient=id=>db.prepare('SELECT id,name,email,active FROM users WHERE id=?').get(id),shelterName=()=>'Katthemmet',location=()=>''}={}){
 db.exec(`CREATE TABLE IF NOT EXISTS change_notifications(id TEXT PRIMARY KEY,user_id INTEGER NOT NULL REFERENCES users(id),subject TEXT NOT NULL,text TEXT NOT NULL,sent_at INTEGER,attempts INTEGER NOT NULL DEFAULT 0,last_error TEXT);`);
 if(!db.prepare('PRAGMA table_info(change_notifications)').all().some(c=>c.name==='slot_id'))db.exec('ALTER TABLE change_notifications ADD COLUMN slot_id INTEGER REFERENCES slots(id) ON DELETE CASCADE');
 if(!db.prepare('PRAGMA table_info(change_notifications)').all().some(c=>c.name==='slot_date'))db.exec("ALTER TABLE change_notifications ADD COLUMN slot_date TEXT NOT NULL DEFAULT ''");
 for(const row of db.prepare("SELECT id,subject FROM change_notifications WHERE slot_date=''").all()){const date=row.subject.match(/(\d{4}-\d{2}-\d{2})$/)?.[1];if(date)db.prepare('UPDATE change_notifications SET slot_date=? WHERE id=?').run(date,row.id);}
 function queue(before,after){
  if(['date','start','end','title','note','extra_info','cancelled'].every(k=>before[k]===after[k]))return;
  const action=after.cancelled?'Inställt':before.cancelled?'Bokningsbart igen':'Ändrat';
  const when=s=>`${s.date} kl. ${s.start}–${s.end}`;
  for(const u of db.prepare('SELECT u.id,u.name,u.email FROM bookings b JOIN users u ON u.id=b.user_id WHERE b.slot_id=? AND u.active=1').all(after.id)){
   if(isLocalAccount(u.email))continue;
   const text=`Hej ${u.name}!\n\n${action}: ${after.title}\n${when(after)}\n${before.date!==after.date||before.start!==after.start||before.end!==after.end?'Tidigare tid: '+when(before)+'\n':''}\n${after.note}\n${after.extra_info||''}\n\n${after.cancelled?'Passet är inställt. Din anmälan finns kvar i historiken.':'Din bokning finns kvar.'}\nSe aktuell information i volontärportalen: ${mailProvider.appUrl()}\n\nHitta tillbaka till Tassportalen\nPortalens adress: ${new URL(mailProvider.appUrl()).origin}\nSpara gärna adressen som ett bokmärke i din webbläsare.`;
   db.prepare('INSERT INTO change_notifications(id,user_id,subject,text,slot_id,slot_date) VALUES(?,?,?,?,?,?)').run(randomUUID(),u.id,`${action}: ${after.title} ${after.date}`,text,after.id,after.date);
  }
 }
 function queueBookings(uid,slots,actor,{id=randomUUID(),shelter=shelterName(),address=location()}={}){
  const u=recipient(uid);if(!u?.active||isLocalAccount(u.email)||/\.invalid$/i.test(u.email)||!slots.length)return;
  const text='Hej '+u.name+'!\n\n'+actor.name+' har bokat följande åt dig på '+shelter+':\n\n'+slots.map(s=>s.title+' – '+s.date+' kl. '+s.start+'–'+s.end).join('\n')+'\n\n'+(address?'Adress: '+address+'\n\n':'')+'Bokningen är registrerad. Kontrollera tiderna i Mina bokningar: '+mailProvider.appUrl()+'\nAvboka senast 24 timmar före passet. Vid senare förhinder kontaktar du katthemmets bemanningsgrupp i Messenger.';
  db.prepare('INSERT OR IGNORE INTO change_notifications(id,user_id,subject,text,slot_id,slot_date) VALUES(?,?,?,?,?,?)').run(id,uid,'Bokningsbekräftelse: '+shelter+' – '+slots[0].date,text,slots.length===1&&Number.isInteger(slots[0].id)?slots[0].id:null,slots[0].date);
 }
 let inFlight=null;
 async function execute(){
  if(!mailProvider.status().configured)return;
  for(const row of db.prepare('SELECT n.*,u.email FROM change_notifications n JOIN users u ON u.id=n.user_id WHERE n.sent_at IS NULL AND u.active=1 AND lower(trim(u.email)) NOT LIKE \'%.local\' ORDER BY n.rowid').all()){
   const target=recipient(row.user_id);if(!target?.active||isLocalAccount(target.email)||/\.invalid$/i.test(target.email))continue;
   try{await mailProvider.send({to:target.email,subject:row.subject,text:row.text,key:'katthem-change/'+row.id});db.prepare('UPDATE change_notifications SET sent_at=?,last_error=NULL,attempts=attempts+1 WHERE id=?').run(Date.now(),row.id)}
   catch{db.prepare('UPDATE change_notifications SET attempts=attempts+1,last_error=? WHERE id=?').run('Kunde inte skicka mejlet. Nytt försök görs automatiskt.',row.id)}
  }
 }
 function run(){if(!inFlight)inFlight=execute().finally(()=>{inFlight=null});return inFlight}
 function status(){return {pending:db.prepare('SELECT COUNT(*) n FROM change_notifications n JOIN users u ON u.id=n.user_id WHERE sent_at IS NULL AND u.active=1 AND lower(trim(u.email)) NOT LIKE \'%.local\'').get().n,failed:db.prepare('SELECT COUNT(*) n FROM change_notifications n JOIN users u ON u.id=n.user_id WHERE sent_at IS NULL AND last_error IS NOT NULL AND u.active=1 AND lower(trim(u.email)) NOT LIKE \'%.local\'').get().n}}
 return {queue,queueBookings,run,status,drain:()=>inFlight||Promise.resolve()};
}
