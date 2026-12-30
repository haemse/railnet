const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {Oebb}=require('../src/oebb');
test('OEBB speed and GPS are independent, zero speed is valid and an old Wi-Fi reply is discarded',async t=>{
 let enabled=false,gps={value:{Latitude:48,Longitude:16}},speed={value:0};
 const results=[],calls=[];
 const board=new Oebb(()=>enabled,()=>null,r=>results.push(r),key=>{
  calls.push(key);return key==='gps'?gps:speed;
 });
 t.after(()=>board.close());
 await board.tick();assert.equal(calls.length,0);
 enabled=true;await board.tick();
 assert.deepEqual(calls,['gps','speed']);assert.equal(board.latest.lat,48);assert.equal(board.latest.speedKmh,0);
 gps={error:'timeout'};speed={value:152.5};await board.tick();
 assert.equal(board.latest.lat,null);assert.equal(board.latest.speedKmh,152.5);
 gps={value:{Latitude:'48.2',Longitude:'16.4'}};speed={value:''};await board.tick();
 assert.equal(board.latest.speedKmh,null);assert.equal(board.latest.speedError,'invalid-data');assert.equal(board.latest.lon,16.4);
 const pending=board.tick();board.reset();await pending;
 assert.equal(board.latest,null);assert.equal(results.length,3);
});
test('3D cell overlay uses MarkerElement options and can retry the same rows after a failure',()=>{
 const notices=[],markers=[];
 class Marker{
  constructor(opts){
   for(const name in opts)assert.ok(['position','altitudeMode','anchorLeft','anchorTop','title'].includes(name));
  }
  append(){} remove(){markers.splice(markers.indexOf(this),1);}
 }
 const context={window:{addEventListener(){}},document:{addEventListener(){},createElement(){return {style:{}};}},
  Marker,notices,markers};
 vm.createContext(context);
 vm.runInContext(fs.readFileSync(path.join(__dirname,'../src/google-map.js'),'utf8'),context);
 const run=code=>vm.runInContext(code,context);
 run("current='3d';map3d={append(m){markers.push(m)}};Marker3D=Marker;channel={postMessage(m){notices.push(m)}};towerRows=[{lat:48,lon:16}];drawTowers()");
 assert.equal(markers.length,1);assert.equal(notices.length,0);
 run("Marker3D=class{constructor(){throw Error('test')}};towerRows=[{lat:47,lon:15}];drawTowers()");
 assert.equal(markers.length,1);assert.equal(notices[0].type,'tower-warning');
 run("Marker3D=Marker;drawTowers();drawTowers()");
 assert.equal(markers.length,1);assert.equal(notices.at(-1).message,'');
});
