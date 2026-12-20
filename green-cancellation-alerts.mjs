// A staffing warning, not a record of who cancelled.
export function createGreenCancellationAlerts(db,{read,now=()=>Date.now()}={}){
 db.exec('CREATE TABLE IF NOT EXISTS green_cancellation_alerts(event_key TEXT PRIMARY KEY,date TEXT NOT NULL,start TEXT NOT NULL,raised_at INTEGER NOT NULL)');
 const clear=key=>db.prepare('DELETE FROM green_cancellation_alerts WHERE event_key=?').run(String(key));
 const pending=()=>db.prepare('SELECT event_key FROM green_cancellation_alerts').all().map(r=>r.event_key);
 function eligible(slot){const time=slot&&new Date(slot.date+'T'+slot.start+':00').getTime();return slot&&!slot.cancelled&&!slot.archived_at&&time>now()&&time-now()<=5*86400000}
 function lost(key,wasGreen,hasGreen){const slot=read(String(key));if(!wasGreen||!eligible(slot)||hasGreen(slot))return;db.prepare('INSERT INTO green_cancellation_alerts VALUES(?,?,?,?) ON CONFLICT(event_key) DO UPDATE SET date=excluded.date,start=excluded.start,raised_at=excluded.raised_at').run(String(key),slot.date,slot.start,now())}
 function list(hasGreen){const results=[];for(const row of db.prepare('SELECT * FROM green_cancellation_alerts ORDER BY date,start,event_key').all()){const slot=read(row.event_key);if(!eligible(slot)||slot.date!==row.date||slot.start!==row.start||hasGreen(slot)){clear(row.event_key);continue}results.push({id:slot.id,date:slot.date,start:slot.start,end:slot.end,title:slot.title,...(slot.targets?{targets:typeof slot.targets==='string'?JSON.parse(slot.targets):slot.targets}:{}),raised_at:row.raised_at})}return results}
 return {lost,list,clear,pending};
}
