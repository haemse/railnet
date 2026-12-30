const fs=require('node:fs'),crypto=require('node:crypto'),path=require('node:path');
class SuggestionPolicy {
 constructor({file,clock=Date.now,onSuggest=()=>{},onClear=()=>{}}){Object.assign(this,{file,clock,onSuggest,onClear});this.data={notified:false,lastSeen:0,snoozeUntil:0};this.current=null;this.absentSince=null;this.lastAbsent=null;try{Object.assign(this.data,JSON.parse(fs.readFileSync(file)));}catch{}}
 save(){if(this.file)fs.writeFileSync(this.file,JSON.stringify(this.data),{mode:0o600});}
 clear(){this.current=null;this.onClear();}
 dismiss(){this.data.notified=true;this.data.snoozeUntil=this.clock()+30*60000;this.save();this.clear();}
 pending(){return this.current&&this.clock()-this.current.seenAtMs<5*60000?this.current:null;}
 observe(scan,{enabled,phase,revision,autoArm}){
  if(!enabled||phase!=='idle'){this.clear();return;}
  if(scan.status!=='ok')return;
  const now=this.clock();
  if(scan.visible!==true){
   this.clear();if(this.lastAbsent==null||now-this.lastAbsent>5*60000)this.absentSince=now;this.lastAbsent=now;
   if(now-this.absentSince>=10*60000&&this.data.notified){this.data.notified=false;this.save();}return;
  }
  this.absentSince=this.lastAbsent=null;
  // A long app shutdown is a new encounter; short restarts cannot re-show the prompt.
  if(now-this.data.lastSeen>4*3600000)this.data.notified=false;
  this.data.lastSeen=now;
  if(this.current)this.current.seenAtMs=now;
  if(!this.data.notified&&now>=this.data.snoozeUntil){
   this.data.notified=true;this.current={id:crypto.randomUUID(),revision,seenAtMs:now,connected:scan.connected===true,autoArm};this.onSuggest(this.current);
  }
  this.save();
 }
}
class WifiMonitor {
 constructor({app,onUpdate,native,intervalMs=120000}){Object.assign(this,{app,onUpdate,native});this.enabled=false;this.snapshot={status:'paused'};this.closed=false;this.lastScan=0;this.generation=0;this.busy=false;this.timer=setInterval(()=>this.scan(),intervalMs);this.timer.unref();}
 binding(){if(!this.native){const file=this.app.isPackaged?path.join(process.resourcesPath,'wifi-permission.node'):path.join(__dirname,'../native/bin/wifi-permission.node');this.native=require(file);}return this.native;}
 state(){return this.snapshot;}
 update(value){this.snapshot={...value,atMs:Date.now()};this.onUpdate(this.snapshot);}
 configure(enabled){if(this.enabled===enabled)return;this.enabled=enabled;this.generation++;if(enabled){this.lastScan=0;this.scan();}else{clearInterval(this.permissionPoll);this.update({status:'paused'});}}
 authorize(){const native=this.binding();native.authorize();clearInterval(this.permissionPoll);let tries=0;this.permissionPoll=setInterval(()=>{if(this.closed||!this.enabled||++tries>120){clearInterval(this.permissionPoll);return;}const value=native.status();if(value.status!=='permission-needed'){clearInterval(this.permissionPoll);if(value.status==='authorized'){this.lastScan=0;this.scan();}else this.update(value);}},1000);this.permissionPoll.unref();}
 async scan(){if(this.closed||!this.enabled||this.busy||Date.now()-this.lastScan<30000)return;this.lastScan=Date.now();this.busy=true;const revision=this.generation;try{const native=this.binding(),permission=native.status();if(permission.status!=='authorized'){this.update(permission);return;}this.update({status:'scanning'});const value=await native.scan();if(this.enabled&&!this.closed&&revision===this.generation)this.update(value);}catch{if(this.enabled&&!this.closed)this.update({status:'unavailable'});}finally{this.busy=false;}}
 close(){this.closed=true;clearInterval(this.timer);clearInterval(this.permissionPoll);}
}
module.exports={SuggestionPolicy,WifiMonitor};
