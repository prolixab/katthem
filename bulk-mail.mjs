import {createHash} from 'node:crypto';

const digest=value=>createHash('sha256').update(value).digest('hex');
const fail=(message,status=400)=>{throw Object.assign(new Error(message),{status})};

export function createBulkMail(db,{provider,recipients,now=Date.now}){
 db.exec(`CREATE TABLE IF NOT EXISTS bulk_mail(
  id TEXT PRIMARY KEY, subject TEXT NOT NULL, body TEXT NOT NULL, created_at INTEGER NOT NULL
 );
 CREATE TABLE IF NOT EXISTS bulk_mail_delivery(
  campaign TEXT NOT NULL REFERENCES bulk_mail(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL, address_hash TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending',
  PRIMARY KEY(campaign,user_id)
 );`);
 function status(id){
  if(!db.prepare('SELECT 1 FROM bulk_mail WHERE id=?').get(id))fail('Utskicket finns inte.',404);
  const counts={pending:0,sent:0,failed:0,skipped:0,uncertain:0};
  for(const row of db.prepare('SELECT status,count(*) AS total FROM bulk_mail_delivery WHERE campaign=? GROUP BY status').all(id))counts[row.status]=row.total;
  return {id,...counts};
 }
 function enqueue(input){
  const {id,subject,body,selected}=input??{};
  if(typeof id!=='string'||!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id))fail('Öppna utskicksformuläret igen.');
  if(db.prepare('SELECT 1 FROM bulk_mail WHERE id=?').get(id))return status(id);
  if(!provider.status().configured)fail('Aktivera katthemmets e-postinställningar först.');
  if(typeof subject!=='string'||!subject.trim()||subject.length>150||/[\r\n]/.test(subject)||typeof body!=='string'||!body.trim()||body.length>8000)fail('Ange ämne (max 150 tecken) och meddelande (max 8 000 tecken).');
  if(!Array.isArray(selected)||!selected.length||selected.length>1000||selected.some(r=>!Number.isSafeInteger(r?.id)||typeof r.email!=='string'))fail('Välj mellan 1 och 1 000 mottagare.');
  const available=new Map(recipients().map(r=>[r.id,r]));
  const unique=new Map();
  for(const person of selected){
   const current=available.get(person.id);
   if(!current||current.email!==person.email)fail('Mottagarlistan har ändrats. Öppna utskicket igen och kontrollera urvalet.',409);
   unique.set(current.email.toLowerCase(),current);
  }
  db.exec('BEGIN IMMEDIATE');
  try{
   db.prepare('INSERT INTO bulk_mail VALUES(?,?,?,?)').run(id,subject.trim(),body.trim(),now());
   const insert=db.prepare('INSERT INTO bulk_mail_delivery(campaign,user_id,address_hash) VALUES(?,?,?)');
   for(const person of unique.values())insert.run(id,person.id,digest(person.email));
   db.exec('COMMIT');
  }catch(error){db.exec('ROLLBACK');throw error}
  return status(id);
 }
 let busy=false;
 async function run(){
  if(busy)return;
  busy=true;
  try{
   const expiry=now()-86400000;
   db.prepare("UPDATE bulk_mail_delivery SET status='skipped',address_hash='' WHERE status='pending' AND campaign IN (SELECT id FROM bulk_mail WHERE created_at<?)").run(expiry);
   if(provider.status().configured){
    const pending=db.prepare("SELECT d.*,m.subject,m.body FROM bulk_mail_delivery d JOIN bulk_mail m ON m.id=d.campaign WHERE d.status='pending' ORDER BY m.created_at,d.user_id LIMIT 20").all();
    const result=db.prepare("UPDATE bulk_mail_delivery SET status=?,address_hash='' WHERE campaign=? AND user_id=? AND status='pending'");
    const finish=db.prepare('UPDATE bulk_mail_delivery SET status=? WHERE campaign=? AND user_id=?');
    for(const row of pending){
     const current=recipients(row.user_id)[0];
     if(!current||digest(current.email)!==row.address_hash){result.run('skipped',row.campaign,row.user_id);continue}
     // Do not retry automatically after an interrupted SMTP attempt.
     if(!result.run('uncertain',row.campaign,row.user_id).changes)continue;
     try{
      await provider.send({to:current.email,subject:row.subject,text:row.body,key:'bulk-mail/'+row.campaign+'/'+row.user_id});
      finish.run('sent',row.campaign,row.user_id);
     }catch{finish.run('failed',row.campaign,row.user_id)}
    }
   }
   db.exec("UPDATE bulk_mail SET subject='',body='' WHERE body<>'' AND NOT EXISTS(SELECT 1 FROM bulk_mail_delivery d WHERE d.campaign=bulk_mail.id AND d.status='pending')");
   db.prepare("DELETE FROM bulk_mail WHERE created_at<? AND body=''").run(now()-30*86400000);
  }finally{busy=false}
 }
 return {enqueue,run,status};
}
