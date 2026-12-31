const fs=require('node:fs');const Q=require('./quality');
function cell(f){return `${Math.floor(f.lat*111320/150)}:${Math.floor(f.lon*111320*Math.cos(f.lat*Math.PI/180)/150)}`;}
function key(f,c){return [c.source,c.provider||'unknown',cell(f)].join('|');}
function contribution(p){const q=p.internet?.quality,c=q?.context;if(!q||!c||c.source==='unknown'||p.fix.isMock||p.fix.accuracyM>75||p.ageAtReceiptMs>5000||Math.abs(p.receivedAtMs-q.atMs)>15000)return null;
 if(q.probeFix&&Q.distance(p.fix,q.probeFix)>250)return null;const kind=Q.classify(q,'interactive',p.receivedAtMs);if(kind==='unknown')return null;
 // No device names, device IDs, radio cells, raw track or exact time are shared.
 return {v:1,id:require('node:crypto').randomUUID(),cell:cell(p.fix),lat:Math.round(p.fix.lat*1000)/1000,lon:Math.round(p.fix.lon*1000)/1000,day:new Date(p.receivedAtMs).toISOString().slice(0,10),source:c.source,provider:c.provider||'unknown',kind,medianMs:q.medianMs,p95Ms:q.p95Ms,failureRate:q.failureRate,speedKmh:Math.round((p.fix.speedMps||0)*3.6/20)*20};
}
class Planner{
 constructor(file){this.file=file;this.route=[];this.cells={};this.remote={};this.routeName='';this.lastWarning=null;this.lastIndex=null;try{const saved=JSON.parse(fs.readFileSync(file));this.route=saved.route||[];this.routeName=saved.routeName||'';this.cells=Object.fromEntries(Object.entries(saved.cells||{}).filter(([,v])=>!v.community));this.remote=saved.remote||{};}catch{}}
 save(){fs.writeFileSync(this.file,JSON.stringify({v:1,route:this.route,routeName:this.routeName,cells:this.cells,remote:this.remote}),{mode:0o600});}
 select(points,name){this.route=points.filter(p=>p.fix&&!p.fix.isMock&&p.fix.accuracyM<=100).filter((p,i,a)=>!i||Q.distance(a[i-1].fix,p.fix)>5).map(p=>({lat:p.fix.lat,lon:p.fix.lon})).slice(0,30000);if(this.route.length<2)throw Error('Zu wenige echte Positionen für eine Strecke');this.routeName=name;this.lastIndex=null;this.save();}
 clear(){this.route=[];this.routeName='';this.lastIndex=null;this.save();}
 learn(points){for(const p of points){const c=contribution(p);if(!c)continue;const k=[c.source,c.provider,c.cell].join('|'),old=this.cells[k]||{counts:{},passes:[],updatedMs:0};const pass=`${Math.floor(p.receivedAtMs/300000)}`;
  if(old.passes.includes(pass))continue;old.counts[c.kind]=(old.counts[c.kind]||0)+1;old.passes.push(pass);old.passes=old.passes.slice(-30);old.updatedMs=p.receivedAtMs;old.contributors=1;this.cells[k]=old;}
  const entries=Object.entries(this.cells).filter(([,v])=>v.updatedMs>Date.now()-90*86400000).sort((a,b)=>b[1].updatedMs-a[1].updatedMs).slice(0,30000);this.cells=Object.fromEntries(entries);this.save();}
 mergeCommunity(region,rows){
  this.remote[region]={at:Date.now(),rows};
  const ids=Object.keys(this.remote).sort((a,b)=>this.remote[b].at-this.remote[a].at);
  for(const id of ids.slice(20))delete this.remote[id];
  this.save();
 }
 clearCommunity(){this.remote={};this.save();}
 communityRows(region){
  const cached=this.remote[region];
  return cached&&Date.now()-cached.at<7*86400000?cached.rows:[];
 }
 communityCell(fix,context){
  const location=cell(fix);
  const region=location.split(':').map(n=>Math.floor(Number(n)/256)).join(':');
  const hits=this.communityRows(region).filter(row=>row.cell===location&&row.source===context.source);
  const row=hits.find(row=>row.provider===context.provider)||hits.find(row=>row.provider==='unknown');
  if(!row)return null;
  const {good,fair,poor,offline,contributors}=row;
  return {counts:{good,fair,poor,offline},contributors,community:true};
 }

 plan(p,context){const base={routeName:this.routeName,intensive:false,sections:[],warning:null,reason:'Strecke aus Aufzeichnung auswählen'};
  if(!this.route.length||!p)return base;if(p.fix.isMock||p.fix.accuracyM>100||Date.now()-p.receivedAtMs+p.ageAtReceiptMs>10000)return {...base,reason:'Kein verlässlicher aktueller Standort'};
  if(p.fix.bearingDeg==null||p.fix.speedMps<2)return {...base,reason:'Fahrtrichtung noch nicht sicher'};
  const candidates=[];for(let i=0;i<this.route.length-1;i++){const a=this.route[i],b=this.route[i+1];if(Q.distance(a,b)>500)continue;const d=Q.distance(a,p.fix),heading=Q.bearing(a,b);const forward=Q.angle(heading,p.fix.bearingDeg)<=60,reverse=Q.angle((heading+180)%360,p.fix.bearingDeg)<=60;if(d<120&&(forward||reverse))candidates.push({i,d,dir:forward?1:-1});}
  candidates.sort((a,b)=>a.d-b.d);const best=candidates[0];if(!best)return {...base,reason:'Außerhalb der ausgewählten Strecke'};
  if(candidates.some(c=>Math.abs(c.i-best.i)>100&&c.d<best.d+30))return {...base,reason:'Streckenverlauf hier mehrdeutig'};
  const horizon=Math.min(12000,Math.max(3000,p.fix.speedMps*180));let distance=best.d,sections=[],unknown=false,warning=null;
  for(let i=best.i;i>=0&&i+best.dir>=0&&i+best.dir<this.route.length;i+=best.dir){const a=this.route[i],b=this.route[i+best.dir],length=Q.distance(a,b);if(length>500)break;if(distance>horizon)break;
   const data=this.cells[key(a,context)]||this.communityCell(a,context);let kind='unknown';const count=data?Object.values(data.counts).reduce((a,b)=>a+b,0):0;
   if(data&&Date.now()-data.updatedMs<90*86400000&&count){kind=Object.entries(data.counts).sort((a,b)=>b[1]-a[1])[0][0];}
   const confidence=!data?'unbekannt':data.community?`${data.contributors} Beiträge von unterschiedlichen Kennungen`:`${count} lokale Zeitfenster`;
   const segment={points:[[a.lat,a.lon],[b.lat,b.lon]],kind,color:Q.colors[kind],distanceM:Math.round(distance),etaSec:Math.round(distance/Math.max(2,p.fix.speedMps)),confidence};sections.push(segment);
   if(kind==='unknown'||count<3)unknown=true;
   if(!warning&&['poor','offline'].includes(kind))warning={...segment,id:key(a,context),lowConfidence:data?.community?data.contributors<3:count<3};distance+=length;
  }
  return {...base,intensive:unknown||!!warning,sections,warning,reason:warning?'Bekannte Einschränkungen voraus':unknown?'Datenlücken voraus – genauer messen':'Strecke mit vorhandenen Messungen',cached:true};
 }
}
module.exports={Planner,cell,key,contribution};
