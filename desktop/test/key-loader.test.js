const {test}=require('node:test');
const assert=require('node:assert/strict');
const {KeyLoader}=require('../src/key-loader');
test('pending Keychain access leaves the event loop available',async()=>{
 const loader=new KeyLoader();let finish,applied=false;
 const task=loader.load(()=>Buffer.from('ciphertext'),()=>new Promise(r=>finish=r),()=>applied=true,assert.fail);
 await new Promise(r=>setImmediate(r));assert.equal(applied,false);
 finish({result:'test-key'});await task;assert.equal(applied,true);
});
test('clearing or replacing a key discards a stale load',async()=>{
 const loader=new KeyLoader();let finish,applied=false;
 const task=loader.load(()=>Buffer.from('ciphertext'),()=>new Promise(r=>finish=r),()=>applied=true,assert.fail);
 loader.cancel();finish({result:'old-key'});await task;assert.equal(applied,false);
});
test('failed decryption reports the error without modifying ciphertext',async()=>{
 const loader=new KeyLoader(),ciphertext=Buffer.from('ciphertext');let reported=false;
 await loader.load(()=>ciphertext,async()=>{throw Error('locked');},assert.fail,()=>reported=true);
 assert.equal(reported,true);assert.equal(ciphertext.toString(),'ciphertext');
});
