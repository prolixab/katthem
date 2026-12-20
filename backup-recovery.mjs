// Offline recovery helper. Run with Node.js 24+; no npm packages required.
import fs from 'node:fs';
import path from 'node:path';
import {createHash,createDecipheriv} from 'node:crypto';
import {fileURLToPath} from 'node:url';
export function recoverBackup(manifestPath,keyPath,output){
 const manifest=JSON.parse(fs.readFileSync(manifestPath,'utf8')),directory=path.dirname(path.resolve(manifestPath));
 if(manifest.format!==1||manifest.encryption!=='AES-256-GCM'||!Array.isArray(manifest.parts)||!manifest.parts.length||manifest.parts.length>10000)throw Error('Ogiltig kontrollista.');
 const chunks=[],names=new Set();for(const part of manifest.parts){if(typeof part.name!=='string'||path.basename(part.name)!==part.name||part.name==='.'||part.name==='..'||names.has(part.name))throw Error('Ogiltigt filnamn i kontrollistan.');names.add(part.name);const bytes=fs.readFileSync(path.join(directory,part.name));if(bytes.length!==part.bytes||createHash('sha256').update(bytes).digest('hex')!==part.sha256)throw Error('En del saknas eller är skadad: '+part.name);chunks.push(bytes)}
 const encrypted=Buffer.concat(chunks);if(createHash('sha256').update(encrypted).digest('hex')!==manifest.sha256||encrypted.subarray(0,10).toString()!=='TPBACKUP1\n')throw Error('Säkerhetskopians kontrollsumma stämmer inte.');
 const key=fs.readFileSync(keyPath,'utf8').trim();if(!/^[a-f0-9]{64}$/.test(key))throw Error('Ogiltig återställningsnyckel.');
 const decipher=createDecipheriv('aes-256-gcm',Buffer.from(key,'hex'),encrypted.subarray(10,22));decipher.setAuthTag(encrypted.subarray(22,38));const zip=Buffer.concat([decipher.update(encrypted.subarray(38)),decipher.final()]);
 if(!zip.subarray(0,2).equals(Buffer.from('PK')))throw Error('Kopian innehåller inget ZIP-arkiv.');fs.writeFileSync(output,zip,{flag:'wx',mode:0o600});return {parts:chunks.length,bytes:zip.length};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))try{const [manifest,key,output]=process.argv.slice(2);if(!manifest||!key||!output)throw Error('Använd: node backup-recovery.mjs KOPIA.parts.json ATERSTALLNINGSNYCKEL.key NY-KOPIA.zip');console.log(JSON.stringify(recoverBackup(manifest,key,output)))}catch(error){console.error(error.message);process.exitCode=1}
