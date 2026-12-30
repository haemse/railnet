const fs=require('node:fs'),http=require('node:http'),path=require('node:path'),crypto=require('node:crypto');
const ORIGIN='http://127.0.0.1:48485';
const CAPS={dynamic:10000,immersive:5000};
function month(now=new Date()){const p=new Intl.DateTimeFormat('en-US',{timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit'}).formatToParts(now);return p.find(x=>x.type==='year').value+'-'+p.find(x=>x.type==='month').value;}
class Usage {
 constructor(file){this.file=file;try{this.data=JSON.parse(fs.readFileSync(file,'utf8'));if(!this.data||typeof this.data!=='object'||Array.isArray(this.data))this.data={};}catch{this.data={};}}
 add(key,sku,now=new Date()){if(!Object.hasOwn(CAPS,sku))throw Error('Unbekannter Kartentyp');const id=crypto.createHash('sha256').update(key).digest('hex').slice(0,24),m=month(now);this.data[id]??={};this.data[id][m]??={dynamic:0,immersive:0};this.data[id][m][sku]=(Number(this.data[id][m][sku])||0)+1;fs.writeFileSync(this.file+'.tmp',JSON.stringify(this.data),{mode:0o600});fs.renameSync(this.file+'.tmp',this.file);return this.summary(key,now);}
 summary(key,now=new Date()){const id=crypto.createHash('sha256').update(key||'').digest('hex').slice(0,24),m=month(now);return {month:m,counts:this.data[id]?.[m]||{dynamic:0,immersive:0},caps:CAPS,scope:'local-estimate',pricingDate:'2026-09-28'};}
}
function serveGoogle(port=48485){return new Promise((resolve,reject)=>{const files={'/map.html':['google-map.html','text/html'],'/map.js':['google-map.js','text/javascript']};const server=http.createServer((req,res)=>{
 if(req.headers.host!=='127.0.0.1:'+server.address().port||req.method!=='GET'||!Object.hasOwn(files,req.url)){res.writeHead(404);res.end();return;}
 const nonce=crypto.randomBytes(18).toString('base64');const [file,type]=files[req.url];res.setHeader('Content-Type',type+'; charset=utf-8');res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','strict-origin-when-cross-origin');
 res.setHeader('Content-Security-Policy',`default-src 'self'; script-src 'nonce-${nonce}' 'strict-dynamic' 'unsafe-eval' https://*.googleapis.com https://*.gstatic.com blob:; style-src 'nonce-${nonce}' https://fonts.googleapis.com; img-src 'self' data: blob: https://*.googleapis.com https://*.gstatic.com https://*.google.com https://*.googleusercontent.com; connect-src 'self' data: blob: https://*.googleapis.com https://*.gstatic.com https://*.google.com https://*.googleusercontent.com; frame-src https://*.google.com; font-src https://fonts.gstatic.com; worker-src blob:; object-src 'none'; base-uri 'none'`);
 res.end(fs.readFileSync(path.join(__dirname,file),'utf8').replaceAll('__NONCE__',nonce));
 });server.once('error',reject);server.listen(port,'127.0.0.1',()=>resolve(server));});}
module.exports={Usage,month,CAPS,ORIGIN,serveGoogle};
