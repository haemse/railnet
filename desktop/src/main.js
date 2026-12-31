const {app,BrowserWindow,Tray,Menu,nativeImage,ipcMain,dialog,shell,powerMonitor,Notification,safeStorage,screen} = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const https = require('node:https');
const crypto = require('node:crypto');
const {execFileSync} = require('node:child_process');
const QRCode = require('qrcode');
const {Usage,ORIGIN,serveGoogle}=require('./google-local');
const {TrayStatus}=require('./tray-status');let trayStatus;
function updateTray(){return trayStatus?.update({latest:activeLatest,measurement:measurements?.state(),internetSource,recording,recordingPolicy:recordingPolicy?.state()});}
function toggleRecording(){return journeyCommand({op:recordingPolicy.data.phase==='idle'?'start':recordingPolicy.paused?'resume':'pause'}).catch(e=>dialog.showErrorBox('Zugfahrt',e.message));}
const {KeyLoader}=require('./key-loader');const googleKeyLoader=new KeyLoader();
const {Preferences}=require('./preferences');const {Journey}=require('./journey');const {RailContext}=require('./rail-context');const Internet=require('./internet-source');let recordingPolicy,railContext,phonePeer=null,internetDetection={source:'unknown',reason:'Wird erkannt'},onboardLocal=false,networkRevision=0,currentRoute=null,routeCheckedAtMs=0;let activeLatest=null,activeTrail=[];
const {Guard}=require('./guard');let guard;const {Towers}=require('./towers');let towers;
const {Measurements,routeId}=require('./measurements');const {Recordings}=require('./recordings');const {Planner}=require('./planner');const {Oebb}=require('./oebb');const {Community}=require('./community');
let wifiMonitor,wifiPolicy,startPopup;
let communityTimer,networkTimer,networkChanged=false,measurements,recordings,planner,oebb,community,warningPopup,lastWarned=new Map(),lastWarningMs=0;
function selectedLocation(){return Internet.locationFor(prefs?.value.locationMode,internetSource,oebb?.latest);}
function matchesContext(q,cx){
 return q&&['source','provider','expectedRouteId','simCode','simCarrier','phoneModel'].every(k=>q.context[k]===cx[k]);
}
function context(){
 const now=Date.now(),source=now-routeCheckedAtMs<10000?internetSource:'unknown';
 const result={expectedRouteId:currentRoute,routeCheckedAtMs,source,provider:source==='oebb-wifi'?'ÖBB':'unknown'};
 const n=store.latest?.network;
 if(source==='phone-hotspot')result.hotspotVerified=phoneIsGateway;
 if(source==='phone-hotspot'&&phoneIsGateway&&n&&now-store.latest.receivedAtMs<10000){
  result.phoneModel=n.phoneModel||null;
  if(n.attribution==='active-data-subscription')Object.assign(result,{
   provider:n.networkCode||n.simCarrier||'unknown',simCarrier:n.simCarrier,simCode:n.simCode,
   networkCode:n.networkCode,visitedCarrier:n.visitedCarrier,isRoaming:n.isRoaming
  });
 }
 return result;
}
function plan(){return planner?.plan(activeLatest,context());}
function extras(){return {wifi: wifiMonitor?.state(),journey:recordingPolicy?.state(),locationSources:{selected:selectedLocation(),mode:prefs?.value.locationMode,phone:store.latest,oebb:oebb?.latest},internetDetection,recordingsDirectory:recordings?.dir,networkChanged,measurement:measurements?.state(),plan:plan(),oebb:oebb?.latest,community:community?.state(),guard:guard?.state()};}
function warn(){if(recordingPolicy?.data.phase!=='running')return;const p=plan();if(!p?.warning)return;const w=p.warning;const now=Date.now();if(now-lastWarningMs<120000)return;if((lastWarned.get(w.id)||0)>now-600000)return;lastWarned.set(w.id,now);lastWarningMs=now;if(lastWarned.size>100)lastWarned.delete(lastWarned.keys().next().value);
 showWarning(p);
}
function showWarning(p){warningPopup.show({...p,mapConfig:{provider:prefs.value.provider,mode:prefs.value.mapMode}});}

const {authenticated,LocationStore,validate} = require('./model');
const PORT=48484;
app.setName('RailNet');
app.setPath('userData',process.env.RAILPOSITION_DATA_DIR || path.join(app.getPath('appData'),'RailPosition'));
const store=new LocationStore();
let googleKey='',googleServer,googleError=null,usage;
const googleKeyFile=()=>path.join(app.getPath('userData'),'google-key.bin');
function googleStatus(){return {hasKey:!!googleKey,origin:ORIGIN,error:googleError,usage:usage?.summary(googleKey)};}
function loadStoredGoogleKey(){
 if(!fs.existsSync(googleKeyFile()))return;
 googleError='Google-Schlüssel wird über den macOS-Schlüsselbund geladen …';
 broadcast('google-changed',googleStatus());
 void googleKeyLoader.load(()=>fs.readFileSync(googleKeyFile()),b=>safeStorage.decryptStringAsync(b),value=>{
   googleKey=value;googleError=null;broadcast('google-changed',googleStatus());
 },()=>{googleError='Google-Schlüssel konnte nicht geladen werden. Schlüsselbundzugriff erlauben und RailNet erneut öffnen.';broadcast('google-changed',googleStatus());});
}
let prefs, lastPowerEvent=null, interruptionNotified=false;
let phoneIsGateway=false,journeyBusy=false,phoneSeenAt=0,activeWifiKey=null,manualSource=null;
function notePeer(req){
 phonePeer=req.socket.remoteAddress?.replace(/^::ffff:/,'');
 phoneSeenAt=Date.now();
}
function wifiKey(wifi){
 return wifi?.name?crypto.createHmac('sha256',token).update('wifi|'+wifi.name).digest('hex'):null;
}
function rememberHotspot(key){
 if(!key||prefs.value.hotspots.includes(key))return;
 prefs.update({hotspots:[key,...prefs.value.hotspots].slice(0,20)});
}

let win,tray,server,token,pin,cert,key,quitting=false,serverError=null,internetSource='unknown',recording=false,recordFile=null;
function broadcast(channel,data){if(trayStatus)updateTray();if(recordingPolicy?.data.phase==='idle'&&!win?.isVisible())return;if(win&&!win.isDestroyed())win.webContents.send(channel,data);}
function addresses(){
  return Object.entries(os.networkInterfaces()).flatMap(([name,items])=>items.filter(i=>i.family==='IPv4'&&!i.internal&&/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(i.address)).map(i=>({name,address:i.address}))).sort((a,b)=>a.name.startsWith('en')?-1:1);
}
function identity(){
  const dir=path.join(app.getPath('userData'),'identity');fs.mkdirSync(dir,{recursive:true,mode:0o700});
  const certPath=path.join(dir,'certificate.pem'),keyPath=path.join(dir,'private.pem');
  if(!fs.existsSync(certPath)||!fs.existsSync(keyPath)){
    execFileSync('/usr/bin/openssl',['req','-x509','-newkey','rsa:2048','-nodes','-sha256','-days','365','-subj','/CN=RailNet Local','-keyout',keyPath,'-out',certPath],{stdio:'ignore'});
    fs.chmodSync(keyPath,0o600);
  }
  cert=fs.readFileSync(certPath);key=fs.readFileSync(keyPath);
  pin=new crypto.X509Certificate(cert).fingerprint256.replaceAll(':','').toLowerCase();
  const tokenPath=path.join(dir,'pairing-token');
  token=fs.existsSync(tokenPath)?fs.readFileSync(tokenPath,'utf8').trim():crypto.randomBytes(32).toString('hex');
  if(!/^[a-f0-9]{64}$/.test(token)) token=crypto.randomBytes(32).toString('hex');
  fs.writeFileSync(tokenPath,token,{mode:0o600});
}
function pairConfig(address){
  if(!addresses().some(x=>x.address===address)&&address!=='127.0.0.1')throw Error('Keine lokale Adresse');
  return {v:1,url:`https://${address}:${PORT}`,pin,token,name:prefs.value.notebookName};
}
function status(){return {latest:activeLatest,trail:activeTrail,addresses:addresses(),serverError,port:PORT,internetSource,recording,preferences:prefs?.value,lastPowerEvent,google:googleStatus(),recordingPolicy:recordingPolicy?.state(),...extras()};}
function startServer(){
  server=https.createServer({key,cert,minVersion:'TLSv1.2',requestTimeout:6000,headersTimeout:5000},(req,res)=>{
    res.setHeader('Cache-Control','no-store');res.setHeader('Content-Type','application/json');
    const reply=(code,obj)=>{res.writeHead(code);res.end(JSON.stringify(obj));};
    if(!authenticated(req.headers.authorization,token))return reply(401,{error:'Nicht gekoppelt'});
    if(req.url==='/v1/guard'&&prefs.value.devices.some(d=>d.id===req.headers['x-railnet-device'])){guard.heartbeat();notePeer(req);}
    if(req.method==='GET'&&req.url==='/v1/guard')return reply(200,guard.state());
    if(req.method==='POST'&&req.url==='/v1/guard'){let b='';req.on('data',c=>{b+=c;if(b.length>2048)req.destroy();});req.on('end',async()=>{try{const c=JSON.parse(b);if(!['ping','arm','disarm','sound','stop','volume'].includes(c.op)&&!/^journey-(start|pause|resume|end)$/.test(c.op))throw Error('Dieser Befehl ist nur am Mac verfügbar');reply(200,await guard.command(c));}catch(e){reply(422,{error:e.message});}});return;}
    if(req.method==='GET'&&req.url==='/v1/status')return reply(200,{liveAgeMs:store.latest?Date.now()-store.latest.receivedAtMs+store.latest.ageAtReceiptMs:null,lastPowerEvent,recording,journey:recordingPolicy.state()});
    if(req.method==='GET'&&req.url==='/v1/clock')return reply(200,{serverTimeMs:Date.now()});
    if(req.method!=='POST'||req.url!=='/v1/location')return reply(404,{error:'Nicht gefunden'});
    let bytes=0,chunks=[];
    req.on('data',chunk=>{bytes+=chunk.length;if(bytes>16384){req.destroy();return;}chunks.push(chunk);});
    req.on('end',()=>{
      try{
        const raw=validate(JSON.parse(Buffer.concat(chunks).toString('utf8')));
        const point=receivePhone(raw,req);
        if(point===false)return reply(409,{error:'Dieses Handy ist am Mac nicht als Standortquelle ausgewählt'});
        reply(200,{accepted:!!point,serverTimeMs:Date.now()});
      }catch(e){reply(422,{error:e.message});}
    });
  });
  server.maxConnections=8;
  server.on('error',e=>{serverError=e.code==='EADDRINUSE'?'Port 48484 wird bereits verwendet. Andere RailNet-Instanz schließen.':e.message;broadcast('status',status());});
  server.listen(PORT,'0.0.0.0',()=>broadcast('status',status()));
}
function receivePhone(raw,req=null){
        const peer=prefs.observe(raw.device);
        if(!peer.active)return false;
        const point=store.accept(raw);
        if(point){
          point.transport=req?"hotspot-ip":"bluetooth";point.device={...peer.device};if(req)notePeer(req);towers?.observe(point);interruptionNotified=false;
          point.locationSource='phone';point.selected=selectedLocation()==='phone';point.railEvidence={...railContext.evidence(point.fix),onboard:internetSource==='oebb-wifi'&&Date.now()-(oebb.latest?.queriedAtMs||0)<15000};if(recordingPolicy.data.phase==='running'&&!point.fix.isMock&&point.fix.accuracyM<100)void railContext.prepare(point.fix);
          const serving=require('./towers').servingKeys(point);point.cellSites=towers.lookup(serving).map(r=>({...r,serving:true,coordinatesEstimated:true}));
          const latestQuality=measurements.latest,cx=context(),q=matchesContext(latestQuality,cx)?latestQuality:null;point.internet={...context(),attribution:internetDetection.source===internetSource?'automatic':internetSource==='unknown'?'unknown':'user-confirmed',detectionReason:internetDetection.reason,qualityMeasured:!!q&&Date.now()-q.atMs<20000,quality:q&&Date.now()-q.atMs<20000?q:null};
          if(oebb.latest&&Date.now()-oebb.latest.queriedAtMs<10000)point.train=oebb.latest;
          if(point.selected){recordingPolicy.location(point);acceptSelected(point);}else{if(recordingPolicy.data.phase==='running')recordingPolicy.detector.observe(point,point.railEvidence);recordingPolicy.append({...point,type:'location-source',selected:false});}syncRecording();warn();

          if(point.selected)broadcast('location',point);
          updateTray();
        }
 return point;
}
function show(){if(!win||win.isDestroyed())createWindow();win.show();win.focus();app.dock?.show();}
function createWindow(){
  win=new BrowserWindow({width:1280,height:860,minWidth:960,minHeight:680,title:'RailNet',backgroundColor:'#eef3f1',titleBarStyle:'hiddenInset',webPreferences:{preload:path.join(__dirname,'preload.js'),contextIsolation:true,nodeIntegration:false,sandbox:true,backgroundThrottling:true}});
  win.webContents.setUserAgent(`RailNet/${app.getVersion()} ${app.userAgentFallback}`);
  win.loadFile(path.join(__dirname,'index.html'));
  win.webContents.setWindowOpenHandler(({url})=>{try{const u=new URL(url);if(u.protocol==='https:'&&['www.google.com','maps.google.com','policies.google.com'].includes(u.hostname))shell.openExternal(url);}catch{}return {action:'deny'};});
  win.webContents.on('will-navigate',e=>e.preventDefault());
  win.on('closed',()=>{win=null;});
  win.on('show',()=>broadcast('status',status()));
  win.on('close',e=>{if(!quitting){if(recordingPolicy?.data.phase==='idle'){win.destroy();return;}e.preventDefault();win.hide();}});
}
app.whenReady().then(()=>{
  if(!app.requestSingleInstanceLock()){app.quit();return;}
  app.on('second-instance',show);
  try{identity();prefs=new Preferences(path.join(app.getPath('userData'),'preferences.json'));internetSource='unknown';usage=new Usage(path.join(app.getPath('userData'),'google-usage.json'));}catch(e){dialog.showErrorBox('Lokale Verschlüsselung konnte nicht eingerichtet werden',e.message);app.quit();return;}
  const icon=nativeImage.createFromPath(path.join(__dirname,'../assets/tray@2x.png')).resize({width:22,height:22});icon.setTemplateImage(true);
  tray=new Tray(icon);trayStatus=new TrayStatus(tray,nativeImage,nativeImage.createFromBuffer(fs.readFileSync(path.join(__dirname,'../assets/tray@2x.png'))).toBitmap());updateTray();
  const {WarningPopup}=require('./warning-popup');warningPopup=new WarningPopup({BrowserWindow,screen,tray,preload:path.join(__dirname,'preload.js'),file:path.join(__dirname,'warning.html'),openExternal:url=>shell.openExternal(url)});
  startPopup=new WarningPopup({BrowserWindow,screen,tray,preload:path.join(__dirname,'preload.js'),file:path.join(__dirname,'journey-suggestion.html'),height:360,title:'RailNet · Zugfahrt starten?',inactive:true});
  tray.on('click',()=>{if(startPopup.window?.isVisible()){startPopup.hide();return;}const candidate=wifiPolicy?.pending();if(candidate&&recordingPolicy.data.phase==='idle'){startPopup.inactive=false;startPopup.show(candidate);return;}if(warningPopup.latest&&Date.now()-warningPopup.latest.presentedAtMs<600000)warningPopup.toggle();else show();});
  tray.on('right-click',()=>{const s=updateTray();tray.popUpContextMenu(Menu.buildFromTemplate([
    {label:`Internet: ${s.qualityLabel} · ${s.source}`,enabled:false},
    {label:recordingPolicy.state().message,enabled:false},{label:s.locationLabel,enabled:false},{label:s.recordLabel,enabled:false},
    {type:'separator'},{label:recordingPolicy.data.phase==='idle'?'Zugfahrt starten':recordingPolicy.paused?'Zugfahrt fortsetzen':'Zugfahrt pausieren',click:toggleRecording},{label:'Zugfahrt beenden',enabled:recordingPolicy.data.phase!=='idle',click:()=>journeyCommand({op:'end'}).catch(e=>dialog.showErrorBox('Zugfahrt',e.message))},{label:'Karte öffnen',click:show},
    {label:'Letzte Vorwarnung',enabled:!!warningPopup.latest,click:()=>warningPopup.show()},
    {label:'Symbole erklärt',submenu:[{label:'Balken: Internetqualität für interaktives Arbeiten',enabled:false},{label:'3 gut · 2 eingeschränkt · 1 kritisch · × Ausfälle · ? unbekannt',enabled:false},{label:'Ziel oben: gefüllt = live · leer = veraltet · Strich = fehlt / Test',enabled:false},{label:'Unten: ● Aufnahme · Ⅱ Pause · ○ Automatik wartet · ■ aus',enabled:false}]},
    {type:'separator'},{label:'Beenden',click:()=>{quitting=true;app.quit();}}
  ]));});
  Menu.setApplicationMenu(Menu.buildFromTemplate([{label:'RailNet',submenu:[{label:'Karte öffnen',click:show},{type:'separator'},{label:'Beenden',accelerator:'Cmd+Q',click:()=>{quitting=true;app.quit();}}]},{label:'Bearbeiten',submenu:[{role:'copy'},{role:'paste'},{role:'selectAll'}]},{label:'Ansicht',submenu:[{role:'togglefullscreen'}]}]));
  recordings=new Recordings(prefs.value.recordingsDirectory||path.join(app.getPath('userData'),'recordings'));railContext=new RailContext(path.join(app.getPath('userData'),'rail-context.json'));planner=new Planner(path.join(app.getPath('userData'),'coverage.json'));community=new Community(path.join(app.getPath('userData'),'community.json'),planner,()=>broadcast('status',{...status(),trail:undefined}));
  communityTimer=setInterval(()=>void community.sync(),60000);communityTimer.unref();
  recordingPolicy=new Journey({recordings,file:path.join(app.getPath('userData'),'journey.json'),preferences:prefs,onStop:id=>{try{planner.learn(recordings.read(id));}catch(e){console.error('Aufzeichnung gespeichert; Abdeckungslernen fehlgeschlagen:',e.message);}}});
  measurements=new Measurements(context,q=>{if(q&&recordingPolicy.data.phase==='running'&&activeLatest&&q.probeFix){
    const board=oebb?.latest;
    const onboard=q.context.source==='oebb-wifi'&&board&&!board.gpsError&&Date.now()-board.queriedAtMs<10000&&require('./quality').distance(q.probeFix,board)<300;
    community.add({...activeLatest,internet:{quality:q}},{...railContext.evidence(q.probeFix),onboard},recordingPolicy.data.id);
   }
   if(q)recordingPolicy.append({type:'measurement',atMs:q.atMs,internet:{...q.context,quality:q},raw:{v:2,https:q.last,transfer:q.transfer,probeFix:q.probeFix},journey:recordingPolicy.metadata()});broadcast('status',{...status(),trail:undefined});},plan,()=>activeLatest&&!activeLatest.fix.isMock&&!(activeLatest.fix.accuracyM>100)&&Date.now()-activeLatest.receivedAtMs+(activeLatest.ageAtReceiptMs||0)<5000?{lat:activeLatest.fix.lat,lon:activeLatest.fix.lon}:null,path.join(app.getPath('userData'),'measurement-budget.json'));oebb=new Oebb(()=>recordingPolicy.data.phase==='running'&&(internetSource==='oebb-wifi'||(onboardLocal&&internetSource==='unknown')),()=>store.latest&&Date.now()-store.latest.receivedAtMs<5000?store.latest.fix:null,t=>{if(!t.gpsError&&onboardLocal&&internetSource!=='phone-hotspot'){internetDetection={source:'oebb-wifi',reason:'Lokale ÖBB-Bord-API liefert gültige Zugdaten'};if(internetSource!=='oebb-wifi'){internetSource='oebb-wifi';measurements.invalidate();}}recordingPolicy.trainData(t);if(selectedLocation()==='oebb'&&!t.gpsError){const p=oebbPoint(t);recordingPolicy.location(p);acceptSelected(p);broadcast('location',p);}syncRecording();});
  towers=new Towers(path.join(app.getPath('userData'),'towers.json'),{autoStart:false});
  if(recordingPolicy.data.phase!=='idle'){
    for(const id of recordingPolicy.data.files.slice().reverse()){
      try{
        const fixes=recordings.read(id).filter(p=>p.fix&&p.selected!==false)
         .map(({fix,receivedAtMs,internet})=>({fix,receivedAtMs,internet:{quality:internet?.quality}}));
        activeTrail=fixes.concat(activeTrail).slice(-7200);
        if(activeTrail.length===7200)break;
      }catch{}
    }
  }
  guard=new Guard({app,powerMonitor,token,pin,
    gpsMode:()=>prefs.value.preferBle?2:1,
    onFix:(gps,aad)=>{
      const raw=require('./ble-position').decode(token,aad,gps,recordingPolicy.data,prefs.value.activeDevice);
      return raw&&receivePhone(validate(raw));
    },localAddress:()=>{
    const lan=addresses().filter(i=>/^en[0-9]+$/.test(i.name));
    return (lan.find(i=>i.name==='en0')||lan[0])?.address;
  },journey:()=>recordingPolicy.state(),onJourney:(op,revision)=>journeyCommand({op,revision}),onUpdate:()=>broadcast('status',{...status(),trail:undefined})});
  const {WifiMonitor,SuggestionPolicy}=require('./wifi-suggestions');
  wifiPolicy=new SuggestionPolicy({file:path.join(app.getPath('userData'),'wifi-suggestions.json'),onSuggest:candidate=>{startPopup.inactive=true;startPopup.show(candidate);},onClear:()=>startPopup.hide()});
  wifiMonitor=new WifiMonitor({app,onUpdate:scan=>{wifiPolicy.observe(scan,{enabled:prefs.value.wifiSuggestions,phase:recordingPolicy.data.phase,revision:recordingPolicy.data.revision,autoArm:prefs.value.journeyAutoArm});broadcast('status',{...status(),trail:undefined});}});
  wifiMonitor.configure(prefs.value.wifiSuggestions&&recordingPolicy.data.phase==='idle');
  powerMonitor.on('resume',()=>wifiMonitor.scan());
  let priorRoute=null,checkingRoute=false,lastNetworkCheck=0;
  const checkRoute=async()=>{
    if(checkingRoute||quitting||recordingPolicy.data.phase!=='running')return;
    checkingRoute=true;
    try{
      const [current,r]=await Promise.all([routeId(),Internet.route()]);
      if(recordingPolicy.data.phase!=='running')return;
      let wifi=null;
      try{
        const native=wifiMonitor.binding();wifi=native.connected();
        const auth=native.status();
        if(auth.status==='permission-needed'&&!wifiMonitor.asked&&prefs.value.wifiSuggestions){
          wifiMonitor.asked=true;wifiMonitor.authorize();
        }
        if(!wifiMonitor.enabled)wifiMonitor.snapshot=auth.status==='authorized'?{status:'paused'}:auth;
      }catch{}
      if(!r||wifi?.interface!==r.interface)wifi=null;
      const key=wifiKey(wifi),now=Date.now();
      const changed=current!==priorRoute||key!==activeWifiKey;
      currentRoute=current;routeCheckedAtMs=now;
      if(changed){
        activeWifiKey=key;priorRoute=current;networkRevision++;manualSource=null;
        onboardLocal=false;oebb.reset();internetSource='unknown';networkChanged=true;
        measurements.invalidate();
      }
      const rev=networkRevision;
      if(changed)phoneSeenAt=0;
      const peer=phoneSeenAt>=now-12000?phonePeer:null;
      phoneIsGateway=!!peer&&peer===r?.gateway;
      const detected=Internet.decide({route:r,connected:wifi,knownHotspot:prefs.value.hotspots.includes(key),
        phonePeer:peer,oebbLocal:onboardLocal,oebbValid:!!oebb.latest&&!oebb.latest.gpsError&&now-oebb.latest.queriedAtMs<15000});
      if(detected.source==='phone-hotspot'&&peer&&peer===r?.gateway)rememberHotspot(key);
      if(detected.source!=='unknown'||changed||internetSource==='unknown'){
        internetDetection=detected;
        const next=detected.source==='unknown'?manualSource||'unknown':detected.source;
        if(next!==internetSource){oebb.reset();internetSource=next;measurements.invalidate();}
        networkChanged=next==='unknown';
      }
      if(changed||now-lastNetworkCheck>15000){
        lastNetworkCheck=now;
        if(detected.source==='oebb-wifi')onboardLocal=true;
        else if(detected.source==='unknown'&&r&&!r.interface?.startsWith('utun'))
          void Internet.onboardAvailable().then(local=>{if(networkRevision===rev&&internetSource!=='phone-hotspot')onboardLocal=local;});
      }
    }finally{checkingRoute=false;}
  };
  networkTimer=setInterval(checkRoute,2000);void checkRoute();networkTimer.unref();
  createWindow();startServer();serveGoogle().then(s=>{googleServer=s;loadStoredGoogleKey();}).catch(()=>{googleError='Lokale Kartenansicht nicht erreichbar (Port 48485).';broadcast('status',status());});
  for(const event of ['lock-screen','unlock-screen','suspend','resume'])powerMonitor.on(event,()=>{lastPowerEvent={event,atMs:Date.now()};broadcast('status',{...status(),trail:undefined});});
  setInterval(()=>{
    if(recordingPolicy.data.phase!=='running'||!store.latest||Date.now()-store.latest.receivedAtMs<15000||interruptionNotified)return;
    interruptionNotified=true;updateTray();
    if(Notification.isSupported()){const n=new Notification({title:'RailNet · Kein aktueller Standort',body:'Seit mindestens 15 Sekunden fehlen Positionen. Handyfreigabe, Hotspot und Ruhezustand prüfen.'});n.on('click',show);n.show();}
  },3000).unref();
  setInterval(()=>{recordingPolicy.tick();syncRecording();if(recordingPolicy.data.phase!=='idle'||win?.isVisible())broadcast('status',{...status(),trail:undefined});},2000).unref();
});
app.on('before-quit',()=>{quitting=true;googleKeyLoader.cancel();wifiMonitor?.close();clearInterval(networkTimer);server?.close();googleServer?.close();measurements?.close();oebb?.close();clearInterval(communityTimer);community?.close();guard?.close();recordingPolicy?.close();recordings?.stop();});
app.on('activate',()=>{if(app.isReady())show();});
app.on('window-all-closed',()=>{});
ipcMain.handle('state',()=>status());
ipcMain.handle('pair',async(_,address)=>{const config=pairConfig(address);const text=JSON.stringify(config);return {text,qr:await QRCode.toDataURL(text,{width:260,margin:2,color:{dark:'#102f2c',light:'#ffffff'}})};});
ipcMain.handle('internet',(_,source)=>{if(!['unknown','phone-hotspot','oebb-wifi','other'].includes(source))return;recordingPolicy?.event('internet-source',{source});manualSource=source;if(source!==internetSource)oebb.reset();internetSource=source;if(source==='phone-hotspot')rememberHotspot(activeWifiKey);networkChanged=false;measurements?.invalidate();prefs.update({internetSource:source});broadcast('status',{...status(),trail:undefined});});
function syncRecording(){recording=!!recordings?.active;if(measurements){const enabled=measurements.autoStart&&recordingPolicy.canMeasure();if(measurements.enabled!==enabled)measurements.setEnabled(enabled);}}
ipcMain.handle('record',()=>{toggleRecording();return recording;});
ipcMain.handle('recording-settings',(_,v)=>{if(!v||!['location','train','manual'].includes(v.mode))throw Error('Ungültiger Aufzeichnungsmodus');recordingPolicy.configure({recordingMode:v.mode,recordingPaused:false});syncRecording();broadcast('status',{...status(),trail:undefined});return recordingPolicy.state();});
ipcMain.handle('train-confirm',(_,v)=>{recordingPolicy.confirmTrain(v);syncRecording();broadcast('status',{...status(),trail:undefined});return recordingPolicy.state();});
ipcMain.handle('measurement',(_,enabled)=>{measurements.autoStart=enabled===true;measurements.save();syncRecording();return measurements.state();});
ipcMain.handle('recording-import',async()=>{const r=await dialog.showOpenDialog(win,{title:'Frühere RailNet-Aufzeichnung importieren',properties:['openFile'],filters:[{name:'RailNet-Aufzeichnung',extensions:['jsonl']}]});return r.canceled?null:recordings.import(r.filePaths[0]);});
ipcMain.handle('recordings',(_,deleted)=>recordings.list(deleted===true));
const workersByView=new Map();
ipcMain.handle('coverage',(_,options={})=>{
 const aggregate=options.aggregate===true;
 workersByView.get(aggregate)?.terminate();
 if(!['all','phone-hotspot','oebb-wifi','other'].includes(options.source))return {lines:[],rides:0};
 const j=recordingPolicy.data,active=!aggregate&&j.phase!=='idle';
 const workerData={
  task:'coverage',aggregate,carrier:typeof options.carrier==='string'?options.carrier.slice(0,80):'',
  model:typeof options.model==='string'?options.model.slice(0,80):'',dir:recordings.dir,skip:active?j.files:[],excludeJourney:active?j.id:null,source:options.source,
  provider:typeof options.provider==='string'?options.provider.slice(0,80):null,
  profile:options.profile==='streaming'?'streaming':'interactive'};
 const worker=new (require('node:worker_threads').Worker)(path.join(__dirname,'coverage.js'),{workerData});
 workersByView.set(aggregate,worker);
 return new Promise((resolve,reject)=>{
  let failed=false;
  worker.once('message',resolve);
  worker.once('error',async()=>{
   failed=true;
   // Some packaged Electron runtimes cannot start a worker inside app.asar.
   try{
    const coverage=require('./coverage').createCoverage(workerData);
    let skipped=0;
    for(const id of fs.readdirSync(workerData.dir)){
      if(!/^\d+-[a-f0-9-]+\.jsonl$/.test(id)||workerData.skip.includes(id))continue;
      if(workerData.dir!==recordings.dir)throw Error('Aufzeichnungsordner geändert');
      await new Promise(done=>setImmediate(done));
      try{coverage.add(recordings.read(id),id);}catch{skipped++;}
    }
    resolve({...coverage.result(),skipped});
   }catch(e){reject(e);}
  });
  worker.once('exit',code=>{
    if(worker===workersByView.get(aggregate))workersByView.delete(aggregate);
    if(code&&!failed)reject(Error('Auswertung unterbrochen'));
  });
 });
});
ipcMain.handle('recording-read',(_,id,deleted)=>recordings.read(id,deleted===true));
ipcMain.handle('recording-trim',(_,id,start,end)=>recordings.trim(id,start,end));
ipcMain.handle('recording-restore',(_,id)=>{recordings.restore(id);return true;});
ipcMain.handle('recording-export',async(_,id,format)=>{
 const A=require('./archive-data'),data=A.serialize(recordings.read(id),format);
 const result=await dialog.showSaveDialog(win,{title:'Aufzeichnung exportieren',defaultPath:'RailNet-'+id.replace(/\.jsonl$/,'')+'.'+format,filters:[{name:format==='gpx'?'GPX · nur Standortstrecke':'RailNet JSONL · vollständige Logdaten',extensions:[format]}]});
 if(result.canceled||!result.filePath)return false;fs.writeFileSync(result.filePath,data,{mode:0o600});return true;
});
ipcMain.handle('recording-route',(_,id)=>{planner.select(recordings.read(id),id.slice(0,13));planner.learn(recordings.read(id));broadcast('status',{...status(),trail:undefined});return plan();});
ipcMain.handle('recording-delete',(_,id)=>require('./archive-delete').confirmDelete(recordings,id,options=>dialog.showMessageBox(win,options)));
ipcMain.handle('route-clear',()=>{planner.clear();broadcast('status',{...status(),trail:undefined});});
ipcMain.handle('community',(_,config)=>community.configure(config));
ipcMain.handle('community-sync',()=>community.sync());
ipcMain.handle('community-erase',()=>community.erase());
ipcMain.handle('community-coverage',(_,fix)=>community.coverage(fix));
ipcMain.handle('guard-command',(_,c)=>guard.command(c));
ipcMain.handle('wifi-authorize',()=>{if(!prefs.value.wifiSuggestions)throw Error('Aktiviere zuerst die WLAN-Vorschläge.');wifiMonitor.authorize();return wifiMonitor.state();});
ipcMain.handle('wifi-scan',()=>{wifiMonitor.scan();return wifiMonitor.state();});
ipcMain.handle('wifi-demo',()=>{startPopup.inactive=false;startPopup.show({simulation:true,autoArm:prefs.value.journeyAutoArm});});
ipcMain.handle('wifi-suggestion',async(_,command)=>{
 if(command?.op==='dismiss'){if(startPopup.latest?.simulation)startPopup.hide();else wifiPolicy.dismiss();return;}
 if(command?.op!=='start')throw Error('Unbekannte Aktion');
 const candidate=wifiPolicy.pending();
 if(!prefs.value.wifiSuggestions||!candidate||candidate.id!==command.id||recordingPolicy.data.phase!=='idle')throw Error('Hinweis ist nicht mehr aktuell. Starte die Fahrt bei Bedarf in RailNet.');
 await journeyCommand({op:'start',revision:candidate.revision});startPopup.hide();show();
});
ipcMain.handle('warning-close',()=>warningPopup?.hide());
ipcMain.handle('warning-main',()=>{warningPopup?.hide();show();});
ipcMain.handle('clear',()=>{store.reset();broadcast('reset',{});});
ipcMain.handle('external',(_,url)=>{if(['https://github.com/haemse/railnet/blob/main/PRIVACY.md','https://github.com/haemse/railnet/releases/download/android-v0.10.1/RailNet-Android.apk','https://opencellid.org/','https://creativecommons.org/licenses/by-sa/4.0/','https://huggingface.co/datasets/yuiseki/opencellid','https://www.openstreetmap.org/copyright','https://www.openstreetmap.org','https://leafletjs.com/','https://basemap.at/','https://developers.google.com/maps/billing-and-pricing/pricing','https://console.cloud.google.com/google/maps-apis/metrics','https://console.cloud.google.com/billing','https://console.cloud.google.com/google/maps-apis/credentials','https://developers.google.com/maps/documentation/javascript/get-api-key'].includes(url))shell.openExternal(url);});

ipcMain.handle('preferences',(_,v)=>{const before=selectedLocation();prefs.update(v||{});wifiMonitor?.configure(prefs.value.wifiSuggestions&&recordingPolicy.data.phase==='idle');if(!prefs.value.wifiSuggestions)wifiPolicy?.clear();if(before!==selectedLocation())recordingPolicy.event('location-source-changed');broadcast('status',{...status(),trail:undefined});return prefs.value;});
ipcMain.handle('rename-device',(_,id,name)=>{prefs.rename(id,name);if(store.latest?.device?.id===id)store.latest.device.name=prefs.value.devices.find(d=>d.id===id).name;broadcast('status',{...status(),trail:undefined});return prefs.value;});
ipcMain.handle('select-device',(_,id)=>{recordingPolicy.resetSource();prefs.select(id);store.reset();syncRecording();broadcast('reset',{});broadcast('status',status());return prefs.value;});

ipcMain.handle('google-save',(_,value)=>{
 if(typeof value!=='string'||!/^AIza[\w-]{35}$/.test(value.trim()))throw Error('Bitte einen gültigen Google-API-Schlüssel eingeben.');
 if(!safeStorage.isEncryptionAvailable())throw Error('Sichere lokale Speicherung ist gerade nicht verfügbar.');
 const next=value.trim();fs.writeFileSync(googleKeyFile(),safeStorage.encryptString(next),{mode:0o600});googleKeyLoader.cancel();googleKey=next;googleError=null;broadcast('google-changed',googleStatus());return googleStatus();
});
ipcMain.handle('google-clear',()=>{if(fs.existsSync(googleKeyFile()))fs.unlinkSync(googleKeyFile());googleKeyLoader.cancel();googleKey='';googleError=null;prefs.update({provider:'osm',mapMode:'map'});broadcast('google-changed',googleStatus());broadcast('status',status());return googleStatus();});
ipcMain.handle('google-config',()=>{if(!googleKey)throw Error(googleError||'Zuerst den Google-API-Schlüssel in den Einstellungen speichern.');if(!googleServer)throw Error(googleError||'Kartenansicht wird noch gestartet.');return {key:googleKey,origin:ORIGIN};});
ipcMain.handle('google-created',(_,sku)=>{if(!googleKey||prefs.value.provider!=='google')return googleStatus();usage.add(googleKey,sku);broadcast('google-usage',googleStatus());return googleStatus();});

ipcMain.handle('towers-update',async()=>{await towers.update();return towers.state(store.latest,activeLatest?.fix||store.latest?.fix);});
ipcMain.handle('towers-options',(_,c)=>{if(['all','recent'].includes(c.mode))towers.mode=c.mode;if(typeof c.autoUpdate==='boolean')towers.autoUpdate=c.autoUpdate;towers.save();return towers.state(store.latest,activeLatest?.fix||store.latest?.fix);});
ipcMain.handle('towers-state',()=>towers.state(store.latest,activeLatest?.fix||store.latest?.fix));
ipcMain.handle('towers-toggle',(_,enabled)=>{towers.enabled=enabled===true;towers.save();return towers.state(store.latest,activeLatest?.fix||store.latest?.fix);});
ipcMain.handle('towers-load',async()=>{const p=store.latest;if(!p||Date.now()-p.receivedAtMs>12000)throw Error('Aktuellen Standort abwarten');await towers.load(p.fix);return towers.state(store.latest,activeLatest?.fix||store.latest?.fix);});
ipcMain.handle('towers-import',async()=>{const result=await dialog.showOpenDialog(win,{title:'OpenCellID-CSV importieren',filters:[{name:'Funkzellen (CSV)',extensions:['csv']}],properties:['openFile']});if(!result.canceled){const file=result.filePaths[0];if(fs.statSync(file).size>50*1024*1024)throw Error('Maximal 50 MiB · bitte regionalen Datensatz wählen');towers.import(fs.readFileSync(file,'utf8'));}return towers.state(store.latest,activeLatest?.fix||store.latest?.fix);});

ipcMain.handle('warning-demo',()=>{
 const {simulation}=require('./archive-data');let route;
 for(const trip of recordings.list()){if(trip.error||trip.count<5)continue;const candidate=simulation(recordings.read(trip.id));if(candidate&&(!route||candidate.distanceM>route.distanceM))route=candidate;if(route?.distanceM>=4500)break;}
 if(!route)throw Error('Noch kein aufgezeichneter Streckenabschnitt ab 100 m vorhanden. Zeichne zuerst eine Fahrt auf oder importiere sie.');
 showWarning({simulation:true,simulationRouteLabel:new Date(route.atMs).toLocaleString('de-AT'),sections:route.sections,warning:{etaSec:90,distanceM:route.distanceM,confidence:'Echte Aufzeichnung · Empfang simuliert',lowConfidence:false}});return true;
});

ipcMain.handle('measurement-settings',(_,c)=>{measurements.configure(c);syncRecording();return measurements.state();});

function acceptSelected(p){activeLatest=p;
 if(recordingPolicy?.data.phase==='running'&&community?.state().onboarded)void community.coverage(p.fix);activeTrail.push(p);if(activeTrail.length>7200)activeTrail.shift();}
function oebbPoint(t){const cx=context(),q=measurements.latest;return {type:'location',locationSource:'oebb',receivedAtMs:t.queriedAtMs,ageAtReceiptMs:0,clockUncertaintyMs:0,fix:{lat:t.lat,lon:t.lon,accuracyM:null,speedMps:t.speedKmh==null?null:t.speedKmh/3.6,isMock:false,timeMs:t.queriedAtMs},network:store.latest?.network||{},device:{name:'ÖBB-Bord-GPS'},train:t,internet:{...cx,attribution:'automatic',quality:matchesContext(q,cx)&&Date.now()-q.atMs<20000?q:null},sources:{phone:store.latest?{fix:store.latest.fix,receivedAtMs:store.latest.receivedAtMs}:null,oebb:t}};}
async function journeyCommand(c){
 if(journeyBusy)throw Error('Eine Fahrtaktion läuft bereits.');journeyBusy=true;
 try{const op=c.op,previous=recordingPolicy.data.phase;const result=recordingPolicy.transition(op,c.revision);oebb.reset();wifiPolicy?.dismiss();wifiMonitor?.configure(prefs.value.wifiSuggestions&&recordingPolicy.data.phase==='idle');syncRecording();
 if(op==='start'){manualSource=null;internetSource='unknown';internetDetection={source:'unknown',reason:'Netzwerk wird neu erkannt'};onboardLocal=false;routeCheckedAtMs=0;measurements.invalidate();void towers.maybeUpdate();activeLatest=null;activeTrail=[];broadcast('reset',{});if(prefs.value.journeyAutoArm)try{await guard.command({op:'arm'});}catch(e){recordingPolicy.event('guard-arm-failed',{message:e.message});guard.error=e.message;}}
 if(op==='end')try{await guard.command({op:'disarm'});}catch(e){guard.error='Fahrt beendet; Diebstahlschutz prüfen: '+e.message;}
 guard.status();broadcast('status',status());return recordingPolicy.state();
 }finally{journeyBusy=false;}
}
ipcMain.handle('journey-command',(_,c)=>journeyCommand(c));
ipcMain.handle('journey-dismiss',()=>{recordingPolicy.dismiss();broadcast('status',{...status(),trail:undefined});});
ipcMain.handle('journey-confirm-end',async(_,revision,atMs)=>{
 const s=recordingPolicy.state();if(s.revision!==revision||s.proposal?.atMs!==atMs)throw Error('Vorschlag ist nicht mehr aktuell.');
 const ids=[...s.files];await journeyCommand({op:'end',revision});const archive=require('./archive-data');
 // Preserve originals in the normal recoverable trash. Copy everything before the suggested end.
 for(const id of ids){const rows=recordings.read(id),ordered=archive.entries(rows);if(!ordered.length)continue;if(ordered.at(-1).time<=atMs)continue;if(ordered[0].time<=atMs)recordings.trim(id,ordered[0].time,atMs);recordings.remove(id);}return recordingPolicy.state();
});
ipcMain.handle('recordings-folder-open',()=>shell.openPath(recordings.dir));
ipcMain.handle('recordings-folder-select',async()=>{
 if(recordingPolicy.data.phase!=='idle')throw Error('Beende zuerst die Zugfahrt, bevor du den Speicherort wechselst.');
 const choice=await dialog.showOpenDialog(win,{title:'Ordner für Aufzeichnungen wählen',defaultPath:recordings.dir,properties:['openDirectory','createDirectory']});if(choice.canceled)return recordings.dir;
 const next=require('./recording-folder').copyTo(recordings,choice.filePaths[0]);
 recordings.dir=next;prefs.update({recordingsDirectory:next});broadcast('status',{...status(),trail:undefined});return next;
});
