const fs=require('node:fs');
const https=require('node:https');const os=require('node:os');const {execFile}=require('node:child_process');
const Q=require('./quality');
// Read only public measurement endpoints; never inspect user traffic or packet contents.
function request(url,maxBytes,timeoutMs=3500){return new Promise(resolve=>{
 const started=performance.now();let count=0,first=null,done=false,req,timer;
 const finish=(ok,error,status)=>{if(done)return;done=true;clearTimeout(timer);resolve({ok,error,status,ms:Math.round(performance.now()-started),ttfbMs:first,bytes:count});};
 req=https.get(url,{agent:false,headers:{'Cache-Control':'no-cache','User-Agent':'RailNet/0.4'},rejectUnauthorized:true},res=>{
  res.on('data',b=>{if(first===null)first=Math.round(performance.now()-started);count+=b.length;if(count>maxBytes){finish(false,'response-limit',res.statusCode);req.destroy();}});
  res.on('end',()=>finish(res.statusCode===200,null,res.statusCode));res.on('error',()=>finish(false,'response-error',res.statusCode));
 });req.on('error',e=>finish(false,e.code||'request-failed'));timer=setTimeout(()=>{finish(false,'timeout');req.destroy();},timeoutMs);
});}
function routeId(){return new Promise(resolve=>execFile('/sbin/route',['-n','get','default'],{timeout:1000},(e,out)=>{if(e)return resolve('unavailable');const iface=out.match(/interface:\s*(\S+)/)?.[1],gateway=out.match(/gateway:\s*(\S+)/)?.[1];const ip=(os.networkInterfaces()[iface]||[]).find(n=>n.family==='IPv4')?.address;resolve(require('node:crypto').createHash('sha256').update(`${iface||'?'}:${gateway||'?'}:${ip||'?'}`).digest('hex').slice(0,24));}));}
class Measurements{
 constructor(context,onUpdate,planner,position=()=>null,file=null){this.file=file;this.autoStart=true;this.position=position;this.context=context;this.onUpdate=onUpdate;this.planner=planner;this.enabled=false;this.manualOverride=false;this.samples=[];this.download=null;this.payloadBytes=0;this.reservedBytes=0;this.budgetBytes=50*1048576;this.startedMs=0;this.lastBurst=0;this.latest=null;this.busy=false;this.epoch=0;try{const saved=JSON.parse(fs.readFileSync(file));this.autoStart=saved.autoStart!==false;if(Number.isInteger(saved.budgetMiB)&&saved.budgetMiB>=1&&saved.budgetMiB<=100)this.budgetBytes=saved.budgetMiB*1048576;if(Number.isFinite(saved.startedMs)&&saved.startedMs<=Date.now()&&Date.now()-saved.startedMs<3600000){this.startedMs=saved.startedMs;this.reservedBytes=Math.max(0,Number(saved.reservedBytes)||0);this.payloadBytes=Math.max(0,Number(saved.payloadBytes)||0);}}catch{}}
 save(){if(this.file){fs.writeFileSync(this.file+'.tmp',JSON.stringify({autoStart:this.autoStart,budgetMiB:this.budgetBytes/1048576,startedMs:this.startedMs,reservedBytes:this.reservedBytes,payloadBytes:this.payloadBytes}),{mode:0o600});fs.renameSync(this.file+'.tmp',this.file);}}
 configure(c){if(typeof c.autoStart!=='boolean'||!Number.isInteger(c.budgetMiB)||c.budgetMiB<1||c.budgetMiB>100)throw Error('Messbudget: 1 bis 100 MiB pro Stunde');this.manualOverride=false;this.autoStart=c.autoStart;this.budgetBytes=c.budgetMiB*1048576;this.save();this.onUpdate();return this.state();}
 locationReceived(){if(this.autoStart&&!this.enabled)this.setEnabled(true);}
 manualEnabled(v){this.manualOverride=!!v;this.autoStart=!!v;this.save();this.setEnabled(v);return this.state();}
 setEnabled(v){this.enabled=!!v;this.epoch++;clearTimeout(this.timer);if(v){if(!this.startedMs)this.startedMs=Date.now();this.save();this.tick();}this.onUpdate();}
 state(){return {autoStart:this.autoStart,budgetMiB:this.budgetBytes/1048576,reservedBytes:this.reservedBytes,exhausted:this.reservedBytes+8192>this.budgetBytes,resetsAtMs:this.startedMs?this.startedMs+3600000:null,enabled:this.enabled,quality:this.latest,payloadBytes:this.payloadBytes,budgetBytes:this.budgetBytes,remainingBytes:Math.max(0,this.budgetBytes-this.reservedBytes),startedMs:this.startedMs,plan:this.planner?.()||null};}
 invalidate(){this.epoch++;this.samples=[];this.download=null;this.latest=null;}
 async tick(){if(!this.enabled)return;if(this.busy){this.timer=setTimeout(()=>this.tick(),1000);return;}this.busy=true;const epoch=this.epoch;
  try{
   const now=Date.now();if(now-this.startedMs>=3600000){this.startedMs=now;this.payloadBytes=0;this.reservedBytes=0;}
   const context={...this.context(),routeId:await routeId()};
   if(context.source==='unknown'||context.routeId==='unavailable'||context.expectedRouteId&&context.expectedRouteId!==context.routeId)return;
   const key=Q.contextKey(context);if(this.lastKey!==key){this.samples=[];this.latest=null;this.download=null;this.lastKey=key;}
   if(this.reservedBytes+8192>this.budgetBytes)return;
   this.reservedBytes+=8192;this.save();
   const alternate=(this.probeNo=(this.probeNo||0)+1)%2;
   const startedAtMs=Date.now(),startFix=this.position();
   const result=await request(alternate?'https://www.gstatic.com/generate_204':'https://speed.cloudflare.com/__down?bytes=128',1024);
   // Google's no-content response is a valid independent reachability target.
   if(alternate&&result.status===204)result.ok=true;
   this.payloadBytes+=result.bytes;
   if(epoch!==this.epoch||!this.enabled||key!==Q.contextKey({...this.context(),routeId:await routeId()}))return;
   const probeFix=this.position();let transfer=null;
   this.samples.push({...result,startedAtMs,startFix,atMs:Date.now(),contextKey:key,endpoint:alternate?'google':'cloudflare'});this.samples=this.samples.filter(s=>s.atMs>Date.now()-60000).slice(-30);
   const plan=this.planner?.(),interval=plan?.intensive?60000:120000;
   if(result.ok&&Date.now()-this.lastBurst>=interval&&this.reservedBytes+270336<=this.budgetBytes){
    this.lastBurst=Date.now();const transferStart=this.position();this.reservedBytes+=270336;this.save();const burst=await request('https://speed.cloudflare.com/__down?bytes=262144',262144,4000);this.payloadBytes+=burst.bytes;
    if(epoch!==this.epoch||key!==Q.contextKey({...this.context(),routeId:await routeId()}))return;
    transfer={...burst,ok:burst.ok&&burst.bytes===262144,startedAtMs:this.lastBurst,atMs:Date.now(),startFix:transferStart,endFix:this.position(),endpoint:'cloudflare',requestedBytes:262144};
    if(transfer.ok)this.download={atMs:Date.now(),mbps:Number((burst.bytes*8/Math.max(1,burst.ms)/1000).toFixed(2)),bytes:burst.bytes,durationMs:burst.ms,contextKey:key,method:'256 KiB short transfer including setup'};
   }
   this.latest=Q.summarize(this.samples,context,this.download);this.latest.probeFix=probeFix;this.latest.transfer=transfer;this.latest.measurementSchema=2;this.onUpdate(this.latest);
  }finally{this.save();this.onUpdate();this.busy=false;if(this.enabled)this.timer=setTimeout(()=>this.tick(),this.planner?.()?.intensive?2000:5000);}
 }
 close(){this.enabled=false;clearTimeout(this.timer);}
}
module.exports={Measurements,request,routeId};
