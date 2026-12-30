const fs=require('node:fs');
const MODES={google:['map','terrain','satellite','hybrid','3d'],osm:['map'],basemap:['map','gray','terrain','satellite','hybrid']};
function name(value,fallback){return typeof value==='string'&&value.trim()?value.replace(/[\u0000-\u001f\u007f]/g,'').trim().slice(0,60)||fallback:fallback;}
class Preferences {
  constructor(file){this.file=file;let saved={};try{saved=JSON.parse(fs.readFileSync(file,'utf8'));}catch{}
    this.value={notebookName:name(saved.notebookName,'Mein MacBook'),provider:'osm',mapMode:'map',internetSource:'unknown',hotspots:[],preferBle:false,devices:[],activeDevice:null,recordingMode:'location',recordingPaused:false,locationMode:'auto',locationSource:'phone',journeyAutoArm:true,wifiSuggestions:true,recordingsDirectory:null};
    this.update(saved,false);
    if(Array.isArray(saved.devices))this.value.devices=saved.devices.filter(d=>d&&typeof d.id==='string'&&/^(legacy|[a-f0-9-]{36})$/.test(d.id)).slice(0,20).map(d=>({id:d.id,name:name(d.name,'Android-Handy')}));
    this.value.activeDevice=this.value.devices.some(d=>d.id===saved.activeDevice)?saved.activeDevice:null;
  }
  save(){fs.writeFileSync(this.file,JSON.stringify(this.value,null,2),{mode:0o600});}
  update(v,save=true){
    if(['auto','phone','oebb'].includes(v.locationMode))this.value.locationMode=v.locationMode;
    if(['phone','oebb'].includes(v.locationSource))this.value.locationSource=v.locationSource;
    if(Array.isArray(v.hotspots))this.value.hotspots=v.hotspots.filter(k=>/^[0-9a-f]{64}$/.test(k)).slice(0,20);
    if(typeof v.preferBle==='boolean')this.value.preferBle=v.preferBle;
    if(typeof v.wifiSuggestions==='boolean')this.value.wifiSuggestions=v.wifiSuggestions;
    if(typeof v.journeyAutoArm==='boolean')this.value.journeyAutoArm=v.journeyAutoArm;
    if(typeof v.recordingsDirectory==='string'&&require('node:path').isAbsolute(v.recordingsDirectory))this.value.recordingsDirectory=v.recordingsDirectory;
    if(['location','train','manual'].includes(v.recordingMode))this.value.recordingMode=v.recordingMode;
    if(typeof v.recordingPaused==='boolean')this.value.recordingPaused=v.recordingPaused;
    if(v.notebookName!==undefined)this.value.notebookName=name(v.notebookName,'Mein MacBook');
    if(MODES[v.provider]){this.value.provider=v.provider;this.value.mapMode=MODES[v.provider].includes(v.mapMode)?v.mapMode:'map';}
    if(['unknown','phone-hotspot','oebb-wifi','other'].includes(v.internetSource))this.value.internetSource=v.internetSource;
    if(save)this.save();return this.value;
  }
  observe(device){const d=device||{id:'legacy',name:'S25 Ultra'};let existing=this.value.devices.find(x=>x.id===d.id);
    if(!existing){const legacy=this.value.devices.find(x=>x.id==='legacy');if(legacy&&d.id!=='legacy'){legacy.id=d.id;existing=legacy;if(this.value.activeDevice==='legacy')this.value.activeDevice=d.id;}
      else {if(this.value.devices.length>=20)throw Error('Gerätelimit erreicht');existing={id:d.id,name:name(d.name,'Android-Handy')};this.value.devices.push(existing);}
      if(!this.value.activeDevice)this.value.activeDevice=d.id;this.save();}
    return {device:existing,active:this.value.activeDevice===existing.id};
  }
  rename(id,label){const d=this.value.devices.find(x=>x.id===id);if(!d)throw Error('Gerät nicht gefunden');d.name=name(label,d.name);this.save();}
  select(id){if(!this.value.devices.some(x=>x.id===id))throw Error('Gerät nicht gefunden');this.value.activeDevice=id;this.save();}
}
module.exports={Preferences,MODES,name};
