const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {Recordings}=require('../src/recordings'),{confirmDelete}=require('../src/archive-delete');
function fixture(t){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'railnet-delete-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));const recordings=new Recordings(dir),id=recordings.start();recordings.append({type:'event',atMs:Date.now(),event:'keyboard-test'});recordings.stop();return {recordings,id};}
test('cancel preserves recording; Enter default confirms only reversible deletion',async t=>{
 const {recordings:r,id}=fixture(t);
 assert.equal(await confirmDelete(r,id,async options=>{assert.equal(options.defaultId,1);assert.equal(options.cancelId,0);return {response:0};}),false);
 assert.equal(r.list().length,1);assert.equal(r.list(true).length,0);
 assert.equal(await confirmDelete(r,id,async()=>({response:1})),true);
 assert.equal(r.list().length,0);assert.equal(r.list(true)[0].id,id);
 r.restore(id);assert.equal(r.read(id)[0].event,'keyboard-test');
});
test('recording that becomes active while confirmation is open cannot be removed',async t=>{
 const {recordings:r,id}=fixture(t);
 await assert.rejects(confirmDelete(r,id,async()=>{r.active=id;return {response:1};}),/Laufende/);
 assert.equal(r.list().length,1);assert.equal(r.list(true).length,0);
});
