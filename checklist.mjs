import {randomUUID} from 'node:crypto';
const defaultHelp={"tour":"Be en erfaren volontär visa lokalerna, rummen och var utrustningen finns. Kryssa när ni har gått runt tillsammans.","ask-help":"Öppna Praktisk information → Introduktion och stöd → Kontaktpersoner. Ta reda på vem du kan fråga på ditt katthem.","written-routines":"Läs Aktuella rutiner under Praktisk information och be någon visa pappersinstruktionerna på katthemmet.","safety":"Be om en genomgång på plats av säkerhetsrutiner, utrymning och vem du kontaktar vid en akut situation. Informationen här ersätter inte genomgången.","accompanied-shift":"Gå ett arbetspass tillsammans med en erfaren volontär och be om hjälp med sådant du inte har gjort tidigare.","daily-care":"Be en erfaren volontär visa matning, färskt vatten och rengöring enligt katthemmets instruktioner. Kontrollera varje berört rum.","sanitation":"Be om en praktisk genomgång av katthemmets saneringsrutiner och var instruktioner och utrustning finns. Följ anvisningarna på plats.","own-tasks":"Stäm av med en erfaren volontär vilka uppgifter du kan utföra och vilka du behöver hjälp med. Fråga innan du gör något du är osäker på.","handover":"Läs tavlan på kontoret om sådant som inte hanns med. Läs tavlan i köket om rummen och mediciner. Uppdatera kontorets tavla vid avslutat pass med det som återstår. Medicinering hanteras enligt papperslistan.","approach-cats":"Be en erfaren volontär visa hur ni bemöter katterna. Följ katthemmets råd och respektera varje katts behov av avstånd.","individual-needs":"Läs informationen om rummen på kökets tavla och instruktionerna på plats. Fråga om specialkost, begränsningar eller annat du är osäker på.","report-concerns":"Ta reda på vem du ska kontakta om en katt verkar sjuk eller beter sig annorlunda. Kontaktpersoner finns under Praktisk information.","profile-updated":"Öppna Mitt konto → Min profil. Kontrollera namn, e-post, telefon och eventuell Messenger-länk och spara dina uppgifter. Födelsedatum är frivilligt.","booking":"Öppna Veckoschema och välj ett pass. Läs informationen före Bekräfta bokning. Dina bokningar och avbokning finns under Mina bokningar.","staffing-colors":"Rött visar bemanningsbehov på kommande pass inom sju dagar. Du är bokad visar ditt eget pass. Grönmarkering visar rutinstatus och är separat från bemanningsbehovet.","late-cancellation":"Avboka senast 24 timmar före passet. Vid senare förhinder kontaktar du katthemmets bemanningsgrupp i Messenger.","questions":"Ta upp dina frågor med en erfaren volontär eller admin efter dina första pass. Be om en ny genomgång där det behövs.","follow-up":"Prata med en erfaren volontär eller admin om det du känner dig trygg med och vad du behöver öva mer på."};
export const checklistGroups=[
 {title:'Hitta och känna sig trygg',items:[
  {id:'tour',text:'Jag har fått en rundvisning.'},
  {id:'ask-help',text:'Jag vet vem jag kan fråga om hjälp.'},
  {id:'written-routines',text:'Jag vet var de skriftliga rutinerna finns.'},
  {id:'safety',text:'Jag har fått information om säkerhet och vad jag gör vid en akut situation.'}
 ]},
 {title:'Lära känna arbetet',items:[
  {id:'accompanied-shift',text:'Jag har gått ett pass tillsammans med en erfaren volontär.'},
  {id:'daily-care',text:'Jag har fått se hur matning, vatten och rengöring går till.'},
  {id:'sanitation',text:'Jag har fått en genomgång av sanering enligt katthemmets rutiner och vet var instruktionerna finns.'},
  {id:'own-tasks',text:'Jag vet vilka uppgifter jag får göra själv och när jag ska fråga.'},
  {id:'handover',text:'Jag vet var whiteboardtavlan finns och att överlämning till nästa pass sker på plats med hjälp av tavlan.'}
 ]},
 {title:'Bemöta katterna',items:[
  {id:'approach-cats',text:'Jag har fått vägledning i hur vi närmar oss katterna.'},
  {id:'individual-needs',text:'Jag vet att katterna kan ha olika behov och begränsningar.'},
  {id:'report-concerns',text:'Jag vet vem jag kontaktar om en katt verkar sjuk eller beter sig annorlunda.'}
 ]},
 {title:'Använda volontärportalen',items:[
  {id:'profile-updated',text:'Jag har öppnat Mitt konto och kontrollerat och uppdaterat mina profil- och kontaktuppgifter.'},
  {id:'booking',text:'Jag kan boka och avboka ett pass.'},
  {id:'staffing-colors',text:'Jag förstår bemanningsmarkeringarna och den röda färgen.'},
  {id:'late-cancellation',text:'Jag vet hur jag meddelar sena förhinder.'}
 ]},
 {title:'Avstämning',items:[
  {id:'questions',text:'Jag har fått möjlighet att ställa frågor efter mina första pass.'},
  {id:'follow-up',text:'Vi har pratat om vad jag känner mig trygg med och vad jag vill öva mer på.'}
 ]}
];

export function clearTemporaryApprovals(db,uid,schema='main'){if(!['main','move_target'].includes(schema))throw Error('Ogiltigt databasschema');if(!db.prepare("SELECT 1 FROM "+schema+".sqlite_master WHERE name='checklist_temporary_approvals'").get())return;db.prepare('DELETE FROM '+schema+'.checklist_temporary_approvals WHERE user_id=?').run(uid);db.prepare('INSERT INTO '+schema+'.checklist_approval_revisions VALUES(?,1) ON CONFLICT(user_id) DO UPDATE SET revision=revision+1').run(uid)}
export function createChecklist(db){
 db.exec('CREATE TABLE IF NOT EXISTS checklist_temporary_approvals(user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,item_id TEXT NOT NULL,approved_by INTEGER NOT NULL,approved_at INTEGER NOT NULL,reason TEXT NOT NULL DEFAULT \'\',PRIMARY KEY(user_id,item_id));CREATE TABLE IF NOT EXISTS checklist_approval_revisions(user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,revision INTEGER NOT NULL DEFAULT 0)');
 db.exec("CREATE TABLE IF NOT EXISTS checklist_template(id INTEGER PRIMARY KEY CHECK(id=1),revision INTEGER NOT NULL,groups_json TEXT NOT NULL,applies_to TEXT NOT NULL DEFAULT 'new');CREATE TABLE IF NOT EXISTS checklist_versions(revision INTEGER PRIMARY KEY,item_ids_json TEXT NOT NULL)");
 db.prepare('INSERT OR IGNORE INTO checklist_template VALUES(1,0,?,?)').run(JSON.stringify(checklistGroups),'new');
 db.prepare('INSERT OR IGNORE INTO checklist_versions VALUES(0,?)').run(JSON.stringify(checklistGroups.flatMap(group=>group.items.map(item=>item.id))));
 const fail=(message,status=400)=>{throw Object.assign(Error(message),{status})};
 function get(){const row=db.prepare('SELECT * FROM checklist_template WHERE id=1').get();return {revision:row.revision,groups:JSON.parse(row.groups_json).map(g=>({...g,items:g.items.map(i=>({...i,help:i.help??defaultHelp[i.id]??''}))})),applies_to:row.applies_to}}
 const currentRevision=()=>get().revision;
 function idsFor(uid){const row=db.prepare('SELECT checklist_revision FROM engagements WHERE user_id=?').get(uid),revision=row?.checklist_revision??currentRevision();const version=db.prepare('SELECT item_ids_json FROM checklist_versions WHERE revision=?').get(revision);const activeIds=new Set(get().groups.flatMap(group=>group.items.map(item=>item.id)));return (version?JSON.parse(version.item_ids_json):[...activeIds]).filter(id=>activeIds.has(id))}
 function forUser(uid){const template=get(),ids=new Set(idsFor(uid));return {revision:template.revision,approval_revision:approvalRevision(uid),temporary_approvals:approvals(uid),groups:template.groups.map(group=>({...group,items:group.items.filter(item=>ids.has(item.id))})).filter(group=>group.items.length)}}
 const approvalRevision=uid=>db.prepare('SELECT revision FROM checklist_approval_revisions WHERE user_id=?').get(uid)?.revision||0;
 function approvals(uid){const ids=new Set(idsFor(uid));return db.prepare('SELECT item_id,approved_by,approved_at,reason FROM checklist_temporary_approvals WHERE user_id=? ORDER BY item_id').all(uid).filter(a=>ids.has(a.item_id)).map(a=>({...a,approved_by_name:db.prepare('SELECT name FROM users WHERE id=?').get(a.approved_by)?.name||'Tidigare admin'}))}
 function effectiveIds(uid){return new Set([...db.prepare('SELECT item_id FROM checklist_progress WHERE user_id=?').all(uid).map(r=>r.item_id),...approvals(uid).map(r=>r.item_id)])}
 function setTemporary(uid,p,actor){
  if(!p||Object.keys(p).some(k=>!['item_id','approved','reason','revision','approval_revision','confirmed'].includes(k))||typeof p.item_id!=='string'||typeof p.approved!=='boolean'||p.confirmed!==true||!Number.isInteger(p.revision)||!Number.isInteger(p.approval_revision)||typeof (p.reason??'')!=='string'||(p.reason||'').length>500)fail('Välj en punkt och bekräfta det tillfälliga godkännandet.');
  db.exec('BEGIN IMMEDIATE');try{if(p.revision!==currentRevision()||p.approval_revision!==approvalRevision(uid))fail('Checklistan eller godkännandet har ändrats. Öppna den igen.',409);if(!idsFor(uid).includes(p.item_id))fail('Punkten finns inte i denna introduktion.');if(p.approved&&db.prepare('SELECT 1 FROM checklist_progress WHERE user_id=? AND item_id=?').get(uid,p.item_id))fail('Punkten är redan markerad som genomförd.');
   if(p.approved)db.prepare('INSERT INTO checklist_temporary_approvals VALUES(?,?,?,?,?) ON CONFLICT(user_id,item_id) DO UPDATE SET approved_by=excluded.approved_by,approved_at=excluded.approved_at,reason=excluded.reason').run(uid,p.item_id,actor,Date.now(),(p.reason||'').trim());else if(!db.prepare('DELETE FROM checklist_temporary_approvals WHERE user_id=? AND item_id=?').run(uid,p.item_id).changes)fail('Det tillfälliga godkännandet finns inte längre.',409);
   db.prepare('INSERT INTO checklist_approval_revisions VALUES(?,1) ON CONFLICT(user_id) DO UPDATE SET revision=revision+1').run(uid);db.exec('COMMIT');
  }catch(error){db.exec('ROLLBACK');throw error}
 }
 function save(p){
  if(!p||Object.keys(p).some(key=>!['revision','groups','applies_to'].includes(key))||!Number.isInteger(p.revision)||!['all','new'].includes(p.applies_to)||!Array.isArray(p.groups)||p.groups.length<1||p.groups.length>20)fail('Kontrollera checklistan och välj vilka nya punkter gäller för.');
  db.exec('BEGIN IMMEDIATE');try{const current=get();if(p.revision!==current.revision)fail('Checklistan har ändrats av någon annan. Öppna redigeraren igen.',409);if(p.groups.length<current.groups.length)fail('Avsnitt kan inte tas bort. Behåll minst en punkt i varje avsnitt.');
   const existing=new Set(current.groups.flatMap(group=>group.items.map(item=>item.id))),seen=new Set();let count=0;
   const groups=p.groups.map(group=>{if(!group||Object.keys(group).some(key=>!['title','items'].includes(key))||typeof group.title!=='string'||!group.title.trim()||group.title.length>100||!Array.isArray(group.items)||!group.items.length)fail('Varje avsnitt behöver en rubrik och minst en punkt.');return {title:group.title.trim(),items:group.items.map(item=>{if(!item||Object.keys(item).some(key=>!['id','text','help'].includes(key))||typeof item.text!=='string'||!item.text.trim()||item.text.length>600||++count>200)fail('Punkter behöver text med högst 600 tecken. Checklistan får ha högst 200 punkter.');const id=item.id==null?'custom-'+randomUUID():item.id;if(typeof id!=='string'||item.id!=null&&!existing.has(id)||seen.has(id))fail('En punkt är okänd eller dubblerad. Öppna redigeraren igen.');if(item.help!==undefined&&(typeof item.help!=='string'||item.help.length>2000))fail('Hjälptext får ha högst 2000 tecken.');seen.add(id);return {id,text:item.text.trim(),help:(item.help??defaultHelp[id]??'').trim()}})}});
   const revision=current.revision+1;db.prepare('INSERT INTO checklist_versions VALUES(?,?)').run(revision,JSON.stringify([...seen]));db.prepare('UPDATE checklist_template SET revision=?,groups_json=?,applies_to=? WHERE id=1').run(revision,JSON.stringify(groups),p.applies_to);
   db.prepare("UPDATE engagements SET checklist_revision=? WHERE status<>'purged' AND (?='all' OR independent_approved=0 OR practical_completed=0)").run(revision,p.applies_to);
   for(const row of db.prepare('SELECT user_id,item_id FROM checklist_temporary_approvals').all())if(!seen.has(row.item_id))db.prepare('DELETE FROM checklist_temporary_approvals WHERE user_id=? AND item_id=?').run(row.user_id,row.item_id);
   db.exec('COMMIT');return get();
  }catch(error){db.exec('ROLLBACK');throw error}
 }
 return {get,currentRevision,idsFor,forUser,save,effectiveIds,setTemporary};
}
