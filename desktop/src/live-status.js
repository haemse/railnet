(function(root,factory){if(typeof module==='object')module.exports=factory(require('./quality'));else root.RailStatus=factory(root.RailQuality);})(this,Q=>{
 function recordingView(policy={},active=false){
  if(policy.phase==='idle')return {kind:'idle',label:'Keine Zugfahrt · Ruhezustand',action:'Zugfahrt starten'};
  if(active)return {kind:'recording',label:'Aufzeichnung läuft',action:'Pausieren'};
  if(policy.paused)return {kind:'paused',label:'Aufzeichnung pausiert',action:'Fortsetzen'};
  if(policy.mode==='manual')return {kind:'idle',label:'Aufzeichnung aus',action:'Starten'};
  return {kind:'waiting',label:'Automatik bereit',action:'Automatik pausieren'};
 }
 function snapshot({latest,measurement,internetSource,recordingPolicy,recording},now=Date.now()){
  const age=latest?Math.max(0,now-latest.receivedAtMs)+(latest.ageAtReceiptMs||0):Infinity;
  const location=!latest?'missing':latest.fix?.isMock?'mock':age<=5000?'live':'stale';
  const locationLabel=location==='live'?'Standort live (< 5 s)':location==='mock'?'Teststandort':location==='stale'?'Standort veraltet (> 5 s)':'Kein Standort';
  const q=measurement?.quality;
  const quality=measurement?.enabled&&q?.context?.source===internetSource?Q.classify(q,'interactive',now):'unknown';
  const qualityLabel=quality!=='unknown'?Q.labels[quality]:measurement?.exhausted?'Unbekannt · Messbudget aufgebraucht':!measurement?.enabled?'Unbekannt · Messung pausiert':internetSource==='unknown'?'Unbekannt · Internetquelle zuordnen':'Unbekannt · keine frische Messung';
  const rec=recordingView(recordingPolicy,recording);
  const recordLabel=recording&&recordingPolicy?.fresh===false?'Aufzeichnung läuft · Datenlücke':rec.label;
  const source={'phone-hotspot':'Handy-Hotspot','oebb-wifi':'ÖBB-WLAN',other:'Andere Verbindung',unknown:'Quelle offen'}[internetSource]||'Quelle offen';
  return {quality,location,record:rec.kind,qualityLabel,locationLabel,recordLabel,action:rec.action,source,
   tooltip:`RailNet · ${source}\nInternet: ${qualityLabel} (Interaktiv)\n${locationLabel}\n${recordLabel}\nBalken: Internet · Ziel oben: Standort · Punkt / Pause unten: Aufzeichnung\nRechtsklick: Status & Steuerung`};
 }
 return {snapshot,recordingView};
});
