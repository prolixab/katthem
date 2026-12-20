import fs from 'node:fs';
import {presenceModule} from './presence.mjs';
import yazl from 'yazl';
import {pipeline} from 'node:stream/promises';
import path from 'node:path';
import {tmpdir} from 'node:os';
import {createHash,randomBytes} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {fileURLToPath} from 'node:url';
const hash=p=>createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const safePath=(root,name)=>{if(typeof name!=='string'||!name||name.includes('\\')||path.isAbsolute(name)||name.split('/').some(p=>!p||p==='.'||p==='..'))throw Error('Ogiltig sökväg i säkerhetskopian.');const p=path.resolve(root,name);if(!p.startsWith(path.resolve(root)+path.sep))throw Error('Ogiltig sökväg.');return p};
function removeTransientData(file){const db=new DatabaseSync(file);try{let removed=false;for(const table of [...presenceModule.transientTables,'display_devices','interest_declines','volunteer_interests','community_codes','activity_sessions','bulk_mail_delivery','bulk_mail','backup_mail_settings','backup_mail_state'])if(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(table)){db.exec('DELETE FROM '+table);removed=true}if(removed)db.exec('VACUUM')}finally{db.close()}}
function copyChecked(source,destination){if(fs.lstatSync(source).isSymbolicLink())throw Error('Symboliska länkar stöds inte i säkerhetskopior.');fs.mkdirSync(path.dirname(destination),{recursive:true,mode:0o700});fs.copyFileSync(source,destination);fs.chmodSync(destination,0o600)}
export function verifyBackup(folder){
 const manifest=JSON.parse(fs.readFileSync(path.join(folder,'manifest.json'),'utf8'));
 if(manifest.format!==1||!Array.isArray(manifest.files)||!manifest.files.length)throw Error('Ogiltig säkerhetskopia.');
 const restored=fs.mkdtempSync(path.join(tmpdir(),'katthem-restore-check-'));const databases=[];
 try{
  const names=new Set();for(const entry of manifest.files){if(names.has(entry.path))throw Error('Dubblerad fil i säkerhetskopian.');names.add(entry.path);const source=safePath(folder,entry.path);if(hash(source)!==entry.sha256)throw Error('Säkerhetskopians kontrollsumma stämmer inte.');const target=safePath(restored,entry.path);copyChecked(source,target);if(entry.path.endsWith('.json'))JSON.parse(fs.readFileSync(target,'utf8'));if(entry.path.endsWith('.sqlite')){
   const db=new DatabaseSync(target,{readOnly:true});try{if(db.prepare('PRAGMA integrity_check').all().some(r=>Object.values(r)[0]!=='ok'))throw Error('Databasen klarade inte integritetskontrollen.');if(db.prepare('PRAGMA foreign_key_check').all().length)throw Error('Databasen har ogiltiga kopplingar.');db.prepare('SELECT count(*) n FROM sqlite_master').get();databases.push(entry.path)}finally{db.close()}
  }}
  if(!names.has('katthem.sqlite')||!names.has('shelters.sqlite'))throw Error('Katthemmets databas eller katthemsregistret saknas.');
  const registry=new DatabaseSync(path.join(restored,'shelters.sqlite'),{readOnly:true});try{for(const h of registry.prepare('SELECT id FROM shelters').all()){if(!/^[a-z0-9-]+$/.test(h.id))throw Error('Ogiltigt katthem i säkerhetskopian.');const required=h.id==='huskvarna'?'katthem.sqlite':'shelters/'+h.id+'/katthem.sqlite';if(!names.has(required))throw Error('En katthemsdatabas saknas i säkerhetskopian.')}}finally{registry.close()}
  const appManifest=path.join(folder,'portal-source','recovery-manifest.json');
  if(fs.existsSync(appManifest)){
   const app=JSON.parse(fs.readFileSync(appManifest,'utf8')),sourceRoot=path.join(folder,'portal-source');
   if(app.format!==1||!Array.isArray(app.files)||!app.files.some(f=>f.path==='portal.mjs')||!app.files.some(f=>f.path==='package-lock.json')||!app.files.some(f=>f.path==='public/index.html'))throw Error('Programfiler saknas i återställningspaketet.');
   for(const entry of app.files)if(hash(safePath(sourceRoot,entry.path))!==entry.sha256)throw Error('Programfilernas kontrollsumma stämmer inte.');
  }
  return {files:manifest.files.length,databases:databases.length,checked_at:Date.now()};
 }finally{fs.rmSync(restored,{recursive:true,force:true})}
}
export function restoreBackup(folder,destination){
 if(fs.existsSync(destination)&&fs.readdirSync(destination).length)throw Error('Återställning kräver en tom destinationsmapp.');verifyBackup(folder);
 const manifest=JSON.parse(fs.readFileSync(path.join(folder,'manifest.json'),'utf8'));fs.mkdirSync(destination,{recursive:true,mode:0o700});for(const e of manifest.files)copyChecked(safePath(folder,e.path),safePath(destination,e.path));return {files:manifest.files.length};
}
function stageRecovery(staged,previous=null){
 if(previous){
  const from=path.join(previous,'portal-source'),to=path.join(staged,'portal-source');
  function copy(directory,relative=''){for(const entry of fs.readdirSync(directory,{withFileTypes:true})){const name=relative?relative+'/'+entry.name:entry.name;if(entry.isSymbolicLink())throw Error('Symboliska länkar stöds inte i programkopian.');if(entry.isDirectory())copy(path.join(directory,entry.name),name);else if(entry.isFile())copyChecked(path.join(directory,entry.name),safePath(to,name))}}
  copy(from);copyChecked(path.join(previous,'ATERSTALLNING.txt'),path.join(staged,'ATERSTALLNING.txt'));return JSON.parse(fs.readFileSync(path.join(to,'recovery-manifest.json'),'utf8')).files;
 }
   const appRoot=path.dirname(fileURLToPath(import.meta.url)),appFiles=[],appTarget=path.join(staged,'portal-source');
   function appCopy(directory,relative=''){
    for(const entry of fs.readdirSync(directory,{withFileTypes:true})){
     const name=relative?relative+'/'+entry.name:entry.name;
     if(!relative&&!(entry.isFile()&&((entry.name.endsWith('.mjs')&&!entry.name.endsWith('.test.mjs')&&entry.name!=='test.mjs')||['package.json','package-lock.json','Dockerfile','.dockerignore','README.md'].includes(entry.name))||entry.isDirectory()&&entry.name==='public'))continue;
     if(entry.isSymbolicLink())throw Error('Symboliska länkar stöds inte i programkopian.');
     if(entry.isDirectory())appCopy(path.join(directory,entry.name),name);
     else if(entry.isFile()){const target=safePath(appTarget,name);copyChecked(path.join(directory,entry.name),target);appFiles.push({path:name,sha256:hash(target)})}
    }
   }
   appCopy(appRoot);const version=JSON.parse(fs.readFileSync(path.join(appTarget,'package.json'),'utf8')).version;
   fs.writeFileSync(path.join(appTarget,'recovery-manifest.json'),JSON.stringify({format:1,version,files:appFiles}),{mode:0o600});
   const guide='Fullständig säkerhetskopia av Tassportalen '+version+'\n\n1. Packa upp ZIP-filen i en skyddad mapp. Vid flera delar: kör backup-recovery.mjs med den bifogade .parts.json-filen och alla .partNNNN-filer i samma mapp först.\n2. Installera Node.js 24 eller senare. Kopiera portal-source till en separat programmapp och kör npm ci --omit=dev där.\n3. Kör node backups.mjs verify /sökväg/till/uppackad-kopia. Kontrollsummor, alla katthemsdatabaser och programfiler kontrolleras.\n4. Kör node backups.mjs restore /sökväg/till/uppackad-kopia /ny/tom/datamapp. Befintliga data skrivs aldrig över.\n5. Ange DATA_DIR till den nya datamappen och konfigurera HOST, PORT samt APP_URL/HTTPS för den nya servern. Kör först med BACKUP_ENABLED=0 och avstängda utgående nätverksanslutningar i en isolerad testmiljö. E-postinställningar följer med och kan annars börja skicka mejl direkt.\n6. Kontrollera inloggning, båda katthemmens schema, volontärer och bilder. Byt först därefter driftmiljön.\n\nTillfälliga närvarouppgifter, visningsgodkännanden, intresseanmälningar och utskicksköer är avsiktligt rensade enligt portalens gallringsregler. Visningsdatorer godkänns på nytt efter återställning. Webbserverns domän, certifikat och externa Google Drive-jobb konfigureras separat. Kopian innehåller känsliga personuppgifter och nyckelfiler och ska förvaras skyddat.\n';
   fs.writeFileSync(path.join(staged,'ATERSTALLNING.txt'),guide,{mode:0o600});return appFiles;
}
export function createBackups({dataDir,backupDir=path.join(dataDir,'backups'),now=()=>Date.now(),retain=7}={}){
 dataDir=path.resolve(dataDir);backupDir=path.resolve(backupDir);if(dataDir===backupDir||dataDir.startsWith(backupDir+path.sep))throw Error('Säkerhetskopior behöver en egen mapp.');
 fs.mkdirSync(backupDir,{recursive:true,mode:0o700});const stateFile=path.join(backupDir,'status.json');let state={last_success:null,last_error:null};if(fs.existsSync(stateFile)){try{state=JSON.parse(fs.readFileSync(stateFile,'utf8'))}catch{state.last_error='Statusfilen kunde inte läsas.'}}
 const save=()=>{const temporary=stateFile+'.tmp';fs.writeFileSync(temporary,JSON.stringify(state),{mode:0o600});fs.renameSync(temporary,stateFile)};
 const entries=()=>fs.readdirSync(backupDir,{withFileTypes:true}).filter(e=>e.isDirectory()&&/^backup-\d{13}-[a-f0-9]{12}$/.test(e.name)).map(e=>{try{const m=JSON.parse(fs.readFileSync(path.join(backupDir,e.name,'manifest.json'),'utf8'));return {id:e.name,created_at:m.created_at,verified_at:m.verified_at,files:m.files.length}}catch{return null}}).filter(Boolean).sort((a,b)=>b.created_at-a.created_at);
 const status=()=>({...state,interval_hours:24,retained_copies:retain,copies:entries()});
 function create(){
  const created_at=now(),id='backup-'+created_at+'-'+randomBytes(6).toString('hex'),temporary=path.join(backupDir,'.creating-'+id),destination=path.join(backupDir,id),files=[];
  fs.mkdirSync(temporary,{mode:0o700});
  try{
   const walk=directory=>{for(const entry of fs.readdirSync(directory,{withFileTypes:true})){const source=path.join(directory,entry.name);if(source===backupDir||directory===dataDir&&['backup-delivery','backup-mail.key'].includes(entry.name))continue;if(entry.isSymbolicLink())throw Error('Symboliska länkar stöds inte i datamappen.');if(entry.isDirectory()){walk(source);continue}if(!entry.isFile()||/-(wal|shm|journal)$/.test(entry.name))continue;const relative=path.relative(dataDir,source).split(path.sep).join('/'),target=safePath(temporary,relative);fs.mkdirSync(path.dirname(target),{recursive:true,mode:0o700});
    if(entry.name.endsWith('.sqlite')){const db=new DatabaseSync(source,{readOnly:true});try{db.exec('PRAGMA busy_timeout=5000');db.prepare('VACUUM INTO ?').run(target)}finally{db.close()}removeTransientData(target);fs.chmodSync(target,0o600)}else copyChecked(source,target);
    files.push({path:relative,sha256:hash(target)});
   }};walk(dataDir);
   stageRecovery(temporary);
   const manifest={format:1,created_at,verified_at:null,files};fs.writeFileSync(path.join(temporary,'manifest.json'),JSON.stringify(manifest),{mode:0o600});verifyBackup(temporary);manifest.verified_at=now();fs.writeFileSync(path.join(temporary,'manifest.json'),JSON.stringify(manifest),{mode:0o600});fs.renameSync(temporary,destination);
   state={last_success:created_at,last_error:null};save();for(const old of entries().slice(retain))fs.rmSync(path.join(backupDir,old.id),{recursive:true,force:true});return {id,created_at,verified_at:manifest.verified_at,files:files.length};
  }catch(error){fs.rmSync(temporary,{recursive:true,force:true});state={...state,last_error:'Säkerhetskopiering eller återläsningskontroll misslyckades. Försök igen och kontrollera serverns lagring.'};save();throw error}
 }
 function verify(id){if(!entries().some(e=>e.id===id))throw Object.assign(Error('Säkerhetskopian finns inte.'),{status:404});try{const result=verifyBackup(path.join(backupDir,id)),file=path.join(backupDir,id,'manifest.json'),m=JSON.parse(fs.readFileSync(file,'utf8'));m.verified_at=now();fs.writeFileSync(file,JSON.stringify(m),{mode:0o600});state.last_error=null;save();return result}catch(error){state.last_error='Säkerhetskopian klarade inte återläsningskontrollen.';save();throw error}}
 let downloadBusy=false;
 async function download(id){
  if(downloadBusy)throw Object.assign(Error('En säkerhetskopia förbereds redan för nedladdning. Försök igen om en stund.'),{status:409});
  if(!entries().some(e=>e.id===id))throw Object.assign(Error('Säkerhetskopian finns inte.'),{status:404});
  downloadBusy=true;let temporary;
  try{
   temporary=fs.mkdtempSync(path.join(tmpdir(),'katthem-backup-download-'));const staged=path.join(temporary,'files');
   fs.mkdirSync(staged,{mode:0o700});const source=path.join(backupDir,id),manifest=JSON.parse(fs.readFileSync(path.join(source,'manifest.json'),'utf8'));
   // Freeze the chosen snapshot before asynchronous ZIP creation, so retention cannot remove it mid-download.
   copyChecked(path.join(source,'manifest.json'),path.join(staged,'manifest.json'));
   for(const entry of manifest.files)copyChecked(safePath(source,entry.path),safePath(staged,entry.path));verifyBackup(staged);
   const appFiles=stageRecovery(staged,fs.existsSync(path.join(source,'portal-source','recovery-manifest.json'))?source:null);verifyBackup(staged);
   const archive=path.join(temporary,'archive.zip'),zip=new yazl.ZipFile();zip.on('error',error=>zip.outputStream.destroy(error));
   for(const name of ['manifest.json',...manifest.files.map(e=>e.path),'ATERSTALLNING.txt','portal-source/recovery-manifest.json',...appFiles.map(e=>'portal-source/'+e.path)])zip.addFile(safePath(staged,name),name,{mode:0o100600});
   const complete=pipeline(zip.outputStream,fs.createWriteStream(archive,{mode:0o600}));zip.end();await complete;
   return {path:archive,filename:'katthem-'+id+'.zip',cleanup:()=>fs.rmSync(temporary,{recursive:true,force:true})};
  }catch(error){if(temporary)fs.rmSync(temporary,{recursive:true,force:true});throw error}finally{downloadBusy=false}
 }
 const failed=()=>{state.last_error='Säkerhetskopieringen kunde inte slutföras. Försök igen och kontrollera serverns lagring.';save()};
 return {create,verify,status,failed,download,due:()=>!state.last_success||now()-state.last_success>=86400000};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{const [command,source,destination]=process.argv.slice(2);if(command==='verify'&&source)console.log(JSON.stringify(verifyBackup(source)));else if(command==='restore'&&source&&destination)console.log(JSON.stringify(restoreBackup(source,destination)));else throw Error('Använd: node backups.mjs verify KOPIA eller restore KOPIA TOM_MAPP')}catch(error){console.error(error.message);process.exitCode=1}
}
