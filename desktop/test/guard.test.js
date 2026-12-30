const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),os=require('node:os');
function fixture(){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'railnet-guard-'));fs.writeFileSync(path.join(dir,'guard-preferences.json'),JSON.stringify({allowed:false}));let blocked=false;const module={exports:{}};const sandbox={module,exports:module.exports,require:n=>n==='electron'?{powerSaveBlocker:{start:()=>{blocked=true;return 0;},isStarted:()=>blocked,stop:()=>{blocked=false;}}}:require(n),__dirname:path.resolve(__dirname,'../src'),Buffer,process,setTimeout,clearTimeout};vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../src/guard.js'),'utf8'),sandbox);const {Guard,mac}=module.exports;const guard=new Guard({app:{getPath:()=>dir},token:'a'.repeat(64),pin:'b'.repeat(64),onUpdate:()=>{}});guard.allowed=true;guard.child={stdin:{writable:true,write:()=>{}}};return {guard,mac,dir};}
test('authenticated BLE control rejects tampering and replay, including blocker id zero',async()=>{const {guard:g,mac,dir}=fixture();try{const c={nonce:g.nonce,seq:1,op:'arm',volume:'0.25'};c.mac=mac(g.token,`command|${c.nonce}|${c.seq}|${c.op}|${c.volume}`);await g.native({type:'command',value:JSON.stringify({...c,op:'sound'})});assert.equal(g.armed,false);await g.native({type:'command',value:JSON.stringify(c)});assert.equal(g.armed,true);assert.equal(g.state().awake,true);await g.command({op:'disarm'});assert.equal(g.state().awake,false);await g.native({type:'command',value:JSON.stringify(c)});assert.equal(g.armed,false);await g.command({op:'arm'});await g.command({op:'allow',enabled:false});assert.equal(g.armed,false);assert.equal(g.allowed,false);}finally{fs.rmSync(dir,{recursive:true});}});
test('late native messages cannot write back into a closed helper during quit',async()=>{const {guard:g,dir}=fixture();try{let writes=[];g.child.stdin.write=s=>writes.push(JSON.parse(s));g.close();await g.native({type:'audio',playing:false});g.status();assert.deepEqual(writes.map(x=>x.op),['quit']);}finally{fs.rmSync(dir,{recursive:true});}});
test('rejected authenticated command is acknowledged and consumes sequence; next ping succeeds',async()=>{const {guard:g,mac,dir}=fixture();try{const send=async(seq,op)=>{const c={nonce:g.nonce,seq,op,volume:'0.25'};c.mac=mac(g.token,`command|${c.nonce}|${seq}|${op}|${c.volume}`);await g.native({type:'command',value:JSON.stringify(c)});};await send(1,'sound');assert.equal(g.commandResult.ok,false);assert.match(g.commandResult.error,/Diebstahlschutz/);assert.equal(g.seq,1);await send(2,'ping');assert.equal(g.seq,2);assert.equal(g.commandResult.ok,true);assert.equal(g.state().bleConnected,true);await send(1,'arm');assert.equal(g.armed,false);}finally{g.close();fs.rmSync(dir,{recursive:true});}});
test('power trigger only reacts while armed, cancels on return and does not infer unplugging',async()=>{const {guard:g,dir}=fixture();try{g.powerAlarmSeconds=.01;g.powerAction='alarm';g.powerChanged('AC Power','Battery Power');assert.equal(g.powerDeadline,0);g.armed=true;g.hardware.power='Battery Power';let alarms=0;g.audio=async()=>{alarms++;};g.powerChanged('AC Power','Battery Power');assert.ok(g.powerDeadline);g.powerChanged('Battery Power','AC Power');await new Promise(r=>setTimeout(r,25));assert.equal(alarms,0);g.powerChanged('AC Power','Battery Power');await new Promise(r=>setTimeout(r,25));assert.equal(alarms,1);}finally{g.close();fs.rmSync(dir,{recursive:true});}});
test('BLE acknowledgment waits until an asynchronous command actually finishes',async()=>{const {guard:g,mac,dir}=fixture();try{g.armed=true;let finish;g.audio=()=>new Promise(r=>{finish=r;});const c={nonce:g.nonce,seq:3,op:'sound',volume:'0.25'};c.mac=mac(g.token,`command|${c.nonce}|${c.seq}|${c.op}|${c.volume}`);const pending=g.native({type:'command',value:JSON.stringify(c)});assert.equal(g.seq,3);assert.equal(g.ackSeq,0);finish();await pending;assert.equal(g.ackSeq,3);assert.equal(g.commandResult.ok,true);}finally{g.close();fs.rmSync(dir,{recursive:true});}});
test('configurable trigger delays persist, reject invalid inputs and cancel on disarm',async()=>{const {guard:g,dir}=fixture();try{await g.command({op:'triggers',powerGraceSeconds:27,usbGraceSeconds:5,powerAction:'notice',usbAction:'alarm'});assert.equal(g.state().powerGraceSeconds,27);assert.equal(JSON.parse(fs.readFileSync(g.file)).usbGraceSeconds,5);await assert.rejects(g.command({op:'triggers',powerGraceSeconds:-1,usbGraceSeconds:5,powerAction:'alarm',usbAction:'alarm'}));g.armed=true;g.watchUSB='usb1';g.hardware.usb=[];let alarms=0;g.audio=async()=>alarms++;g.usbAlarmSeconds=.01;g.usbRemoved({name:'Test'});g.cancelUSB();await new Promise(r=>setTimeout(r,25));assert.equal(alarms,0);g.usbRemoved({name:'Test'});await new Promise(r=>setTimeout(r,25));assert.equal(alarms,1);g.usbRemoved({name:'Test'});await g.command({op:'disarm'});assert.equal(g.state().usbDeadline,0);}finally{g.close();fs.rmSync(dir,{recursive:true});}});
test('signed BLE status fits maximum GATT attribute with rejection message',()=>{const {guard:g,dir}=fixture();try{let wire;g.child.stdin.write=s=>wire=JSON.parse(s);g.ackSeq=Date.now();g.powerDeadline=Date.now()+15000;g.notice=[Date.now(),'power'];g.commandResult={seq:g.ackSeq,ok:false,error:'ä'.repeat(48)};g.status();assert.ok(Buffer.byteLength(wire.value)<=512,Buffer.byteLength(wire.value)+' bytes');const body=JSON.parse(Buffer.from(JSON.parse(wire.value).body,'base64'));assert.equal(body.allowed,true);}finally{g.close();fs.rmSync(dir,{recursive:true});}});

test('independent notice and alarm delays, authenticated event and return cancellation',async()=>{const {guard:g,dir}=fixture();try{g.armed=true;g.hardware.power='Battery Power';g.powerAction='both';g.powerGraceSeconds=.005;g.powerAlarmSeconds=.08;let alarms=0;g.audio=async()=>alarms++;g.powerChanged('AC Power','Battery Power');await new Promise(r=>setTimeout(r,30));assert.equal(g.notice[1],'power');assert.equal(alarms,0);g.powerChanged('Battery Power','AC Power');await new Promise(r=>setTimeout(r,80));assert.equal(alarms,0);g.notice=null;g.powerChanged('AC Power','Battery Power');await new Promise(r=>setTimeout(r,110));assert.equal(g.notice[1],'power');assert.equal(alarms,1);let wire;g.child.stdin.write=s=>wire=JSON.parse(s);g.status();const body=JSON.parse(Buffer.from(JSON.parse(wire.value).body,'base64'));assert.deepEqual(body.n,Array.from(g.notice));assert.ok(Buffer.byteLength(wire.value)<=512);}finally{g.close();fs.rmSync(dir,{recursive:true});}});
test('journey commands carry a revision and compact signed status still fits GATT',async()=>{const {guard:g,dir}=fixture();try{let action;const startedAtMs=Date.now()-3600000;g.journey=()=>({phase:'running',revision:100000,startedAtMs});g.onJourney=async(op,revision)=>{action={op,revision};};await g.command({op:'journey-pause',volume:100000});assert.equal(action.op,'pause');assert.equal(action.revision,100000);g.notice=[Date.now(),'power'];g.commandResult={seq:Date.now(),ok:false,error:'Fehler'.repeat(12)};let wire;g.child.stdin.write=s=>wire=JSON.parse(s);g.status();assert.ok(Buffer.byteLength(wire.value)<=512);const decoded=JSON.parse(Buffer.from(JSON.parse(wire.value).body,'base64'));assert.equal(decoded.j[0],'running');assert.equal(decoded.j[2],startedAtMs);assert.equal(g.state().j[2],startedAtMs);assert.equal(decoded.j[1],100000);g.allowed=false;await assert.rejects(g.command({op:'journey-start',volume:100000}),/ausgeschaltet/);}finally{g.close();fs.rmSync(dir,{recursive:true});}});
test('authenticated Bluetooth acknowledgments refresh the Mac address on hotspot changes',async()=>{
 const {guard:g,mac,dir}=fixture();
 try{
  let wire,address='10.60.81.86';
  g.localAddress=()=>address;
  g.journey=()=>({phase:'running',revision:16,startedAtMs:Date.now()-400000});
  g.notice=[Date.now(),'usb'];g.child.stdin.write=s=>wire=JSON.parse(s).value;
  for(const seq of [Date.now(),Date.now()+1000]){
   const c={nonce:g.nonce,seq,op:'ping',volume:'0.25'};
   c.mac=mac(g.token,`command|${c.nonce}|${seq}|ping|0.25`);
   await g.native({type:'command',value:JSON.stringify(c)});
   assert.ok(Buffer.byteLength(wire)<=512);
   const env=JSON.parse(wire),body=JSON.parse(Buffer.from(env.body,'base64'));
   assert.equal(env.mac,mac(g.token,'status|'+env.body));
   assert.equal(body.ip,address);assert.equal(body.seq,seq);assert.equal(body.j[1],16);assert.equal(body.n[1],'usb');
   address='10.121.186.86';
  }
 }finally{g.close();fs.rmSync(dir,{recursive:true});}
});

test('trigger edits validate USB before applying and keep independent countdowns',async()=>{
 const {guard:g,dir}=fixture();
 try{
  g.hardware.usb=[{id:'dev',name:'USB'}];
  const options={op:'triggers',watchUSB:'dev',usbAction:'both',usbGraceSeconds:4,usbAlarmSeconds:20,powerAction:'alarm',powerGraceSeconds:5,powerAlarmSeconds:30};
  await g.command(options);
  assert.equal(g.watchUSB,'dev');
  g.powerDeadline=9000;g.usbDeadline=8000;
  await assert.rejects(g.command({...options,watchUSB:'gone',powerAction:'ignore'}));
  assert.equal(g.powerAction,'alarm');assert.equal(g.watchUSB,'dev');
  assert.equal(g.powerDeadline,9000);assert.equal(g.usbDeadline,8000);
  await g.command({...options,usbAlarmSeconds:10});
  assert.equal(g.usbDeadline,0);assert.equal(g.powerDeadline,9000);
  g.usbDeadline=8000;
  await g.command({...options,usbAlarmSeconds:10,powerAlarmSeconds:15});
  assert.equal(g.usbDeadline,8000);assert.equal(g.powerDeadline,0);
  await g.command({...options,watchUSB:null});assert.equal(g.watchUSB,null);
 }finally{g.close();fs.rmSync(dir,{recursive:true});}
});
