(()=>{
 const el=id=>document.getElementById(id);
 const panel=el('guard-panel'),form=el('guard-triggers'),usb=el('guard-usb');
 const action=k=>el(k==='power'?'guard-power':'guard-usb-action');
 const delay=(k,alarm)=>el('guard-'+k+(alarm?'-alarm':'')+'-delay');
 const feedback=el('guard-trigger-feedback');
 let current,dirty=false,saving=false,usbList='',volumeBusy=false,dragging=false;
 function fail(error){
  el('guard-error').textContent=error.message||String(error);
  el('guard-error').hidden=false;
 }
 async function command(c){
  el('guard-error').hidden=true;
  try{render(await window.rail.guard(c));}
  catch(e){fail(e);if(current)render(current);}
 }
 function devices(g){
  const value=dirty?usb.value:g.watchUSB||'';
  const list=g.hardware.usb.slice().sort((a,b)=>a.name.localeCompare(b.name));
  const signature=JSON.stringify([list,value&& !list.some(d=>d.id===value)?value:'']);
  if(usbList===signature){if(!dirty&&usb.value!==value)usb.value=value;return;}
  usbList=signature;
  usb.replaceChildren(new Option('Kein Gerät',''),...list.map(d=>new Option(d.name,d.id)));
  if(value&&!list.some(d=>d.id===value))usb.add(new Option('Gerät nicht mehr erkannt',value));
  usb.value=value;
 }
 function syncFields(g){
  devices(g);
  for(const k of ['power','usb']){
   if(!dirty){
    action(k).value=g[k+'Action'];
    delay(k,false).value=g[k+'GraceSeconds'];
    delay(k,true).value=g[k+'AlarmSeconds'];
   }
   const mode=action(k).value;
   delay(k,false).disabled=!['notice','both'].includes(mode);
   delay(k,true).disabled=!['alarm','both'].includes(mode);
   for(const input of [delay(k,false),delay(k,true)])input.closest('label').hidden=input.disabled;
   action(k).disabled=k==='usb'&&!usb.value;
   if(action(k).disabled)for(const input of [delay(k,false),delay(k,true)]){
    input.disabled=true;input.closest('label').hidden=true;
   }
   const selected=g[k+'Action'],notice='Hinweis '+g[k+'GraceSeconds']+' s',alarm='Alarm '+g[k+'AlarmSeconds']+' s';
   const label={ignore:'Aus',notice,alarm,both:notice+' · '+alarm}[selected];
   el('guard-'+k+'-summary').textContent=k==='usb'&&!g.watchUSB?'Kein Gerät':label;
  }
  const selection=usb.value;
  el('guard-pending').hidden=!dirty;
  if(!dirty&&selection&&!g.hardware.usb.some(d=>d.id===selection))el('guard-usb-summary').textContent='Gerät fehlt';
  el('guard-triggers-save').disabled=saving;
  el('guard-discard').disabled=saving;
  el('guard-settings-summary').textContent=dirty?'Änderungen noch nicht gespeichert. Die Anzeige zeigt die bisherigen Regeln.':
   !g.armed?'Die Regeln gelten erst bei aktivem Schutz.':
   g.powerAction==='ignore'&&(!g.watchUSB||g.usbAction==='ignore')?'Keine automatische Reaktion. Du kannst den Alarm am verbundenen Handy starten.':
   'Hinweise erscheinen am Mac und bei Verbindung am Handy. Der Alarm ertönt am Mac.';
 }
 function render(g){
  current=g;
  const n=g.notice;
  el('guard-notice').hidden=!n;
  if(n)el('guard-notice').textContent=new Date(n[0]).toLocaleTimeString('de-AT')+' · '+(n[1]==='power'?'Stromversorgung unterbrochen · Ursache unbekannt':'Überwachtes USB-Gerät nicht mehr erkannt');
  el('guard-heading').textContent=g.alarm?'Alarm läuft':g.armed?'Schutz aktiv':'Schutz inaktiv';
  el('guard-state').textContent=g.error||(!g.allowed?'Fernsteuerung zuerst erlauben':g.armed?(g.awake?'Mac bleibt bei Sperre wach':'Wachhalten nicht bestätigt'):'Keine automatische Reaktion');
  el('guard-auto').checked=g.autoReconnect;
  el('guard-auto').disabled=!g.allowed;
  el('journey-auto-arm').disabled=!g.allowed;
  el('guard-link').textContent=!g.allowed?'Aus':g.bleConnected&&g.ipConnected?'Bluetooth + WLAN':g.bleConnected?'Bluetooth':g.ipConnected?'WLAN':'Handy getrennt';
  el('guard-remote-info').textContent=g.allowed?'Das gekoppelte Handy kann Schutz, Alarm und Fahrt steuern. Ausschalten beendet auch den aktiven Schutz.':'Erlaube die Fernsteuerung, um den Schutz zu aktivieren und das Notebook per Handy zu steuern.';
  el('guard-allow').textContent=g.allowed?'Fernsteuerung ausschalten':'Fernsteuerung erlauben';
  el('guard-stop').hidden=!g.alarm;
  el('guard-arm').disabled=!g.allowed;
  el('guard-arm').title=g.armed?'Deaktiviert die Überwachung, laufende Wartezeiten und den Alarm. Die Aufzeichnung läuft weiter.':'Hält den Mac bei Bildschirmsperre wach und aktiviert die eingestellten Auslöser.';
  el('guard-allow').title=g.allowed?'Schaltet die Fernsteuerung und den Diebstahlschutz aus. Das Handy bleibt gekoppelt.':'Erlaubt dem gekoppelten Handy, Fahrt, Schutz und Alarm zu steuern.';
  el('guard-arm').textContent=g.armed?'Deaktivieren':'Aktivieren';
  if(!dragging&&!volumeBusy){
   el('guard-volume').value=Math.round(g.volume*100);
   el('guard-volume-value').textContent=Math.round(g.volume*100)+' %';
  }
  el('guard-volume').disabled=!g.allowed||volumeBusy;
  el('guard-power-state').textContent=(g.hardware.power==='AC Power'?'Externe Stromversorgung vorhanden':g.hardware.power==='Battery Power'?'Akkubetrieb':'Stromversorgung unbekannt')+(g.powerDeadline?' · Reaktion um '+new Date(g.powerDeadline).toLocaleTimeString('de-AT'):'');
  usb.disabled=!g.allowed;
  syncFields(g);
 }
 form.addEventListener('input',()=>{
  dirty=true;feedback.textContent='';syncFields(current);
 });
 form.addEventListener('invalid',e=>{e.target.closest('details').open=true;},true);
 form.onsubmit=async e=>{
  e.preventDefault();
  if(!dirty||saving)return;
  const invalid=form.querySelector('input:invalid');
  if(invalid){invalid.closest('details').open=true;invalid.focus();invalid.reportValidity();return;}
  const c={op:'triggers',watchUSB:usb.value||null};
  for(const k of ['power','usb']){
   c[k+'Action']=action(k).value;
   c[k+'GraceSeconds']=delay(k,false).disabled?current[k+'GraceSeconds']:delay(k,false).valueAsNumber;
   c[k+'AlarmSeconds']=delay(k,true).disabled?current[k+'AlarmSeconds']:delay(k,true).valueAsNumber;
  }
  saving=true;syncFields(current);
  try{
   current=await window.rail.guard(c);dirty=false;
   feedback.textContent='Auslöser gespeichert.';
  }catch(e){feedback.textContent=e.message;}
  finally{saving=false;syncFields(current);}
 };
 el('guard-discard').onclick=()=>{dirty=false;feedback.textContent='';syncFields(current);};
 el('guard-allow').onclick=()=>command({op:'allow',enabled:!current.allowed});
 el('guard-arm').onclick=()=>command({op:current.armed?'disarm':'arm'});
 el('guard-stop').onclick=()=>command({op:'stop'});
 el('guard-auto').onchange=()=>command({op:'auto',enabled:el('guard-auto').checked});
 el('guard-volume').oninput=e=>{dragging=true;el('guard-volume-value').textContent=e.target.value+' %';};
 el('guard-volume').onchange=async e=>{
  dragging=false;volumeBusy=true;e.target.disabled=true;
  try{await command({op:'volume',volume:Number(e.target.value)/100});}
  finally{volumeBusy=false;render(current);}
 };
 el('guard-settings-open').onclick=()=>{
  el('settings-dialog').close();
  panel.open=true;panel.querySelector('summary').focus();
  panel.querySelector('.guard-body').scrollTop=0;
 };
 window.renderGuard=render;
})();
