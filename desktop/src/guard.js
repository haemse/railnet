const crypto=require('node:crypto'),path=require('node:path'),fs=require('node:fs');const {spawn}=require('node:child_process');const {powerSaveBlocker}=require('electron');
function serviceUUID(pin){const s=crypto.createHash('sha256').update('railnet-ble-v1:'+pin).digest('hex').slice(0,32);return [s.slice(0,8),s.slice(8,12),s.slice(12,16),s.slice(16,20),s.slice(20)].join('-');}
function mac(token,text){return crypto.createHmac('sha256',Buffer.from(token,'hex')).update(text).digest('hex');}
function validMac(token,text,value){if(typeof value!=='string'||!/^[a-f0-9]{64}$/.test(value))return false;return crypto.timingSafeEqual(Buffer.from(mac(token,text),'hex'),Buffer.from(value,'hex'));}
class Guard{
 constructor({app,powerMonitor,token,pin,onUpdate,journey=()=>null,onJourney,onFix,gpsMode,localAddress=()=>null}){Object.assign(this,{app,token,pin,onUpdate,journey,onJourney,localAddress,onFix,gpsMode});this.nonce=crypto.randomBytes(12).toString('hex');this.seq=0;this.ackSeq=0;this.blocker=null;this.armed=false;this.alarm=false;this.volume=.25;this.allowed=true;this.autoReconnect=true;this.powerAction='ignore';this.powerGraceSeconds=15;this.usbGraceSeconds=3;this.usbAction='alarm';this.powerAlarmSeconds=15;this.usbAlarmSeconds=3;this.notice=null;this.usbTimer=null;this.usbDeadline=0;this.powerDeadline=0;this.powerTimer=null;this.lastIPAckMs=0;this.bluetooth='Startet';this.lastAckMs=0;this.hardware={usb:[],power:'unknown'};this.events=[];this.watchUSB=null;this.audioFile=path.join(app.getPath('userData'),'railnet-alarm.wav');fs.writeFileSync(this.audioFile,fs.readFileSync(path.join(__dirname,'../assets/alarm.wav')),{mode:0o600});this.file=path.join(app.getPath('userData'),'guard-preferences.json');let resume=false;try{const saved=JSON.parse(fs.readFileSync(this.file));this.allowed=saved.allowed!==false;this.autoReconnect=saved.autoReconnect!==false;this.powerAction=['ignore','notice','alarm','both'].includes(saved.powerAction)?saved.powerAction:'ignore';if(Number.isInteger(saved.powerGraceSeconds)&&saved.powerGraceSeconds>=0&&saved.powerGraceSeconds<=300)this.powerGraceSeconds=saved.powerGraceSeconds;if(Number.isInteger(saved.usbGraceSeconds)&&saved.usbGraceSeconds>=0&&saved.usbGraceSeconds<=300)this.usbGraceSeconds=saved.usbGraceSeconds;if(['ignore','notice','alarm','both'].includes(saved.usbAction))this.usbAction=saved.usbAction;for(const prefix of ['power','usb'])this[prefix+'AlarmSeconds']=Number.isInteger(saved[prefix+'AlarmSeconds'])&&saved[prefix+'AlarmSeconds']>=0&&saved[prefix+'AlarmSeconds']<=300?saved[prefix+'AlarmSeconds']:this[prefix+'GraceSeconds'];resume=saved.armed===true;if(saved.volume>=.05&&saved.volume<=1)this.volume=saved.volume;}catch{}if(this.allowed){this.start();if(resume)this.command({op:'arm'}).catch(e=>{this.error=e.message;});}}
 save(){fs.writeFileSync(this.file,JSON.stringify({atMs:Date.now(),allowed:this.allowed,armed:this.armed,volume:this.volume,autoReconnect:this.autoReconnect,powerAction:this.powerAction,powerGraceSeconds:this.powerGraceSeconds,usbGraceSeconds:this.usbGraceSeconds,usbAction:this.usbAction,powerAlarmSeconds:this.powerAlarmSeconds,usbAlarmSeconds:this.usbAlarmSeconds}),{mode:0o600});}
 journeyStatus(){const j=this.journey();return j?[j.phase,j.revision,j.phase==='idle'?null:j.startedAtMs??null]:null;}
 state(){return {j:this.journeyStatus(),atMs:Date.now(),allowed:this.allowed,armed:this.armed,alarm:this.alarm,volume:this.volume,bluetooth:this.bluetooth,autoReconnect:this.autoReconnect,bleConnected:this.allowed&&this.autoReconnect&&Date.now()-this.lastAckMs<12000,lastAckMs:this.lastAckMs,lastIPAckMs:this.lastIPAckMs,ipConnected:Date.now()-this.lastIPAckMs<12000,powerAction:this.powerAction,powerDeadline:this.powerDeadline,powerGraceSeconds:this.powerGraceSeconds,usbGraceSeconds:this.usbGraceSeconds,usbAction:this.usbAction,powerAlarmSeconds:this.powerAlarmSeconds,usbAlarmSeconds:this.usbAlarmSeconds,usbDeadline:this.usbDeadline,awake:this.blocker!=null&&powerSaveBlocker.isStarted(this.blocker),lidSupported:false,hardware:this.hardware,watchUSB:this.watchUSB,notice:this.notice,n:this.notice,events:this.events.slice(-8),error:this.error||null};}
 event(message){this.events.push({atMs:Date.now(),message});if(this.events.length>20)this.events.shift();this.onUpdate();}
 send(data){if(this.closing&&data.op!=='quit')return;if(this.child?.stdin.writable&&!this.child.stdin.destroyed)this.child.stdin.write(JSON.stringify(data)+'\n');}
 status(){const value={gps:this.gpsMode?.(),fix:this.fixAccepted||undefined,j:this.journeyStatus(),v:1,allowed:this.allowed,nonce:this.nonce,seq:this.ackSeq,armed:this.armed,alarm:this.alarm,volume:this.volume,result:this.commandResult?{...this.commandResult}:null,atMs:Date.now(),n:this.notice};// Only include a local endpoint on a confirmed ping. Keep command errors and alarm notices intact.
 if(this.ackSeq && value.result?.ok && value.result.seq===this.ackSeq){
  const address=this.localAddress();
  if(address)value.ip=address;
 }
 let body,wire;do{body=Buffer.from(JSON.stringify(value)).toString('base64');wire=JSON.stringify({body,mac:mac(this.token,'status|'+body)});if(Buffer.byteLength(wire)<=512)break;if(value.ip)delete value.ip;else if(value.result?.error)value.result.error=value.result.error.slice(0,-1);else if(value.result)delete value.result;else if(value.n)delete value.n;else throw Error('Bluetooth-Status zu groß');}while(true);this.send({op:'status',value:wire});this.onUpdate();}

 start(){if(this.child)return;const bin=this.app.isPackaged?path.join(process.resourcesPath,'railnet-bridge'):path.join(__dirname,'../native/bin/railnet-bridge');this.child=spawn(bin,[],{stdio:['pipe','pipe','pipe']});this.child.stdin.on('error',()=>{if(!this.closing){this.error='Bluetooth-/Audio-Verbindung unterbrochen';this.onUpdate();}});let buffer='';this.child.stdout.on('data',b=>{buffer+=b.toString();if(buffer.length>100000){buffer='';return;}let i;while((i=buffer.indexOf('\n'))>=0){const line=buffer.slice(0,i);buffer=buffer.slice(i+1);try{this.native(JSON.parse(line));}catch{}}});this.child.stderr.on('data',()=>{});this.child.on('error',()=>{this.error='Bluetooth-Helfer konnte nicht starten';this.onUpdate();});this.child.on('exit',()=>{this.child=null;this.bluetooth='Nicht verfügbar';this.alarm=false;if(this.armed)this.error='Überwachung eingeschränkt: Bluetooth-/Audio-Helfer beendet';this.onUpdate();if(!this.closing&&this.allowed&&this.autoReconnect)this.restartTimer=setTimeout(()=>this.start(),3000);});this.send({op:'setup',service:serviceUUID(this.pin)});this.send({op:'bluetooth',enabled:this.autoReconnect});this.status();}
 async native(m){if(this.closing)return;if(m.type==='bluetooth'){this.bluetooth=({0:'Automatik ausgeschaltet',5:'Bereit',4:'Bluetooth ausgeschaltet',3:'Berechtigung fehlt',2:'Nicht unterstützt'})[m.state]||'Startet';this.onUpdate();}
  if(m.type==='advertising'){this.bluetooth=m.ok?'Bereit für automatische Verbindung':'Nicht verfügbar';this.status();}
  if(m.type==='hardware'){const previous=this.hardware;this.hardware={usb:m.usb,power:m.power};this.powerChanged(previous.power,m.power);if(this.armed&&previous.power!==m.power)this.event('Stromversorgung geändert: '+m.power+' · kein Nachweis für abgezogenes Kabel');if(this.watchUSB&&m.usb.some(d=>d.id===this.watchUSB))this.cancelUSB();for(const d of m.removed||[])if(this.armed&&d.id===this.watchUSB)this.usbRemoved(d);this.onUpdate();}
  if(m.type==='audio'){this.alarm=m.playing===true;this.error=m.error||null;this.audioResolve?.(m);this.audioResolve=null;this.status();}
  if(m.type==='command'){if(this.commandBusy)return;this.commandBusy=true;try{const c=JSON.parse(m.value),text=`command|${c.nonce}|${c.seq}|${c.op}|${c.volume}`;
   if(!this.allowed||!this.autoReconnect||c.nonce!==this.nonce||!Number.isSafeInteger(c.seq)||c.seq<=this.seq||!validMac(this.token,text,c.mac))return;
   if(!['ping','arm','disarm','sound','stop','volume'].includes(c.op)&&!/^journey-(start|pause|resume|end)$/.test(c.op))return;this.seq=c.seq;this.lastAckMs=Date.now();
   this.fixAccepted=false;
   if(c.op==='ping'&&c.gps)try{this.fixAccepted=!!this.onFix?.(c.gps,text);}catch{/* Ignore invalid positions without interrupting the control channel. */}
   try{await this.command({op:c.op,volume:c.volume});this.commandResult={seq:c.seq,ok:true};}catch(e){this.commandResult={seq:c.seq,ok:false,error:String(e.message).slice(0,48)};}this.ackSeq=c.seq;this.status();
  }catch(e){this.error=e.message;this.status();}finally{this.commandBusy=false;}}
 }
 heartbeat(){this.lastIPAckMs=Date.now();this.onUpdate();}
 cancelTrigger(prefix){for(const timer of this[prefix+'Timers']||[])clearTimeout(timer);this[prefix+'Timers']=[];this[prefix+'Deadline']=0;}
 cancelUSB(){this.cancelTrigger('usb');}
 cancelPower(){this.cancelTrigger('power');}
 scheduleTrigger(prefix,stillMissing){
  this.cancelTrigger(prefix);const action=this[prefix+'Action'];if(!this.armed||action==='ignore')return;
  const tasks=[];if(action==='notice'||action==='both')tasks.push({seconds:this[prefix+'GraceSeconds'],notice:true});if(action==='alarm'||action==='both')tasks.push({seconds:this[prefix+'AlarmSeconds'],alarm:true});
  const start=Date.now();let pending=tasks.map(t=>start+t.seconds*1000);this[prefix+'Deadline']=Math.min(...pending);
  this[prefix+'Timers']=tasks.map((task,i)=>setTimeout(async()=>{pending[i]=Infinity;this[prefix+'Deadline']=Math.min(...pending);if(!Number.isFinite(this[prefix+'Deadline']))this[prefix+'Deadline']=0;if(!this.armed||!stillMissing())return;
   const message=prefix==='power'?'Externe Stromversorgung unterbrochen · Ursache unbekannt':'Überwachtes USB-Gerät nicht mehr erkannt';
   if(task.notice){this.notice=[Date.now(),prefix];this.event(message);}
   if(task.alarm){this.event(message+' · Alarm ausgelöst');try{await this.command({op:'sound'});}catch(e){this.error=e.message;}}
   this.status();
  },task.seconds*1000));this.onUpdate();
 }
 usbRemoved(d){this.scheduleTrigger('usb',()=>!this.hardware.usb.some(x=>x.id===this.watchUSB));}
 powerChanged(previous,current){if(current==='AC Power'){this.cancelPower();return;}if(previous==='AC Power'&&current==='Battery Power')this.scheduleTrigger('power',()=>this.hardware.power==='Battery Power');}
 async audio(on){if(!this.child)throw Error('Audio-Helfer nicht verfügbar');if(this.audioResolve)throw Error('Alarmbefehl wird bereits ausgeführt');return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{this.audioResolve=null;reject(Error('Keine Bestätigung vom Lautsprecher'));},3000);this.audioResolve=m=>{clearTimeout(timer);m.playing===on?resolve(m):reject(Error(m.error||'Alarm nicht bestätigt'));};this.send({op:'audio',on,volume:this.volume,file:this.audioFile});});}
 async command(c){if(!c||typeof c.op!=='string')throw Error('Ungültiger Befehl');if(/^journey-(start|pause|resume|end)$/.test(c.op)){if(!this.allowed)throw Error('Fernsteuerung ist ausgeschaltet');if(!this.onJourney)throw Error('Zugfahrtsteuerung nicht verfügbar');const revision=Number(c.volume);if(!Number.isSafeInteger(revision))throw Error('Ungültiger Fahrtstatus');await this.onJourney(c.op.slice(8),revision);return this.state();}if(c.op==='allow'){if(c.enabled!==true&&this.allowed)await this.command({op:'disarm'});this.allowed=c.enabled===true;this.save();if(this.allowed)this.start();else{this.send({op:'quit'});}this.onUpdate();return this.state();}
  if(c.op==='auto'){this.autoReconnect=c.enabled===true;this.lastAckMs=0;if(this.allowed){this.start();this.send({op:'bluetooth',enabled:this.autoReconnect});}this.save();this.onUpdate();return this.state();}
  if(c.op==='triggers'){const next={};for(const prefix of ['power','usb']){for(const suffix of ['GraceSeconds','AlarmSeconds']){const k=prefix+suffix,v=c[k]??c[prefix+'GraceSeconds'];if(!Number.isInteger(v)||v<0||v>300)throw Error('Wartezeit: 0 bis 300 Sekunden');next[k]=v;}const k=prefix+'Action';if(!['ignore','notice','alarm','both'].includes(c[k]))throw Error('Ungültige Reaktion');next[k]=c[k];}
   if(Object.hasOwn(c,'watchUSB')){
    if(c.watchUSB!==this.watchUSB&&c.watchUSB!==null&&(!this.allowed||!this.hardware.usb.some(d=>d.id===c.watchUSB)))throw Error('USB-Gerät nicht mehr verfügbar. Bitte erneut auswählen.');
    next.watchUSB=c.watchUSB;
   }
   // An unrelated setting must not cancel an active countdown.
   for(const prefix of ['power','usb']){
    if(Object.keys(next).some(k=>(k.startsWith(prefix)||prefix==='usb'&&k==='watchUSB')&&next[k]!==this[k]))this.cancelTrigger(prefix);
   }
   Object.assign(this,next);this.save();this.status();return this.state();}
  if(c.op==='power'){if(!['ignore','notice','alarm','both'].includes(c.action))throw Error('Ungültiger Strom-Auslöser');this.powerAction=c.action;this.cancelPower();this.save();this.onUpdate();return this.state();}
  if(!this.allowed)throw Error('Fernsteuerung zuerst am Mac einschalten');
  if(c.op==='arm'){if(!this.child)throw Error('Helfer nicht erreichbar');if(this.blocker==null)this.blocker=powerSaveBlocker.start('prevent-app-suspension');this.armed=true;this.error=null;this.event('Diebstahlschutz armed · Displaysperre möglich · Zuklappen nicht abgesichert');}
  else if(c.op==='disarm'){this.cancelPower();this.cancelUSB();if(this.alarm)await this.audio(false);if(this.blocker!=null)powerSaveBlocker.stop(this.blocker);this.blocker=null;this.armed=false;this.event('Diebstahlschutz disarmed');}
  else if(c.op==='sound'){if(!this.armed)throw Error('Diebstahlschutz zuerst armen');await this.audio(true);}
  else if(c.op==='stop'){await this.audio(false);}
  else if(c.op==='volume'){const v=Number(c.volume);if(!Number.isFinite(v)||v<.05||v>1)throw Error('Lautstärke 5–100 %');this.volume=v;if(this.alarm)this.send({op:'audio',on:true,volume:v});}
  else if(c.op==='usb'){if(c.id!==null&&!this.hardware.usb.some(d=>d.id===c.id))throw Error('USB-Gerät nicht vorhanden');this.cancelUSB();this.watchUSB=c.id;}
  else if(c.op!=='ping')throw Error('Unbekannter Befehl');if(c.op!=='ping')this.save();this.status();return this.state();
 }
 close(){this.closing=true;clearTimeout(this.restartTimer);this.cancelPower();this.cancelUSB();if(this.blocker!=null)powerSaveBlocker.stop(this.blocker);this.send({op:'quit'});}
}
module.exports={Guard,mac,validMac,serviceUUID};
