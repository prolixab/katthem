import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const code=readFileSync(new URL('./public/schedule-view.js',import.meta.url),'utf8');
const source=code.slice(code.indexOf('function volunteerCompletionReminder(){'),code.indexOf('function homePage(){'));
function render(state){return runInNewContext(source+';volunteerCompletionReminder()', {state,isAdmin:u=>['admin','superadmin'].includes(u.role)})}
const complete=()=>({user:{role:'volunteer',engagement:{needs_intro:true,intro_ready:true,routine_current:true}},my_profile:{birth_date:'1990-01-01'},routine:{version:2}});
test('Kompletteringsnotis: bara egna återstående uppgifter och frivilligt födelsedatum',()=>{
 const s=complete();assert.equal(render(s),'');s.my_profile.birth_date='';let html=render(s);assert.ok(html.includes('Födelsedatum saknas (valfritt)'));assert.match(html,/data-view="account"/);assert.doesNotMatch(html,/checklistan|data-dismiss/);
 s.user.engagement={needs_intro:true,intro_ready:false,checklist_complete:false,practical_completed:false,routine_current:false};html=render(s);for(const target of ['introduction-checklist','introduction-contacts','current-routines'])assert.ok(html.includes('data-intro-target="'+target+'"'));
 s.my_profile.birth_date='1990-01-01';s.user.engagement={needs_intro:true,intro_ready:false,checklist_complete:true,practical_completed:true,independent_approved:false,routine_current:true};html=render(s);assert.match(html,/väntar på admins godkännande/);assert.doesNotMatch(html,/Fortsätt med checklistan|Födelsedatum saknas/);
 s.user.engagement.intro_review_required=true;assert.match(render(s),/ny avstämning/);s.user.engagement={needs_intro:true,intro_ready:true,routine_current:true};assert.equal(render(s),'');
});
test('Kompletteringsnotis: roller, saknad profil och byte av hem',()=>{
 const s=complete();s.my_profile.birth_date='';for(const role of ['admin','superadmin']){s.user.role=role;assert.equal(render(s),'')}
 s.user.role='coordinator';assert.match(render(s),/Komplettera min profil/);s.my_profile=null;assert.equal(render(s),'');s.user.engagement={needs_intro:true,intro_ready:false,checklist_complete:false,practical_completed:false};assert.match(render(s),/Fortsätt med checklistan/);s.user.engagement={needs_intro:false,routine_current:true};assert.equal(render(s),'');assert.equal(render(null),'');
});
test('Kompletteringsnotis visas på startsidan och veckoschemat',()=>{for(const name of ['homePage','schedulePage']){const part=code.slice(code.indexOf('function '+name+'(){'));assert.ok(part.slice(part.indexOf('return ')).startsWith('return '+String.fromCharCode(96)+'${volunteerCompletionReminder()}'))}});
