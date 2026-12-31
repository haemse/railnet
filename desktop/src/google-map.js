'use strict';
let qualityLines3d=[],Polyline3D,threeSegmentsKey="";
let qualityLines=[],towerRows=[],towerMarkers=[];
let Marker3D,towerMarkers3d=[],tower3dKey='',lastHandover=0,pendingHandover=0;
let towerFailure=false;
function drawTowers(){
 try{
  updateTowerLayer();
  if(towerFailure){towerFailure=false;send('tower-warning',{message:''});}
 }catch{
  // Optional overlay failures must not abort mode changes or hide the base map.
  towerFailure=true;
  send('tower-warning',{message:'Funkzellen konnten nicht gezeichnet werden. RailNet versucht es erneut.'});
 }
}
function updateTowerLayer(){
 if(current==='3d'){
  if(!map3d||!Marker3D)return;
  const key=JSON.stringify(towerRows);
  if(key===tower3dKey)return;
  const next=[];
  try{
   for(const t of towerRows.slice(0,300)){
    const marker=new Marker3D({position:{lat:t.lat,lng:t.lon},altitudeMode:'CLAMP_TO_GROUND',
     anchorLeft:'-50%',anchorTop:'-50%',title:t.label});
    const dot=document.createElement('div');
    const color=t.serving?'#b650e6':t.previous?'#efaf53':'#14594f';
    const size=t.serving||t.observation?23:16;
    dot.style.cssText='box-sizing:border-box;width:'+size+'px;height:'+size+'px;border-radius:50%;border:2px solid white;box-shadow:0 1px 5px #0005;background:'+color;
    if(t.observation){dot.style.background='transparent';dot.style.border='2px dashed #7753aa';}
    marker.append(dot);next.push(marker);map3d.append(marker);
   }
  }catch(e){next.forEach(m=>m.remove());throw e;}
  towerMarkers3d.forEach(m=>m.remove());
  towerMarkers3d=next;tower3dKey=key;
  return;
 }
 towerMarkers.forEach(m=>m.setMap(null));towerMarkers=[];if(!map2d)return;const changed=lastHandover&&pendingHandover!==lastHandover;lastHandover=pendingHandover;towerMarkers=towerRows.map(t=>{const marker=new api.Marker({map:map2d,zIndex:t.serving?20:t.previous?10:1,position:{lat:t.lat,lng:t.lon},title:(t.serving?'Aktuell registrierte Funkzelle · ':t.previous?'Zuvor verbunden · ':'')+t.label+' · '+t.source+(t.estimated?' · geschätzt':''),icon:{path:api.SymbolPath.CIRCLE,scale:t.observation?16:t.serving?10:t.previous?8:6,fillColor:t.serving?'#b650e6':t.previous?'#efaf53':'#fff',fillOpacity:t.observation?0:.9,strokeColor:t.observation?'#7753aa':t.serving?'#8635b2':t.previous?'#c47829':'#14594f',strokeWeight:2}});if(changed&&t.serving&&!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches){marker.setAnimation(api.Animation.BOUNCE);setTimeout(()=>marker.setAnimation(null),1200);}return marker;});}
let channel,api,map2d,map3d,dot2d,accuracy2d,line2d,dot3d,current='map',last,following=true,creating=Promise.resolve(),initial2d=true,initial3d=true;
const send=(type,extra={})=>channel?.postMessage({type,...extra});
let viewportTimer;
function notifyViewport(modeName){
 if(current!==modeName||following)return;
 clearTimeout(viewportTimer);
 viewportTimer=setTimeout(()=>{
  if(current!==modeName||following)return;
  const center=modeName==='3d'?map3d?.center:map2d?.getCenter?.();
  const lat=typeof center?.lat==='function'?center.lat():center?.lat;
  const lon=typeof center?.lng==='function'?center.lng():center?.lng;
  if(Number.isFinite(lat)&&Number.isFinite(lon))send('community-viewport',{lat,lon});
 },300);
}
function error(text){document.getElementById('message').hidden=false;document.getElementById('message').textContent=text;send('error',{message:text});}
window.gm_authFailure=()=>error('Google lehnt den Schlüssel ab. API-Freigabe, Abrechnung und Website-Einschränkung prüfen.');
function library(key){return new Promise((resolve,reject)=>{window.railNetGoogleReady=()=>resolve(window.google.maps);const s=document.createElement('script');s.nonce=document.querySelector('script[nonce]')?.nonce||'';s.src='https://maps.googleapis.com/maps/api/js?'+new URLSearchParams({key,v:'weekly',loading:'async',callback:'railNetGoogleReady',language:'de',region:'AT'});s.onerror=()=>reject(Error('Google Maps konnte nicht geladen werden. Internetverbindung prüfen.'));document.head.append(s);});}
async function mode(value){
 if(!['map','terrain','satellite','hybrid','3d'].includes(value))return;current=value;
 if(value==='3d'){
  if(!map3d){const {Map3DElement,MarkerElement,Polyline3DElement}=await api.importLibrary('maps3d');Polyline3D=Polyline3DElement;Marker3D=MarkerElement;send('created',{sku:'immersive'});map3d=new Map3DElement({center:{lat:47.6,lng:14.1,altitude:0},range:150000,tilt:55,mode:'HYBRID',gestureHandling:'GREEDY',minAltitude:100,defaultUIHidden:true});dot3d=new MarkerElement({position:{lat:47.6,lng:14.1},altitudeMode:'CLAMP_TO_GROUND',anchorLeft:'-50%',anchorTop:'-50%',title:'Aktueller Standort'});const template=document.createElement('div');template.style.cssText='width:32px;height:32px;line-height:0;pointer-events:none';template.innerHTML='<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><circle cx="16" cy="16" r="15" fill="#4285f4" fill-opacity="0.18"/><circle cx="16" cy="16" r="8" fill="#4285f4" stroke="white" stroke-width="3"/></svg>';dot3d.append(template);dot3d.hidden=true;map3d.append(dot3d);document.getElementById('map3d').append(map3d);map3d.addEventListener?.('gmp-centerchange',()=>notifyViewport('3d'));}drawTowers();
 }else{
  if(!map2d){const {Map}=await api.importLibrary('maps');send('created',{sku:'dynamic'});map2d=new Map(document.getElementById('map2d'),{center:{lat:47.6,lng:14.1},zoom:7,mapTypeControl:false,streetViewControl:false,gestureHandling:'greedy',disableDefaultUI:true,zoomControl:false,cameraControl:false,rotateControl:false,fullscreenControl:false});map2d.addListener?.('idle',()=>notifyViewport(current==='3d'?'map':current));dot2d=new api.Circle({map:map2d,radius:7,fillColor:'#4285f4',fillOpacity:1,strokeColor:'#fff',strokeWeight:3});accuracy2d=new api.Circle({map:map2d,fillColor:'#4285f4',fillOpacity:.1,strokeColor:'#4285f4',strokeWeight:1});line2d=new api.Polyline({map:map2d,strokeColor:'#4285f4',strokeOpacity:.65,strokeWeight:3});}
  map2d.setMapTypeId(value==='map'?'roadmap':value);drawTowers();
 }
 document.getElementById('map2d').hidden=value==='3d';document.getElementById('map3d').hidden=value!=='3d';document.getElementById('message').hidden=true;if(last)position(last);send('ready');
}
let previous2d=[],previous3d=[],liveKey='';
function interactiveLine(s,index,old){
 const path=s.points.map(v=>({lat:v[0],lng:v[1]}));
 const line=new api.Polyline({map:map2d,path,strokeColor:s.color,strokeWeight:old?12:5,
  strokeOpacity:old?.18:.95,zIndex:old?1:3,
  ...(old?{icons:[{icon:{path:'M 0,-1 0,1',strokeColor:s.color,strokeOpacity:.5,scale:4,strokeWeight:12},offset:'0',repeat:'18px'}]}:{})});
 const hover=e=>{if(e.latLng)send('inspect',{index,old,lat:e.latLng.lat(),lon:e.latLng.lng()});};
 line.addListener?.('mousemove',hover);line.addListener?.('click',hover);
 line.addListener?.('mouseout',()=>send('inspect',{index:-1}));
 return line;
}
function coverage(d){
 previous2d.forEach(line=>line.setMap(null));previous2d=[];
 previous3d.forEach(line=>line.remove());previous3d=[];
 if(!d.lines?.length)return;
 if(current==='3d'&&map3d&&Polyline3D){
  previous3d=d.lines.map(s=>{
   const line=new Polyline3D({altitudeMode:'CLAMP_TO_GROUND',strokeWidth:13,strokeColor:s.color+'88',drawsOccludedSegments:true});
   line.path=s.points.map(([lat,lng])=>({lat,lng,altitude:0}));map3d.append(line);return line;
  });
  if(d.fit){const [lat,lng]=d.lines[0].points[0];map3d.center={lat,lng,altitude:0};map3d.range=30000;}
 }else if(map2d){
  previous2d=d.lines.map((s,i)=>interactiveLine(s,i,true));
  if(d.fit){
   const bounds=new api.LatLngBounds();
   for(const line of d.lines)for(const [lat,lng] of line.points)bounds.extend({lat,lng});
   map2d.fitBounds(bounds,50);
  }
 }
}
function position(p){last=p;following=!!p.following;const f=p.fix;if(!f)return;const center={lat:f.lat,lng:f.lon},stale=Date.now()-p.receivedAtMs+p.ageAtReceiptMs>5000;
 if(current==='3d'&&dot3d){dot3d.hidden=false;dot3d.position={...center,altitude:0};dot3d.title=stale?'Position veraltet':'Aktueller Standort';drawQuality3d(p.segments||[]);if(following){const altitude=Number.isFinite(f.altitudeM)?f.altitudeM:(map3d.center?.altitude||0);map3d.center={...center,altitude};if(initial3d){map3d.range=2000;initial3d=false;}else if(map3d.range<800)map3d.range=800;}}
 if(current!=='3d'&&dot2d){dot2d.setCenter(center);dot2d.setOptions({fillColor:stale?'#b98036':'#4285f4'});accuracy2d.setCenter(center);accuracy2d.setRadius(f.accuracyM);line2d.setPath([]);const key=JSON.stringify(p.segments||[]);
 if(key!==liveKey){
   liveKey=key;
   for(let i=0;i<p.segments.length;i++){
    const s=p.segments[i],line=qualityLines[i];
    if(!line)qualityLines.push(interactiveLine(s,i,false));
    else if(line.railKey!==JSON.stringify(s)){
     line.setPath(s.points.map(v=>({lat:v[0],lng:v[1]})));line.setOptions({strokeColor:s.color});
    }
    qualityLines[i].railKey=JSON.stringify(s);
   }
   while(qualityLines.length>p.segments.length)qualityLines.pop().setMap(null);
 }
 if(following){map2d.panTo(center);if(initial2d){map2d.setZoom(15);initial2d=false;}}dot2d.setRadius(7*156543.03392*Math.cos(f.lat*Math.PI/180)/2**map2d.getZoom());}
}
for(const ev of ['pointerdown','wheel','keydown'])document.addEventListener(ev,e=>{if(e.isTrusted){following=false;if(last)last.following=false;send('manual');}},{capture:true,passive:true});
window.addEventListener('message',async e=>{
 if(e.source!==parent||!['null','file://'].includes(e.origin)||e.data?.type!=='railnet-connect'||!e.ports[0]||channel)return;
 channel=e.ports[0];channel.onmessage=m=>{const d=m.data;if(d.type==='coverage')coverage(d);if(d.type==='archive-route')archiveRoute(d);if(d.type==='archive-cursor')archivePosition(d);if(d.type==='towers'){towerRows=d.rows||[];pendingHandover=d.handover||0;drawTowers();}if(d.type==='preview'){try{preview(d);}catch(x){error(x.message);}}if(d.type==='position')position(d);if(d.type==='mode')creating=creating.then(()=>mode(d.mode)).catch(x=>error(x.message));};
 creating=library(e.data.key).then(m=>{api=m;return mode(e.data.mode);}).catch(x=>error(x.message));
});

function drawQuality3d(segments){if(!map3d||!Polyline3D)return;const key=JSON.stringify(segments);if(key===threeSegmentsKey)return;threeSegmentsKey=key;for(let i=0;i<segments.length;i++){const s=segments[i];let line=qualityLines3d[i];if(!line){line=new Polyline3D({altitudeMode:'CLAMP_TO_GROUND',strokeWidth:6,drawsOccludedSegments:true});qualityLines3d[i]=line;map3d.append(line);}line.strokeColor=s.color;line.path=s.points.map(v=>({lat:v[0],lng:v[1],altitude:0}));}while(qualityLines3d.length>segments.length)qualityLines3d.pop().remove();}

// Warning preview has no synthetic current position: show only real route geometry.
let previewListener;
function preview(p){
 if(!map2d)return;
 dot2d.setMap(null);accuracy2d.setMap(null);line2d.setPath([]);
 qualityLines.forEach(l=>l.setMap(null));qualityLines=[];
 const bounds=new api.LatLngBounds();let count=0;
 for(const s of p.sections||[]){const path=s.points.map(v=>({lat:v[0],lng:v[1]}));for(const xy of path){bounds.extend(xy);count++;}qualityLines.push(new api.Polyline({map:map2d,path,strokeColor:s.color,strokeWeight:6,strokeOpacity:1}));}
 if(!count)return;
 if(previewListener)api.event.removeListener(previewListener);
 previewListener=api.event.addListenerOnce(map2d,'tilesloaded',()=>send('preview-ready'));
 map2d.fitBounds(bounds,28);
}

let archiveLines=[],archiveCursor;
function archiveRoute(p){
 if(!map2d)return;last=null;dot2d.setMap(null);accuracy2d.setMap(null);line2d.setPath([]);qualityLines.forEach(l=>l.setMap(null));qualityLines=[];archiveLines.forEach(l=>l.setMap(null));archiveLines=[];
 const bounds=new api.LatLngBounds();let count=0;
 for(const points of p.tracks||[]){const path=points.map(v=>({lat:v[0],lng:v[1]}));for(const xy of path){bounds.extend(xy);count++;}archiveLines.push(new api.Polyline({map:map2d,path,strokeColor:'#839193',strokeWeight:4,strokeOpacity:.65}));}
 if(p.aggregate)archiveCursor?.setVisible(false);
 for(const [index,s] of (p.segments||[]).entries()){
  const path=s.points.map(v=>({lat:v[0],lng:v[1]}));
  const line=path.length===1?new api.Marker({map:map2d,position:path[0],icon:{path:api.SymbolPath.CIRCLE,scale:4,
   fillColor:s.color,fillOpacity:1,strokeWeight:1,strokeColor:'#fff'}}):
   new api.Polyline({map:map2d,path,strokeColor:s.color,strokeWeight:p.aggregate?7:5,strokeOpacity:.95});
  if(p.aggregate){
   for(const xy of path){bounds.extend(xy);count++;}
   for(const event of ['mouseover','click'])line.addListener(event,()=>send('aggregate-hover',{index,generation:p.generation}));
  }
  archiveLines.push(line);
 }
 if(p.fit&&count)map2d.fitBounds(bounds,30);if(!count)archiveCursor?.setVisible(false);
}
function archivePosition(p){
 if(!p.fix){archiveCursor?.setVisible(false);return;}
 const position={lat:p.fix.lat,lng:p.fix.lon};
 if(!archiveCursor)archiveCursor=new api.Marker({map:map2d,position,title:'Ausgewählter aufgezeichneter Standort',icon:{path:api.SymbolPath.CIRCLE,scale:7,fillColor:'#4285f4',fillOpacity:1,strokeColor:'#fff',strokeWeight:3}});
 else {archiveCursor.setPosition(position);archiveCursor.setVisible(true);}
}
