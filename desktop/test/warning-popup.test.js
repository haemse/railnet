const test=require('node:test'),assert=require('node:assert/strict');const {popupBounds,WarningPopup}=require('../src/warning-popup');
test('tray popup anchors beneath icon and stays inside each display work area',()=>{
 for(const area of [{x:0,y:38,width:1512,height:900},{x:-1920,y:24,width:1920,height:1056},{x:0,y:-1056,width:1920,height:1032}])for(const offset of [0,area.width/2,area.width-22]){
  const a={x:area.x+offset,y:area.y-24,width:22,height:24};const {bounds:b,arrowX}=popupBounds(a,area);assert.equal(b.width,420);assert.ok(b.x>=area.x);assert.ok(b.x+b.width<=area.x+area.width);assert.ok(b.y>=a.y+a.height);assert.ok(b.y+b.height<=area.y+area.height);assert.ok(arrowX>=24&&arrowX<=b.width-24);
 }
});
test('popup reuses loaded window, updates latest warning during load, hides on blur and reopens',()=>{
 const instances=[];class Window{constructor(options){this.options=options;this.events={};this.sent=[];this.visible=false;this.webContents={on:(event,fn)=>this.events[event]=fn,setWindowOpenHandler(){},send:(type,p)=>this.sent.push({type,p})};instances.push(this);}on(event,fn){this.events[event]=fn;}loadFile(){}isDestroyed(){return false;}setBounds(b){this.bounds=b;}show(){this.visible=true;}hide(){this.visible=false;}isVisible(){return this.visible;}}
 const area={x:0,y:38,width:1512,height:900};let x=800;const popup=new WarningPopup({BrowserWindow:Window,screen:{getDisplayMatching:()=>({workArea:area})},tray:{getBounds:()=>({x,y:0,width:22,height:38})},file:'warning.html',preload:'preload.js'});
 popup.show({id:1});popup.show({id:2});assert.equal(instances.length,1);const win=instances[0];assert.equal(win.options.frame,false);assert.equal(win.options.show,false);win.events['did-finish-load']();assert.equal(win.sent.at(-1).p.id,2);assert.equal(win.visible,true);win.events.blur();assert.equal(win.visible,false);x=1300;popup.toggle();assert.equal(win.visible,true);assert.ok(win.bounds.x>800);popup.toggle();assert.equal(win.visible,false);
});
test('dismissed popup cannot reappear after delayed loading; automatic suggestion does not take focus',()=>{
 let win;class Window{constructor(){win=this;this.events={};this.webContents={on:(k,f)=>this.events[k]=f,setWindowOpenHandler(){},send(){}};}on(k,f){this.events[k]=f;}loadFile(){}isDestroyed(){return false;}setBounds(){}show(){this.active=true;}showInactive(){this.inactive=true;}hide(){this.inactive=false;}}
 const popup=new WarningPopup({BrowserWindow:Window,screen:{getDisplayMatching:()=>({workArea:{x:0,y:38,width:1512,height:900}})},tray:{getBounds:()=>({x:800,y:0,width:22,height:38})},height:360,inactive:true});
 popup.show({id:1});popup.hide();win.events['did-finish-load']();assert.equal(win.inactive,false);assert.equal(win.active,undefined);popup.show({id:2});assert.equal(win.inactive,true);assert.equal(win.active,undefined);
});
