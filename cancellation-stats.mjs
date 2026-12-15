export function createCancellationStats(db,{now=()=>Date.now()}={}){
 db.exec(`CREATE TABLE IF NOT EXISTS cancellation_records(id INTEGER PRIMARY KEY,home TEXT NOT NULL DEFAULT '',source TEXT NOT NULL DEFAULT '',user_id INTEGER NOT NULL,cancelled_at INTEGER NOT NULL,category TEXT NOT NULL);CREATE INDEX IF NOT EXISTS cancellation_person ON cancellation_records(home,source,user_id,cancelled_at);CREATE TABLE IF NOT EXISTS cancellation_tracking(id INTEGER PRIMARY KEY CHECK(id=1),started_at INTEGER NOT NULL)`);
 db.prepare('INSERT OR IGNORE INTO cancellation_tracking VALUES(1,?)').run(now());
 const cutoff=()=>{const d=new Date(now()),day=d.getDate();d.setDate(1);d.setMonth(d.getMonth()-12);d.setDate(Math.min(day,new Date(d.getFullYear(),d.getMonth()+1,0).getDate()));return d.getTime()};
 function record({userId,slot,actorId,actorSource='',source='',home='',assisted=false}){const start=new Date(slot.date+'T'+slot.start).getTime(),time=now();if(slot.cancelled||!Number.isFinite(start)||start<=time)return;const own=Number(actorId)===Number(userId)&&actorSource===source,category=assisted&&start-time<86400000?'late':own?'self':'other';db.prepare('INSERT INTO cancellation_records(home,source,user_id,cancelled_at,category) VALUES(?,?,?,?,?)').run(home,source,userId,time,category);}
 function summary(){const from=cutoff();return {started_at:db.prepare('SELECT started_at FROM cancellation_tracking').get().started_at,from,rows:db.prepare("SELECT user_id,SUM(category='self') self,SUM(category='late') late,SUM(category='other') other FROM cancellation_records WHERE cancelled_at>=? GROUP BY user_id").all(from)}}
 function purge(){db.prepare('DELETE FROM cancellation_records WHERE cancelled_at<?').run(cutoff())}
 return {record,summary,purge};
}
