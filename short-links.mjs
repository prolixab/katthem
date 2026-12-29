import {existsSync,readFileSync,writeFileSync} from 'node:fs';
import path from 'node:path';
import {randomBytes,createHash,createCipheriv,createDecipheriv} from 'node:crypto';
const fail=(message,status=400)=>{throw Object.assign(Error(message),{status})};
// Store a reference to the original invitation; rotation and revocation stay authoritative.
export function createShortLinks(db,{house,dataDir,calendarOwner=()=>null,now=()=>Date.now()}){
 db.exec('CREATE TABLE IF NOT EXISTS portal_short_links(code TEXT PRIMARY KEY,home TEXT NOT NULL,kind TEXT NOT NULL,scope TEXT NOT NULL,token TEXT NOT NULL,label TEXT NOT NULL,created_at INTEGER NOT NULL,revoked_at INTEGER)');
 if(!db.prepare('PRAGMA table_info(portal_short_links)').all().some(c=>c.name==='owner'))db.exec("ALTER TABLE portal_short_links ADD COLUMN owner TEXT NOT NULL DEFAULT ''");
 if(!db.prepare('PRAGMA table_info(portal_short_links)').all().some(c=>c.name==='alias'))db.exec('ALTER TABLE portal_short_links ADD COLUMN alias TEXT');
 db.exec('CREATE UNIQUE INDEX IF NOT EXISTS portal_short_link_alias ON portal_short_links(alias)');
 if(!db.prepare('PRAGMA table_info(portal_short_links)').all().some(c=>c.name==='slug'))db.exec('ALTER TABLE portal_short_links ADD COLUMN slug TEXT');
 db.exec('CREATE UNIQUE INDEX IF NOT EXISTS portal_short_link_slug ON portal_short_links(slug)');
 const slugify=value=>String(value).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,55).replace(/-$/,'');
 function readableAlias(row){
  if(row.kind==='calendar')return ensureAlias(row).alias;
  if(row.slug)return row.slug;
  const purpose={staffing:'bemanning',display:'schema',interest:'intresse',registration:'registrering','activity-login':'aktiviteter',activity:slugify(row.label)||'aktivitet'}[row.kind];
  const base=(slugify(house(row.home)?.name||row.home)||'katthem')+'-'+purpose;
  let slug=base,n=2;
  // Never reuse an old address, including after revocation or original-link rotation.
  while(db.prepare('SELECT 1 FROM portal_short_links WHERE slug=? OR alias=? OR code=?').get(slug,slug,slug))slug=base+'-'+n++;
  db.prepare('UPDATE portal_short_links SET slug=? WHERE code=? AND slug IS NULL').run(slug,row.code);
  return db.prepare('SELECT slug FROM portal_short_links WHERE code=?').get(row.code).slug;
 }

 function ensureAlias(row){
  if(row.alias)return row;
  for(let attempt=0;attempt<5;attempt++){
   const alias=randomBytes(16).toString('base64url');
   if(db.prepare('SELECT 1 FROM portal_short_links WHERE alias=?').get(alias))continue;
   db.prepare('UPDATE portal_short_links SET alias=? WHERE code=? AND alias IS NULL').run(alias,row.code);
   return db.prepare('SELECT * FROM portal_short_links WHERE code=?').get(row.code);
  }
  fail('Kortlänken kunde inte skapas. Försök igen.',503);
 }
 const digest=value=>createHash('sha256').update(value).digest('hex');
 function key(creating=false){if(!dataDir)fail('Länklagringen är inte konfigurerad.',503);const file=path.join(dataDir,'short-link-secret.key');if(!existsSync(file)){if(!creating)fail('Länknyckeln saknas. Återställ den från säkerhetskopian.',503);writeFileSync(file,randomBytes(32),{flag:'wx',mode:0o600});}const bytes=readFileSync(file);if(bytes.length!==32)fail('Länklagringen kan inte läsas.',503);return bytes}
 function encrypt(value){const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key(true),iv),data=Buffer.concat([cipher.update(value,'utf8'),cipher.final()]);return JSON.stringify({iv:iv.toString('base64'),tag:cipher.getAuthTag().toString('base64'),data:data.toString('base64')})}
 function decrypt(value){const x=JSON.parse(value),decipher=createDecipheriv('aes-256-gcm',key(),Buffer.from(x.iv,'base64'));decipher.setAuthTag(Buffer.from(x.tag,'base64'));return Buffer.concat([decipher.update(Buffer.from(x.data,'base64')),decipher.final()]).toString('utf8')}
 function current(row){if(!house(row.home))return false;if(row.kind==='display')return Boolean(db.prepare('SELECT 1 FROM schedule_displays WHERE home=? AND key_hash=?').get(row.home,row.scope));if(row.kind==='calendar'){try{return calendarOwner(row.home,decrypt(row.token))===row.owner}catch{return false}}if(['activity-login','staffing'].includes(row.kind))return true;if(row.kind==='registration')return Boolean(db.prepare('SELECT 1 FROM registration_links WHERE home=? AND token=? AND enabled=1').get(row.home,row.token));return Boolean(db.prepare('SELECT 1 FROM community_links WHERE home=? AND kind=? AND scope=? AND token=? AND enabled=1').get(row.home,row.kind,row.scope,row.token))}
 function destination(row){if(row.kind==='staffing')return '/bemanning?shelter='+encodeURIComponent(row.home)+'#'+Buffer.from(decrypt(row.token),'hex').toString('base64url');if(row.kind==='display')return '/s?shelter='+encodeURIComponent(row.home)+'#'+Buffer.from(decrypt(row.token),'hex').toString('base64url');if(row.kind==='calendar')return '/calendar/'+decrypt(row.token)+'.ics';if(row.kind==='activity-login')return '/aktiviteter#'+new URLSearchParams({home:row.home});if(row.kind==='registration')return '/r#'+Buffer.from(row.token,'hex').toString('base64url');return (row.kind==='interest'?'/intresse':'/aktiviteter')+'#'+new URLSearchParams({token:row.token,home:row.home})}
 function create(home,p,origin,{allow=()=>true}={}){if(!house(home)||!p||typeof p.url!=='string'||p.url.length>2000||typeof p.label!=='string'||!p.label.trim()||p.label.length>80||Object.keys(p).some(k=>!['url','label'].includes(k)))fail('Ange ett namn och en delningslänk från portalen.');let url;try{url=new URL(p.url,origin)}catch{fail('Länken är ogiltig.')}if(url.origin!==new URL(origin).origin||url.username||url.password||url.searchParams.has('password'))fail('Använd en delningslänk från denna portal.');let row={home,scope:'*',token:'',owner:''};
  if(['/intresse','/aktiviteter'].includes(url.pathname)){if(url.search)fail('Använd den skapade delningslänken utan extra parametrar.');const params=new URLSearchParams(url.hash.slice(1));if([...params.keys()].some(k=>!['token','home'].includes(k))||params.get('home')&&params.get('home')!==home)fail('Länken gäller ett annat katthem eller innehåller otillåtna uppgifter.');const token=params.get('token');if(url.pathname==='/aktiviteter'&&!token){row.kind='activity-login'}else{const kind=url.pathname==='/intresse'?'interest':'activity',link=db.prepare('SELECT * FROM community_links WHERE home=? AND kind=? AND token=? AND enabled=1').get(home,kind,token||'');if(!link)fail('Delningslänken är stängd, ändrad eller gäller ett annat katthem.',409);row={...row,kind,scope:link.scope,token:link.token}}}
  else if(['/r','/registrera'].includes(url.pathname)){if([...url.searchParams.keys()].some(k=>k!=='shelter')||url.searchParams.get('shelter')&&url.searchParams.get('shelter')!==home)fail('Länken gäller ett annat katthem.');const raw=url.hash.slice(1);let token=/^[a-f0-9]{64}$/.test(raw)?raw:/^[A-Za-z0-9_-]{43}$/.test(raw)?Buffer.from(raw,'base64url').toString('hex'):null;if(!token||!db.prepare('SELECT 1 FROM registration_links WHERE home=? AND token=? AND enabled=1').get(home,token))fail('Registreringslänken är stängd, ändrad eller gäller ett annat katthem.',409);row={...row,kind:'registration',token}}
  else if(url.pathname==='/bemanning'){const raw=url.hash.slice(1),token=/^[a-f0-9]{64}$/.test(raw)?raw:/^[A-Za-z0-9_-]{43}$/.test(raw)?Buffer.from(raw,'base64url').toString('hex'):null;if(url.origin!==new URL(origin).origin||[...url.searchParams.keys()].some(k=>k!=='shelter')||url.searchParams.get('shelter')&&url.searchParams.get('shelter')!==home||!token)fail('Använd bemanningslänken för valt katthem.');const existing=db.prepare("SELECT * FROM portal_short_links WHERE home=? AND kind='staffing' AND scope=? AND revoked_at IS NULL").get(home,digest(token));if(!existing)fail('Bemanningslänken är stängd eller gäller ett annat katthem.',409);row={...row,kind:'staffing',scope:existing.scope,token}}
  else if(['/s','/visning'].includes(url.pathname)){if([...url.searchParams.keys()].some(k=>k!=='shelter')||url.searchParams.get('shelter')&&url.searchParams.get('shelter')!==home)fail('Länken gäller ett annat katthem.');const raw=url.hash.slice(1),token=/^[a-f0-9]{64}$/.test(raw)?raw:/^[A-Za-z0-9_-]{43}$/.test(raw)?Buffer.from(raw,'base64url').toString('hex'):null;if(!token||!db.prepare('SELECT 1 FROM schedule_displays WHERE home=? AND key_hash=?').get(home,digest(token)))fail('Visningslänken är stängd, ändrad eller gäller ett annat katthem.',409);row={...row,kind:'display',scope:digest(token),token}}
  else if(/^\/calendar\/[a-f0-9]{64}\.ics$/.test(url.pathname)){if(url.search||url.hash)fail('Använd den privata kalenderlänken utan extra parametrar.');const token=url.pathname.slice(10,-4),owner=calendarOwner(home,token);if(!owner)fail('Kalenderlänken är återkallad eller gäller ett annat katthem.',409);row={...row,kind:'calendar',scope:digest(token),token,owner}}
  else fail('Använd en delningslänk från portalen. Tillfälliga incheckningskoder och lösenordslänkar kan inte kortas.');
  if(!allow(row))fail('Du saknar rättighet att korta den här länken.',403);

  const encrypted=['display','calendar','staffing'].includes(row.kind),old=encrypted?db.prepare('SELECT * FROM portal_short_links WHERE home=? AND kind=? AND scope=? AND owner=? AND revoked_at IS NULL').get(home,row.kind,row.scope,row.owner):db.prepare('SELECT * FROM portal_short_links WHERE home=? AND kind=? AND scope=? AND token=? AND revoked_at IS NULL').get(home,row.kind,row.scope,row.token);if(old){db.prepare('UPDATE portal_short_links SET label=? WHERE code=?').run(p.label.trim(),old.code);return ensureAlias({...old,label:p.label.trim()})}const code=randomBytes(32).toString('base64url');db.prepare('INSERT INTO portal_short_links(code,home,kind,scope,token,label,created_at,revoked_at,owner) VALUES(?,?,?,?,?,?,?,NULL,?)').run(code,home,row.kind,row.scope,encrypted?encrypt(row.token):row.token,p.label.trim(),now(),row.owner);return ensureAlias(db.prepare('SELECT * FROM portal_short_links WHERE code=?').get(code))
 }
 function resolve(code,week=null,range=null){const calendar=code.endsWith('.ics');if(calendar)code=code.slice(0,-4);if(!/^[A-Za-z0-9_-]{1,140}$/.test(code))fail('Kortlänken finns inte eller är stängd.',404);const row=db.prepare('SELECT * FROM portal_short_links WHERE (code=? OR alias=? OR slug=?) AND revoked_at IS NULL').get(code,code,code);if(!row||calendar&&row.kind!=='calendar'||!current(row))fail('Kortlänken finns inte eller är stängd.',404);if(range!==null&&row.kind==='staffing'){if(range!=='7days'||week!==null)fail('Välj antingen kalendervecka eller närmaste sju dagar.');const url=new URL(destination(row),'http://localhost');url.searchParams.set('range','7days');return url.pathname+url.search+url.hash;}if(week!==null&&row.kind==='staffing'){
   if(!/^\d{4}-\d{2}-\d{2}$/.test(week)||!Number.isFinite(Date.parse(week+'T12:00:00Z'))||new Date(week+'T12:00:00Z').toISOString().slice(0,10)!==week||new Date(week+'T12:00:00Z').getUTCDay()!==1)fail('Välj en giltig kalendervecka.');
   const url=new URL(destination(row),'http://localhost');url.searchParams.set('week',week);return url.pathname+url.search+url.hash;
  }return destination(row)}
 const link=(row,origin)=>new URL('/l/'+readableAlias(row)+(row.kind==='calendar'?'.ics':''),origin).href;
 function list(home,origin,{owner=''}={}){return db.prepare('SELECT * FROM portal_short_links WHERE home=? ORDER BY created_at DESC').all(home).filter(r=>r.kind!=='calendar'||r.owner===owner).map(r=>({code:r.code,label:r.label,kind:r.kind,created_at:r.created_at,active:!r.revoked_at&&current(r),url:link(r,origin)}))}
 function revoke(home,code){if(!db.prepare('UPDATE portal_short_links SET revoked_at=? WHERE home=? AND code=? AND revoked_at IS NULL').run(now(),home,code).changes)fail('Kortlänken finns inte i katthemmet eller är redan stängd.',404)}
 function currentDisplayLink(home,origin){
  const row=db.prepare("SELECT l.* FROM portal_short_links l JOIN schedule_displays d ON d.home=l.home AND d.key_hash=l.scope WHERE l.home=? AND l.kind='display' ORDER BY l.created_at DESC LIMIT 1").get(home);
  return row?new URL(destination(row),origin).href:null;
 }
 function staffingLink(home,origin,action='get'){
  if(!house(home))fail('Katthemmet finns inte.',404);
  db.exec('BEGIN IMMEDIATE');try{
  if(['replace','close'].includes(action))db.prepare("UPDATE portal_short_links SET revoked_at=? WHERE home=? AND kind='staffing' AND revoked_at IS NULL").run(now(),home);
  let row=db.prepare("SELECT * FROM portal_short_links WHERE home=? AND kind='staffing' AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1").get(home);
  if(!row&&['create','replace'].includes(action)){
   const token=randomBytes(32).toString('hex'),code=randomBytes(32).toString('base64url');
   db.prepare("INSERT INTO portal_short_links(code,home,kind,scope,token,label,created_at,owner) VALUES(?,?,'staffing',?,?,?,?,'')").run(code,home,digest(token),encrypt(token),'Bemanningsschema',now());
   row=db.prepare('SELECT * FROM portal_short_links WHERE code=?').get(code);
  }
  const result={enabled:!!row,url:row?link(row,origin):null};db.exec('COMMIT');return result;
  }catch(error){db.exec('ROLLBACK');throw error}
 }
 function authorizeStaffing(home,key){
  const row=typeof key==='string'&&/^[a-f0-9]{64}$/.test(key)?db.prepare("SELECT home FROM portal_short_links WHERE home=? AND kind='staffing' AND scope=? AND revoked_at IS NULL").get(home,digest(key)):null;
  if(!row||!house(home))fail('Bemanningslänken är ogiltig eller stängd.',404);
 }
 return {create,list,resolve,revoke,link,currentDisplayLink,staffingLink,authorizeStaffing};
}
