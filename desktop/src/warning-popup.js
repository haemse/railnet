// All coordinates are Electron screen points (DIP), including Retina displays.
function popupBounds(anchor,area,{height:preferredHeight=560}={}){
 const width=Math.min(420,area.width-16),height=Math.min(preferredHeight,area.height-16);
 const center=anchor.x+anchor.width/2;
 const x=Math.round(Math.max(area.x+8,Math.min(center-width/2,area.x+area.width-width-8)));
 const y=Math.round(Math.max(area.y+4,Math.min(anchor.y+anchor.height+3,area.y+area.height-height-8)));
 return {bounds:{x,y,width,height},arrowX:Math.max(24,Math.min(width-24,center-x))};
}
class WarningPopup{
 constructor({BrowserWindow,screen,tray,preload,file,openExternal,height=560,title="RailNet · Einschränkung voraus",inactive=false}){Object.assign(this,{BrowserWindow,screen,tray,preload,file,openExternal,height,title,inactive});this.window=null;this.latest=null;this.ready=false;this.wanted=false;}
 placement(){let anchor=this.tray.getBounds();if(!anchor.width||!anchor.height){const a=this.screen.getDisplayNearestPoint(this.screen.getCursorScreenPoint()).workArea;anchor={x:a.x+a.width-40,y:a.y,width:22,height:0};}return popupBounds(anchor,this.screen.getDisplayMatching(anchor).workArea,{height:this.height});}
 show(data){
  if(data)this.latest={...data,presentedAtMs:Date.now()};if(!this.latest)return;this.wanted=true;
  if(!this.window||this.window.isDestroyed()){
   this.ready=false;const {bounds}=this.placement();const win=this.window=new this.BrowserWindow({...bounds,title:this.title,show:false,frame:false,transparent:true,hasShadow:true,resizable:false,movable:false,minimizable:false,maximizable:false,fullscreenable:false,skipTaskbar:true,alwaysOnTop:true,type:process.platform==='darwin'?'panel':undefined,webPreferences:{preload:this.preload,contextIsolation:true,nodeIntegration:false,sandbox:true}});
   win.webContents.setWindowOpenHandler(({url})=>{try{const u=new URL(url);if(u.protocol==='https:'&&['www.google.com','maps.google.com','policies.google.com'].includes(u.hostname))this.openExternal?.(url);}catch{}return {action:'deny'};});win.webContents.on('will-navigate',e=>e.preventDefault());
   win.webContents.on('did-finish-load',()=>{if(this.window!==win)return;this.ready=true;this.present();});
   win.on('blur',()=>win.hide());win.on('closed',()=>{if(this.window===win){this.window=null;this.ready=false;}});
   win.loadFile(this.file);
  }else if(this.ready)this.present();
 }
 present(){if(!this.wanted)return;const {bounds,arrowX}=this.placement();this.window.setBounds(bounds);this.window.webContents.send('warning',{...this.latest,arrowX});if(this.inactive)this.window.showInactive();else this.window.show();}
 hide(){this.wanted=false;if(this.window&&!this.window.isDestroyed())this.window.hide();}
 toggle(){if(this.window?.isVisible())this.hide();else this.show();}
}
module.exports={popupBounds,WarningPopup};
