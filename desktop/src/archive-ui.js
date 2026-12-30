(()=>{
 const el=id=>document.getElementById(id),A=RailArchive,Q=RailQuality,dialog=el('history-dialog');
 let map,layers,cursor,tileLayers=[],items=[],selected=null,rows=[],timeline=[],index=-1,selection=0,from=0,to=0,player=null,playTime=0,playLast=0,loading=false,deleting=false;
 let port,ready=false,mapGeneration=0,mapChoice='',routePayload=null,selectGeneration=0,mapTimer;
 const frame=el('history-google'),info=el('history-info');
 const stamp=t=>new Date(t).toLocaleString('de-AT',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit'});
 const clock=t=>new Date(t).toLocaleTimeString('de-AT');
 const source=s=>({'phone-hotspot':'Handy-Hotspot','oebb-wifi':'ÖBB-WLAN',other:'Andere Verbindung',unknown:'Nicht zugeordnet'}[s]||s||'—');
 function message(text){info.textContent=text;}
 function error(e){message(String(e.message||e).replace(/^Error invoking remote method '[^']+': Error: /,''));}
 function pause(){clearInterval(player);player=null;el('history-play').textContent='Abspielen';}
 function empty(){pause();loading=false;selected=null;markSelected();rows=[];timeline=[];index=-1;routePayload=null;layers?.clearLayers();if(cursor){cursor.remove();cursor=null;}port?.postMessage({type:'archive-route',tracks:[],segments:[],fit:false});el('history-title').textContent='Aufzeichnung auswählen';el('history-summary').textContent='';el('history-time').textContent='—';el('history-values').replaceChildren();el('history-raw').textContent='';el('history-counter').textContent='Keine Daten';el('history-start').textContent=el('history-end').textContent='—';setControls();drawStrip();}
 function setControls(){const has=!!selected&&!loading&&!deleting,logs=!!timeline.length&&!loading&&!deleting,trash=el('history-folder').value==='trash';for(const id of ['history-prev','history-next','history-play','history-seek','history-mark-start','history-mark-end','history-trim-reset'])el(id).disabled=!logs;for(const id of ['history-trim','history-export','history-route'])el(id).disabled=!has||trash||!logs;el('history-delete').hidden=trash;el('history-delete').disabled=!has||!!selected?.active;el('history-delete').title=selected?.active?'Laufende Aufzeichnung zuerst pausieren':'In den lokalen Papierkorb verschieben';el('history-restore').hidden=!trash;el('history-restore').disabled=!has;el('history-fit').disabled=!logs;}
 function trimLabel(){el('history-trim-range').textContent=timeline.length?clock(from)+' – '+clock(to):'Gesamte Aufzeichnung';}
 function markSelected(){for(const b of el('history-list').children){const active=b.dataset.id===selected?.id;b.setAttribute('aria-current',String(active));b.setAttribute('aria-selected',String(active));b.tabIndex=active?0:-1;}el('history-list').setAttribute('aria-busy',String(loading));}
 function focusTrip(id=selected?.id){if(!dialog.open)return;const b=[...el('history-list').children].find(b=>b.dataset.id===id);(b||el('history-list')).focus({preventScroll:true});b?.scrollIntoView({block:'nearest'});}
 async function list(prefer,focus=false){focus=focus||el('history-list').contains(document.activeElement);const generation=++selectGeneration;const trash=el('history-folder').value==='trash';items=await window.rail.recordings(trash);if(generation!==selectGeneration)return;el('history-list').replaceChildren();for(const trip of items){const b=document.createElement('button');b.className='archive-trip';b.dataset.id=trip.id;b.setAttribute('role','option');b.tabIndex=-1;const title=document.createElement('strong');title.textContent=stamp(trip.startMs||Number(trip.id.split('-')[0]));const detail=document.createElement('small');detail.textContent=trip.error?'Datei nicht lesbar':`${trip.count} Positionen${trip.active?' · läuft':''}\n${(trip.source||[]).map(source).join(', ')}`;b.append(title,detail);b.onclick=()=>{if(!deleting)select(trip);};el('history-list').append(b);}const trip=items.find(t=>t.id===(prefer||selected?.id))||items[0];if(trip){const read=select(trip);if(focus)focusTrip(trip.id);await read;}else{empty();if(focus)focusTrip();message(trash?'Der Papierkorb ist leer.':'Noch keine Aufzeichnung. Importiere eine Datei oder starte eine Zugfahrt.');}}
 async function select(trip){const generation=++selectGeneration;pause();selected=trip;loading=true;markSelected();setControls();message('Aufzeichnung wird geladen …');try{const data=await window.rail.recordingRead(trip.id,el('history-folder').value==='trash');if(generation!==selectGeneration)return;loading=false;rows=data;timeline=A.entries(rows);from=timeline[0]?.time||0;to=timeline.at(-1)?.time||from;el('history-seek').min=from;el('history-seek').max=Math.max(from+1,to);el('history-title').textContent=stamp(trip.startMs);el('history-summary').textContent=`${trip.count} Positionen · ${timeline.length} Logeinträge${trip.active?' · laufend, mit ↻ aktualisieren':''}`;markSelected();el('history-start').textContent=clock(from);el('history-end').textContent=clock(to);trimLabel();setControls();drawRoute(true);pick(Math.max(0,timeline.findIndex(e=>A.validFix(e.row))));drawStrip();message('Ausschnitt als Kopie erhält das Original. JSONL enthält alle Logdaten, GPX nur die Strecke.');}catch(e){if(generation===selectGeneration){empty();error(e);}}}
 function drawRoute(fit){layers.clearLayers();const ordered=timeline.map(e=>e.row),tracks=A.tracks(ordered).map(t=>t.map(r=>[r.fix.lat,r.fix.lon])),segments=Q.segments(ordered,el('history-profile').value);for(const t of tracks)L.polyline(t,{color:Q.colors.unknown,weight:4,opacity:.65}).addTo(layers);for(const s of segments)L.polyline(s.points,{color:s.color,weight:5,opacity:.95}).bindTooltip(Q.labels[s.kind]).addTo(layers);routePayload={type:'archive-route',tracks,segments,fit};if(ready)port.postMessage(routePayload);const fixes=ordered.filter(A.validFix).map(r=>[r.fix.lat,r.fix.lon]);if(fit&&fixes.length)map.fitBounds(fixes,{padding:[30,30],maxZoom:16});if(!fixes.length){map.setView([47.6,14.1],7);el('history-map-note').hidden=false;el('history-map-note').textContent='Diese Aufzeichnung enthält keine Standortpunkte.';}}
 function selectedFix(){if(index<0)return null;const r=timeline[index].row;if(A.validFix(r))return r;for(let i=index-1;i>=0;i--){if(timeline[index].time-timeline[i].time>15000)break;if(A.validFix(timeline[i].row))return timeline[i].row;}return null;}
 function pick(i,seek=true){if(!timeline.length)return;index=Math.max(0,Math.min(timeline.length-1,i));const item=timeline[index],r=item.row;selection=item.time;if(seek)el('history-seek').value=selection;el('history-time').textContent=stamp(selection);el('history-counter').textContent=`${index+1} / ${timeline.length} · ${r.fix?'Standort':r.type==='measurement'?'Netztest':r.type==='train'?'Zugdaten':'Ereignis'}`;el('history-raw').textContent=JSON.stringify(r,null,2);const box=el('history-values');box.replaceChildren();
 const group=(title,pairs)=>{const h=document.createElement('h4');h.textContent=title;const dl=document.createElement('dl');for(const [k,v] of pairs){const dt=document.createElement('dt'),dd=document.createElement('dd');dt.textContent=k;dd.textContent=v==null?'—':String(v);dl.append(dt,dd);}box.append(h,dl);};
 const fix=selectedFix();if(fix){group(fix===r?'Standort':'Letzter Standort davor',[['Breite',fix.fix.lat.toFixed(6)],['Länge',fix.fix.lon.toFixed(6)],['Genauigkeit',Math.round(fix.fix.accuracyM)+' m'],['Geschwindigkeit',Number.isFinite(fix.fix.speedMps)?Math.round(fix.fix.speedMps*3.6)+' km/h':'—'],['Alter zum Eintrag',Math.max(0,Math.round((selection-A.time(fix)+(fix.ageAtReceiptMs||0))/1000))+' s'],['Quelle',fix.fix.source||'Handy']]);if(!cursor)cursor=L.circleMarker([fix.fix.lat,fix.fix.lon],{radius:7,color:'#fff',weight:3,fillColor:'#4285f4',fillOpacity:1}).addTo(map);else cursor.setLatLng([fix.fix.lat,fix.fix.lon]);cursor.bringToFront();}else{if(cursor){cursor.remove();cursor=null;}group('Standort',[['Zuordnung','Kein Standort innerhalb von 15 s davor']]);}
 if(ready)port.postMessage({type:'archive-cursor',fix:fix?.fix||null});
 const q=r.internet?.quality;group('Internet am Notebook',[['Internetquelle',source(r.internet?.source||q?.context?.source)],['Netz / Anbieter',r.internet?.provider||q?.context?.provider||'—'],['SIM-Anbieter',q?.context?.simCarrier||r.internet?.simCarrier||'—'],['Hotspot-Modell',q?.context?.phoneModel||r.internet?.phoneModel||'—'],['Qualität',Q.labels[Q.classify(q,el('history-profile').value,selection)]],['HTTPS Median',q?.medianMs==null?'—':q.medianMs+' ms'],['HTTPS p95',q?.p95Ms==null?'—':q.p95Ms+' ms'],['Fehleranteil',q?.failureRate==null?'—':Math.round(q.failureRate*100)+' %'],['Kurztransfer',q?.download?`${q.download.mbps} Mbit/s (${Math.max(0,Math.round((selection-q.download.atMs)/1000))} s alt)`:'—']]);
 if(r.network)group('Mobilfunk des Handys',[['Modell',r.network.phoneModel||'—'],['Anbieter',r.network.simCarrier],['Netz',r.network.radio?.dataRat],['Roaming',r.network.isRoaming?'Ja':'Nein'],['Registrierte Zellen',r.network.radio?.servingCells?.length||0]]);
 if(r.event)group('Ereignis',[['Typ',r.event],['Grund',r.reason||'—']]);if(r.train)group('Zug',[['Quelle',r.train.source],['Zeit',stamp(r.train.queriedAtMs||selection)]]);
 }
 function drawStrip(){const canvas=el('history-strip'),ctx=canvas.getContext('2d');canvas.width=Math.max(1,Math.round(canvas.getBoundingClientRect().width*devicePixelRatio));canvas.height=24*devicePixelRatio;ctx.fillStyle='#e4eae6';ctx.fillRect(0,0,canvas.width,canvas.height);if(!timeline.length)return;const start=timeline[0].time,span=Math.max(1,timeline.at(-1).time-start);for(let i=0;i<timeline.length;i++){const t=timeline[i],q=t.row.internet?.quality;ctx.fillStyle=Q.colors[Q.classify(q,el('history-profile').value,t.time)];const x=(t.time-start)/span*canvas.width,end=Math.min(timeline[i+1]?.time||t.time+1,t.time+20000);ctx.fillRect(x,0,Math.max(1,(end-t.time)/span*canvas.width),canvas.height);}ctx.fillStyle='#f8faf7aa';if(from>start)ctx.fillRect(0,0,(from-start)/span*canvas.width,canvas.height);if(to<timeline.at(-1).time)ctx.fillRect((to-start)/span*canvas.width,0,canvas.width,canvas.height);}
 function fallback(text){frame.hidden=true;el('history-map').style.visibility='visible';el('history-map-note').hidden=false;el('history-map-note').textContent=text;}
 async function background(){const state=await window.rail.state(),p=state.preferences||{},key=p.provider+':'+p.mapMode;if(key===mapChoice)return;mapChoice=key;const generation=++mapGeneration;clearTimeout(mapTimer);port?.close();port=null;ready=false;frame.hidden=true;frame.removeAttribute('src');el('history-map').style.visibility='visible';for(const t of tileLayers)t.remove();tileLayers=[];el('history-map-note').hidden=false;el('history-map-note').textContent='Kartengrundlage wird geladen …';
 if(p.provider==='google'){try{const c=await window.rail.googleConfig();if(generation!==mapGeneration)return;frame.hidden=false;mapTimer=setTimeout(()=>{if(generation===mapGeneration)fallback('Google-Karte nicht verfügbar · lokale Streckenskizze');},12000);frame.onload=()=>{if(generation!==mapGeneration)return;const pair=new MessageChannel();port=pair.port1;port.onmessage=e=>{if(generation!==mapGeneration)return;const d=e.data;if(d.type==='aggregate-hover'&&average&&d.generation===selectGeneration)inspectAverage(summary?.lines[d.index]);if(d.type==='created')window.rail.googleCreated(d.sku);if(d.type==='ready'){ready=true;clearTimeout(mapTimer);el('history-map').style.visibility='hidden';el('history-map-note').hidden=true;if(routePayload)port.postMessage({...routePayload,fit:true});pick(index);}if(d.type==='error'){clearTimeout(mapTimer);fallback(d.message);}};frame.contentWindow.postMessage({type:'railnet-connect',key:c.key,mode:p.mapMode==='3d'?'hybrid':p.mapMode},c.origin,[pair.port2]);};frame.src=c.origin+'/map.html';}catch(e){fallback('Google-Karte nicht verfügbar · lokale Streckenskizze');}return;}
 const add=(url,opts)=>{const t=L.tileLayer(url,{maxZoom:19,...opts}).addTo(map);tileLayers.push(t);t.on('tileload',()=>{if(generation===mapGeneration)el('history-map-note').hidden=true;});t.on('tileerror',()=>{if(generation===mapGeneration)fallback('Karte teilweise nicht verfügbar · Pfad bleibt sichtbar');});};
 if(p.provider==='basemap'){const codes={map:['geolandbasemap','png'],gray:['bmapgrau','png'],terrain:['bmapgelaende','jpeg'],satellite:['bmaporthofoto30cm','jpeg'],hybrid:['bmaporthofoto30cm','jpeg']},[code,ext]=codes[p.mapMode]||codes.map;const opt={bounds:[[46.3,9.4],[49.1,17.2]],maxNativeZoom:p.mapMode==='terrain'?17:19,attribution:'© <a href="https://basemap.at/">basemap.at</a>'};add(`https://maps.wien.gv.at/basemap/${code}/${p.mapMode==='terrain'?'grau':'normal'}/google3857/{z}/{y}/{x}.${ext}`,opt);if(p.mapMode==='hybrid')add('https://maps.wien.gv.at/basemap/bmapoverlay/normal/google3857/{z}/{y}/{x}.png',opt);}else add('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'});}
 let average=false,summary=null,lastTrip=null;
 const layout=dialog.querySelector('.archive-layout');
 const dimensions=['carrier','provider','model'];
 function setView(value){
  average=value;
  layout.classList.toggle('is-average',value);
  el('history-average').setAttribute('aria-pressed',String(value));
  el('history-single').setAttribute('aria-pressed',String(!value));
  map?.invalidateSize();
 }
 function inspectAverage(line){
  const c=line||summary,stats=el('avg-stats');
  stats.replaceChildren();
  el('avg-heading').textContent=line?'ABSCHNITT · Ø':'GESAMTE AUSWAHL · Ø';
  el('avg-reset').hidden=!line;
  el('avg-score').textContent=c?.count?c.score.toLocaleString('de-AT',{maximumFractionDigits:1})+' / 100':'—';
  if(!c?.count)return;
  const pair=(label,value)=>{
   const dt=document.createElement('dt'),dd=document.createElement('dd');
   dt.textContent=label;dd.textContent=String(value);stats.append(dt,dd);
  };
  pair('Netztests',c.count);pair('Fahrten',c.rides);
  pair('Fehler',c.fail+' ('+(100*c.fail/c.count).toFixed(1)+' %)');
  if(line){
   if(line.latency!==null)pair('Ø Laufzeit',Math.round(line.latency)+' ms');
   pair('Quelle',line.sources.map(source).join(', '));
   if(line.carriers.length)pair('Anbieter',line.carriers.join(', '));
   if(line.models.length)pair('Modell',line.models.join(', '));
   pair('Zuletzt',stamp(line.at));
  }else pair('Abschnitte',c.lines.length);
 }
 function fitAverage(){
  if(!summary?.count)return;
  map.fitBounds(summary.lines.flatMap(s=>s.points),{padding:[26,26],maxZoom:16});
  if(ready)port.postMessage({...routePayload,fit:true});
 }
 async function loadAverage(){
  const generation=++selectGeneration,source=el('avg-source').value,phone=source==='phone-hotspot';
  const options={aggregate:true,source,profile:el('history-profile').value};
  el('avg-phone').hidden=!phone;el('avg-tip').hidden=phone;
  if(phone)for(const k of dimensions)options[k]=el('avg-'+k).value;
  empty();summary=null;inspectAverage();
  el('history-title').textContent='Durchschnittliche Verbindungsqualität';
  el('history-summary').textContent='Messungen werden ausgewertet …';
  message('');el('history-map-note').hidden=true;
  try{
   const data=await window.rail.coverage(options);
   if(!average||generation!==selectGeneration)return;
   summary=data;
   for(const k of dimensions){
    const select=el('avg-'+k),value=select.value;
    const values=new Set(data.options[k]);if(value)values.add(value);
    select.replaceChildren(new Option('Alle',''),...[...values].map(v=>new Option(v,v)));
    select.value=value;
   }
   inspectAverage();
   el('history-summary').textContent=data.count?
    data.rides+(data.rides===1?' Fahrt · ':' Fahrten · ')+data.lines.length+(data.lines.length===1?' Abschnitt · ':' Abschnitte · ')+data.count+(data.count===1?' Netztest':' Netztests'):
    'Für diese Auswahl gibt es keine auswertbaren Messungen.';
   message((data.skipped?data.skipped+' Dateien nicht lesbar. ':'')+'Stand '+clock(Date.now())+' · Nur Messungen mit Standort. Kopien werden einmal gezählt.');
   const segments=data.lines.map((s,i)=>{
    const line=s.points.length===1?L.circleMarker(s.points[0],{radius:4,color:'#fff',weight:1,fillColor:s.color,fillOpacity:1}):
     L.polyline(s.points,{color:s.color,weight:7,opacity:.95});
    line.on('mouseover click',()=>inspectAverage(data.lines[i])).addTo(layers);
    return {points:s.points,color:s.color};
   });
   routePayload={type:'archive-route',aggregate:true,generation,tracks:[],segments,fit:true};
   fitAverage();
  }catch(e){if(generation===selectGeneration){el('history-summary').textContent='Auswertung fehlgeschlagen';error(e);}}
 }
 el('history-average').onclick=()=>{
  if(average||deleting)return;
  lastTrip=selected?.id;setView(true);loadAverage();
 };
 el('history-single').onclick=()=>{
  if(!average)return;
  setView(false);summary=null;empty();list(lastTrip,true).catch(error);
 };
 el('avg-reset').onclick=()=>inspectAverage();
 el('avg-refresh').onclick=loadAverage;
 for(const k of ['source',...dimensions])el('avg-'+k).onchange=loadAverage;
 el('history-open').onclick=async()=>{dialog.showModal();if(average){setView(false);summary=null;empty();}if(!map){map=L.map('history-map',{zoomControl:false}).setView([47.6,14.1],7);layers=L.layerGroup().addTo(map);new ResizeObserver(()=>{map.invalidateSize();drawStrip();}).observe(el('history-map'));}requestAnimationFrame(()=>map.invalidateSize());try{await Promise.all([background(),list(undefined,true)]);}catch(e){error(e);}};
 el('history-close').onclick=()=>dialog.close();dialog.addEventListener('close',()=>{pause();selectGeneration++;});
 el('history-folder').onchange=()=>{empty();list().catch(error);};el('history-refresh').onclick=()=>list().catch(error);
 el('history-import').onclick=async()=>{try{const id=await window.rail.recordingImport();if(id){el('history-folder').value='saved';await list(id);}}catch(e){error(e);}};
 window.rail.onGoogleChanged(s=>{if(s.hasKey&&dialog.open&&mapChoice.startsWith('google:')){mapChoice='';background().catch(error);}});
 const strip=el('history-strip');const seekStrip=e=>{if(!timeline.length)return;pause();const rect=strip.getBoundingClientRect(),fraction=Math.max(0,Math.min(1,(e.clientX-rect.left)/rect.width));pick(A.nearest(timeline,timeline[0].time+fraction*(timeline.at(-1).time-timeline[0].time)));};strip.onpointerdown=e=>{strip.setPointerCapture(e.pointerId);seekStrip(e);};strip.onpointermove=e=>{if(strip.hasPointerCapture(e.pointerId))seekStrip(e);};strip.onpointerup=e=>{if(strip.hasPointerCapture(e.pointerId))strip.releasePointerCapture(e.pointerId);};
 el('history-seek').oninput=()=>{pause();pick(A.nearest(timeline,Number(el('history-seek').value)));};
 el('history-prev').onclick=()=>{pause();pick(index-1);};el('history-next').onclick=()=>{pause();pick(index+1);};
 el('history-play').onclick=()=>{if(player){pause();return;}if(!timeline.length)return;if(index>=timeline.length-1)pick(0);playTime=selection;playLast=performance.now();el('history-play').textContent='Pause';player=setInterval(()=>{const now=performance.now();playTime+=(now-playLast)*Number(el('history-speed').value);playLast=now;const end=timeline.at(-1).time;el('history-seek').value=Math.min(end,playTime);const next=A.nearest(timeline,playTime);if(next!==index)pick(next,false);if(playTime>=end)pause();},100);};
 el('history-fit').onclick=()=>average?fitAverage():drawRoute(true);el('history-profile').onchange=()=>{if(average)return loadAverage();drawRoute(false);drawStrip();pick(index);};
 el('history-mark-start').onclick=()=>{from=selection;if(to<from)to=from;trimLabel();drawStrip();};el('history-mark-end').onclick=()=>{to=selection;if(from>to)from=to;trimLabel();drawStrip();};el('history-trim-reset').onclick=()=>{from=timeline[0].time;to=timeline.at(-1).time;trimLabel();drawStrip();};
 el('history-trim').onclick=async()=>{try{const id=await window.rail.recordingTrim(selected.id,from,to);await list(id);message('Ausschnitt als neue Aufzeichnung gespeichert. Das Original ist unverändert.');}catch(e){error(e);}};
 el('history-export').onclick=async()=>{try{if(await window.rail.recordingExport(selected.id,el('history-export-format').value))message('Export gespeichert. Er enthält die Standortdaten dieser Aufzeichnung.');}catch(e){error(e);}};
 el('history-route').onclick=async()=>{try{await window.rail.recordingRoute(selected.id);message('Als Referenzstrecke für Offline-Vorwarnungen ausgewählt.');}catch(e){error(e);}};
 async function deleteSelected(){
  if(deleting||loading||!selected||selected.active||el('history-folder').value==='trash')return;
  const id=selected.id,position=items.findIndex(t=>t.id===id),next=items[position+1]?.id||items[position-1]?.id;
  deleting=true;pause();setControls();
  try{if(await window.rail.recordingDelete(id)){await list(next,true);message('In den lokalen Papierkorb verschoben. Dort kannst du die Aufzeichnung wiederherstellen. Gelernte Abdeckung bleibt erhalten.');}else{focusTrip(id);message('Löschen abgebrochen.');}}
  catch(e){focusTrip(id);error(e);}finally{deleting=false;setControls();}
 }
 el('history-delete').onclick=deleteSelected;
 el('history-list').addEventListener('keydown',e=>{
  if(e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||e.isComposing)return;
  if(['Delete','Backspace'].includes(e.key)){e.preventDefault();if(!e.repeat)deleteSelected();return;}
  if(!['ArrowUp','ArrowDown','Home','End'].includes(e.key))return;
  e.preventDefault();if(deleting||!items.length)return;
  const current=items.findIndex(t=>t.id===(document.activeElement?.dataset.id||selected?.id));
  const target=e.key==='Home'?0:e.key==='End'?items.length-1:Math.max(0,Math.min(items.length-1,current+(e.key==='ArrowDown'?1:-1)));
  if(items[target].id!==selected?.id)select(items[target]);focusTrip(items[target].id);
 });
 el('history-restore').onclick=async()=>{try{const id=selected.id;await window.rail.recordingRestore(id);el('history-folder').value='saved';await list(id);message('Aufzeichnung wiederhergestellt.');}catch(e){error(e);}};
})();
