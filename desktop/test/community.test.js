const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { Community, sampleFor } = require('../src/community');
const { randomUUID } = require('node:crypto');

function location() {
  const now = Date.now();
  const fix = {lat:48.2,lon:16.3,accuracyM:5};
  return {fix, receivedAtMs:now, ageAtReceiptMs:20, internet:{quality:{
    atMs:now, probeFix:fix, samples:3, medianMs:150, jitterMs:10, consecutiveFailures:0, failureRate:0,
    last:{ok:true,ms:150},context:{source:'phone-hotspot',hotspotVerified:true,networkCode:'23205',phoneModel:'Example A'}
  }}};
}

test('consent, invitation, offline queue, viewer mode and deletion', async () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'railnet-community-'));
  const c = new Community(path.join(folder, 'config.json'), {});
  const calls = [];
  const server = http.createServer(async (req,res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = chunks.length ? JSON.parse(Buffer.concat(chunks)) : null;
    calls.push({url:req.url, method:req.method, body});
    const result = req.url === '/v2/enroll' ? {enrolled:true} : req.method === 'DELETE' ? {deleted:true} :
      {accepted:body.samples.map(row=>row.id),rejected:[],retry:[]};
    res.end(JSON.stringify(result));
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  try {
    const url = 'http://127.0.0.1:' + server.address().port;
    const evidence = {railDistanceM:12};
    c.add(location(),evidence);
    assert.equal(c.state().queued,0);
    assert.equal(c.state().model,true);
    assert.equal(c.state().provider,true);
    await c.configure({mode:'contributor',url});
    c.add(location(),evidence);
    assert.equal(c.state().queued,0);
    await c.configure({mode:'contributor',url,invite:'a'.repeat(64),precise:false});
    c.add(location(),evidence,randomUUID());
    assert.equal(c.state().queued,1);
    assert.equal(c.data.queue[0].phoneModel,'Example A');
    assert.equal(c.data.queue[0].provider,'23205');
    await c.configure({mode:'contributor',url,model:false,provider:false});
    const restored = new Community(c.file,{});
    assert.equal(restored.state().queued,1);
    await restored.sync();
    assert.equal(restored.state().queued,0);
    const upload = calls.at(-1).body;
    assert.equal(upload.precise,true);
    assert.equal(upload.samples[0].lat,48.2);
    assert.equal(upload.samples[0].trackStep,1);
    assert.equal(upload.samples[0].phoneModel,undefined);
    assert.equal(upload.samples[0].provider,'unknown');
    await restored.configure({mode:'viewer',url});
    restored.add(location(),evidence);
    await restored.sync();
    assert.equal(calls.length,2);
    await restored.erase();
    assert.equal(calls.at(-1).method,'DELETE');
    assert.equal(restored.state().enrolled,false);
  } finally { c.close(); server.close(); fs.rmSync(folder,{force:true,recursive:true}); }
});

test('measurement away from a rail route is skipped and optional fields are gated', () => {
  const p = location();
  assert.equal(sampleFor({...p,railEvidence:{railDistanceM:500}},{precise:true}),null);
  const s = sampleFor({...p,railEvidence:{railDistanceM:20}},{model:true,provider:true});
  assert.equal(s.lat,48.2);
  assert.equal(s.lon,16.3);
  assert.equal(s.phoneModel,'Example A');
  assert.equal(s.provider,'23205');
});

test('upgrading a raster-only contribution requires confirmation and keeps the pilot enrollment', async t => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'railnet-consent-'));
  t.after(() => fs.rmSync(folder,{force:true,recursive:true}));
  const file = path.join(folder, 'config.json');
  const url = 'http://127.0.0.1:48486';
  const token = 'b'.repeat(64);
  fs.writeFileSync(file, JSON.stringify({version:2,mode:'contributor',url,token,enrolled:true,
    precise:false,model:false,provider:false,queue:[{cell:'123:456'}]}));
  const c = new Community(file,{});
  c.add(location(),{railDistanceM:12},randomUUID());
  assert.equal(c.state().queued,0);
  assert.equal(c.state().onboarded,false);
  assert.equal(c.state().needsConfirmation,true);
  await c.configure({mode:'contributor',url});
  assert.equal(c.state().enrolled,true);
  assert.equal(c.data.token,token);
  assert.equal(c.state().model,false);
  assert.equal(c.state().provider,false);
  c.add(location(),{railDistanceM:12},randomUUID());
  assert.equal(c.data.queue[0].lat,48.2);
});
