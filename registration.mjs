export function registerVolunteer(db,p,{members,configured,passwordHash,enqueueWelcome,shelterName}){
 const fail=(message,status=400)=>{throw Object.assign(Error(message),{status})};
  if(!configured())fail('Registreringen är tillfälligt stängd. Kontakta katthemmet.',503);
  const allowed=['name','email','phone','messenger_url','birth_date'];
  if(!p||Object.keys(p).some(k=>!allowed.includes(k))||allowed.some(k=>typeof p[k]!=='string')||!p.name.trim()||p.name.length>100||p.email.length>254||!/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(p.email)||p.email.toLowerCase().endsWith('.local')||p.email.toLowerCase().endsWith('@access.invalid'))fail('Ange namn och en giltig e-postadress som kan ta emot välkomstmejlet.');
  const email=p.email.trim().toLowerCase();
  if(db.prepare('SELECT 1 FROM users WHERE lower(email)=?').get(email)||db.prepare('SELECT 1 FROM member_profiles WHERE lower(trim(email))=?').get(email))return {ok:true};
  const hashedPassword=passwordHash();db.exec('BEGIN IMMEDIATE');try{
   const uid=Number(db.prepare("INSERT INTO users(name,email,password,role,green_manual,created_at) VALUES(?,?,?,'volunteer',0,?)").run(p.name.trim(),email,hashedPassword,Date.now()).lastInsertRowid);
   members.save(null,{...p,email,user_id:uid,status:'active',board_role:'none',board_title:'',responsibilities:'',note:'',shelter:shelterName()},{transaction:false});
   enqueueWelcome(uid);db.exec('COMMIT');
  }catch(error){db.exec('ROLLBACK');throw error}
  return {ok:true};
}
