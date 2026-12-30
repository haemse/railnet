const Q=require('./quality');
const A=require('./archive-data');
const kinds=['offline','poor','fair','good'];
const key=f=>Math.floor(f.lat*620)+':'+Math.floor(f.lon*410);
const valid=f=>A.validFix({fix:f})&&!f.isMock&&!(f.accuracyM>100);
const text=v=>typeof v==='string'&&v.trim()&&v!=='unknown'?v.trim().slice(0,80):'';
const mean=(total,count)=>count?total/count:null;
function color(value){
 const low=Math.floor(value),high=Math.ceil(value),f=value-low;
 const hex=i=>Q.colors[kinds[i]].slice(1).match(/../g).map(s=>parseInt(s,16));
 const a=hex(low),b=hex(high);
 return '#'+a.map((v,i)=>Math.round(v+(b[i]-v)*f).toString(16).padStart(2,'0')).join('');
}
// Keep the shape of one observed traversal inside this square. Never join separate rides.
function geometry(fixes,i,fix,source){
 const anchor=fixes[i];
 if(!anchor||key(anchor.row.fix)!==key(fix))return [[fix.lat,fix.lon]];
 let first=i,last=i;
 const ok=(a,b)=>a&&b&&[a,b].every(p=>key(p.row.fix)===key(fix)&&p.row.internet?.source===source)
  &&b.time>a.time&&b.time-a.time<=15000&&Q.distance(a.row.fix,b.row.fix)<=Math.max(150,(b.time-a.time)*.12);
 while(first>0&&i-first<60&&ok(fixes[first-1],fixes[first]))first--;
 while(last+1<fixes.length&&last-i<60&&ok(fixes[last],fixes[last+1]))last++;
 const points=fixes.slice(first,last+1).map(p=>p.row.fix);
 if(Q.distance(points[0],points.at(-1))<5)return [[fix.lat,fix.lon]];
 return points.map(p=>[p.lat,p.lon]);
}
class Aggregate{
 constructor(options={}){
  this.filter=options;this.cells=new Map();this.seen=new Set();this.rides=new Set();
  this.options={carrier:new Set(),model:new Set(),provider:new Set()};
  this.count=0;this.total=0;this.failed=0;
 }
 add(rows,file){
  const fixes=A.entries(rows.filter(r=>A.validFix(r)&&valid(r.fix)&&(r.ageAtReceiptMs||0)<5000));
  const tests=new Map();
  for(const row of rows){
   const q=row.internet?.quality,c=q?.context;
   if(!Number.isFinite(q?.atMs)||!['phone-hotspot','oebb-wifi','other'].includes(c?.source))continue;
   const id=JSON.stringify([q.atMs,c.source,c.routeId,q.last?.startedAtMs]);
   if(!tests.has(id)||row.type==='measurement')tests.set(id,row);
  }
  for(const [id,row] of tests){
   if(this.seen.has(id))continue;
   const q=row.internet.quality,c=q.context,kind=Q.classify(q,this.filter.profile,q.atMs),score=kinds.indexOf(kind);
   if(score<0)continue;
   const i=A.nearest(fixes,q.atMs),near=fixes[i],p=near?.row;
   const close=near&&Math.abs(near.time-q.atMs)<=5000;
   if(row.fix&&(row.fix.isMock||row.fix.accuracyM>100))continue;
   const fix=q.probeFix??(close?p.fix:null);
   if(!valid(fix))continue;
   const hotspot=c.source==='phone-hotspot';
   const same=close&&p.internet?.source===c.source&&Q.distance(fix,p.fix)<250&&
    (!text(c.provider)||c.provider===p.internet.provider||c.provider===p.network?.networkCode);
   // Older logs kept the SIM name on a nearby location entry only.
   const n=same&&c.hotspotVerified===undefined?p.network:null;
   const fields=hotspot?{carrier:text(c.simCarrier)||text(n?.simCarrier)||'Unbekannt',
    model:text(c.phoneModel)||'Unbekannt',
    provider:text(c.networkCode)||text(n?.networkCode)||(/^\d{5,6}$/.test(c.provider)?c.provider:'Unbekannt')}:{};
   for(const [k,v] of Object.entries(fields))this.options[k].add(v);
   const f=this.filter;
   if(f.source&&f.source!=='all'&&f.source!==c.source||Object.keys(this.options).some(k=>f[k]&&f[k]!==fields[k]))continue;
   this.seen.add(id);
   const trip=row.journey?.id||p?.journey?.id||p?.sessionId||file;
   this.rides.add(trip);this.count++;this.total+=score;
   const bin=key(fix);
   if(!this.cells.has(bin))this.cells.set(bin,{rides:new Set(),sources:new Set(),carriers:new Set(),models:new Set(),
    count:0,total:0,fail:0,at:0,ms:0,ok:0,points:[],span:-1});
   const cell=this.cells.get(bin);
   cell.rides.add(trip);cell.sources.add(c.source);
   if(hotspot){cell.carriers.add(fields.carrier);cell.models.add(fields.model);}
   cell.count++;cell.total+=score;cell.at=Math.max(cell.at,q.atMs);
   if(q.last?.ok===false){cell.fail++;this.failed++;}
   if(q.last?.ok===true&&Number.isFinite(q.last.ms)){cell.ms+=q.last.ms;cell.ok++;}
   const points=geometry(fixes,same?i:-1,fix,c.source);
   const pos=xy=>({lat:xy[0],lon:xy[1]});
   const span=Q.distance(pos(points[0]),pos(points.at(-1)));
   if(span>cell.span){cell.points=points;cell.span=span;}
  }
 }
 result(){
  const lines=Array.from(this.cells.values(),c=>({points:c.points,score:100*c.total/(3*c.count),
   color:color(c.total/c.count),rides:c.rides.size,count:c.count,at:c.at,fail:c.fail,latency:mean(c.ms,c.ok),
   sources:[...c.sources],carriers:[...c.carriers],models:[...c.models]}));
  return {lines,rides:this.rides.size,count:this.count,score:mean(100*this.total,3*this.count),fail:this.failed,
   options:Object.fromEntries(Object.entries(this.options).map(([k,set])=>[k,[...set].sort()]))};
 }
}
module.exports={Aggregate};
