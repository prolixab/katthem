import {randomBytes} from 'node:crypto';

// A cycle counts scheduled introduction occasions, never attendance or logins.
export function createInterestRetention(db,{meetings,now=()=>Date.now(),replyDays=7,sendOffer,sendInvitation,isVolunteer=async()=>false}){
 const columns=new Set(db.prepare('PRAGMA table_info(volunteer_interests)').all().map(c=>c.name));
 for(const [name,type] of [['occasion_plan',"TEXT NOT NULL DEFAULT ''"],['interest_stage',"TEXT NOT NULL DEFAULT 'initial'"],['response_status',"TEXT NOT NULL DEFAULT 'waiting'"],['continuation_token',"TEXT NOT NULL DEFAULT ''"],['continuation_sent','INTEGER'],['invitation_due',"TEXT NOT NULL DEFAULT ''"]])if(!columns.has(name))db.exec('ALTER TABLE volunteer_interests ADD COLUMN '+name+' '+type);
 const fail=(message,status=409)=>{throw Object.assign(Error(message),{status})};
 const deadline=plan=>plan.at(-1).ends_at+replyDays*86400000;
 async function plan(home){const rows=await meetings(home);return rows.filter(m=>!m.cancelled&&m.starts_at>now()).sort((a,b)=>a.starts_at-b.starts_at).slice(0,2)}
 async function initialize(id,{strict=false}={}){
  const r=db.prepare('SELECT * FROM volunteer_interests WHERE id=?').get(id);if(!r||r.occasion_plan||r.expires<=now())return;
  const occasions=await plan(r.home);if(occasions.length<2){if(strict)fail('Planera två kommande introduktionstillfällen innan anmälan sparas.');return}
  // Re-read/write condition keeps a repeated initialization from moving the deadline.
  db.prepare("UPDATE volunteer_interests SET occasion_plan=?,event_key=?,expires=?,interest_stage='initial',continuation_token=? WHERE id=? AND occasion_plan='' AND expires>?").run(JSON.stringify(occasions),occasions[0].key,deadline(occasions),randomBytes(32).toString('hex'),id,now());
 }
 async function accept(token){
  const r=db.prepare("SELECT * FROM volunteer_interests WHERE continuation_token=? AND expires>? AND interest_stage='awaiting_extension'").get(token,now());if(!r)fail('Länken har gått ut eller har redan använts.',404);
  const occasions=await plan(r.home);if(occasions.length<2)fail('Två nya introduktionstillfällen är ännu inte planerade. Kontakta föreningen. Din nuvarande svarstid förlängs inte.');
  const changed=db.prepare("UPDATE volunteer_interests SET occasion_plan=?,event_key=?,expires=?,interest_stage='extended',response_status='waiting',attendance_token='',attendance_stamp='',attendance_confirmed_at=NULL,reminded=0,invitation_due='next' WHERE id=? AND interest_stage='awaiting_extension' AND expires>?").run(JSON.stringify(occasions),occasions[0].key,occasions.at(-1).ends_at,r.id,now()).changes;
  if(!changed)fail('Listan har ändrats. Öppna länken igen.');
  await invitation(db.prepare('SELECT * FROM volunteer_interests WHERE id=?').get(r.id),occasions[0]);
  return {ok:true,expires_at:occasions.at(-1).ends_at};
 }
 async function invitation(r,m){try{await sendInvitation(r,m);db.prepare("UPDATE volunteer_interests SET invitation_due='' WHERE id=? AND event_key=?").run(r.id,m.key)}catch{}}
 let running=null;
 function advance(){if(!running)running=run().finally(()=>{running=null});return running}
 async function run(){
  for(const entry of db.prepare('SELECT * FROM volunteer_interests WHERE expires>?').all(now())){
   if(await isVolunteer(entry.email)){db.prepare('DELETE FROM volunteer_interests WHERE id=?').run(entry.id);continue}
   if(!entry.occasion_plan){await initialize(entry.id);const migrated=db.prepare('SELECT * FROM volunteer_interests WHERE id=?').get(entry.id);if(migrated?.occasion_plan){db.prepare("UPDATE volunteer_interests SET invitation_due='next' WHERE id=?").run(entry.id);await invitation(migrated,JSON.parse(migrated.occasion_plan)[0])}continue}
   let r=db.prepare('SELECT * FROM volunteer_interests WHERE id=?').get(entry.id);if(!r)continue;
   let plan=JSON.parse(r.occasion_plan);
   if(r.interest_stage==='awaiting_extension'){
    if(!r.continuation_sent)try{await sendOffer(r);db.prepare("UPDATE volunteer_interests SET continuation_sent=? WHERE id=? AND interest_stage='awaiting_extension'").run(now(),r.id)}catch{}
    continue;
   }
   const latest=(await meetings(r.home)).sort((a,b)=>a.starts_at-b.starts_at),used=new Set(plan.map(m=>m.key));let changed=false;
   plan=plan.map(m=>{const current=latest.find(n=>n.key===m.key);if(current?.cancelled){const replacement=latest.find(n=>!n.cancelled&&n.starts_at>now()&&!used.has(n.key));if(replacement){used.add(replacement.key);changed=true;return replacement}if(!m.cancelled){changed=true;return {...m,cancelled:true}}}else if(current&&(current.starts_at!==m.starts_at||current.ends_at!==m.ends_at)){changed=true;return current}return m}).sort((a,b)=>a.starts_at-b.starts_at);
   if(changed){const current=plan.find(m=>m.ends_at>now()&&!m.cancelled),previous=JSON.parse(r.occasion_plan).find(m=>m.key===r.event_key);if(current&&current.key===r.event_key&&previous&&(current.starts_at!==previous.starts_at||current.ends_at!==previous.ends_at)){db.prepare("UPDATE volunteer_interests SET response_status='waiting',attendance_token='',attendance_stamp='',attendance_confirmed_at=NULL,reminded=0,invitation_due='next' WHERE id=?").run(r.id);r.invitation_due='next'}const expiry=r.interest_stage==='extended'?plan.at(-1).ends_at:deadline(plan);db.prepare('UPDATE volunteer_interests SET occasion_plan=?,expires=? WHERE id=?').run(JSON.stringify(plan),expiry,r.id);r.expires=expiry;}
   if(plan.some(m=>m.cancelled))continue;
   if(now()>=plan.at(-1).ends_at){
    if(r.interest_stage==='extended'){db.prepare('DELETE FROM volunteer_interests WHERE id=?').run(r.id);continue}
    db.prepare("UPDATE volunteer_interests SET interest_stage='awaiting_extension',response_status='waiting_extension',attendance_token='',attendance_stamp='',attendance_confirmed_at=NULL WHERE id=? AND interest_stage='initial'").run(r.id);
    r=db.prepare('SELECT * FROM volunteer_interests WHERE id=?').get(r.id);
    try{await sendOffer(r);db.prepare('UPDATE volunteer_interests SET continuation_sent=? WHERE id=?').run(now(),r.id)}catch{}
    continue;
   }
   const next=plan.find(m=>m.ends_at>now());
   if(next&&next.key!==r.event_key){
    db.prepare("UPDATE volunteer_interests SET event_key=?,response_status='waiting',attendance_token='',attendance_stamp='',attendance_confirmed_at=NULL,reminded=0,invitation_due='next' WHERE id=? AND event_key=?").run(next.key,r.id,r.event_key);
    r=db.prepare('SELECT * FROM volunteer_interests WHERE id=?').get(r.id);
    await invitation(r,next);
   }else if(next&&r.invitation_due)await invitation(r,next);
  }
 }
 function info(token){const r=db.prepare("SELECT home,expires,interest_stage FROM volunteer_interests WHERE continuation_token=? AND expires>? AND interest_stage='awaiting_extension'").get(token,now());if(!r)fail('Länken har gått ut eller har redan använts.',404);return r}
 async function resend(id){const r=db.prepare("SELECT * FROM volunteer_interests WHERE id=? AND interest_stage='awaiting_extension' AND expires>?").get(id,now());if(!r)fail('Anmälan väntar inte på förlängning.');await sendOffer(r);db.prepare('UPDATE volunteer_interests SET continuation_sent=? WHERE id=?').run(now(),id)}
 return {plan,initialize,advance,accept,info,resend};
}
