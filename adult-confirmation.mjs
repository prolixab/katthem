import {ageOnDay} from './age-policy.mjs';
// Metadata is writable only through the dedicated admin endpoint, never profile payloads.
export function setAdultConfirmation(db,id,fields,actorName,{now=()=>Date.now()}={}){
 const fail=(message,status=400)=>{throw Object.assign(Error(message),{status})};
 if(typeof fields?.confirmed!=='boolean'||!Number.isInteger(fields.revision))fail('Bekräfta att personen är myndig och öppna profilen igen.');
 const profile=db.prepare('SELECT * FROM member_profiles WHERE id=?').get(id);if(!profile)fail('Profilen finns inte.',404);
 if(profile.revision!==fields.revision)fail('Profilen har ändrats. Öppna den igen.',409);
 const time=now(),today=new Date(time).toLocaleDateString('sv-SE',{timeZone:'Europe/Stockholm'});
 if(fields.confirmed&&ageOnDay(profile.birth_date,today)==='minor')fail('Registrerat födelsedatum visar att personen är under 18 år. Rätta datumet om det är fel.',409);
 if(Boolean(profile.adult_confirmed_at)===fields.confirmed)return;
 db.prepare('UPDATE member_profiles SET adult_confirmed_at=?,adult_confirmed_by=?,revision=revision+1,updated_at=? WHERE id=? AND revision=?').run(fields.confirmed?time:0,fields.confirmed?actorName:'',time,id,fields.revision);
}
