const test=require('node:test');
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const {decide}=require('../src/internet-source');
const {Coverage}=require('../src/coverage');
const Q=require('../src/quality');
const {LocationStore}=require('../src/model');
const {decode}=require('../src/ble-position');

test('Roaming with Android VPN, lost route, OEBB and known hotspot without IP peer',()=>{
 const route={interface:'en0',gateway:'192.168.10.1'};
 const source=opts=>decide({route,phoneCellular:false,...opts}).source;
 assert.equal(source({phonePeer:route.gateway}),'phone-hotspot');
 assert.equal(source({route:null,knownHotspot:true}),'unknown');
 assert.equal(source({connected:{interface:'en0',name:'OEBB'},phonePeer:route.gateway}),'oebb-wifi');
 assert.equal(source({connected:{interface:'en0',name:'Test'},knownHotspot:true}),'phone-hotspot');
 assert.equal(source({connected:{interface:'en1',name:'Test'},knownHotspot:true}),'unknown');
});
test('BLE packets are bound to journey, device and ping, deduplicated against IP',()=>{
 const token='01'.repeat(32),aad='command|test|1|ping|0.25',iv=Buffer.alloc(12,1),device='00000000-0000-0000-0000-000000000000';
 const plain=Buffer.alloc(101);
 plain.writeBigInt64BE(4n);plain.writeBigInt64BE(42n,40);plain.writeBigInt64BE(5000n,48);plain.writeBigInt64BE(4800n,56);
 plain.writeDoubleBE(48,68);plain.writeDoubleBE(16,76);plain.writeFloatBE(10,84);
 const cipher=crypto.createCipheriv('aes-256-gcm',crypto.createHash('sha256').update('railnet-gps-v1:'+token).digest(),iv);
 cipher.setAAD(Buffer.from(aad));
 const packet=Buffer.concat([iv,cipher.update(plain),cipher.update(Buffer.from('["23205",false,"LTE","232","05",101,502,-88,100,20]')),cipher.final(),cipher.getAuthTag()]).toString('base64url');
 const j={revision:4,phase:'running'},p=decode(token,aad,packet,j,device),store=new LocationStore();
 assert.equal(store.accept(p,5200).network.radio.servingCells[0].cellId,502);
 assert.equal(store.accept(p,5400),null);
 assert.equal(decode(token,aad,packet,{...j,phase:'paused'},device),null);
 assert.equal(decode(token,aad,packet,{...j,revision:5},device),null);
 assert.equal(decode(token,aad,packet,j,'other'),null);
 assert.throws(()=>decode(token,'other',packet,j,device));
});
function ride(trip,at,ms,provider='23205'){
 const q={context:{source:'phone-hotspot',provider},atMs:at,last:{ok:true,ms},medianMs:ms,localJitterMs:10,samples:3};
 return [0,1,2].map(n=>({receivedAtMs:at+n*1000,journey:{id:trip},fix:{lat:48.0001+n*.0001,lon:16,accuracyM:5},internet:{quality:q}}));
}
test('historical overlay excludes active journey, filters providers and counts original probes only once',()=>{
 const c=new Coverage({source:'phone-hotspot',provider:'23205',excludeJourney:'now'});
 for(const trip of [ride('now',1000,850),ride('old',9000,110),ride('old',9000,110),ride('second',14000,920),ride('foreign',22000,170,'26203')])c.add(trip,'file');
 const {lines,rides}=c.result();
 assert.equal(rides,2);assert.equal(lines.length,1);assert.equal(lines[0].count,2);assert.equal(lines[0].kind,'poor');
});
test('the same stored HTTPS data can be evaluated under multiple profiles without modification',()=>{
 const rows=ride('old',9000,110),before=JSON.stringify(rows);
 assert.equal(Q.segments(rows,'interactive',true)[0].kind,'good');
 assert.deepEqual(Q.segments(rows,'interactive',true)[0].indices,[1,2]);
 assert.equal(Q.segments(rows,'streaming')[0].kind,'unknown');
 assert.equal(JSON.stringify(rows),before);
});
