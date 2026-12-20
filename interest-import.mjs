import {parseCsvRows} from './csv-import.mjs';
export function parseInterestsCsv(text,{year=new Date().getFullYear()}={}){
 const rows=parseCsvRows(text);
 if(rows.length<2||rows.length>501)throw Error('CSV-filen behöver rubriker och mellan 1 och 500 intresseanmälningar.');
 const aliases={namn:'name',name:'name','e-post':'email',email:'email','e-postadress':'email',telefon:'phone',telefonnummer:'phone',phone:'phone','födelseår':'birth_year',fodelsear:'birth_year',birth_year:'birth_year'};
 const headers=rows.shift().map(v=>aliases[v.trim().normalize('NFC').toLowerCase()]);
 if(!['name','email','phone'].every(k=>headers.filter(h=>h===k).length===1)||headers.filter(h=>h==='birth_year').length>1)throw Error('Använd rubrikerna namn, telefon och e-post. Födelseår är valfritt. Övriga kolumner ignoreras.');
 return rows.map((row,index)=>{
  const invalid=message=>{throw Error('Rad '+(index+2)+': '+message)};
  if(row.length!==headers.length)invalid('fel antal kolumner.');
  const p=Object.fromEntries(headers.flatMap((h,i)=>h?[[h,row[i].trim()]]:[]));p.email=p.email.toLowerCase();const birth=p.birth_year||'';
  if(!p.name||p.name.length>100)invalid('ange namn på högst 100 tecken.');
  if(p.phone&&(p.phone.length>40||p.phone.replace(/\D/g,'').length<5))invalid('ange telefonnummer med minst fem siffror och högst 40 tecken.');
  if(p.email.length>254||!/^[^\s<>@,;()]+@[^\s<>@,;()]+\.[^\s<>@,;()]+$/.test(p.email)||/\.(local|invalid)$/i.test(p.email))invalid('ange en giltig e-postadress.');
  if(birth&&(!/^\d{4}$/.test(birth)||Number(birth)<year-120||Number(birth)>year))invalid('ange ett giltigt fyrsiffrigt födelseår eller lämna det tomt.');
  return {...p,birth_year:birth?Number(birth):null,missing_fields:[...(!p.phone?['telefon']:[]),...(!birth?['födelseår']:[])],row:index+2};
 });
}
