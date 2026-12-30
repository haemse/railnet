/* Shared by the renderer, measurement engine and aggregation service. */
(function(root,factory){if(typeof module==='object')module.exports=factory();else root.RailQuality=factory();})(this,()=>{
 const colors={good:'#16826c',fair:'#c58b16',poor:'#d45538',offline:'#752b52',unknown:'#839193'};
 const labels={good:'Gut',fair:'Eingeschränkt',poor:'Kritisch',offline:'Nicht erreichbar',unknown:'Nicht gemessen'};
 function distance(a,b){const rad=Math.PI/180,dy=(b.lat-a.lat)*rad,dx=(b.lon-a.lon)*rad;const h=Math.sin(dy/2)**2+Math.cos(a.lat*rad)*Math.cos(b.lat*rad)*Math.sin(dx/2)**2;return 12742000*Math.asin(Math.min(1,Math.sqrt(h)));}
 function bearing(a,b){const r=Math.PI/180,y=Math.sin((b.lon-a.lon)*r)*Math.cos(b.lat*r),x=Math.cos(a.lat*r)*Math.sin(b.lat*r)-Math.sin(a.lat*r)*Math.cos(b.lat*r)*Math.cos((b.lon-a.lon)*r);return (Math.atan2(y,x)/r+360)%360;}
 const angle=(a,b)=>Math.abs(((a-b+540)%360)-180);
 function classify(q,profile='interactive',at=Date.now()){
  if(!q||!Number.isFinite(q.atMs)||q.context?.source==='unknown'||at-q.atMs>20000||at<q.atMs-2000)return 'unknown';
  if(q.consecutiveFailures>=2)return 'offline';
  const latency=q.last?.ok?q.last.ms:q.p95Ms;const variation=q.localJitterMs??q.jitterMs;
  if(q.last?.ok===false||(!q.last&&q.failureRate>=.25)||latency>800||variation>200)return 'poor';
  if(q.samples<2||q.medianMs==null)return 'unknown';
  if(profile==='streaming'){
   if(!q.download||at-q.download.atMs>180000)return 'unknown';
   // A tiny burst is only a lower bound; never certify sustained 4K performance.
   if(q.download.mbps<3)return 'poor';if(q.download.mbps<15||q.download.bytes<1048576)return 'fair';
  }
  return (!q.last&&q.failureRate>0)||latency>250||variation>80?'fair':'good';
 }
 function contextKey(c){return [c?.source||'unknown',c?.provider||'unknown',c?.routeId||'unknown',c?.simCode||'',c?.simCarrier||'',c?.phoneModel||''].join('|');}
 function segments(points,profile='interactive',inspect=false){
  points=points.filter(p=>p?.fix&&p.selected!==false);
  const out=[];let current;
  for(let i=1;i<points.length;i++){
   const a=points[i-1],b=points[i],dt=b.receivedAtMs-a.receivedAtMs;
   if(dt<=0||dt>15000||a.fix.isMock||b.fix.isMock||a.fix.accuracyM>100||b.fix.accuracyM>100||distance(a.fix,b.fix)>Math.max(150,dt*.12)){current=null;continue;}
   const q=b.internet?.quality,same=contextKey(a.internet?.quality?.context)===contextKey(q?.context);
   const nearby=!q?.probeFix||distance(b.fix,q.probeFix)<=250;const kind=same&&nearby?classify(q,profile,b.receivedAtMs):'unknown';
   if(!current||current.kind!==kind){current={kind,color:colors[kind],points:[[a.fix.lat,a.fix.lon],[b.fix.lat,b.fix.lon]]};out.push(current);}else current.points.push([b.fix.lat,b.fix.lon]);
   if(inspect)(current.indices??=[]).push(i);
  }return out;
 }
 function summarize(samples,context,download){
  const valid=samples.filter(s=>s.contextKey===contextKey(context)),ok=valid.filter(s=>s.ok).map(s=>s.ms).sort((a,b)=>a-b);
  const recent=valid.slice(-3).filter(s=>s.ok).map(s=>s.ms);const localJitterMs=recent.length>1?Math.max(...recent)-Math.min(...recent):null;
  const p=n=>ok.length?ok[Math.min(ok.length-1,Math.floor(ok.length*n))]:null;
  let consecutiveFailures=0;for(let i=valid.length-1;i>=0&&!valid[i].ok;i--)consecutiveFailures++;
  return {v:1,atMs:valid.at(-1)?.atMs||0,context,samples:valid.length,localJitterMs,medianMs:p(.5),p95Ms:p(.95),jitterMs:ok.length>1?p(.95)-p(.1):null,failureRate:valid.length?1-ok.length/valid.length:null,consecutiveFailures,download:download?.contextKey===contextKey(context)?download:null,method:'HTTPS request, not ICMP',last:valid.at(-1)||null};
 }
 return {colors,labels,distance,bearing,angle,classify,contextKey,segments,summarize};
});
