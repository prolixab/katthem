import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const cache=new Map();
// Only public JavaScript/CSS are reusable; HTML and all API responses retain no-store.
export function serveStaticAsset(req,res,file,{production=false,headers={}}={}){
 const reusable=/\.(?:js|css)$/.test(file);let asset=production&&reusable?cache.get(file):null;
 if(!asset){const bytes=readFileSync(file);asset={bytes,etag:'"'+createHash('sha256').update(bytes).digest('hex')+'"'};if(production&&reusable)cache.set(file,asset)}
 for(const [name,value] of Object.entries(headers))res.setHeader(name,value);
 res.setHeader('Content-Type',file.endsWith('.html')?'text/html; charset=utf-8':file.endsWith('.css')?'text/css; charset=utf-8':'text/javascript; charset=utf-8');
 res.setHeader('Cache-Control',reusable?'public, no-cache':'no-store');
 if(reusable){res.setHeader('ETag',asset.etag);if(['GET','HEAD'].includes(req.method)&&req.headers['if-none-match']?.split(',').some(value=>['*',asset.etag].includes(value.trim().replace(/^W\//,'')))){res.writeHead(304);return res.end()}}
 res.writeHead(200);return res.end(req.method==='HEAD'?undefined:asset.bytes);
}
