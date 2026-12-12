import {randomUUID} from 'node:crypto';

const fail=(message,status=400)=>{throw Object.assign(Error(message),{status})};

export function createVolunteerRegistration(db,{members,configured,passwordHash,enqueueWelcome,shelterName}){
 db.exec(`CREATE TABLE IF NOT EXISTS volunteer_registration_requests(
  id TEXT PRIMARY KEY,email TEXT NOT NULL UNIQUE,name TEXT NOT NULL,phone TEXT NOT NULL,
  messenger_url TEXT NOT NULL,birth_date TEXT NOT NULL,created_at INTEGER NOT NULL
 );`);
 const duplicate=email=>db.prepare('SELECT 1 FROM users WHERE lower(email)=?').get(email)||db.prepare('SELECT 1 FROM member_profiles WHERE lower(trim(email))=?').get(email);
 const profile=p=>({name:p.name,email:p.email,phone:p.phone,messenger_url:p.messenger_url,birth_date:p.birth_date,status:'active',board_role:'none',board_title:'',responsibilities:'',note:'',shelter:shelterName()});
 const list=()=>db.prepare('SELECT * FROM volunteer_registration_requests ORDER BY created_at,id').all();
 function submit(p){
  if(!configured())fail('Registreringen är tillfälligt stängd. Kontakta katthemmet.',503);
  const allowed=['name','email','phone','messenger_url','birth_date'];
  if(!p||Object.keys(p).some(k=>!allowed.includes(k))||allowed.some(k=>typeof p[k]!=='string')||!p.name.trim()||p.name.length>100||p.email.length>254||!/^[^\s<>@,;()]+@[^\s<>@,;()]+\.[^\s<>@,;()]+$/.test(p.email)||/\.(local|invalid)$/i.test(p.email))fail('Ange namn och en giltig e-postadress som kan ta emot välkomstmejlet.');
  const email=p.email.trim().toLowerCase();
  if(duplicate(email)||db.prepare('SELECT 1 FROM volunteer_registration_requests WHERE email=?').get(email))return {ok:true};
  const data=members.save(null,profile({...p,email}),{validateOnly:true});
  db.prepare('INSERT OR IGNORE INTO volunteer_registration_requests VALUES(?,?,?,?,?,?,?)').run(randomUUID(),email,data.name,data.phone,data.messenger_url,data.birth_date,Date.now());
  return {ok:true};
 }
 function approve(id){
  db.exec('BEGIN IMMEDIATE');
  try{
   const request=db.prepare('SELECT * FROM volunteer_registration_requests WHERE id=?').get(id);
   if(!request)fail('Anmälan finns inte längre. Uppdatera listan.',404);
   if(duplicate(request.email))fail('Ett konto eller en profil med e-postadressen finns redan i katthemmet.',409);
   if(!configured())fail('Aktivera e-postinställningarna innan anmälan godkänns.',409);
   const uid=Number(db.prepare("INSERT INTO users(name,email,password,role,green_manual,created_at) VALUES(?,?,?,'volunteer',0,?)").run(request.name,request.email,passwordHash(),Date.now()).lastInsertRowid);
   members.save(null,{...profile(request),user_id:uid},{transaction:false});
   enqueueWelcome(uid,{registration:true});
   db.prepare('DELETE FROM volunteer_registration_requests WHERE id=?').run(id);
   db.exec('COMMIT');
   return {ok:true};
  }catch(error){db.exec('ROLLBACK');throw error}
 }
 function remove(id){
  if(!db.prepare('DELETE FROM volunteer_registration_requests WHERE id=?').run(id).changes)fail('Anmälan finns inte längre. Uppdatera listan.',404);
  return {ok:true};
 }
 const pendingCount=()=>db.prepare('SELECT count(*) n FROM volunteer_registration_requests').get().n;
 return {submit,list,approve,remove,pendingCount};
}
