const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const src=name=>fs.readFileSync(path.join(__dirname,'../src',name),'utf8');
test('protection controls appear once inside the header and help targets exist',()=>{
 const html=src('index.html'),header=html.slice(0,html.indexOf('</header>'));
 const ids=[...html.matchAll(/ id="([^"]+)"/g)].map(m=>m[1]);
 for(const id of ids.filter(v=>v.startsWith('guard-')||v==='journey-auto-arm')){
  assert.equal(ids.filter(v=>v===id).length,1,id);
  if(id!=='guard-settings-open')assert.ok(header.includes('id="'+id+'"'),id);
 }
 for(const [,id] of src('help.js').matchAll(/'([a-z-]+)':/g))assert.ok(ids.includes(id),id);
});
test('editing reaction and time survives live guard updates and discard restores saved values',()=>{
 const fields={},window={};
 function field(id){return fields[id]??={value:'',addEventListener(key,fn){this[key]=fn;},replaceChildren(){},closest(){return {};}};}
 vm.runInNewContext(src('guard-panel.js'),{window,document:{getElementById:field},Option:class {}});
 const g={hardware:{usb:[]},allowed:true,powerAction:'notice',usbAction:'ignore',powerGraceSeconds:15,powerAlarmSeconds:22,volume:.5};
 window.renderGuard(g);
 assert.equal(field('guard-power-alarm-delay').disabled,true);
 field('guard-power').value='both';field('guard-triggers').input();
 field('guard-power-delay').value='42';field('guard-triggers').input();
 window.renderGuard({...g,volume:.6});
 assert.equal(field('guard-power-delay').value,'42');
 assert.equal(field('guard-power-alarm-delay').disabled,false);
 assert.equal(field('guard-volume').value,60);
 field('guard-discard').onclick();
 assert.equal(field('guard-power-delay').value,15);
 assert.equal(field('guard-power').value,'notice');
 assert.equal(field('guard-pending').hidden,true);
});
