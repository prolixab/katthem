import {isLocalAccount} from './password-policy.mjs';
import nodemailer from 'nodemailer';
import {randomBytes,createCipheriv,createDecipheriv,createHash} from 'node:crypto';
import {existsSync,readFileSync,writeFileSync,renameSync,unlinkSync} from 'node:fs';
import path from 'node:path';
export const noReplyText=text=>text+'\n\nNo-reply: Det här mejlet kan inte besvaras. Kontakta katthemmet via ordinarie kontaktvägar.';
const invalid=message=>{throw Object.assign(new Error(message),{status:400})};
const validEmail=value=>typeof value==='string'&&value.length<=254&&/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(value);
const replyAddress=message=>{if(message.replyTo===undefined)return null;if(!validEmail(message.replyTo))invalid('Ange en giltig svaradress.');return message.replyTo};
const messageText=message=>replyAddress(message)?message.text+'\n\nHar du frågor? Svara på detta mejl eller skriv till '+replyAddress(message)+'.':noReplyText(message.text);
// Keep the old file intact until the replacement succeeds. Windows scanners can
// briefly lock the destination; retry only transient sharing/permission errors.
export function writeEmailSettings(file,content,{write=writeFileSync,rename=renameSync,remove=unlinkSync,pause=ms=>Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,ms)}={}){
 const temp=file+'.'+randomBytes(12).toString('hex')+'.tmp';
 try{
  write(temp,content,{flag:'wx',mode:0o600});
  for(let attempt=0;;attempt++)try{rename(temp,file);return}catch(error){if(!['EPERM','EACCES','EBUSY'].includes(error.code)||attempt>=5)throw error;pause(25*(attempt+1))}
 }finally{try{remove(temp)}catch(error){if(error.code!=='ENOENT')throw error}}
}
export function createEmailSettings({store,dataDir,defaultUrl='',production=false,fallback={},createTransport=options=>nodemailer.createTransport(options),fetchImpl=fetch}){
 const file=path.join(dataDir,'email-settings.json'),keyFile=path.join(dataDir,'email-secret.key');
 let legacy=existsSync(file)?JSON.parse(readFileSync(file,'utf8')):null;
 const read=()=>store?.read()??legacy;
 function key(){if(!existsSync(keyFile))writeFileSync(keyFile,randomBytes(32),{flag:'wx',mode:0o600});const bytes=readFileSync(keyFile);if(bytes.length!==32)throw Error('Ogiltig e-postnyckel på servern.');return bytes}
 function encrypt(value){const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key(),iv);const data=Buffer.concat([cipher.update(value,'utf8'),cipher.final()]);return {iv:iv.toString('base64'),tag:cipher.getAuthTag().toString('base64'),data:data.toString('base64')}}
 function decrypt(secret){const decipher=createDecipheriv('aes-256-gcm',key(),Buffer.from(secret.iv,'base64'));decipher.setAuthTag(Buffer.from(secret.tag,'base64'));return Buffer.concat([decipher.update(Buffer.from(secret.data,'base64')),decipher.final()]).toString('utf8')}
 function settings(){const saved=read();return {gmail_address:saved?.gmail_address||'',app_url:saved?.app_url||defaultUrl,enabled:saved?.enabled||false,password_saved:Boolean(saved?.secret),csv_interval:saved?.csv_interval||'weekly',csv_enabled:saved?.csv_enabled||false,provider:saved?'gmail':'resend'}}
 function status(){const saved=read();return {provider:saved?'gmail':'resend',configured:saved?Boolean(saved.enabled&&saved.secret&&saved.gmail_address&&saved.app_url):Boolean(fallback.apiKey&&fallback.from&&fallback.appUrl)}}
 function save(p){
  const revision=p?.revision??store?.revision(),saved=read();
  if(!p||typeof p.enabled!=='boolean'||!validEmail(p.gmail_address))invalid('Ange en giltig Gmail-adress och välj om påminnelser ska aktiveras.');
  let url;try{url=new URL(p.app_url)}catch{invalid('Ange sidans fullständiga webbadress.')}
  if(url.username||url.password||url.pathname!=='/'||url.search||url.hash||!(url.protocol==='https:'||!production&&url.protocol==='http:'&&['127.0.0.1','localhost','[::1]'].includes(url.hostname)))invalid('Använd en HTTPS-adress utan sökväg, eller localhost för lokalt test.');
  if(typeof p.app_password!=='string')invalid('Ange applösenord eller lämna fältet tomt för att behålla det sparade.');
  const password=p.app_password.replace(/\s/g,''),address=p.gmail_address.trim().toLowerCase();
  if(password&&!/^[a-zA-Z0-9]{16}$/.test(password))invalid('Gmails applösenord ska ha 16 tecken.');
  if(saved?.gmail_address!==address&&!password)invalid('Ange ett nytt applösenord för den här Gmail-adressen.');
  const secret=password?encrypt(password):saved?.secret;
  if(!secret)invalid('Ange ett Gmail-applösenord.');
  const csvInterval=p.csv_interval===undefined?(saved?.csv_interval||'weekly'):p.csv_interval;if(!['daily','weekly','monthly'].includes(csvInterval))invalid('Välj dagligen, varje vecka eller varje månad för CSV.');
  const csvEnabled=p.csv_enabled===undefined?Boolean(saved?.csv_enabled):p.csv_enabled;if(typeof csvEnabled!=='boolean')invalid('Välj om automatiska CSV-utskick ska aktiveras.');if(csvEnabled&&!p.enabled)invalid('Aktivera Gmail för att skicka automatiska CSV-exporter.');
  const next={csv_enabled:csvEnabled,csv_interval:csvInterval,gmail_address:address,app_url:url.origin,enabled:p.enabled,secret};
  if(store)store.write(next,revision);else{writeEmailSettings(file,JSON.stringify(next));legacy=next}
  return settings();
 }
 async function gmailSend(message){
  if(isLocalAccount(message.to))return {skipped:true};
  const saved=read();
  if(!saved?.secret)invalid('Spara Gmail-adress och applösenord innan du testar.');
  let transport;
  try{transport=createTransport({host:'smtp.gmail.com',port:465,secure:true,auth:{user:saved.gmail_address,pass:decrypt(saved.secret)},connectionTimeout:10000,greetingTimeout:10000,socketTimeout:15000,logger:false,debug:false,disableFileAccess:true,disableUrlAccess:true});
   await transport.sendMail({from:{name:replyAddress(message)?'Katthemmet':'Katthemmet (no-reply)',address:saved.gmail_address},to:message.to,subject:message.subject,text:messageText(message),...(replyAddress(message)?{replyTo:replyAddress(message)}:{}),...(message.attachments?{attachments:message.attachments.map(a=>({filename:a.filename,content:a.content,contentType:a.contentType}))}:{}),...(message.key?{messageId:'<'+createHash('sha256').update(message.key).digest('hex')+'@katthem.local>'}:{})});
  }catch(e){throw Object.assign(new Error(e.code==='EAUTH'?'Gmail nekade inloggningen. Kontrollera adress, tvåstegsverifiering och applösenord.':'Kunde inte skicka via Gmail. Kontrollera inställningarna och försök igen.'),{status:502})}
  finally{transport?.close?.()}
 }
 async function send(message){
  if(isLocalAccount(message.to))return {skipped:true};
  replyAddress(message);
  if(!status().configured)invalid('E-postpåminnelser är inte aktiverade.');
  if(read())return gmailSend(message);
  const response=await fetchImpl('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+fallback.apiKey,'Content-Type':'application/json','Idempotency-Key':message.key},body:JSON.stringify({from:fallback.from,to:[message.to],subject:message.subject,text:messageText(message),...(replyAddress(message)?{reply_to:replyAddress(message)}:{})}),signal:AbortSignal.timeout(10000)});if(!response.ok)throw Error('E-posttjänsten svarade '+response.status);
 }
 async function test(to){if(!validEmail(to))invalid('Ange en giltig mottagaradress för testmejlet.');await gmailSend({to,subject:'Testmejl från Katthemmet',text:'E-postinställningarna fungerar. Detta är ett testmejl från Katthemmet.'});return {ok:true}}
 return {settings,status,save,send,test,appUrl:()=>read()?.app_url||fallback.appUrl||defaultUrl};
}

export function emailSettingsStore(db,schema='main'){
 const table=schema+'.gmail_settings';
 return {
  read(){
   const row=db.prepare('SELECT value FROM '+table+' WHERE id=1').get();
   return row?JSON.parse(row.value):null;
  },
  write(value,revision){
   const contents=JSON.stringify(value);
   const result=revision===0
    ?db.prepare('INSERT OR IGNORE INTO '+table+'(id,value,revision) VALUES(1,?,1)').run(contents)
    :db.prepare('UPDATE '+table+' SET value=?,revision=revision+1 WHERE id=1 AND revision=?').run(contents,revision);
   if(!result.changes)throw Object.assign(Error('E-postinställningarna har ändrats. Öppna dialogen igen.'),{status:409});
  },
  revision(){
   return db.prepare('SELECT revision FROM '+table+' WHERE id=1').get()?.revision??0;
  }
 };
}
