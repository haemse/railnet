const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const Archive=require('./archive-data');
class Recordings{
 constructor(dir){this.dir=dir;fs.mkdirSync(dir,{recursive:true,mode:0o700});this.active=null;this.bytes=0;}
 list(deleted=false){const dir=deleted?path.join(this.dir,'trash'):this.dir;if(!fs.existsSync(dir))return [];return fs.readdirSync(dir).filter(n=>/^\d+-[a-f0-9-]+\.jsonl$/.test(n)).map(id=>{try{const data=this.read(id,deleted);const p=data.filter(p=>Archive.validFix(p));return {id,startMs:p[0]?.receivedAtMs||Number(id.split('-')[0]),endMs:p.at(-1)?.receivedAtMs,count:p.length,source:[...new Set(p.map(p=>p.internet?.source||'unknown'))],active:!deleted&&id===this.active,deleted};}catch{return {id,count:0,error:true};}}).sort((a,b)=>b.startMs-a.startMs);}
 file(id,deleted=false){if(typeof id!=='string'||!/^\d+-[a-f0-9-]+\.jsonl$/.test(id))throw Error('Ungültige Aufzeichnung');return path.join(this.dir,...(deleted?['trash']:[]),id);}
 start(){if(this.active)return this.active;this.active=Date.now()+'-'+crypto.randomUUID()+'.jsonl';fs.writeFileSync(this.file(this.active),'',{mode:0o600});this.bytes=0;return this.active;}
 stop(){this.active=null;}
 append(p){if(this.active){const line=JSON.stringify(p)+'\n';fs.appendFileSync(this.file(this.active),line);this.bytes+=Buffer.byteLength(line);}}
 read(id,deleted=false){const f=this.file(id,deleted);if(fs.statSync(f).size>50*1048576)throw Error('Aufzeichnung zu groß');return fs.readFileSync(f,'utf8').split('\n').filter(Boolean).map(l=>JSON.parse(l));}
 import(file){if(fs.statSync(file).size>50*1048576)throw Error('Datei größer als 50 MiB');const data=fs.readFileSync(file,'utf8').split('\n').filter(Boolean).map(l=>JSON.parse(l));if(!data.length||data.length>100000)throw Error('Keine gültige Aufzeichnung');for(const p of data){if(['train','measurement','event'].includes(p.type)&&Number.isFinite(p.atMs))continue;if(!p.fix||!Number.isFinite(p.fix.lat)||Math.abs(p.fix.lat)>90||!Number.isFinite(p.fix.lon)||Math.abs(p.fix.lon)>180||!Number.isFinite(p.receivedAtMs)||(!Number.isFinite(p.fix.accuracyM)&&!(p.locationSource==='oebb'&&p.fix.accuracyM===null)))throw Error('Ungültiger Standortdatensatz');}const id=Math.round(data.find(p=>p.fix)?.receivedAtMs||data[0].atMs)+'-'+crypto.randomUUID()+'.jsonl';fs.writeFileSync(this.file(id),data.map(p=>JSON.stringify(p)).join('\n')+'\n',{mode:0o600});return id;}
 trim(id,start,end){const data=Archive.trim(this.read(id),start,end);const copy=Math.round(Archive.time(data[0]))+'-'+crypto.randomUUID()+'.jsonl';fs.writeFileSync(this.file(copy),Archive.serialize(data,'jsonl'),{mode:0o600});return copy;}
 remove(id){if(id===this.active)throw Error('Laufende Aufzeichnungen können nicht gelöscht werden');fs.mkdirSync(path.join(this.dir,'trash'),{recursive:true,mode:0o700});fs.renameSync(this.file(id),this.file(id,true));}
 restore(id){if(fs.existsSync(this.file(id)))throw Error('Aufzeichnung ist bereits vorhanden');fs.renameSync(this.file(id,true),this.file(id));}

}
module.exports={Recordings};
