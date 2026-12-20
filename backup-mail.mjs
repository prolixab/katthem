import fs from 'node:fs';
import path from 'node:path';
import {randomBytes,createHash,createCipheriv} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {pipeline} from 'node:stream/promises';
const fail=(text,status=400)=>{throw Object.assign(Error(text),{status})};
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
export function createBackupMail(db,{dataDir,backups,mail,homes,now=()=>Date.now(),partSize=8*1024*1024}={}){
 db.exec("CREATE TABLE IF NOT EXISTS backup_mail_settings(id INTEGER PRIMARY KEY CHECK(id=1),enabled INTEGER NOT NULL DEFAULT 0,home TEXT NOT NULL DEFAULT '',revision INTEGER NOT NULL DEFAULT 0,key_saved_at INTEGER);INSERT OR IGNORE INTO backup_mail_settings(id) VALUES(1);CREATE TABLE IF NOT EXISTS backup_mail_state(id INTEGER PRIMARY KEY CHECK(id=1),value TEXT NOT NULL);INSERT OR IGNORE INTO backup_mail_state VALUES(1,'{}')");
 const directory=path.join(dataDir,'backup-delivery'),keyFile=path.join(dataDir,'backup-mail.key'),read=()=>JSON.parse(db.prepare('SELECT value FROM backup_mail_state WHERE id=1').get().value),write=value=>db.prepare('UPDATE backup_mail_state SET value=? WHERE id=1').run(JSON.stringify(value));
 let task=null;
 function recoveryKey(){if(!fs.existsSync(keyFile)){const c=db.prepare('SELECT * FROM backup_mail_settings WHERE id=1').get();if(c.key_saved_at||c.enabled)fail('Återställningsnyckeln saknas på servern. Återskapa filen från din skyddade kopia; en ny nyckel skapas inte automatiskt.',409);fs.writeFileSync(keyFile,randomBytes(32).toString('hex')+'\n',{flag:'wx',mode:0o600})}return fs.readFileSync(keyFile,'utf8')}
 async function status(){const c=db.prepare('SELECT * FROM backup_mail_settings WHERE id=1').get(),providers=[];for(const h of homes()){const provider=await mail(h.id),s=provider.settings();if(s.provider==='gmail'&&provider.status().configured&&!s.gmail_address.endsWith('.local'))providers.push({id:h.id,name:h.name,address:s.gmail_address})}const s=read();return {...c,enabled:!!c.enabled,ready:fs.existsSync(keyFile)&&!!c.key_saved_at,providers,...s,busy:!!task}}
 async function save(p){if(!p||Object.keys(p).some(k=>!['enabled','home','revision','key_saved'].includes(k))||typeof p.enabled!=='boolean'||typeof p.home!=='string'||!Number.isInteger(p.revision))fail('Välj utskick och hämta aktuell status.');const state=await status();if(p.enabled&&(!state.providers.some(h=>h.id===p.home)||p.key_saved!==true||!fs.existsSync(keyFile)))fail('Spara återställningsnyckeln separat och välj en aktiv Gmail-koppling.');if(task)fail('Ett utskick pågår. Vänta tills det är klart.',409);const result=db.prepare('UPDATE backup_mail_settings SET enabled=?,home=?,revision=revision+1,key_saved_at=CASE WHEN ? THEN ? ELSE key_saved_at END WHERE id=1 AND revision=?').run(Number(p.enabled),p.home,Number(p.key_saved===true),now(),p.revision);if(!result.changes)fail('Inställningen har ändrats. Hämta status igen.',409);const old=read();write({...old,retry_at:null,last_error:null});return status()}
 async function execute(force){
  const c=db.prepare('SELECT * FROM backup_mail_settings WHERE id=1').get();if(!c.enabled)return {sent:false};let state=read();if(!force&&state.retry_at>now())return {sent:false};
  const provider=await mail(c.home),settings=provider.settings(),recipient=settings.gmail_address,signature=c.home+':'+recipient;
  if(!provider.status().configured||settings.provider!=='gmail'||!recipient||recipient.endsWith('.local')){write({...state,last_error:'Den valda Gmail-kopplingen är inte aktiv.',retry_at:now()+3600000});return {sent:false}}
  const copies=backups.status().copies,latest=copies[0];if(!latest)return {sent:false};
  if(!state.pending&&state.last_backup===latest.id&&state.last_recipient===signature)return {sent:false};
  fs.mkdirSync(directory,{recursive:true,mode:0o700});
  for(const entry of fs.readdirSync(directory,{withFileTypes:true}))if(entry.isDirectory()&&/^backup-\d{13}-[a-f0-9]{12}-[a-f0-9]{16}$/.test(entry.name)&&entry.name!==state.pending?.id)fs.rmSync(path.join(directory,entry.name),{recursive:true,force:true});
  try{
   if(!fs.existsSync(keyFile))throw Error('Nyckeln saknas.');const key=fs.readFileSync(keyFile,'utf8').trim();if(!/^[a-f0-9]{64}$/.test(key))throw Error('Ogiltig nyckel.');
   if(state.pending&&state.pending.signature!==signature){fs.rmSync(path.join(directory,state.pending.id),{recursive:true,force:true});delete state.pending;write(state)}
   if(!state.pending){
    const id=latest.id+'-'+randomBytes(8).toString('hex'),jobDir=path.join(directory,id);fs.mkdirSync(jobDir,{mode:0o700});let archive;
    try{
     archive=await backups.download(latest.id);const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',Buffer.from(key,'hex'),iv),payload=path.join(jobDir,'payload');
     await pipeline(fs.createReadStream(archive.path),cipher,fs.createWriteStream(payload,{mode:0o600}));
     const parts=[],checksum=createHash('sha256');let buffered=Buffer.alloc(0),totalBytes=0;
     function flush(content){const name='tassportalen-'+id+'.part'+String(parts.length+1).padStart(4,'0');fs.writeFileSync(path.join(jobDir,name),content,{mode:0o600});parts.push({name,bytes:content.length,sha256:hash(content)})}
     function append(bytes){checksum.update(bytes);totalBytes+=bytes.length;buffered=Buffer.concat([buffered,bytes]);while(buffered.length>=partSize){flush(buffered.subarray(0,partSize));buffered=buffered.subarray(partSize)}}
     append(Buffer.concat([Buffer.from('TPBACKUP1\n'),iv,cipher.getAuthTag()]));for await(const chunk of fs.createReadStream(payload))append(chunk);if(buffered.length)flush(buffered);fs.rmSync(payload);
     const manifest={format:1,encryption:'AES-256-GCM',backup:latest.id,created_at:latest.created_at,sha256:checksum.digest('hex'),parts};fs.writeFileSync(path.join(jobDir,'manifest.json'),JSON.stringify(manifest),{mode:0o600});
     state.pending={id,signature,sent:0,parts:parts.length,bytes:totalBytes};state.last_error=null;write(state);
    }catch(error){fs.rmSync(jobDir,{recursive:true,force:true});throw error}finally{archive?.cleanup()}
   }
   const job=state.pending,jobDir=path.join(directory,job.id),manifest=JSON.parse(fs.readFileSync(path.join(jobDir,'manifest.json'),'utf8'));
   for(let i=job.sent;i<manifest.parts.length;i++){
    const current=db.prepare('SELECT * FROM backup_mail_settings WHERE id=1').get();if(!current.enabled||current.revision!==c.revision)return {sent:false};
    if(provider.settings().gmail_address!==recipient||!provider.status().configured)throw Error('Gmail-kopplingen har ändrats.');
    const part=manifest.parts[i],bytes=fs.readFileSync(path.join(jobDir,part.name));if(bytes.length!==part.bytes||hash(bytes)!==part.sha256)throw Error('Skadad utskickskopia.');
    state.last_attempt=now();write(state);
    const result=await provider.send({to:recipient,subject:'Tassportalen – fullständig säkerhetskopia '+new Date(manifest.created_at).toISOString().slice(0,10)+' – del '+(i+1)+' av '+manifest.parts.length,text:'Fullständig säkerhetskopia av hela Tassportalen, samtliga katthem.\n\nKopian är verifierad före paketering och krypterad. Spara ALLA delar, kontrollistan och återställningshjälpen tillsammans. Återställningsnyckeln hämtas separat av SA och skickas aldrig via mejl.\n\nDöp om recovery.txt till backup-recovery.mjs. Kör med Node.js 24+: node backup-recovery.mjs '+job.id+'.parts.json tassportalen-aterstallningsnyckel.key aterstalld.zip\nPacka sedan upp ZIP-filen och följ ATERSTALLNING.txt. Kontrollistan kontrollerar att alla delar finns och är oskadade. Detta mejl bevisar inte att Google Drive har sparat filerna.\n\nKopia: '+manifest.backup,key:'full-backup/'+job.id+'/'+i,attachments:[{filename:part.name,content:bytes,contentType:'application/octet-stream'},{filename:job.id+'.parts.json',content:JSON.stringify(manifest,null,2),contentType:'application/json'},{filename:'recovery.txt',content:fs.readFileSync(new URL('./backup-recovery.mjs',import.meta.url)),contentType:'text/plain'}]});
    if(result?.skipped)throw Error('Utskicket hoppades över.');job.sent=i+1;write(state);
   }
   state={last_sent:now(),last_backup:manifest.backup,last_recipient:signature,last_parts:job.parts,last_bytes:job.bytes,last_error:null,retry_at:null,last_attempt:state.last_attempt};write(state);fs.rmSync(jobDir,{recursive:true,force:true});return {sent:true};
  }catch(error){write({...state,last_error:'Fullständig säkerhetskopia kunde inte skickas. Kontrollera Gmail, återställningsnyckeln och lagringen. Nytt försök görs om en timme.',retry_at:now()+3600000});if(force)throw Object.assign(Error('Säkerhetskopian kunde inte skickas. Statusen visar vad som behöver kontrolleras.'),{status:503});return {sent:false}}
 }
 function run({force=false}={}){if(task){if(force)return Promise.reject(Object.assign(Error('Ett utskick pågår redan.'),{status:409}));return task}task=execute(force).finally(()=>task=null);return task}
 return {status,save,recoveryKey,run,drain:()=>task||Promise.resolve()};
}
