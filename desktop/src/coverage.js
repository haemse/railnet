const Q=require('./quality');
const {validFix}=require('./archive-data');
const kinds=['good','fair','poor','offline'];
const median=values=>values.sort((a,b)=>a-b)[Math.floor(values.length/2)];
// Approx. 180 x 180 m at Austrian latitudes. Preserve actual track geometry.
// Each ride gets one vote per square, regardless of stops or sampling rate.
class Coverage {
 constructor({source,profile,provider,excludeJourney}={}){
  this.source=source;this.profile=profile;this.provider=provider;this.excludeJourney=excludeJourney;
  this.cells=new Map();this.seen=new Set();this.rides=new Set();
 }
 add(rows,file){
  const pts=rows.filter(p=>validFix(p)&&(!this.excludeJourney||p.journey?.id!==this.excludeJourney));
  let prev;
  for(const segment of Q.segments(pts,this.profile,true)){
   const score=kinds.indexOf(segment.kind);
   if(score<0){prev=null;continue;}
   for(const i of segment.indices){
    const a=pts[i-1],b=pts[i],q=b.internet.quality,c=q.context;
    if(!c||!['phone-hotspot','oebb-wifi','other'].includes(c.source)||!Number.isFinite(q.atMs)||
      (this.source!=='all'&&this.source!==c.source)||(this.provider&&c.provider!==this.provider)){prev=null;continue;}
    const trip=b.journey?.id||b.sessionId||file;
    if(this.excludeJourney&&trip===this.excludeJourney)continue;
    const x=(a.fix.lat+b.fix.lat)/2,y=(a.fix.lon+b.fix.lon)/2;
    const id=Math.floor(x*620)+':'+Math.floor(y*410);
    if(!this.cells.has(id))this.cells.set(id,{trips:new Map(),sources:new Set(),providers:new Set(),points:[],length:0,at:0,count:0,ms:[],fail:0});
    const cell=this.cells.get(id);
    const probe=Q.contextKey(c)+'|'+q.atMs;
    if(!this.seen.has(probe)){
     this.seen.add(probe);this.rides.add(trip);
     if(!cell.trips.has(trip))cell.trips.set(trip,[]);
     cell.trips.get(trip).push(score);
     cell.count++;cell.at=Math.max(cell.at,q.atMs);cell.sources.add(c.source);
     if(c.provider&&c.provider!=='unknown')cell.providers.add(String(c.provider).slice(0,40));
     if(q.last?.ok===false)cell.fail++;
     else if(Number.isFinite(q.last?.ms))cell.ms.push(q.last.ms);
    }
    const distance=Q.distance(a.fix,b.fix);
    if(!prev||prev.id!==id||prev.end!==a||prev.trip!==trip)prev={id,trip,points:[[a.fix.lat,a.fix.lon]],length:0};
    prev.end=b;prev.length+=distance;
    if(distance>1)prev.points.push([b.fix.lat,b.fix.lon]);
    if(prev.length>cell.length&&prev.points.length>=2){cell.points=prev.points;cell.length=prev.length;}
   }
  }
 }
 result(){
  const lines=[];
  for(const cell of this.cells.values()){
   if(!cell.count||cell.length<3||cell.points.length<2)continue;
   const kind=kinds[median([...cell.trips.values()].map(median))],p=cell.points;
   const inset=(a,b)=>a.map((v,i)=>v+.13*(b[i]-v));
   const points=[inset(p[0],p[1]),...p.slice(1,-1),inset(p.at(-1),p.at(-2))];
   lines.push({points,kind,color:Q.colors[kind],rides:cell.trips.size,count:cell.count,at:cell.at,
    median:cell.ms.length?median(cell.ms):null,fail:cell.fail,sources:[...cell.sources],providers:[...cell.providers].slice(0,5)});
  }
  return {lines,rides:this.rides.size};
 }
}
function createCoverage(options){
 return options.aggregate?new (require('./aggregate').Aggregate)(options):new Coverage(options);
}
module.exports={Coverage,createCoverage};
const {isMainThread,workerData,parentPort}=require('node:worker_threads');
if(!isMainThread&&workerData?.task==='coverage'){
 const {Recordings}=require('./recordings');
 const files=new Recordings(workerData.dir),coverage=createCoverage(workerData);
 let skipped=0;
 for(const id of require('node:fs').readdirSync(files.dir)){
  if(!/^\d+-[a-f0-9-]+\.jsonl$/.test(id)||workerData.skip.includes(id))continue;
  try{coverage.add(files.read(id),id);}catch{skipped++;}
 }
 parentPort.postMessage({...coverage.result(),skipped});
}
