const test=require('node:test');
const assert=require('node:assert/strict');
const {locationFor}=require('../src/internet-source');
const {createCoverage}=require('../src/coverage');
const Q=require('../src/quality');
const fix={lat:47.25,lon:11.35};
test('Bord-GPS follows Wi-Fi, falls back and recovers without overriding manual pins',()=>{
 const t={...fix,queriedAtMs:50000,speedKmh:40};
 const auto=(src,train=t)=>locationFor('auto',src,train,51000);
 assert.equal(auto('phone-hotspot'),'phone');
 assert.equal(auto('oebb-wifi',null),'phone');
 assert.equal(auto('oebb-wifi'),'oebb');
 for(const change of [{gpsError:'timeout'},{queriedAtMs:31000},{unchangedSinceMs:1000},{lat:null}])
  assert.equal(auto('oebb-wifi',{...t,...change}),'phone');
 assert.equal(auto('oebb-wifi',{...t,unchangedSinceMs:1000,speedKmh:0}),'oebb');
 assert.equal(auto('phone-hotspot'),'phone');
 assert.equal(locationFor('phone','oebb-wifi',t,51000),'phone');
});
const testRow=(atMs,ms,c={})=>{
 const context={source:'phone-hotspot',simCarrier:'3 AT',phoneModel:'S25',provider:'23205',...c};
 const quality={atMs,context,probeFix:fix,samples:3,medianMs:ms,last:{ok:ms!==null,ms},consecutiveFailures:ms===null?2:0};
 return {type:'measurement',atMs,journey:{id:'current'},internet:{...context,quality}};
};
function aggregate(rows,opts={}){
 const c=createCoverage({aggregate:true,source:'all',...opts});c.add(rows,'original');c.add(rows,'trim');return c.result();
}
test('mean per square counts unique tests, including ongoing ride and failure, after all filters',()=>{
 const rows=[testRow(1,80),testRow(2,80),testRow(3,null),testRow(4,null,{provider:'26203'}),
  testRow(5,null,{simCarrier:'A1'}),testRow(6,null,{phoneModel:'S23'}),testRow(7,70,{source:'oebb-wifi'})];
 rows.push({...rows[0],type:'location',fix,receivedAtMs:50});
 const match=aggregate(rows,{source:'phone-hotspot',carrier:'3 AT',model:'S25',provider:'23205'});
 assert.equal(match.lines.length,1);assert.equal(match.count,3);assert.equal(match.lines[0].score,200/3);
 assert.equal(match.lines[0].color,Q.colors.fair);assert.equal(match.lines[0].latency,80);
 assert.equal(aggregate(rows,{source:'oebb-wifi'}).score,100);
 assert.equal(aggregate(rows,{carrier:'3 AT'}).count,5);
 assert.equal(aggregate(rows,{carrier:'Magenta'}).count,0);
 assert.equal(aggregate(rows).count,7);
});
test('legacy SIM only from same nearby hotspot, no guessed model, unknown tests excluded',()=>{
 const m=testRow(5000,50,{simCarrier:null,phoneModel:null});
 m.internet.quality.probeFix=null;
 const p={fix,receivedAtMs:5200,internet:{source:'phone-hotspot',provider:'23205'},network:{simCarrier:'3 AT'}};
 assert.equal(aggregate([p,m],{carrier:'3 AT',model:'Unbekannt'}).count,1);
 assert.equal(aggregate([p,m],{model:'S25'}).count,0);
 assert.equal(aggregate([p,m],{profile:'streaming'}).count,0);
 assert.equal(aggregate([{...p,receivedAtMs:15000},m]).count,0);
});
