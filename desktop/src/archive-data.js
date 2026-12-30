(function(root,factory){if(typeof module==='object')module.exports=factory(require('./quality'));else root.RailArchive=factory(root.RailQuality);})(this,Q=>{
 const time=r=>Number.isFinite(r.receivedAtMs)?r.receivedAtMs:Number.isFinite(r.atMs)?r.atMs:null;
 const validFix=r=>r?.selected!==false&&r?.fix&&Number.isFinite(r.fix.lat)&&Math.abs(r.fix.lat)<=90&&Number.isFinite(r.fix.lon)&&Math.abs(r.fix.lon)<=180;
 function entries(rows){return rows.map((row,index)=>({row,index,time:time(row)})).filter(r=>r.time!==null).sort((a,b)=>a.time-b.time||a.index-b.index);}
 function nearest(sorted,at){if(!sorted.length)return -1;let lo=0,hi=sorted.length;while(lo<hi){const mid=(lo+hi)>>1;if(sorted[mid].time<at)lo=mid+1;else hi=mid;}if(!lo)return 0;if(lo===sorted.length)return lo-1;return at-sorted[lo-1].time<=sorted[lo].time-at?lo-1:lo;}
 function tracks(rows){const out=[];let track=[];for(const r of rows){if(!validFix(r)||r.fix.isMock||r.fix.accuracyM>100)continue;const prev=track.at(-1),dt=prev?time(r)-time(prev):0;if(prev&&(dt<=0||dt>30000||Q.distance(prev.fix,r.fix)>Math.max(150,dt*.12))){if(track.length>1)out.push(track);track=[];}track.push(r);}if(track.length>1)out.push(track);return out;}
 function trim(rows,start,end){if(!Number.isFinite(start)||!Number.isFinite(end)||start>end)throw Error('Ungültiger Zeitbereich');const result=rows.filter(r=>time(r)!==null&&time(r)>=start&&time(r)<=end);if(!result.length)throw Error('Im ausgewählten Bereich liegen keine Daten');return result;}
 const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
 function serialize(rows,format){
  if(format==='jsonl')return rows.map(r=>JSON.stringify(r)).join('\n')+'\n';
  if(format==='gpx'){const segments=tracks(entries(rows).map(e=>e.row));if(!segments.length)throw Error('Keine zusammenhängende Standortstrecke für GPX vorhanden');return '<?xml version="1.0" encoding="UTF-8"?><gpx version="1.1" creator="RailNet" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>RailNet-Aufzeichnung</name>'+segments.map(t=>'<trkseg>'+t.map(r=>`<trkpt lat="${r.fix.lat}" lon="${r.fix.lon}">${Number.isFinite(r.fix.altitudeM)?`<ele>${r.fix.altitudeM}</ele>`:''}<time>${esc(new Date(time(r)).toISOString())}</time></trkpt>`).join('')+'</trkseg>').join('')+'</trk></gpx>';}
  throw Error('Unbekanntes Exportformat');
 }
 function simulation(rows){let best=[],length=0;for(const t of tracks(entries(rows).map(e=>e.row))){let d=0;for(let i=1;i<t.length;i++)d+=Q.distance(t[i-1].fix,t[i].fix);if(d>length){length=d;best=t;}}if(best.length<5||length<100)return null;
  const chosen=[best[0]];let distance=0;for(let i=1;i<best.length&&distance<5000;i++){distance+=Q.distance(best[i-1].fix,best[i].fix);chosen.push(best[i]);}
  const kinds=['fair','poor','offline','good'],sections=[];let current,covered=0;
  for(let i=1;i<chosen.length;i++){const a=chosen[i-1].fix,b=chosen[i].fix,kind=kinds[Math.min(3,Math.floor(covered/Math.max(1,distance)*4))];if(!current||current.kind!==kind){current={kind,color:Q.colors[kind],confidence:'Empfang simuliert',points:[[a.lat,a.lon]]};sections.push(current);}current.points.push([b.lat,b.lon]);covered+=Q.distance(a,b);}
  return {sections,distanceM:Math.round(distance),atMs:time(chosen[0])};
 }
 return {time,entries,nearest,validFix,tracks,trim,serialize,simulation};
});
