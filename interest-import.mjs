import {parseCsvRows} from './csv-import.mjs';
export function parseInterestsCsv(text,{year=new Date().getFullYear()}={}){
 const rows=parseCsvRows(text);if(rows.length<2||rows.length>501)throw Error('CSV-filen behöver rubriker och mellan 1 och 500 intresseanmälningar.');
 const aliases={namn:'name',name:'name','e-post':'email',email:'email','e-postadress':'email',telefon:'phone',telefonnummer:'phone',phone:'phone','födelseår':'birth_year',fodelsear:'birth_year',birth_year:'birth_year'};
 const headers=rows.shift().map(v=>aliases[v.trim().normalize('NFC').toLowerCase()]);
 if(!['name','email','phone','birth_year'].every(k=>headers.filter(h=>h===k).length===1))throw Error('Använd rubrikerna namn, telefon, e-post och födelseår. Övriga kolumner ignoreras.');
 return rows.map((row,index)=>{if(row.length!==headers.length)throw Error('Rad '+(index+2)+': fel antal kolumner.');const p=Object.fromEntries(headers.flatMap((h,i)=>h?[[h,row[i].trim()]]:[]));p.email=p.email.toLowerCase();if(!p.name||p.name.length>100||p.phone.length>40||p.phone.replace(/\D/g,'').length<5||p.email.length>254||!/^[^\s<>@,;()]+@[^\s<>@,;()]+\.[^\s<>@,;()]+$/.test(p.email)||/\.(local|invalid)$/i.test(p.email)||!/^\d{4}$/.test(p.birth_year)||Number(p.birth_year)<year-120||Number(p.birth_year)>year)throw Error('Rad '+(index+2)+': kontrollera namn, telefon, e-post och födelseår.');return {...p,birth_year:Number(p.birth_year),row:index+2}});
}
