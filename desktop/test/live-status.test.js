const {test}=require('node:test');const assert=require('node:assert/strict');
const {snapshot,recordingView}=require('../src/live-status');const {bitmap,TrayStatus}=require('../src/tray-status');
const now=100000;
const live=()=>({latest:{receivedAtMs:now,ageAtReceiptMs:200,fix:{}},internetSource:'phone-hotspot',measurement:{enabled:true,quality:{atMs:now,context:{source:'phone-hotspot'},samples:3,medianMs:80,last:{ok:true,ms:80},localJitterMs:10}},recording:true,recordingPolicy:{fresh:true}});
test('location and quality expire independently of an open recording',()=>{
 const input=live();assert.deepEqual([snapshot(input,now).quality,snapshot(input,now).location,snapshot(input,now).record],['good','live','recording']);
 assert.equal(snapshot(input,now+6000).location,'stale');assert.equal(snapshot(input,now+6000).quality,'good');
 assert.equal(snapshot(input,now+21000).quality,'unknown');assert.equal(snapshot(input,now+21000).record,'recording');
});
test('missing, mock and aged-at-receipt positions are never advertised as live',()=>{
 const input=live();input.latest.ageAtReceiptMs=6000;assert.equal(snapshot(input,now).location,'stale');
 input.latest.fix.isMock=true;assert.equal(snapshot(input,now).location,'mock');
 input.latest=null;assert.equal(snapshot(input,now).location,'missing');
});
test('old connection measurements and stopped probes do not advertise good internet',()=>{
 const input=live();input.internetSource='oebb-wifi';assert.equal(snapshot(input,now).quality,'unknown');
 input.internetSource='phone-hotspot';input.measurement.enabled=false;assert.equal(snapshot(input,now).quality,'unknown');
 input.measurement.enabled=true;input.measurement.quality.consecutiveFailures=2;assert.equal(snapshot(input,now).quality,'offline');
 input.measurement.quality.atMs=now-21000;input.measurement.exhausted=true;assert.match(snapshot(input,now).qualityLabel,/Budget|budget/);
});
test('recording pause, manual off, automatic wait and data gaps remain distinct',()=>{
 assert.equal(recordingView({paused:true},false).kind,'paused');assert.equal(recordingView({mode:'manual'},false).kind,'idle');assert.equal(recordingView({mode:'location'},false).kind,'waiting');
 const input=live();input.recordingPolicy.fresh=false;assert.match(snapshot(input,now).recordLabel,/Datenlücke/);
});
test('native tray changes only when status changes; composed bitmap keeps the logo',()=>{
 const base=Buffer.alloc(44*44*4);base[3]=255;
 const result=bitmap(base,{quality:'good',location:'live',record:'recording'});
 assert.equal(result.buffer.length,result.width*result.height*4);assert.equal(result.buffer[3],255);
 let updates=0;const tray=new TrayStatus({setImage(){updates++;},setToolTip(){}},{createFromBitmap(){return {setTemplateImage(){}};}},base);
 const input=live();input.latest.receivedAtMs=Date.now();input.measurement.quality.atMs=Date.now();tray.update(input);tray.update(input);assert.equal(updates,1);
 input.recording=false;input.recordingPolicy.paused=true;tray.update(input);assert.equal(updates,2);
});
