const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('rail',{
 coverage:opts=>ipcRenderer.invoke('coverage',opts),
 journey:c=>ipcRenderer.invoke('journey-command',c),journeyDismiss:()=>ipcRenderer.invoke('journey-dismiss'),journeyConfirmEnd:(revision,atMs)=>ipcRenderer.invoke('journey-confirm-end',revision,atMs),recordingsFolderOpen:()=>ipcRenderer.invoke('recordings-folder-open'),recordingsFolderSelect:()=>ipcRenderer.invoke('recordings-folder-select'),
  wifiAuthorize:()=>ipcRenderer.invoke('wifi-authorize'),wifiScan:()=>ipcRenderer.invoke('wifi-scan'),wifiDemo:()=>ipcRenderer.invoke('wifi-demo'),wifiSuggestion:c=>ipcRenderer.invoke('wifi-suggestion',c),
  warningMain:()=>ipcRenderer.invoke('warning-main'),
  warningDemo:()=>ipcRenderer.invoke('warning-demo'),
  towersUpdate:()=>ipcRenderer.invoke('towers-update'),towersOptions:c=>ipcRenderer.invoke('towers-options',c),
  towers:()=>ipcRenderer.invoke('towers-state'),towersToggle:on=>ipcRenderer.invoke('towers-toggle',on),towersLoad:()=>ipcRenderer.invoke('towers-load'),towersImport:()=>ipcRenderer.invoke('towers-import'),
  recordingImport:()=>ipcRenderer.invoke('recording-import'),
  measurementSettings:c=>ipcRenderer.invoke('measurement-settings',c),
  measurement:v=>ipcRenderer.invoke('measurement',v),recordings:deleted=>ipcRenderer.invoke('recordings',deleted),recordingRead:(id,deleted)=>ipcRenderer.invoke('recording-read',id,deleted),recordingTrim:(id,start,end)=>ipcRenderer.invoke('recording-trim',id,start,end),recordingRestore:id=>ipcRenderer.invoke('recording-restore',id),recordingExport:(id,format)=>ipcRenderer.invoke('recording-export',id,format),recordingRoute:id=>ipcRenderer.invoke('recording-route',id),recordingDelete:id=>ipcRenderer.invoke('recording-delete',id),routeClear:()=>ipcRenderer.invoke('route-clear'),community:c=>ipcRenderer.invoke('community',c),communitySync:()=>ipcRenderer.invoke('community-sync'),communityErase:()=>ipcRenderer.invoke('community-erase'),communityCoverage:fix=>ipcRenderer.invoke('community-coverage',fix),guard:c=>ipcRenderer.invoke('guard-command',c),onWarning:fn=>ipcRenderer.on('warning',(_,p)=>fn(p)),warningClose:()=>ipcRenderer.invoke('warning-close'),
  preferences:v=>ipcRenderer.invoke('preferences',v),renameDevice:(id,name)=>ipcRenderer.invoke('rename-device',id,name),selectDevice:id=>ipcRenderer.invoke('select-device',id),
  googleSave:key=>ipcRenderer.invoke('google-save',key),googleClear:()=>ipcRenderer.invoke('google-clear'),googleConfig:()=>ipcRenderer.invoke('google-config'),googleCreated:sku=>ipcRenderer.invoke('google-created',sku),onGoogleChanged:fn=>ipcRenderer.on('google-changed',(_,s)=>fn(s)),onGoogleUsage:fn=>ipcRenderer.on('google-usage',(_,s)=>fn(s)),
  state:()=>ipcRenderer.invoke('state'),pair:address=>ipcRenderer.invoke('pair',address),internet:source=>ipcRenderer.invoke('internet',source),recordingSettings:v=>ipcRenderer.invoke('recording-settings',v),trainConfirm:v=>ipcRenderer.invoke('train-confirm',v),record:()=>ipcRenderer.invoke('record'),clear:()=>ipcRenderer.invoke('clear'),external:url=>ipcRenderer.invoke('external',url),
  onLocation:fn=>ipcRenderer.on('location',(_,p)=>fn(p)),onStatus:fn=>ipcRenderer.on('status',(_,p)=>fn(p)),onReset:fn=>ipcRenderer.on('reset',()=>fn())
});
