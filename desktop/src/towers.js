const fs=require('node:fs');
const rat=x=>({UMTS:'WCDMA','5G':'NR'}[String(x).toUpperCase()]||String(x).toUpperCase());
function cellKey(c){if(!c||![c.mcc,c.mnc,c.area,c.cellId].every(v=>v!==null&&v!==undefined&&String(v).trim()!==''&&Number.isSafeInteger(Number(v))&&Number(v)>=0))return null;return [rat(c.rat),Number(c.mcc),Number(c.mnc),Number(c.area),Number(c.cellId)].join(':');}
function parseCSV(text){const lines=text.trim().split(/\r?\n/),header=lines.shift().replace(/^\uFEFF/,'').split(',');for(const name of ['radio','mcc','net','area','cell','lat','lon'])if(!header.includes(name))throw Error('OpenCellID-CSV mit Spalten radio,mcc,net,area,cell,lon,lat benötigt');const rows=[];for(const line of lines){const values=line.split(','),v=Object.fromEntries(header.map((k,i)=>[k,values[i]])),c={rat:v.radio,mcc:v.mcc,mnc:v.net,area:v.area,cellId:v.cell},key=cellKey(c),lat=Number(v.lat),lon=Number(v.lon);if(key&&v.lat&&v.lon&&Number.isFinite(lat)&&Math.abs(lat)<=90&&Number.isFinite(lon)&&Math.abs(lon)<=180)rows.push({id:key,lat,lon,key,label:`${rat(v.radio)} · ${v.mcc}/${v.net} · Zelle ${v.cell}`,source:'OpenCellID · CC BY-SA 4.0',estimated:true,updated:Number(v.updated)||null});if(rows.length>200000)throw Error('Maximal 200.000 Funkzellen je Import');}if(!rows.length)throw Error('Keine gültigen Funkzellen gefunden');return rows;}
function servingKeys(p,now=Date.now()){const r=p?.network?.radio;if(!r||r.snapshotAgeMs==null||now-p.receivedAtMs+ r.snapshotAgeMs>30000||now-p.receivedAtMs>12000)return new Set();return new Set((r.servingCells||[]).filter(c=>c.registered===true&&Number.isFinite(c.ageMs)&&c.ageMs+now-p.receivedAtMs<30000).map(cellKey).filter(Boolean));}
class Towers{
 constructor(file,{bootstrap=true,autoStart=true}={}){this.file=file;this.rows=[];this.enabled=false;this.mode='all';this.autoUpdate=true;this.meta={};this.history=[];this.currentKeys=[];this.handover=0;try{const s=JSON.parse(fs.readFileSync(file));this.rows=s.rows||[];this.enabled=s.enabled===true;this.mode=s.mode==='recent'?'recent':'all';this.autoUpdate=s.autoUpdate!==false;this.meta=s.meta||{};}catch{}if(bootstrap)try{const bundled=JSON.parse(fs.readFileSync(require('node:path').join(__dirname,'../assets/cells-at.json')));if(!this.meta.customImport&&bundled.rows.length&&(!this.meta.snapshot||bundled.snapshot>this.meta.snapshot)){this.rows=[...this.rows.filter(r=>r.source.startsWith('OpenStreetMap')),...bundled.rows];const {rows,...meta}=bundled;this.meta=meta;this.save();}}catch{}this.de={rows:[]};this.observed=new Map();
 if(bootstrap&&!this.meta.customImport){
  for(const path of [require('node:path').join(__dirname,'../assets/cells-de.json'),this.file+'.de']){
   try{const data=JSON.parse(fs.readFileSync(path));if(data.rows.length&&(!this.de.snapshot||data.snapshot>this.de.snapshot))this.de=data;}catch{}
  }
 }
 if(autoStart){this.timer=setInterval(()=>this.maybeUpdate(),60*60*1000);this.timer.unref();setTimeout(()=>this.maybeUpdate(),30000).unref();}}
 save(){const temp=this.file+'.tmp';fs.writeFileSync(temp,JSON.stringify({rows:this.rows,enabled:this.enabled,mode:this.mode,autoUpdate:this.autoUpdate,meta:this.meta}),{mode:0o600});fs.renameSync(temp,this.file);}
 observe(p){if(!p)return;const device=p?.device?.id;if(device!==this.device){this.history=[];this.currentKeys=[];this.device=device;this.observed.clear();}const keys=[...servingKeys(p)].sort();if(p.fix)for(const key of keys)this.observed.set(key,{lat:p.fix.lat,lon:p.fix.lon});
 if(!keys.length||keys.join('|')===this.currentKeys.join('|'))return;if(this.currentKeys.length)this.history.unshift(this.currentKeys);this.history=this.history.slice(0,2);this.currentKeys=keys;
 for(const k of this.observed.keys())if(![...keys,...this.history.flat()].includes(k))this.observed.delete(k);
 this.handover=Date.now();}
 async maybeUpdate(){if(this.autoUpdate&&!this.busy&&Date.now()-(this.meta.checkedAt||0)>86400000)try{await this.update();}catch{}}
 async update(){if(this.busy)throw Error('Aktualisierung läuft bereits');if(Date.now()-(this.lastUpdateAttempt||0)<60000)throw Error('Bitte eine Minute bis zur nächsten Abfrage warten');this.busy=true;this.lastUpdateAttempt=Date.now();try{const data=await require('./cell-data').downloadAustria(this.meta.snapshot);if(!data.unchanged){const {rows,...meta}=data;this.rows=[...this.rows.filter(r=>r.source.startsWith('OpenStreetMap')),...rows];this.meta=meta;}else this.meta.checkedAt=data.checkedAt;const german=await require('./cell-data').downloadGermany(this.de.snapshot);
 if(!german.unchanged){
  const next={snapshot:german.snapshot,rows:german.rows.map(r=>[r.key,r.lat,r.lon])};
  fs.writeFileSync(this.file+'.de.tmp',JSON.stringify(next),{mode:0o600});
  fs.renameSync(this.file+'.de.tmp',this.file+'.de');this.de=next;
 }
 delete this.meta.error;this.save();return this.state();}catch(e){this.meta.error=e.message;this.meta.checkedAt=Date.now();this.save();throw e;}finally{this.busy=false;}}
 index(){
  if(this.indexed===this.rows&&this.indexedDE===this.de)return;
  this.cells=new Map();this.grid=new Map();
  const add=(r,key,lat,lon)=>{
   if(key&&this.cells.has(key))return;
   if(key)this.cells.set(key,r);
   const id=Math.floor(lat*20)*10000+Math.floor(lon*20);
   if(!this.grid.has(id))this.grid.set(id,[]);
   this.grid.get(id).push(r);
  };
  for(const r of this.rows)add(r,r.key,r.lat,r.lon);
  for(const r of this.de.rows)add(r,...r);
  this.indexed=this.rows;this.indexedDE=this.de;
 }
 expand(r){
  if(!Array.isArray(r))return r;
  const [key,lat,lon]=r;
  return {key,id:key,lat,lon,label:key,source:'OpenCellID · CC BY-SA 4.0',estimated:true};
 }
 lookup(keys){this.index();return [...keys].map(k=>this.cells.get(k)).filter(Boolean).map(r=>this.expand(r));}
 state(p,center=p?.fix){
  this.observe(p);
  const keys=servingKeys(p),prior=new Set(this.history[0]),older=new Set(this.history[1]);
  const selected=new Set([...keys,...prior,...older]),matched=this.lookup(selected);
  const rows=matched.map(r=>({...r,serving:keys.has(r.key),previous:keys.has(r.key)?0:prior.has(r.key)?1:2}));
  const missing=[...selected].filter(k=>!this.cells.has(k));
  const observations=missing.filter(k=>this.observed.has(k)).map(k=>({...this.observed.get(k),id:k,observation:true,
   label:'Empfangsort · Mast unbekannt · '+k,source:'Handy-GPS',previous:keys.has(k)?0:prior.has(k)?1:2}));
  if(this.enabled&&center&&this.mode==='all'){
   const x=Math.floor(center.lat*20),y=Math.floor(center.lon*20),near=[];
   for(let i=x-3;i<=x+3;i++)for(let j=y-5;j<=y+5;j++){
    for(const entry of this.grid.get(i*10000+j)||[]){
     const r=this.expand(entry);
     if(!selected.has(r.key))near.push({r,d:(r.lat-center.lat)**2+.45*(r.lon-center.lon)**2});
    }
   }
   near.sort((a,b)=>a.d-b.d);
   rows.push(...near.slice(0,300-rows.length).map(x=>x.r));
  }
  return {enabled:this.enabled,mode:this.mode,autoUpdate:this.autoUpdate,busy:this.busy,meta:{...this.meta,germany:this.de.snapshot},
   total:this.rows.length+this.de.rows.length,rows:this.enabled?rows:[],observations:this.enabled?observations:[],
   matched:matched.filter(r=>keys.has(r.key)).length,unmatched:missing.filter(k=>keys.has(k)).length,keys:[...keys],
   handover:this.handover,note:this.note||'',source:'© OpenStreetMap-Mitwirkende · ODbL / OpenCellID · CC BY-SA 4.0'};
 }
 import(text){const rows=parseCSV(text);this.de={rows:[]};this.rows=[...this.rows.filter(r=>r.source.startsWith('OpenStreetMap')), ...rows];this.enabled=true;this.autoUpdate=false;this.meta={customImport:true,downloadedAt:Date.now()};this.save();return rows.length;}
 async load(f){if(this.busy)throw Error('Standorte werden bereits geladen');if(this.lastRequest&&Date.now()-this.lastRequest<60000)throw Error('Bitte eine Minute bis zur nächsten Abfrage warten');if(!f||!Number.isFinite(f.lat)||!Number.isFinite(f.lon)||Math.abs(f.lat)>89||Math.abs(f.lon)>179)throw Error('Aktuellen Handy-Standort abwarten');this.busy=true;this.lastRequest=Date.now();try{const lat=Math.round(f.lat*10)/10,lon=Math.round(f.lon*10)/10,box=[lat-.15,lon-.2,lat+.15,lon+.2].map(n=>n.toFixed(2)).join(',');const query=`[out:json][timeout:20];nwr["communication:mobile_phone"="yes"](${box});out center 1500;`;const response=await fetch('https://overpass-api.de/api/interpreter',{method:'POST',headers:{'User-Agent':'RailNet/0.4.2 (local community prototype)','Accept':'application/json'},body:new URLSearchParams({data:query}),signal:AbortSignal.timeout(25000),redirect:'error'});if(!response.ok)throw Error('Standortdienst nicht erreichbar ('+response.status+')');const reader=response.body.getReader();let size=0,chunks=[];while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>2*1024*1024){await reader.cancel();throw Error('Standortantwort zu groß');}chunks.push(Buffer.from(value));}const data=JSON.parse(Buffer.concat(chunks).toString());const rows=(data.elements||[]).map(e=>({id:`osm:${e.type}:${e.id}`,lat:e.lat??e.center?.lat,lon:e.lon??e.center?.lon,label:String(e.tags?.name||e.tags?.operator||'Mobilfunkstandort').slice(0,120),source:'OpenStreetMap · ODbL',estimated:false})).filter(r=>Number.isFinite(r.lat)&&Number.isFinite(r.lon)&&Math.abs(r.lat)<=90&&Math.abs(r.lon)<=180);const ids=new Set(rows.map(r=>r.id));this.rows=[...this.rows.filter(r=>!ids.has(r.id)),...rows].slice(-200000);this.enabled=true;this.note=`${rows.length} OSM-Standorte im angefragten Gebiet · keine Zuordnung zur aktiven Funkzelle`;this.save();return rows.length;}finally{this.busy=false;}}
}
module.exports={Towers,cellKey,parseCSV,servingKeys};
