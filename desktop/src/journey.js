const fs=require('node:fs'),crypto=require('node:crypto');
const {RecordingPolicy}=require('./recording-policy');
const {distance}=require('./quality');
// Proposals require good, continuous fixes. Silence and station dwell are never evidence of an exit.
class EndDetector {
 constructor(){this.reset();}
 reset(){this.railSeen=false;this.fast=null;this.walk=[];this.proposal=null;this.dismissedUntil=0;}
 observe(p,{railDistanceM=null,stationDistanceM=null,onboard=false}={}){
  const t=p.receivedAtMs,f=p.fix;if(!f||f.isMock||!Number.isFinite(f.accuracyM)||!(f.accuracyM<=60)||p.ageAtReceiptMs>15000)return;
  if(onboard||Number.isFinite(railDistanceM)&&railDistanceM<100)this.railSeen=true;
  if(onboard||f.speedMps>8){this.fast={t,fix:f};this.walk=[];this.proposal=null;return;}
  if(!this.fast||t-this.fast.t>45*60000||t<this.dismissedUntil)return;
  if(!(f.speedMps>=.35&&f.speedMps<2.8)){if(f.speedMps>3.5)this.walk=[];return;}
  if(this.walk.length&&t-this.walk.at(-1).t>45000)this.walk=[];
  this.walk.push({t,fix:f,railDistanceM,stationDistanceM});this.walk=this.walk.filter(x=>t-x.t<12*60000);
  const first=this.walk[0],span=t-first.t,net=distance(first.fix,f),away=distance(this.fast.fix,f);
  const recent=this.walk.filter(x=>t-x.t<=4*60000);const offRail=this.railSeen&&recent.length>=20&&t-recent[0].t>=230000&&recent.every(x=>x.railDistanceM>250&&x.stationDistanceM>350);
  // Without a cached rail map the fallback deliberately needs longer walking and a larger displacement.
  if((offRail&&span>=4*60000&&net>250)||(!offRail&&span>=8*60000&&net>600&&away>800))this.proposal={atMs:first.t,detectedAtMs:t,reason:offRail?'Seit mindestens vier Minuten zu Fuß, deutlich außerhalb bekannter Gleise und Bahnhöfe.':'Seit mindestens acht Minuten langsame Fortbewegung nach schneller Fahrt, mehr als 600 m versetzt. Ohne Gleisabgleich: bitte prüfen.',confidence:offRail?'hoch':'vorsichtig',distanceM:Math.round(away)};
 }
 dismiss(now=Date.now()){this.proposal=null;this.walk=[];this.dismissedUntil=now+20*60000;}
}
class Journey extends RecordingPolicy {
 constructor(options){super(options);this.file=options.file;this.detector=new EndDetector();this.data={phase:'idle',revision:0,id:null,startedAtMs:null,files:[]};try{const s=JSON.parse(fs.readFileSync(this.file));if(['idle','running','paused'].includes(s.phase)&&Number.isSafeInteger(s.revision))this.data={...this.data,...s};}catch{}this.confirmed=this.data.phase!=='idle';}
 save(){fs.writeFileSync(this.file+'.tmp',JSON.stringify(this.data),{mode:0o600});fs.renameSync(this.file+'.tmp',this.file);}
 get paused(){return this.data?.phase==='paused';}
 state(now=this.clock()){const phase=this.data?.phase||'idle',fresh=now-this.latestEvidence()<=30000;return {mode:'journey',phase,paused:phase==='paused',active:!!this.files.active,fresh,waiting:phase==='running'&&!fresh,trainConfirmed:phase!=='idle',trainEvidence:phase!=='idle'?'user-confirmed':null,message:phase==='idle'?'Bereit · keine Zugfahrt · keine Messungen':phase==='paused'?'Zugfahrt pausiert · Aufnahme und Netztests angehalten':fresh?'Zugfahrt läuft · lokale Aufzeichnung':'Zugfahrt läuft · wartet auf frische Standortdaten',...this.data,proposal:this.detector?.proposal||null};}
 metadata(){return {kind:'train',id:this.data.id,startedAtMs:this.data.startedAtMs,state:this.data.phase,evidence:'user-started',locationAvailable:this.clock()-this.latestEvidence()<=30000};}
 transition(action,revision){if(revision!==undefined&&revision!==this.data.revision)throw Error('Zugfahrt wurde bereits geändert. Aktuellen Status prüfen.');const phase=this.data.phase;
  if(!['start','pause','resume','end'].includes(action))throw Error('Unbekannte Fahrtaktion');
  const target={start:'running',pause:'paused',resume:'running',end:'idle'}[action];
  if((action==='start'&&phase!=='idle')||(action==='pause'&&phase!=='running')||(action==='resume'&&phase!=='paused')||(action==='end'&&phase==='idle'))throw Error('Diese Aktion passt nicht zum aktuellen Fahrtstatus.');
  if(action==='start'){this.detector.reset();this.lastLocation=null;this.lastTrain=null;this.data={phase:target,revision:this.data.revision+1,id:crypto.randomUUID(),startedAtMs:this.clock(),files:[]};this.confirmed=true;}
  else{this.event('journey-'+action,{journey:this.metadata()});this.stop('journey-'+action);this.data.phase=target;this.data.revision++;if(action==='end'){this.data.endedAtMs=this.clock();this.detector.reset();this.confirmed=false;}}
  this.save();this.tick();return this.state();
 }
 start(reason){if(this.files.active)return;const last=this.data.files.at(-1);if(last&&fs.existsSync(this.files.file(last))&&fs.statSync(this.files.file(last)).size<32*1048576){this.files.active=last;this.files.bytes=fs.statSync(this.files.file(last)).size;this.lastAvailability=null;this.event('recording-resumed',{reason,journey:this.metadata()});return;}super.start(reason);if(this.files.active){this.data.files.push(this.files.active);this.save();}}
 stop(reason){if(!this.files.active)return;this.event('recording-stop',{reason,journey:this.metadata()});const id=this.files.active;this.files.stop();this.lastAvailability=null;if(reason==='journey-end'||reason==='file-size-rollover')this.onStop(id);}

 tick(){if(!this.data)return;if(this.data.phase!=='running'){this.stop('journey-inactive');return;}if(!this.files.active)this.start('journey-running');const available=this.clock()-this.latestEvidence()<=30000;if(available!==this.lastAvailability){this.lastAvailability=available;this.event(available?'location-available':'location-gap',{journey:this.metadata()});}}
 location(point){if(this.data.phase==='running')this.detector.observe(point,point.railEvidence||{});super.location(point);}
 canMeasure(){return this.data.phase==='running'&&!!this.files.active;}
 toggle(){return this.transition(this.data.phase==='idle'?'start':this.data.phase==='paused'?'resume':'pause');}
 configure(){throw Error('Aufzeichnung wird über die Zugfahrt gesteuert.');}
 confirmTrain(){return this.state();}
 resetSource(){this.lastLocation=null;this.lastTrain=null;this.event('location-source-changed');}
 dismiss(){this.detector.dismiss(this.clock());return this.state();}
}
module.exports={Journey,EndDetector};
