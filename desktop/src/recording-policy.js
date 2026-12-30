// Recording decisions are local. Missing positions are never extrapolated into fixes.
const FRESH=30000,GAP=5*60000,TRAIN_GRACE=2*60000;
class RecordingPolicy {
 constructor({recordings,preferences,onStop=()=>{},clock=Date.now}){this.files=recordings;this.prefs=preferences;this.onStop=onStop;this.clock=clock;this.lastLocation=null;this.lastTrain=null;this.confirmed=false;this.manual=false;this.lastAvailability=null;}
 get mode(){return this.prefs.value.recordingMode;}
 get paused(){return this.prefs.value.recordingPaused;}
 train(now=this.clock()){return this.confirmed?'user-confirmed':this.lastTrain!==null&&now-this.lastTrain<=TRAIN_GRACE?'oebb-api':null;}
 latestEvidence(){return Math.max(this.lastLocation??-Infinity,this.lastTrain??-Infinity);}
 state(now=this.clock()){
  const evidence=this.train(now),fresh=now-this.latestEvidence()<=FRESH;
  return {mode:this.mode,paused:this.paused,active:!!this.files.active,manual:this.manual,trainEvidence:evidence,trainConfirmed:this.confirmed,fresh,waiting:!this.files.active&&!this.paused&&this.mode!=='manual',gapSeconds:300,
   message:this.files.active?(fresh?'Aufzeichnung läuft · lokal gespeichert':'Aufzeichnung läuft · Datenlücke, keine Position wird erfunden'):this.paused?'Automatische Aufzeichnung pausiert':this.mode==='manual'?'Manuelle Aufzeichnung':this.mode==='train'&&!evidence?'Wartet auf ÖBB-Zugdaten oder deine Zugfahrt-Bestätigung':'Wartet auf aktuelle Standort- oder Zugdaten'};
 }
 metadata(now=this.clock()){return {kind:this.train(now)?'train':'unclassified',evidence:this.train(now),locationAvailable:this.lastLocation!==null&&now-this.lastLocation<=FRESH};}
 event(event,extra={}){this.files.append({type:'event',atMs:this.clock(),event,...extra});}
 start(reason){if(this.files.active)return;this.files.start();this.lastAvailability=null;this.event('recording-start',{reason,journey:this.metadata()});}
 stop(reason){if(!this.files.active)return;this.event('recording-stop',{reason});const id=this.files.active;this.files.stop();this.lastAvailability=null;this.onStop(id);}
 location(point){this.lastLocation=point.receivedAtMs-Math.max(0,point.ageAtReceiptMs||0);this.tick();point.journey=this.metadata();this.append(point);}
 trainData(data){if(data?.source==='oebb-railnet-api'&&Number.isFinite(data.lat)&&Number.isFinite(data.lon)&&!data.gpsError)this.lastTrain=data.queriedAtMs;this.tick();this.append({type:'train',atMs:data.queriedAtMs,train:data,journey:this.metadata()});}
 append(data){if(this.files.active){if(this.files.bytes>=32*1048576){this.stop('file-size-rollover');this.start('continued');}this.files.append(data);}}
 tick(){const now=this.clock(),age=now-this.latestEvidence();
  if(this.paused&&!this.manual){this.stop('user-paused');return;}
  const eligible=this.mode==='location'?age<=FRESH:this.mode==='train'?!!this.train(now)&&age<=FRESH:false;
  if(!this.files.active&&!this.manual&&eligible)this.start('automatic-'+this.mode);
  if(this.files.active&&!this.manual&&this.mode==='train'&&!this.train(now)){this.stop('train-evidence-ended');return;}
  if(this.files.active&&!this.manual&&age>GAP){this.stop('no-data-for-five-minutes');return;}
  if(this.files.active){const available=this.lastLocation!==null&&now-this.lastLocation<=FRESH;if(available!==this.lastAvailability){this.lastAvailability=available;this.event(available?'location-available':'location-gap',{journey:this.metadata()});}}
 }
 toggle(){if(this.files.active||(!this.paused&&this.mode!=='manual')){this.manual=false;this.prefs.update({recordingPaused:true});this.stop('user-paused');}
  else{this.prefs.update({recordingPaused:false});if(this.mode==='manual'){this.manual=true;this.start('manual');}else this.tick();}return this.state();}
 configure(values){this.manual=false;this.stop('settings-changed');this.prefs.update(values);this.tick();return this.state();}
 confirmTrain(value){this.confirmed=value===true;this.event('train-confirmation',{confirmed:this.confirmed});this.tick();return this.state();}
 // Automatic probes stop with the recording. In a short GPS gap, a train can keep measuring without assigning stale coordinates.
 canMeasure(){const now=this.clock();return !!this.files.active&&(now-this.latestEvidence()<=FRESH||(!!this.train(now)&&now-this.latestEvidence()<=TRAIN_GRACE));}
 resetSource(){this.stop('location-device-changed');this.lastLocation=this.lastTrain=null;this.confirmed=false;this.manual=false;}
 close(){this.stop('app-closed');}
}
module.exports={RecordingPolicy};
