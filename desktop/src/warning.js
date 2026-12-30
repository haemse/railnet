const map=L.map('warning-map',{zoomControl:false}),lines=L.layerGroup().addTo(map);
map.attributionControl.setPrefix(false);
const labels={good:'Gut',fair:'Eingeschränkt',poor:'Kritisch',offline:'Wiederholt nicht erreichbar',unknown:'Daten fehlen'};
const note=document.getElementById('warning-map-status'),frame=document.getElementById('warning-google');
let tiles=[],mapKey='',generation=0,googlePort,googleReady=false,latest,loadTimer;
function fallback(detail=''){frame.style.visibility='hidden';document.getElementById('warning-map').style.visibility='visible';note.textContent='Karte nicht verfügbar · Streckenskizze bleibt sichtbar'+(detail?' · '+detail:'');}
function sendPreview(){if(googlePort&&googleReady&&latest)googlePort.postMessage({type:'preview',sections:latest.sections});}
async function background(config={}){
 const provider=config.provider||'osm',mode=config.mode==='3d'?'hybrid':config.mode||'map',key=provider+':'+mode;
 if(key===mapKey){sendPreview();return;}
 document.getElementById('warning-map').style.visibility='visible';mapKey=key;const gen=++generation;clearTimeout(loadTimer);tiles.forEach(t=>map.removeLayer(t));tiles=[];googlePort?.close();googlePort=null;googleReady=false;frame.hidden=true;frame.removeAttribute('src');
 note.textContent='Kartengrundlage wird geladen …';
 loadTimer=setTimeout(()=>{if(gen===generation)fallback();},12000);
 if(provider==='google'){
  try{
   const c=await window.rail.googleConfig();if(gen!==generation)return;
   frame.hidden=false;frame.style.visibility='visible';
   frame.onload=()=>{if(gen!==generation)return;const pair=new MessageChannel();googlePort=pair.port1;googlePort.onmessage=async e=>{if(gen!==generation)return;const d=e.data;
    if(d.type==='created'&&d.sku==='dynamic')await window.rail.googleCreated('dynamic');
    if(d.type==='ready'){googleReady=true;sendPreview();}
    if(d.type==='preview-ready'){clearTimeout(loadTimer);frame.style.visibility='visible';document.getElementById('warning-map').style.visibility='hidden';note.textContent='Google Maps · Qualitätsverlauf über der Karte';}
    if(d.type==='error'){clearTimeout(loadTimer);fallback(d.message);}
   };frame.contentWindow.postMessage({type:'railnet-connect',key:c.key,mode},c.origin,[pair.port2]);};
   frame.src=c.origin+'/map.html';
  }catch(e){if(gen===generation){clearTimeout(loadTimer);fallback(e.message);}}
  return;
 }
 const add=(url,options,label)=>{
  let loaded=0,failed=0;const tile=L.tileLayer(url,{maxZoom:19,...options});tiles.push(tile);
  tile.on('loading',()=>{loaded=failed=0;});
  tile.on('tileload',()=>{if(gen!==generation)return;loaded++;clearTimeout(loadTimer);note.textContent=label+' · Qualitätsverlauf über der Karte';});
  tile.on('tileerror',()=>{if(gen!==generation)return;failed++;note.textContent=loaded?'Karte teilweise verfügbar · Streckenverlauf bleibt sichtbar':'Karte nicht verfügbar · Streckenskizze bleibt sichtbar';});
  tile.on('load',()=>{if(gen===generation&&failed)note.textContent=loaded?'Karte teilweise verfügbar · Streckenverlauf bleibt sichtbar':'Karte nicht verfügbar · Streckenskizze bleibt sichtbar';});tile.addTo(map);
 };
 if(provider==='basemap'){
  const codes={map:['geolandbasemap','png'],gray:['bmapgrau','png'],terrain:['bmapgelaende','jpeg'],satellite:['bmaporthofoto30cm','jpeg'],hybrid:['bmaporthofoto30cm','jpeg']};const [code,ext]=codes[mode]||codes.map;
  const options={bounds:[[46.3,9.4],[49.1,17.2]],maxNativeZoom:mode==='terrain'?17:19,attribution:'Grundkarte: <a href="https://basemap.at/">basemap.at</a>'};
  add(`https://maps.wien.gv.at/basemap/${code}/${mode==='terrain'?'grau':'normal'}/google3857/{z}/{y}/{x}.${ext}`,options,'basemap.at');
  if(['terrain','hybrid'].includes(mode))add('https://maps.wien.gv.at/basemap/bmapoverlay/normal/google3857/{z}/{y}/{x}.png',options,'basemap.at');
 }else add('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'},'OpenStreetMap');
}
window.rail.onWarning(p=>{
 latest=p;document.documentElement.style.setProperty('--arrow-x',(p.arrowX||210)+'px');
 document.getElementById('warning-badge').textContent=p.simulation?'SIMULATION · KEINE ECHTE VORHERSAGE':'VERBINDUNG WIRD SCHWÄCHER';
 document.getElementById('warning-title').textContent=`Einschränkung in etwa ${Math.max(1,Math.round(p.warning.etaSec/60))} Minuten`;
 document.getElementById('warning-info').textContent=p.simulation?`Aufzeichnung vom ${p.simulationRouteLabel||'Archiv'} · ${Math.round(p.warning.distanceM)} m Strecke · Empfang und Ankunftszeit simuliert.`:`Ca. ${Math.round(p.warning.distanceM)} m voraus · ${p.warning.confidence}. `+(p.warning.lowConfidence?'Noch wenige Messungen. ':'')+'Stand '+new Date(p.presentedAtMs||Date.now()).toLocaleTimeString('de-AT',{hour:'2-digit',minute:'2-digit'})+'.';
 lines.clearLayers();const coords=[];for(const s of p.sections){const label=document.createElement('span');label.textContent=`${labels[s.kind]||'Unbekannt'} · ${s.confidence}`;L.polyline(s.points,{color:s.color,weight:7}).bindTooltip(label).addTo(lines);coords.push(...s.points);}
 requestAnimationFrame(()=>{map.invalidateSize();if(coords.length)map.fitBounds(coords,{padding:[25,25],maxZoom:15});background(p.mapConfig);});
});
for(const id of ['warning-close','warning-dismiss'])document.getElementById(id).onclick=()=>window.rail.warningClose();
document.getElementById('warning-main').onclick=()=>window.rail.warningMain();
document.addEventListener('keydown',e=>{if(e.key==='Escape')window.rail.warningClose();});
document.addEventListener('click',e=>{const a=e.target.closest('a');if(a){e.preventDefault();window.rail.external(a.href);}});
