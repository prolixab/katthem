import fs from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
const fail=(m,status=400)=>{throw Object.assign(Error(m),{status})};
export function createSlideshow(db,dataDir){
 const folder=path.join(dataDir,'slideshow');fs.mkdirSync(folder,{recursive:true});db.exec('CREATE TABLE IF NOT EXISTS slideshow_images(id TEXT PRIMARY KEY,name TEXT NOT NULL,caption TEXT NOT NULL,mime TEXT NOT NULL,created_at INTEGER NOT NULL);');
 for(const key of ['focal_x','focal_y'])if(!db.prepare('PRAGMA table_info(slideshow_images)').all().some(c=>c.name===key))db.exec('ALTER TABLE slideshow_images ADD COLUMN '+key+' REAL NOT NULL DEFAULT 50');
 const focal=(p,key,fallback=50)=>{const v=p[key]===undefined?fallback:p[key];if(typeof v!=='number'||!Number.isFinite(v)||v<0||v>100)fail('Välj en fokuspunkt mellan 0 och 100 procent.');return v};
 const list=()=>db.prepare('SELECT id,name,caption,focal_x,focal_y FROM slideshow_images ORDER BY created_at,id').all();
 const file=id=>{if(typeof id!=='string'||! /^[a-f0-9-]{36}$/.test(id))fail('Bilden finns inte.',404);return path.join(folder,id+'.image')};
 function add(p){if(!p||Object.keys(p).some(k=>!['name','caption','image','focal_x','focal_y'].includes(k))||typeof p.name!=='string'||p.name.length>100||typeof p.caption!=='string'||p.caption.length>300||typeof p.image!=='string')fail('Kontrollera namn, bildtext och bild.');const match=p.image.match(/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/);if(!match)fail('Välj JPEG, PNG eller WebP.');const bytes=Buffer.from(match[2],'base64'),mime=match[1],valid=mime==='jpeg'?bytes[0]===255&&bytes[1]===216&&bytes[2]===255:mime==='png'?bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])):bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP';if(!valid||bytes.length>350000||bytes.toString('base64')!==match[2])fail('Bilden är ogiltig eller större än 350 kB.');
  const x=focal(p,'focal_x'),y=focal(p,'focal_y'),id=randomUUID(),target=file(id);db.exec('BEGIN IMMEDIATE');try{if(list().length>=5)fail('Bildspelet får innehålla högst fem bilder.',409);fs.writeFileSync(target,bytes,{flag:'wx',mode:0o600});db.prepare('INSERT INTO slideshow_images(id,name,caption,mime,created_at,focal_x,focal_y) VALUES(?,?,?,?,?,?,?)').run(id,p.name.trim(),p.caption.trim(),'image/'+mime,Date.now(),x,y);db.exec('COMMIT');return list();}catch(e){db.exec('ROLLBACK');if(fs.existsSync(target))fs.unlinkSync(target);throw e}
 }
 function update(id,p){file(id);if(!p||Object.keys(p).some(k=>!['name','caption','focal_x','focal_y'].includes(k))||typeof p.name!=='string'||p.name.length>100||typeof p.caption!=='string'||p.caption.length>300)fail('Kontrollera namn, bildtext och fokuspunkt.');const previous=db.prepare('SELECT focal_x,focal_y FROM slideshow_images WHERE id=?').get(id);if(!previous)fail('Bilden finns inte.',404);const x=focal(p,'focal_x',previous.focal_x),y=focal(p,'focal_y',previous.focal_y);db.prepare('UPDATE slideshow_images SET name=?,caption=?,focal_x=?,focal_y=? WHERE id=?').run(p.name.trim(),p.caption.trim(),x,y,id);return list()}

 function remove(id){const target=file(id);db.exec('BEGIN IMMEDIATE');let removed=false,backup;try{if(!db.prepare('SELECT id FROM slideshow_images WHERE id=?').get(id))fail('Bilden finns inte.',404);if(fs.existsSync(target)){backup=fs.readFileSync(target);fs.unlinkSync(target);removed=true}db.prepare('DELETE FROM slideshow_images WHERE id=?').run(id);db.exec('COMMIT');return list()}catch(e){db.exec('ROLLBACK');if(removed)fs.writeFileSync(target,backup,{mode:0o600});throw e}}
 function image(id){const target=file(id),row=db.prepare('SELECT mime FROM slideshow_images WHERE id=?').get(id);if(!row||!fs.existsSync(target))fail('Bilden finns inte.',404);return {mime:row.mime,bytes:fs.readFileSync(target)}}
 // Clean incomplete uploads left by an interrupted process; never touch other directories.
 for(const name of fs.readdirSync(folder)){const match=name.match(/^([a-f0-9-]{36})\.image$/);if(match&&!db.prepare('SELECT 1 FROM slideshow_images WHERE id=?').get(match[1]))fs.unlinkSync(path.join(folder,name));}
 for(const row of list())if(!fs.existsSync(file(row.id)))db.prepare('DELETE FROM slideshow_images WHERE id=?').run(row.id);
 return {list,add,update,remove,image};
}
