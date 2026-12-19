const form=document.querySelector('#registration-form'),status=document.querySelector('#registration-home'),error=document.querySelector('#registration-error'),home=new URLSearchParams(location.search).get('shelter'),key=location.hash.slice(1)||sessionStorage.getItem('registration:'+home)||'';if(key)sessionStorage.setItem('registration:'+home,key);history.replaceState(null,'',location.pathname+location.search);
async function request(method='GET',body){const response=await fetch('/api/registration?shelter='+encodeURIComponent(form.elements.shelter.value||home||''),{method,headers:{'x-registration-key':key,...(body?{'content-type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});const data=await response.json();if(!response.ok)throw Error(data.error||'Registreringen kunde inte slutföras.');return data}
function applyRegistrationBranding(branding){
 if(!branding)return;
 window.PortalTheme?.apply(branding);
 const palette={'--green':branding.primary,'--cream':branding.background,'--ink':branding.text,'--muted':branding.text,'--orange':branding.accent,'--surface':branding.surface,'--on-primary':branding.on_primary};
 for(const [property,color] of Object.entries(palette))if(/^#[0-9a-f]{6}$/i.test(color||''))document.documentElement.style.setProperty(property,color);
 if(branding.logo){
  const logo=document.querySelector('#registration-logo');
  logo.src=branding.logo;
  logo.hidden=false;
 }
}
request().then(data=>{applyRegistrationBranding(data.branding);const homes=data.shelters||[],select=form.elements.shelter;status.textContent=homes.length>1?'Välj vilket katthem din anmälan gäller.':data.shelter;select.replaceChildren();if(homes.length>1){select.add(new Option('Välj katthem…',''));homes.forEach(h=>select.add(new Option(h.name,h.id)));document.querySelector('#registration-shelter-label').hidden=false;select.disabled=false;select.required=true}else if(homes.length===1){select.add(new Option(homes[0].name,homes[0].id))}form.hidden=false;form.elements.birth_date.max=new Date().toLocaleDateString('sv-SE')}).catch(e=>{status.textContent=e.message});
form.onsubmit=async event=>{event.preventDefault();const button=form.querySelector('button');button.disabled=true;error.textContent='';try{const fields=Object.fromEntries(new FormData(form));delete fields.shelter;await request('POST',fields);form.hidden=true;document.querySelector('#registration-result').hidden=false}catch(e){error.textContent=e.message;button.disabled=false}};
