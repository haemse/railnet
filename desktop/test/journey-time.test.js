const test=require('node:test'),assert=require('node:assert/strict');
const {duration}=require('../src/journey-time');
test('journey duration includes pause time and remains readable past midnight',()=>{
 assert.equal(duration(125000),'00:02:05');
 assert.equal(duration(25*3600000+61000),'25:01:01');
 assert.equal(duration(-1000),'00:00:00');
});
