import {academyCourses,academySources} from './academy-content.mjs';
import {isAdmin,isSuperAdmin,canManageAccount} from './roles.mjs';
export function createAcademy(db,{now=()=>Date.now()}={}){
 const fail=(message,status=400)=>{throw Object.assign(Error(message),{status})};
 db.exec(`CREATE TABLE IF NOT EXISTS academy_beta(user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,assigned_by INTEGER NOT NULL,assigned_at INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS academy_progress(user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,course_id TEXT NOT NULL,version INTEGER NOT NULL,started_at INTEGER NOT NULL,updated_at INTEGER NOT NULL,completed_at INTEGER,lessons TEXT NOT NULL DEFAULT '[]',answers TEXT NOT NULL DEFAULT '{}',revision INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(user_id,course_id,version));`);
 const beta=uid=>Boolean(db.prepare('SELECT 1 FROM academy_beta WHERE user_id=?').get(uid));
 const board=uid=>Boolean(db.prepare("SELECT 1 FROM member_profiles WHERE user_id=? AND board_role<>'none' AND status IN ('active','supporting')").get(uid));
 const manager=u=>Boolean(u?.active&& (isSuperAdmin(u)||isAdmin(u)&&board(u.id)));
 const access=u=>Boolean(u?.active&&(isSuperAdmin(u)||board(u.id)||beta(u.id)));
 const metadata=u=>({available:access(u),can_manage:manager(u),can_report:Boolean(u?.active&&isAdmin(u))});
 const courseFor=id=>{const c=academyCourses.find(c=>c.id===id);if(!c)fail('Utbildningen finns inte.',404);return c};
 const decode=r=>r?{...r,lessons:JSON.parse(r.lessons),answers:JSON.parse(r.answers)}:null;
 const progress=(uid,c)=>decode(db.prepare('SELECT * FROM academy_progress WHERE user_id=? AND course_id=? AND version=?').get(uid,c.id,c.version));
 const summary=uid=>db.prepare('SELECT course_id,version,started_at,updated_at,completed_at FROM academy_progress WHERE user_id=? ORDER BY started_at').all(uid).map(p=>({...p,title:academyCourses.find(c=>c.id===p.course_id)?.title||p.course_id}));
 function catalog(uid){return {courses:academyCourses.map(c=>{const {questions,...rest}=c;return {...rest,questions:questions.map(({correct,explanation,...q})=>q),progress:progress(uid,c),feedback:c.questions.filter(q=>progress(uid,c)?.answers[q.id]!==undefined).map(q=>({id:q.id,correct:progress(uid,c).answers[q.id]===q.correct,explanation:q.explanation,sources:q.sources}))}}),sources:academySources}}
 function save(uid,id,p){const c=courseFor(id);if(!p||Object.keys(p).some(k=>!['version','revision','lesson_id','answers','finish'].includes(k))||p.version!==c.version||!Number.isInteger(p.revision))fail('Utbildningen har ändrats. Öppna den igen.',409);
 db.exec('BEGIN IMMEDIATE');try{let r=progress(uid,c);if((r?.revision||0)!==p.revision)fail('Framstegen har ändrats i ett annat fönster. Öppna utbildningen igen.',409);const lessons=new Set(r?.lessons||[]),answers={...(r?.answers||{})};if(p.lesson_id!==undefined){if(!c.lessons.some(l=>l.id===p.lesson_id))fail('Ogiltigt avsnitt.');lessons.add(p.lesson_id)}
 if(p.answers!==undefined){if(!p.answers||Array.isArray(p.answers)||typeof p.answers!=='object')fail('Ogiltiga svar.');for(const [id,value] of Object.entries(p.answers)){const q=c.questions.find(q=>q.id===id);if(!q||!Number.isInteger(value)||value<0||value>=q.options.length)fail('Ogiltigt svar.');answers[id]=value}}
 if(p.finish!==undefined&&typeof p.finish!=='boolean')fail('Ogiltigt avslut.');const feedback=c.questions.filter(q=>answers[q.id]!==undefined).map(q=>({id:q.id,correct:answers[q.id]===q.correct,explanation:q.explanation,sources:q.sources})),passed=c.questions.every(q=>answers[q.id]===q.correct)&&c.lessons.every(l=>lessons.has(l.id)),completed=r?.completed_at||(p.finish&&passed?now():null),started=r?.started_at||now();
 db.prepare('INSERT INTO academy_progress(user_id,course_id,version,started_at,updated_at,completed_at,lessons,answers,revision) VALUES(?,?,?,?,?,?,?,?,1) ON CONFLICT(user_id,course_id,version) DO UPDATE SET updated_at=excluded.updated_at,completed_at=excluded.completed_at,lessons=excluded.lessons,answers=excluded.answers,revision=academy_progress.revision+1').run(uid,c.id,c.version,started,now(),completed,JSON.stringify([...lessons]),JSON.stringify(answers));db.exec('COMMIT');return {progress:progress(uid,c),feedback,passed,completion_blocked:Boolean(p.finish&&!passed)}
 }catch(e){db.exec('ROLLBACK');throw e}}
 function setBeta(actor,uid,p){if(!manager(actor))fail('Endast styrelsen och superadmin hanterar Beta-testare.',403);const target=db.prepare('SELECT id,role,active FROM users WHERE id=?').get(uid);if(!target||db.prepare("SELECT 1 FROM engagements WHERE user_id=? AND status='purged'").get(uid))fail('Volontären finns inte.',404);if(!canManageAccount(actor,target))fail('Endast superadmin ändrar administratörskonton.',403);if(!p||typeof p.enabled!=='boolean'||Object.keys(p).some(k=>k!=='enabled'))fail('Välj om personen ska vara Beta-testare.');if(p.enabled)db.prepare('INSERT INTO academy_beta VALUES(?,?,?) ON CONFLICT(user_id) DO NOTHING').run(uid,actor.id,now());else db.prepare('DELETE FROM academy_beta WHERE user_id=?').run(uid);return {beta_tester:beta(uid)}}
 function report(actor,courseId=academyCourses[0]?.id){
  if(!actor?.active||!isAdmin(actor))fail('Endast admin och superadmin får se utbildningsöversikten.',403);
  const c=courseFor(courseId),people=db.prepare("SELECT u.id,u.name,u.role,u.active FROM users u LEFT JOIN engagements e ON e.user_id=u.id WHERE e.status IS NULL OR e.status<>'purged' ORDER BY u.name").all(),rows=[],previousVersions=[];
  const progressByPerson=new Map(),historyByPerson=new Map();
  for(const entry of db.prepare('SELECT * FROM academy_progress WHERE course_id=? ORDER BY user_id,version').all(c.id)){
   if(entry.version===c.version)progressByPerson.set(entry.user_id,decode(entry));
   else{
    if(!historyByPerson.has(entry.user_id))historyByPerson.set(entry.user_id,[]);
    const {version,started_at,updated_at,completed_at}=entry;
    historyByPerson.get(entry.user_id).push({version,started_at,updated_at,completed_at});
   }
  }
  const totals={access:0,not_started:0,ongoing:0,completed:0,started:0,stalled:0,former:0,completion_percent:0},at=now();
  for(const u of people){
   const eligible=access(u),p=progressByPerson.get(u.id),status=p?.completed_at?'completed':p?'ongoing':'not_started',stalled=Boolean(eligible&&status==='ongoing'&&p.updated_at<=at-30*86400000);
   if(eligible){totals.access++;totals[status]++;if(p)totals.started++;if(stalled)totals.stalled++}else if(p)totals.former++;
   if(eligible||p)rows.push({user_id:u.id,name:u.name,role:u.role,has_access:eligible,status,beta_tester:beta(u.id),version:c.version,lessons_completed:p?c.lessons.filter(l=>p.lessons.includes(l.id)).length:0,lessons_total:c.lessons.length,questions_answered:p?c.questions.filter(q=>Number.isInteger(p.answers[q.id])).length:0,questions_total:c.questions.length,started_at:p?.started_at??null,updated_at:p?.updated_at??null,completed_at:p?.completed_at??null,stalled});
   for(const old of db.prepare('SELECT version,started_at,updated_at,completed_at FROM academy_progress WHERE user_id=? AND course_id=? AND version<>? ORDER BY version DESC').all(u.id,c.id,c.version))previousVersions.push({user_id:u.id,name:u.name,...old});
  }
  totals.completion_percent=totals.access?Math.round(totals.completed/totals.access*100):0;
  const monthKey=t=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Stockholm',year:'numeric',month:'2-digit'}).format(new Date(t));
  const currentMonth=monthKey(at),[year,month]=currentMonth.split('-').map(Number),monthly=Array.from({length:6},(_,i)=>{const d=new Date(Date.UTC(year,month-1-5+i,15));return {month:d.toISOString().slice(0,7),completed:0}});
  for(const row of rows)if(row.completed_at!==null){const m=monthly.find(m=>m.month===monthKey(row.completed_at));if(m)m.completed++}
  rows.sort((a,b)=>a.name.localeCompare(b.name,'sv'));
  return {courses:academyCourses.map(({id,title,version})=>({id,title,version})),course:{id:c.id,title:c.title,version:c.version},totals,rows,previous_versions:previousVersions,monthly,stalled_days:30,generated_at:at};
 }
 return {access,manager,metadata,beta,summary,catalog,save,setBeta,report};
}
