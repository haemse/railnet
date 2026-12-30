const $=id=>document.getElementById(id);
const map=L.map('map',{zoomControl:false}).setView([47.6,14.1],7);


let layers=[],mapChoice='',preferences=null,googleState=null,googlePort=null,googleGeneration=0,googleIs3d=false;
const modeNames={'3d':'3D · Vorschau',map:'Karte',gray:'Grau',terrain:'Gelände',satellite:'Luftbild',hybrid:'Hybrid'};
function setMap(p){
  const key=p.provider+':'+p.mapMode;if(key===mapChoice)return;mapChoice=key;
  layers.forEach(l=>map.removeLayer(l));layers=[];$('tiles-error').hidden=true;
  if(p.provider==='google'){startGoogle(p.mapMode);map.getContainer().style.visibility='hidden';}else{stopGoogle();map.getContainer().style.visibility='';map.invalidateSize();drawTrail();drawPast();}
  const add=(url,opts={})=>{const l=L.tileLayer(url,{maxZoom:19,...opts}).addTo(map);layers.push(l);l.on('tileerror',()=>{$('tiles-error').hidden=false;});l.on('tileload',()=>{$('tiles-error').hidden=true;});};
  if(p.provider==='osm'){add('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'});}
  else if(p.provider==='basemap'){
    const codes={map:['geolandbasemap','png'],gray:['bmapgrau','png'],terrain:['bmapgelaende','jpeg'],satellite:['bmaporthofoto30cm','jpeg'],hybrid:['bmaporthofoto30cm','jpeg']};
    const [code,ext]=codes[p.mapMode]||codes.map;
    add(`https://maps.wien.gv.at/basemap/${code}/${p.mapMode==='terrain'?'grau':'normal'}/google3857/{z}/{y}/{x}.${ext}`,{bounds:[[46.3,9.4],[49.1,17.2]],maxNativeZoom:p.mapMode==='terrain'?17:19,attribution:'Grundkarte: <a href="https://basemap.at/">basemap.at</a>'});
    if(['terrain','hybrid'].includes(p.mapMode))add('https://maps.wien.gv.at/basemap/bmapoverlay/normal/google3857/{z}/{y}/{x}.png',{bounds:[[46.3,9.4],[49.1,17.2]],maxNativeZoom:19});
  }
  const modes=p.provider==='google'?['map','terrain','satellite','hybrid','3d']:p.provider==='osm'?['map']:['map','gray','terrain','satellite','hybrid'];
  $('map-mode').replaceChildren(...modes.map(m=>{const b=document.createElement('button');b.textContent=(p.provider==='osm'?'OSM · ':'')+modeNames[m];b.classList.toggle('selected',m===p.mapMode);b.setAttribute('aria-pressed',String(m===p.mapMode));b.onclick=()=>window.rail.preferences({provider:p.provider,mapMode:m});return b;}));
  if(p.provider==='osm'){const b=document.createElement('button');b.textContent='Luftbild · AT';b.title='Kostenlose Luftbilder von basemap.at · Österreich';b.onclick=()=>window.rail.preferences({provider:'basemap',mapMode:'satellite'});$('map-mode').append(b);}
}
document.addEventListener('click',e=>{const a=e.target.closest('a');if(a){e.preventDefault();window.rail.external(a.href);}});
let following=true,latest=null,marker=null,circle=null,points=[],first=true;
const trail=L.layerGroup().addTo(map);let rawPoints=[],qualityProfile='interactive',extraState={};
const past=L.layerGroup().addTo(map);
const sources={'phone-hotspot':'Hotspot','oebb-wifi':'ÖBB-WLAN',other:'Andere Verbindung'};
let priorLines=[],coverageRequest=0,coverageQuery='',tipTimer;
let liveSegments=[];
function renderKey(){
 const rules={good:'≤ 250 ms · Streuung ≤ 80 ms',fair:'> 250 ms oder > 80 ms',poor:'> 800 ms, > 200 ms oder Fehler',offline:'Ab 2 Fehlern in Folge',unknown:'Keine belastbare Messung'};
 const dots=document.querySelector('.swatches');dots.replaceChildren();$('path-bands').replaceChildren();
 for(const [kind,text] of Object.entries(rules)){
  const dot=document.createElement('i');dot.style.background=RailQuality.colors[kind];dots.append(dot);
  const row=document.createElement('div'),b=document.createElement('b'),value=document.createElement('span');
  b.textContent=RailQuality.labels[kind];value.textContent=text;row.append(dot.cloneNode(),b,value);$('path-bands').append(row);
 }
 $('path-profile').textContent='HTTPS-Laufzeit und Streuung der letzten drei Anfragen. Die schlechteste zutreffende Stufe zählt.'+(qualityProfile==='streaming'?' Streaming braucht einen Downloadtest der letzten 3 Minuten. Unter 3 Mbit/s kritisch, unter 15 Mbit/s oder unter 1 MiB Testgröße höchstens eingeschränkt.':'');
}
function tip(text){
 clearTimeout(tipTimer);$('path-tip').textContent=text||'';$('path-tip').hidden=!text;
 if(text)tipTimer=setTimeout(()=>tip(''),4500);
}
function inspectLine(line,lat,lon){
 if(!line)return tip('');
 const title=RailQuality.labels[line.kind];
 if(line.rides){
  return tip('Frühere Fahrten · '+title+'\n'+line.rides+' Fahrt(en) · '+line.count+' Tests · '+line.fail+' Fehler'+
   (line.median!=null?' · Median '+Math.round(line.median)+' ms':'')+'\n'+line.sources.map(v=>sources[v]).join(', ')+
   (line.providers.length?' · '+line.providers.join(', '):'')+'\nZuletzt '+new Date(line.at).toLocaleString('de-AT'));
 }
 let best=Infinity,index=0;
 const scale=Math.cos(lat*Math.PI/180);
 for(let i=1;i<line.points.length;i++){
  const a=line.points[i-1],b=line.points[i],dx=(b[1]-a[1])*scale,dy=b[0]-a[0],x=(lon-a[1])*scale,y=lat-a[0];
  const t=Math.max(0,Math.min(1,(x*dx+y*dy)/(dx*dx+dy*dy||1))),dist=(x-t*dx)**2+(y-t*dy)**2;
  if(dist<best){best=dist;index=i-1;}
 }
 const p=rawPoints[line.indices[index]],q=p?.internet?.quality;
 if(!p)return tip('');
 const label='Diese Fahrt · '+title+' · '+new Date(p.receivedAtMs).toLocaleTimeString('de-AT');
 if(line.kind==='unknown'||!q)return tip(label+'\nKeine zuordenbare Messung für diesen Abschnitt');
 const fmt=n=>Number.isFinite(n)?Math.round(n)+' ms':'—';
 tip(label+'\n'+(sources[q.context?.source]||'Netz')+' · '+(q.context?.provider||'')+' · '+new Date(q.atMs).toLocaleTimeString('de-AT')+
  '\nHTTPS '+(q.last?.ok===false?'fehlgeschlagen':fmt(q.last?.ms))+' · Streuung '+fmt(q.localJitterMs??q.jitterMs)+
  '\nMedian '+fmt(q.medianMs)+' · p95 '+fmt(q.p95Ms)+' · '+Math.round(100*q.failureRate)+' % Fehler'+
  (q.download&&p.receivedAtMs-q.download.atMs<180000?'\nKurztransfer '+q.download.mbps+' Mbit/s':''));
}
function drawLine(s,layer,old){
 const line=L.polyline(s.points,{color:s.color,weight:old?12:5,opacity:old?.56:.95,dashArray:old?'10 8':null,lineCap:old?'butt':'round'}).addTo(layer);
 line.on('mousemove click',e=>inspectLine(s,e.latlng.lat,e.latlng.lng));line.on('mouseout',()=>tip(''));
 if(old)line.bringToBack();
}
function drawTrail(){
 trail.clearLayers();liveSegments=RailQuality.segments(rawPoints,qualityProfile,true);
 if(preferences?.provider!=='google')for(const s of liveSegments)drawLine(s,trail,false);
}
function sendPast(){googlePort?.postMessage({type:'coverage',lines:priorLines.map(({points,color})=>({points,color})),fit:!latest});}
function drawPast(){
 past.clearLayers();
 if(preferences?.provider==='google')sendPast();
 else{
  for(const s of priorLines)drawLine(s,past,true);
  if(!latest&&priorLines.length)map.fitBounds(priorLines.flatMap(s=>s.points),{padding:[35,35],maxZoom:14});
 }
}
let checkedAtFix=null;
function localCoverage(){
 const f=latest?.fix,out=$('coverage-local');
 if(!f||!priorLines.length){out.textContent='';checkedAtFix=null;return;}
 if(checkedAtFix&&RailQuality.distance(f,checkedAtFix)<100)return;
 checkedAtFix=f;
 let near=0,min=Infinity;
 for(const line of priorLines){
  const [lat,lon]=line.points[0],distance=RailQuality.distance(f,{lat,lon});
  if(distance<=5000)near++;
  min=Math.min(min,distance);
 }
 out.textContent=near?near+' Abschnitte im Umkreis von 5 km':'Im Umkreis von 5 km keine Vergleichsdaten. Nächster Abschnitt ca. '+Math.round(min/1000)+' km entfernt.';
}
async function loadPast(force=false){
 const show=$('coverage-toggle').checked,filter=$('coverage-filter').value;
 const phone=extraState.locationSources?.phone;
 const provider=filter==='network'&&Date.now()-phone?.receivedAtMs<15000?phone.network?.networkCode:null;
 const opts={provider,source:filter==='network'?'phone-hotspot':filter,profile:qualityProfile};
 const key=JSON.stringify([show,opts,extraState.journey?.phase==='idle',extraState.recordingsDirectory]);
 if(!force&&key===coverageQuery)return;
 coverageQuery=key;const id=++coverageRequest;
 $('coverage-controls').hidden=!show;priorLines=[];localCoverage();drawPast();tip('');
 if(!show)return;
 const count=$('coverage-count');
 if(filter==='network'&&!provider){count.textContent='Warte auf die Netzkennung des Handys.';return;}
 count.textContent='Lokale Fahrten werden verglichen …';
 try{
  const result=await window.rail.coverage(opts);
  if(id!==coverageRequest)return;
  priorLines=result.lines;localCoverage();
  count.textContent=(provider?'Netz '+provider+' · ':'')+(priorLines.length?'Gesamt · '+result.rides+' Fahrten · '+priorLines.length+' Abschnitte':'Keine vergleichbaren Abschnitte im Archiv')+(result.skipped?' · '+result.skipped+' nicht lesbar':'');
  drawPast();
 }catch{if(id===coverageRequest)count.textContent='Vergleich unterbrochen. Zum Wiederholen erneut einschalten.';}
}
const savedFilter=localStorage.getItem('past-filter');
if([...$('coverage-filter').options].some(o=>o.value===savedFilter))$('coverage-filter').value=savedFilter;
$('coverage-toggle').checked=localStorage.getItem('past-visible')==='yes';
$('coverage-toggle').onchange=()=>{localStorage.setItem('past-visible',$('coverage-toggle').checked?'yes':'no');loadPast();};
$('coverage-filter').onchange=()=>{localStorage.setItem('past-filter',$('coverage-filter').value);loadPast();};
$('history-dialog').addEventListener('close',()=>loadPast(true));renderKey();
const icon=stale=>L.divIcon({className:'',html:`<div class="location-dot${stale?' stale':''}"></div>`,iconSize:[20,20],iconAnchor:[10,10]});
function followUi(){$('follow-setting').checked=following;const b=$('follow');b.disabled=!latest;b.classList.toggle('active',following&&!!latest);b.title=!latest?'Zur Position · wartet auf Standortdaten':following?'Zur Position · Standort wird verfolgt':'Zur Position · Standort wieder folgen';}
map.on('dragstart',()=>{following=false;followUi();});
map.getContainer().addEventListener('wheel',()=>{following=false;followUi();},{passive:true});
$('follow-setting').onchange=()=>{following=$('follow-setting').checked;followUi();if(following&&latest){map.panTo([latest.fix.lat,latest.fix.lon]);sendGooglePosition();}};
$('follow').onclick=()=>{following=true;followUi();if(latest&&preferences?.provider==='google'){sendGooglePosition();return;}if(latest)map.setView([latest.fix.lat,latest.fix.lon],Math.max(14,map.getZoom()),{animate:true});};
function position(p,history=false){
  latest=p;localCoverage();followUi();const f=p.fix,xy=[f.lat,f.lon];$('empty').hidden=true;
  if(!marker){marker=L.marker(xy,{icon:icon(false),interactive:false}).addTo(map);circle=L.circle(xy,{radius:f.accuracyM||0,weight:1,color:'#178873',fillOpacity:.09,interactive:false}).addTo(map);}
  else {marker.setLatLng(xy);circle.setLatLng(xy);circle.setRadius(f.accuracyM||0);}
  if(!history){points.push(xy);if(points.length>7200)points.shift();rawPoints.push(p);if(rawPoints.length>7200)rawPoints.shift();drawTrail();}
  if(following) {if(first){map.setView(xy,15);first=false;}else map.panTo(xy,{animate:true,duration:.7});}
  $('speed').textContent=f.speedMps==null?'—':Math.round(f.speedMps*3.6);$('accuracy').textContent=f.accuracyM==null?'—':Math.round(f.accuracyM);
  $('clock').textContent=Math.round(p.clockUncertaintyMs)+' ms';$('coordinates').textContent=`${f.lat.toFixed(6)}° N · ${f.lon.toFixed(6)}° E`;
  $('location-source').textContent=(p.device?.name||'Android-Handy')+(p.locationSource==='oebb'?' · Bordnetz':p.transport==='bluetooth'?' · Bluetooth':' · lokales IP-Netz');
  const n=p.network||{};const carrier=n.simCarrier||n.visitedCarrier;
  const source=$('internet').value;
  $('provider').textContent=source==='oebb-wifi'?'Internetquelle: ÖBB-WLAN. Die Handy-SIM ist hierfür kein Anbieter-Nachweis.':source==='phone-hotspot'?`Handy-Datennetz: ${carrier||'unbekannt'}${n.visitedCarrier&&n.visitedCarrier!==carrier?' · Netz '+n.visitedCarrier:''}${n.isRoaming?' · Roaming':''}. ${n.attribution==='active-data-subscription'?'Aktive Daten-SIM.':'Zuordnung noch nicht bestätigt.'}`:`Handy-SIM: ${carrier||'unbekannt'} · unabhängig vom Internetzugang des Macs.`;
  $('trail-count').textContent=`${points.length} Positionen`;freshness();if(preferences?.provider==='google')sendGooglePosition();
}
function freshness(){
  if(!latest)return;
  const age=latest.ageAtReceiptMs+Math.max(0,Date.now()-latest.receivedAtMs);const stale=age>5000;const poor=latest.fix.accuracyM>100;
  $('age').textContent=age<10000?(age/1000).toFixed(1)+' s':Math.round(age/1000)+' s';
  $('dot').className='dot '+(stale||poor?'stale':'live');
  $('status').textContent=latest.fix.isMock?'Testposition erkannt':stale?'Position nicht aktuell':poor?'Ungenaue Position':'Standort live';
  $('status-detail').textContent=stale?'Letzter bekannter Standort. Warte auf eine frische Messung.':poor?'Der Standortempfang ist eingeschränkt. Der Kreis zeigt die geschätzte Genauigkeit.':latest.locationSource==='oebb'?'ÖBB-Bord-GPS · Messalter und Genauigkeit der Quelle unbekannt.':'Positionen kommen direkt von deinem Handy.';
  $('map-state').textContent=stale?'· VERALTET':latest.fix.isMock?'· TESTDATEN':'· LIVE';
  marker?.setIcon(icon(stale||poor));
}
function state(s){
  renderExtras(s);
  if(s.google){googleState=s.google;renderGoogleUsage();}
  if(s.preferences){const changed=JSON.stringify(preferences?.devices.map(d=>d.id))!==JSON.stringify(s.preferences.devices.map(d=>d.id));preferences=s.preferences;setMap(preferences);if(changed&&$('settings-dialog').open)renderSettings();}
  if(s.lastPowerEvent){const labels={'lock-screen':'Mac-Bildschirm gesperrt','unlock-screen':'Mac-Bildschirm entsperrt',suspend:'Mac im Ruhezustand',resume:'Mac aus Ruhezustand erwacht'};$('power-status').textContent='Letztes Systemereignis: '+labels[s.lastPowerEvent.event]+' · '+new Date(s.lastPowerEvent.atMs).toLocaleTimeString('de-AT');}
  if(s.serverError){$('status').textContent='Verbindung nicht verfügbar';$('status-detail').textContent=s.serverError;}
  $('internet').value=s.internetSource;
  const rp=s.recordingPolicy,rv=RailStatus.recordingView(rp,s.recording);$('record').textContent=rv.action;$('record').setAttribute('aria-label',rv.action+' · lokale Aufzeichnung');$('record-card').dataset.state=rv.kind;$('record-status').textContent=rv.label;$('record-symbol').textContent={recording:'●',paused:'Ⅱ',waiting:'○',idle:'■'}[rv.kind];
  $('record-note').textContent=(s.recording?(rp?.fresh===false?'Datenlücke · wartet auf frische Daten.':'Standort, Netzqualität & Funkdaten werden lokal gespeichert.'):(rp?.message||'Wartet auf Standortdaten'));$('journey-status').textContent=rp?.trainEvidence==='oebb-api'?'Zugfahrt · Hinweis aus ÖBB-Borddaten':rp?.trainEvidence==='user-confirmed'?'Zugfahrt · von dir bestätigt':'Fahrtart offen · Geschwindigkeit allein erkennt keinen Zug';$('train-confirm').textContent=rp?.trainConfirmed?'Zugfahrt-Bestätigung aufheben':'Zugfahrt bestätigen';if(rp){$('record-settings-status').textContent=rp.message;if(!$('settings-dialog').open)$('record-mode').value=rp.mode;}
  if(s.trail){rawPoints=s.trail;points=s.trail.map(p=>[p.fix.lat,p.fix.lon]);drawTrail();}
  if(s.latest)position(s.latest,true);
  window.renderJourney?.(s);loadPast();
  const previous=$('address').value;const ips=s.addresses||[];
  $('address').replaceChildren(...ips.map(a=>new Option(`${a.address} · ${a.name}`,a.address)));
  if(ips.some(a=>a.address===previous))$('address').value=previous;
}
async function pairing(){const address=$('address').value;if(!address){$('pair-text').value='Noch keine lokale Netzwerkadresse gefunden. Mac mit dem Hotspot verbinden.';return;}const p=await window.rail.pair(address);$('qr').src=p.qr;$('pair-text').value=p.text;}
async function openPair(){state(await window.rail.state());await pairing();$('pair-dialog').showModal();}
$('pair-open').onclick=openPair;$('empty-pair').onclick=()=>preferences?.devices.length?$('settings-open').click():openPair();$('pair-close').onclick=()=>$('pair-dialog').close();$('address').onchange=pairing;
$('internet').onchange=async()=>{await window.rail.internet($('internet').value);};$('record').onclick=()=>window.rail.record();
window.rail.onLocation(p=>position(p));window.rail.onStatus(state);window.rail.onReset(()=>{latest=null;points=[];rawPoints=[];liveSegments=[];trail.clearLayers();if(marker){map.removeLayer(marker);map.removeLayer(circle);marker=null;circle=null;}first=true;$('empty').hidden=false;$('status').textContent='Auf neue Position warten';});
window.rail.state().then(state);setInterval(()=>{freshness();renderConnections();},500);

function renderSettings(){if(extraState.recordingPolicy)$('record-mode').value=extraState.recordingPolicy.mode;const m=extraState.measurement;if(m){$('measure-auto').checked=m.autoStart;$('measure-limit').value=m.budgetMiB;}
  $('notebook-name').value=preferences.notebookName;$('provider-osm').setAttribute('aria-pressed',String(preferences.provider==='osm'));$('provider-basemap').setAttribute('aria-pressed',String(preferences.provider==='basemap'));$('provider-google').setAttribute('aria-pressed',String(preferences.provider==='google'));renderGoogleUsage();
  $('map-info').textContent=preferences.provider==='google'?'Google Maps: Karte, Gelände, Satellit, Hybrid und experimentelle 3D-Ansicht. Farbiger Qualitätsverlauf in 2D und 3D. Ein eingerichteter eigener API-Schlüssel ist erforderlich.':preferences.provider==='osm'?'OpenStreetMap: weltweite Straßenkarte. Für Luftbild und Gelände in Österreich wähle basemap.at.':'basemap.at: amtliche Karte, Grau, Luftbild und Gelände für Österreich. Außerhalb Österreichs bitte OpenStreetMap wählen.';
  $('device-list').replaceChildren();
  for(const d of preferences.devices){const row=document.createElement('div');row.className='device-row';const input=document.createElement('input');input.value=d.name;input.maxLength=60;input.setAttribute('aria-label','Handyname');const save=document.createElement('button');save.textContent='Speichern';save.onclick=async()=>{preferences=await window.rail.renameDevice(d.id,input.value);$('settings-feedback').textContent='Handyname gespeichert.';renderSettings();};const active=document.createElement('button');active.textContent=d.id===preferences.activeDevice?'Als Standortquelle gewählt':'Als Standortquelle wählen';active.disabled=d.id===preferences.activeDevice;active.onclick=async()=>{preferences=await window.rail.selectDevice(d.id);renderSettings();};const label=document.createElement('small');label.textContent='Gekoppelt · '+(latest?.device?.id===d.id&&Date.now()-latest.receivedAtMs<12000?'Standort kommt an':'keine aktuellen Standortdaten');row.append(label,input,save,active);$('device-list').append(row);}
  if(!preferences.devices.length)$('device-list').textContent='Sobald ein gekoppeltes Handy Positionen sendet, erscheint es hier.';
}
$('settings-open').onclick=async()=>{state(await window.rail.state());renderSettings();$('settings-feedback').textContent='';$('settings-dialog').showModal();};
$('settings-close').onclick=()=>$('settings-dialog').close();
$('notebook-save').onclick=async()=>{preferences=await window.rail.preferences({notebookName:$('notebook-name').value});$('settings-feedback').textContent='Notebookname gespeichert.';};
for(const provider of ['osm','basemap','google'])$('provider-'+provider).onclick=async()=>{preferences=await window.rail.preferences({provider,mapMode:'map'});renderSettings();};

function googleError(message=''){
 $('google-error').textContent=message;
 $('google-error').hidden=!message;
}
function stopGoogle(){$('tower-warning').hidden=true;googleGeneration++;googlePort?.close();googlePort=null;const f=$('google-frame');f.hidden=true;f.removeAttribute('src');$('google-error').hidden=true;}
async function startGoogle(mode){
 if(googlePort){googlePort.postMessage({type:'mode',mode});return;}
 const generation=++googleGeneration;try{
  const c=await window.rail.googleConfig();if(generation!==googleGeneration||preferences?.provider!=='google')return;
  const frame=$('google-frame');frame.hidden=false;$('google-error').hidden=true;
  frame.onload=()=>{if(generation!==googleGeneration)return;const pair=new MessageChannel();googlePort=pair.port1;googlePort.onmessage=async e=>{const d=e.data;if(d.type==='created'&&['dynamic','immersive'].includes(d.sku)){googleState=await window.rail.googleCreated(d.sku);renderGoogleUsage();}if(d.type==='manual'){following=false;followUi();}if(d.type==='inspect')inspectLine((d.old?priorLines:liveSegments)[d.index],d.lat,d.lon);if(d.type==='tower-warning'){$('tower-warning').textContent=d.message;$('tower-warning').hidden=!d.message;}if(d.type==='ready'){googleError();sendGooglePosition();sendPast();googlePort?.postMessage({type:'towers',rows:towerState.rows,handover:towerState.handover});}if(d.type==='error')googleError(d.message);};frame.contentWindow.postMessage({type:'railnet-connect',key:c.key,mode},c.origin,[pair.port2]);};
  frame.src=c.origin+'/map.html';
 }catch(e){if(generation===googleGeneration&&preferences?.provider==='google')googleError(e.message.replace(/^Error invoking remote method '[^']+': Error: /,''));}
}
function sendGooglePosition(){if(!googlePort||!latest)return;googlePort.postMessage({type:'position',fix:latest.fix,receivedAtMs:latest.receivedAtMs,ageAtReceiptMs:latest.ageAtReceiptMs,following,trail:[],segments:liveSegments.map(({points,color})=>({points,color}))});}
function renderGoogleUsage(){
 if(!googleState)return;$('google-key-state').textContent=googleState.error|| (googleState.hasKey?'Schlüssel ist verschlüsselt gespeichert.':'Noch kein Schlüssel gespeichert.');
 const u=googleState.usage;if(!u)return;$('google-month').textContent=u.month+' · nur dieser Mac · lokale Schätzung';$('google-usage').replaceChildren();
 for(const [sku,label] of [['dynamic','2D · Dynamic Maps'],['immersive','3D · Immersive Maps']]){const row=document.createElement('div');row.className='usage-row';const title=document.createElement('strong');title.textContent=label;const progress=document.createElement('progress');progress.max=u.caps[sku];progress.value=u.counts[sku];const count=document.createElement('small');count.textContent=u.counts[sku].toLocaleString('de-AT')+' lokale Kartenstarts / '+u.caps[sku].toLocaleString('de-AT')+' monatliche Gratis-Ladungen bei Google';row.append(title,progress,count);$('google-usage').append(row);}
}
$('google-save').onclick=async()=>{try{googleState=await window.rail.googleSave($('google-key').value);$('google-key').value='';renderGoogleUsage();$('settings-feedback').textContent='Schlüssel gespeichert. Google Maps kann jetzt ausgewählt werden.';}catch(e){$('settings-feedback').textContent=e.message;}};
$('google-clear').onclick=async()=>{googleState=await window.rail.googleClear();$('google-key').value='';renderGoogleUsage();};
$('google-report').onclick=()=>window.rail.external('https://console.cloud.google.com/google/maps-apis/metrics');$('google-billing').onclick=()=>window.rail.external('https://console.cloud.google.com/billing');
window.rail.onGoogleChanged(s=>{googleState=s;renderGoogleUsage();if(preferences?.provider==='google'){stopGoogle();startGoogle(preferences.mapMode);}});
window.rail.onGoogleUsage(s=>{googleState=s;renderGoogleUsage();});
setInterval(()=>{if(preferences?.provider==='google')sendGooglePosition();},2000);

const guardPanel=$('guard-panel');
function dismissGuard(){guardPanel.open=false;}
document.addEventListener('pointerdown',e=>{if(guardPanel.open&&!guardPanel.contains(e.target))dismissGuard();},true);
document.addEventListener('focusin',e=>{if(guardPanel.open&&!guardPanel.contains(e.target))dismissGuard();});
window.addEventListener('blur',dismissGuard);
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'&&guardPanel.open){
  e.preventDefault();dismissGuard();guardPanel.querySelector('summary').focus();
 }
});
function guardOverview(g){
 const panel=$('guard-panel');
 const now=Date.now();
 const via=g.bleConnected&&g.ipConnected?'Bluetooth + WLAN':g.bleConnected?'Bluetooth':g.ipConnected?'WLAN':'Handy getrennt';
 const deadline=Math.min(g.powerDeadline||Infinity,g.usbDeadline||Infinity);
 const pending=Number.isFinite(deadline);
 const notice=g.notice&&now-g.notice[0]<60000;
 const warning=!!(g.error||pending||notice||(g.armed&&(!g.awake||(!g.bleConnected&&!g.ipConnected))));
 const alarmStarted=g.alarm&&panel.dataset.mode!=='alarm';
 panel.dataset.mode=g.alarm?'alarm':warning?'warn':g.armed?'on':'off';
 $('guard-summary').textContent=g.alarm?'ALARM':g.armed?'ARMED':'DISARMED';
 const volume=Math.round(g.volume*100);
 $('guard-glance').textContent=(g.allowed?via:'Fernsteuerung aus')+' · Alarm '+volume+' %';
 $('guard-glance').title='Verbindung zum Handy und eingestellte Alarmlautstärke';
 const problem=g.alarm?'Alarm läuft':pending?(deadline===g.usbDeadline?'USB getrennt':'Stromverlust')+' · Reaktion in '+Math.max(0,Math.ceil((deadline-now)/1000))+' s':
  g.error|| (notice?(g.notice[1]==='power'?'Stromversorgung unterbrochen':'USB-Gerät getrennt'):
  g.armed&&!g.awake?'Wachhalten nicht bestätigt':g.armed&&!g.bleConnected&&!g.ipConnected?'Fernalarm derzeit nicht erreichbar':'');
 $('guard-alert').textContent=problem;
 $('guard-alert').hidden=!problem;
 panel.querySelector('summary').title=(g.alarm?'Alarm läuft':g.armed?'Schutz aktiv':'Schutz inaktiv')+' · '+$('guard-glance').textContent+(problem?' · '+problem:'')+'. Hier kannst du Schutz, Lautstärke und Auslöser einstellen.';
 if(alarmStarted){panel.open=true;panel.querySelector('.guard-body').scrollTop=0;}
}
function renderExtras(s){
 extraState={...extraState,...s};if(s.networkChanged)$('provider').textContent='Netzwerkwechsel · RailNet prüft die Verbindung automatisch.';const m=s.measurement;if(m){const q=m.quality,kind=m.enabled?RailQuality.classify(q,qualityProfile):'unknown';$('quality-title').textContent=RailQuality.labels[kind];$('quality-title').style.color=RailQuality.colors[kind];$('quality-values').textContent=q?`HTTPS Median ${q.medianMs??'—'} ms · p95 ${q.p95Ms??'—'} ms · Streuung ${q.jitterMs??'—'} ms · Fehler ${Math.round((q.failureRate||0)*100)} % · ${q.samples} Anfragen`+(q.download?` · Kurztransfer ${q.download.mbps} Mbit/s (${Math.round((Date.now()-q.download.atMs)/1000)} s alt)`:''):'';$('measure').textContent=m.enabled?'Messung stoppen':'Messung starten';$('measure-budget').textContent=budgetText(m);if(!$('settings-dialog').open){$('measure-auto').checked=m.autoStart;$('measure-limit').value=m.budgetMiB;}$('measure-settings-status').textContent=budgetText(m);}
 if(s.plan){$('plan-status').textContent=s.plan.reason+(s.plan.routeName?' · Referenz gespeichert · offline verfügbar':'')+(s.plan.intensive?' · erhöhte Messdichte geplant':'');}
 if(!s.oebb)$('train-details').textContent='Keine aktuellen ÖBB-Borddaten.';else $('train-details').textContent=`ÖBB: ${s.oebb.speedKmh??'—'} km/h · Abweichung Handy ${s.oebb.phoneDifferenceM??'—'} m · GPS ${s.oebb.gpsError||'abgerufen'} · unverändert seit ${Math.round((Date.now()-s.oebb.unchangedSinceMs)/1000)} s. Zeitstempel und Genauigkeit der Quelle unbekannt.`;
 if(s.latest?.network?.radio){const r=s.latest.network.radio;$('radio-details').textContent=`Datenfunk: ${r.dataRat||'unbekannt'} · Alter ${r.snapshotAgeMs==null?'?':Math.round(r.snapshotAgeMs/1000)} s\n`+JSON.stringify(r.servingCells,null,2)+'\nFunkzellenkennung ist keine Mastkoordinate.';}
 if(s.community){$('community-status').textContent=`${s.community.status} · ${s.community.queued} wartende Beiträge`;$('community-enable').textContent=s.community.enabled?'Server speichern / Teilen aktiv':'Mit diesem Server teilen';if(document.activeElement!==$('community-url'))$('community-url').value=s.community.url;}
 if(s.guard){window.renderGuard(s.guard);guardOverview(s.guard);}
}
$('measure').onclick=()=>window.rail.measurement(!extraState.measurement?.enabled);
$('quality-profile').onchange=()=>{qualityProfile=$('quality-profile').value;drawTrail();sendGooglePosition();renderExtras(extraState);renderKey();loadPast();};
$('route-clear').onclick=()=>window.rail.routeClear();
$('community-enable').onclick=async()=>{try{await window.rail.community({enabled:true,url:$('community-url').value});state(await window.rail.state());}catch(e){$('community-status').textContent=e.message;}};
$('community-disable').onclick=async()=>{await window.rail.community({enabled:false});state(await window.rail.state());};
$('devices-open').onclick=()=>$('settings-open').click();

function renderConnections(){
 const g=extraState.guard||{},devices=preferences?.devices||[],d=devices.find(d=>d.id===preferences.activeDevice),now=Date.now();
 $('paired-phone').textContent=d?.name||'Noch kein Handy bekannt';
 $('paired-info').textContent=devices.length?`${devices.length} Handy(s) gespeichert · erneutes Koppeln ist nicht nötig.`:'Einmal koppeln, danach automatisch verbinden.';
 const ip=now-(g.lastIPAckMs||0)<12000||latest?.locationSource==='phone'&&latest.transport!=='bluetooth'&&now-latest.receivedAtMs<12000,ble=g.allowed&&g.autoReconnect&&now-(g.lastAckMs||0)<12000;
 $('link-ip').textContent=(ip?'●':'○')+' Netzwerk';$('link-ip').title='Netzwerk: '+(ip?'verbunden über Hotspot / WLAN':'nicht verbunden');$('link-ip').setAttribute('aria-label',$('link-ip').title);$('link-ip').classList.toggle('connected',!!ip);
 $('link-ble').textContent=(ble?'●':'○')+' Bluetooth';$('link-ble').title='Bluetooth: '+(ble?'authentifiziert verbunden':!g.allowed?'Fernsteuerung aus':!g.autoReconnect?'Automatik aus':g.bluetooth||'wartet');$('link-ble').setAttribute('aria-label',$('link-ble').title);$('link-ble').classList.toggle('connected',!!ble);
 $('pair-open').className=devices.length?'secondary':'primary';
 if(!latest&&devices.length){$('status').textContent=ble&&!ip&&extraState.journey?.phase==='running'?'Standort · Bluetooth bereit':'Gekoppelt · Standort wartet';$('empty-title').textContent='Dein Handy ist bereits gekoppelt.';$('empty-detail').textContent=extraState.journey?.phase==='idle'?'Starte oben eine Zugfahrt. Dein Handy liefert dann Positionen, wenn der Standortdienst bereit ist.':extraState.journey?.phase==='paused'?'Die Fahrt ist pausiert.':ble&&!ip?'Bluetooth verbunden. Warte auf Handy-GPS. Der Ersatzweg benötigt RailNet 0.8 auf beiden Geräten.':ip?'Netzwerk verbunden. Warte auf eine frische Position vom Handy. Prüfe bei Bedarf den Standortdienst in RailNet.':'Öffne RailNet am Handy und prüfe die Standortfreigabe und das gemeinsame Netzwerk.';$('empty-pair').textContent='Gekoppelte Geräte ansehen';}
}

const towerLayer=L.layerGroup().addTo(map);let towerState={rows:[]},towerRefresh=false;
function renderTowers(s){const changed=towerState.handover&&s.handover!==towerState.handover;s={...s,rows:[...(s.observations||[]),...s.rows]};towerState=s;$('towers-display').value=s.enabled?(s.mode||'all'):'off';$('towers-auto').checked=s.autoUpdate!==false;$('towers-status').textContent=`${s.total} gespeicherte Funkzellen/Standorte · ${s.rows.length} angezeigt · ${s.matched} aktuell zugeordnet · ${s.unmatched||0} ohne passenden Datensatz`+(s.enabled?(s.keys?.length?' · '+s.keys.join(', '):' · Warte auf aktuelle Zellkennung'):'')+(s.note?' · '+s.note:'');const date=v=>v?new Date(v).toLocaleString('de-AT'):'noch nicht';$('towers-freshness').textContent=`DE ${s.meta?.germany||"—"} · AT ${s.meta?.snapshot||'eigener Import / unbekannt'} · letzter Prüfversuch: ${date(s.meta?.checkedAt)} · geladen: ${date(s.meta?.downloadedAt)}`+(s.meta?.error?' · Update fehlgeschlagen: '+s.meta.error:'');towerLayer.clearLayers();for(const t of s.rows){const label=document.createElement('span');label.textContent=(t.serving?'Aktuell registrierte Funkzelle · ':t.previous?`${t.previous}. zuvor verbundene Funkzelle · `:'')+t.label+' · '+t.source+(t.estimated?' · geschätzte Position':'');L.circleMarker([t.lat,t.lon],{dashArray:t.observation?"3 3":null,radius:t.observation?16:t.serving?10:t.previous?8:6,color:t.observation?'#7753aa':t.serving?'#8635b2':t.previous?'#c47829':'#14594f',fillColor:t.serving?'#b650e6':t.previous?'#efaf53':'#fff',fillOpacity:t.observation?0:.9,weight:t.serving?3:2,className:changed&&t.serving?'cell-handover':''}).bindTooltip(label).addTo(towerLayer);}googlePort?.postMessage({type:'towers',rows:s.rows,handover:s.handover});}
$('towers-auto').onchange=async()=>renderTowers(await window.rail.towersOptions({autoUpdate:$('towers-auto').checked}));
$('towers-update').onclick=async()=>{const b=$('towers-update');b.disabled=true;$('towers-freshness').textContent='Prüfe Datensatz …';try{renderTowers(await window.rail.towersUpdate());}catch(e){$('towers-freshness').textContent=e.message;}finally{b.disabled=false;}};
async function refreshTowers(){if(towerRefresh)return;towerRefresh=true;try{renderTowers(await window.rail.towers());}catch(e){$('towers-status').textContent=e.message;}finally{towerRefresh=false;}}
$('towers-load').onclick=async()=>{if(!confirm('Bekannte Mobilfunkstandorte von OpenStreetMap laden? overpass-api.de erhält ein grobes Gebiet um deine Position und deine IP-Adresse. Es werden keine Fahrtverläufe oder Funkzellenkennungen übertragen.'))return;const b=$('towers-load');b.disabled=true;$('towers-status').textContent='Standorte werden geladen …';try{renderTowers(await window.rail.towersLoad());}catch(e){$('towers-status').textContent=e.message;}finally{b.disabled=false;}};
$('towers-import').onclick=async()=>{try{renderTowers(await window.rail.towersImport());}catch(e){$('towers-status').textContent=e.message;}};
refreshTowers();setInterval(refreshTowers,5000);

$('warning-demo').onclick=async()=>{try{await window.rail.warningDemo();$('settings-feedback').textContent='Simulation mit echtem Archivabschnitt geöffnet. Empfangswerte sind Beispiele.';}catch(e){$('settings-feedback').textContent=e.message;}};


$('towers-display').onchange=async()=>{const value=$('towers-display').value;try{if(value!=='off')await window.rail.towersOptions({mode:value});renderTowers(await window.rail.towersToggle(value!=='off'));}catch(e){$('towers-status').textContent=e.message;}};
$('measure-settings-save').onclick=async()=>{try{const m=await window.rail.measurementSettings({autoStart:$('measure-auto').checked,budgetMiB:Number($('measure-limit').value)});renderExtras({measurement:m});$('measure-settings-status').textContent='Gespeichert. '+budgetText(m);}catch(e){$('measure-settings-status').textContent=e.message;}};
function budgetText(m){return `${(m.reservedBytes/1048576).toFixed(2)} / ${m.budgetMiB} MiB Budget reserviert · ${(m.payloadBytes/1048576).toFixed(2)} MiB Antwortdaten. `+(m.exhausted?'Budgetpause. ':'')+(m.resetsAtMs?'Neues Budget ab '+new Date(m.resetsAtMs).toLocaleTimeString('de-AT')+'. ':'')+'Karten und Datenupdates separat.';}

$('train-confirm').onclick=()=>window.rail.trainConfirm(!extraState.recordingPolicy?.trainConfirmed);
$('record-settings-save').onclick=async()=>{try{await window.rail.recordingSettings({mode:$('record-mode').value});}catch(e){$('record-settings-status').textContent=e.message;}};
