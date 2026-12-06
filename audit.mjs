export function createAudit(db,{now=()=>Date.now()}={}){
 db.exec('CREATE TABLE IF NOT EXISTS admin_audit(id INTEGER PRIMARY KEY,created_at INTEGER NOT NULL,home TEXT NOT NULL,actor_home TEXT NOT NULL,actor_id INTEGER NOT NULL,action TEXT NOT NULL,subject_id INTEGER,details TEXT NOT NULL);CREATE INDEX IF NOT EXISTS admin_audit_home_time ON admin_audit(home,created_at)');
 function record({home,actor,action,subject_id=null,details={}}){db.prepare('INSERT INTO admin_audit(created_at,home,actor_home,actor_id,action,subject_id,details) VALUES(?,?,?,?,?,?,?)').run(now(),home,actor.source,actor.user_id,action,subject_id,JSON.stringify(details))}
 const list=home=>db.prepare('SELECT * FROM admin_audit WHERE home=? ORDER BY id DESC LIMIT 100').all(home).map(r=>({...r,details:JSON.parse(r.details)}));
 function fromRequest(route,method,p={}){
  const academyBeta=route.match(/^\/api\/academy\/beta\/(\d+)$/);if(academyBeta&&method==='PUT')return {action:p.enabled?'academy.beta_added':'academy.beta_removed',subject_id:Number(academyBeta[1]),details:{}};
  if(route==='/api/bookings'&&method==='POST'&&p.confirmAdultPresence===true)return {action:'booking.adult_confirmed',subject_id:Number(p.slotId),details:{user_id:p.userId?Number(p.userId):null}};
  if(route==='/api/slideshow'&&method==='POST')return {action:'slideshow.added',details:{}};
  if(/^\/api\/slideshow\/images\/[a-f0-9-]{36}$/.test(route)&&['PATCH','DELETE'].includes(method))return {action:method==='DELETE'?'slideshow.removed':'slideshow.updated',details:{}};
  const temporaryChecklist=route.match(/^\/api\/engagements\/(\d+)\/checklist\/temporary$/);if(temporaryChecklist&&method==='PATCH')return {action:p.approved?'checklist.temporary_approved':'checklist.temporary_revoked',subject_id:Number(temporaryChecklist[1]),details:{item_id:p.item_id}};
  const checklistReview=route.match(/^\/api\/engagements\/(\d+)\/checklist$/);if(checklistReview&&method==='PATCH')return {action:'checklist.reviewed',subject_id:Number(checklistReview[1]),details:{checked_count:Array.isArray(p.checked_items)?p.checked_items.length:0}};
  if(route==='/api/checklist/template'&&method==='PUT')return {action:'checklist.updated',details:{applies_to:p.applies_to}};
  if(route==='/api/presence/settings'&&method==='PUT')return {action:p.enabled?'module.presence.enabled':'module.presence.disabled',details:{}};
  if(route==='/api/activity-settings'&&method==='PUT')return {action:'activity.settings',details:{inactive_days:p.inactive_days}};
  if(route==='/api/booking-settings'&&method==='PUT')return {action:'booking.recommendation',details:{recommended_limit:p.recommended_limit}};
  const profileIntro=route.match(/^\/api\/engagements\/(\d+)\/introduction-status$/);if(profileIntro&&method==='PATCH')return {action:p.completed?'introduction.approved':'introduction.review',subject_id:Number(profileIntro[1]),details:{}};
  const intro=route.match(/^\/api\/engagements\/(\d+)\/introduction$/);if(intro&&method==='PATCH')return {action:p.independent_approved?'introduction.approved':'introduction.updated',subject_id:Number(intro[1]),details:{practical_completed:Boolean(p.practical_completed),independent_approved:Boolean(p.independent_approved)}};
  const archived=route.match(/^\/api\/slots\/(\d+)\/archive$/);if(archived&&method==='POST')return {action:'slot.archived',subject_id:Number(archived[1]),details:{}};
  const slot=route.match(/^\/api\/slots\/(\d+)$/);if(slot&&['PATCH','DELETE'].includes(method))return {action:method==='DELETE'||p.cancelled===true?'slot.cancelled':'slot.updated',subject_id:Number(slot[1]),details:{}};
  if(/^\/api\/routine-reminders(?:\/\d+)?$/.test(route)&&['POST','PUT','DELETE'].includes(method))return {action:method==='DELETE'?'routine_reminder.removed':'routine_reminder.updated',subject_id:Number(route.split('/')[3])||null,details:{}};
  if(route==='/api/shift-routines'&&method==='PUT')return {action:'shift_routines.updated',details:{}};
  if(route==='/api/routines'&&method==='PUT')return {action:'routines.published',details:{}};
  return null;
 }
 function prune(){db.prepare('DELETE FROM admin_audit WHERE created_at<?').run(now()-90*86400000)}
 return {record,list,fromRequest,prune};
}
