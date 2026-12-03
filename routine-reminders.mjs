export function createRoutineReminders(db){
 db.exec("CREATE TABLE IF NOT EXISTS routine_reminders(id INTEGER PRIMARY KEY,title TEXT NOT NULL,body TEXT NOT NULL,start TEXT NOT NULL,end TEXT NOT NULL,types TEXT NOT NULL,revision INTEGER NOT NULL DEFAULT 0,updated_at INTEGER NOT NULL)");
 const fail=(message,status=400)=>{throw Object.assign(Error(message),{status})};
 const list=()=>db.prepare('SELECT * FROM routine_reminders ORDER BY start,end,id').all().map(row=>({...row,types:JSON.parse(row.types)}));
 const validDate=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&value>='2000-01-01'&&value<='2100-12-31'&&Number.isFinite(Date.parse(value+'T12:00:00Z'))&&new Date(value+'T12:00:00Z').toISOString().slice(0,10)===value;
 function save(id,p){
  if(!p||Object.keys(p).some(k=>!['title','body','start','end','types','revision'].includes(k)))fail('Kontrollera påminnelsens uppgifter.');
  if(typeof p.title!=='string'||!p.title.trim()||p.title.length>120||typeof p.body!=='string'||!p.body.trim()||p.body.length>4000)fail('Ange rubrik (högst 120 tecken) och instruktion (högst 4000 tecken).');
  if(!validDate(p.start)||!validDate(p.end)||p.start>p.end)fail('Ange ett giltigt start- och slutdatum.');
  if(!Array.isArray(p.types)||!p.types.length||p.types.length>3||new Set(p.types).size!==p.types.length||p.types.some(t=>!['morning','afternoon','evening'].includes(t)))fail('Välj minst en passtyp.');
  if(id===null){if(db.prepare('SELECT count(*) n FROM routine_reminders').get().n>=200)fail('Högst 200 påminnelser kan sparas. Ta bort gamla först.',409);return Number(db.prepare('INSERT INTO routine_reminders(title,body,start,end,types,updated_at) VALUES(?,?,?,?,?,?)').run(p.title.trim(),p.body.trim(),p.start,p.end,JSON.stringify(p.types),Date.now()).lastInsertRowid)}
  if(!Number.isInteger(p.revision))fail('Öppna påminnelsen igen innan du sparar.');
  const result=db.prepare('UPDATE routine_reminders SET title=?,body=?,start=?,end=?,types=?,revision=revision+1,updated_at=? WHERE id=? AND revision=?').run(p.title.trim(),p.body.trim(),p.start,p.end,JSON.stringify(p.types),Date.now(),id,p.revision);
  if(!result.changes)fail('Påminnelsen har ändrats eller tagits bort. Öppna den igen.',409);return id;
 }
 function remove(id,p){if(!Number.isInteger(p?.revision))fail('Öppna påminnelsen igen.');if(!db.prepare('DELETE FROM routine_reminders WHERE id=? AND revision=?').run(id,p.revision).changes)fail('Påminnelsen har ändrats eller tagits bort. Öppna den igen.',409)}
 return {list,save,remove};
}
