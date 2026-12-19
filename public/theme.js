/* Shared shelter palette for portal and public forms. */
(()=>{
function apply(b){if(!document.documentElement?.style)return;const d={primary:'#244e43',background:'#f7f7f0',text:'#263c35',accent:'#a24d31'},safe={};for(const k of Object.keys(d))safe[k]=/^#[0-9a-f]{6}$/i.test(b?.[k]||'')?b[k]:d[k];const luminance=color=>{const a=color.slice(1).match(/../g).map(x=>parseInt(x,16)/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4);return .2126*a[0]+.7152*a[1]+.0722*a[2]},st=document.documentElement.style;for(const [k,v]of Object.entries({'--green':safe.primary,'--cream':safe.background,'--ink':safe.text,'--orange':safe.accent,'--on-primary':luminance(safe.primary)>.179?'#000000':'#ffffff','--surface':luminance(safe.text)>.179?safe.background:'#ffffff','--muted':safe.text}))st.setProperty(k,v)}
window.PortalTheme={apply};
})();
