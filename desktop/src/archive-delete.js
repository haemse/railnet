// Keep the selected id fixed while the native confirmation is open.
async function confirmDelete(recordings,id,confirm){
 recordings.file(id);
 if(id===recordings.active)throw Error('Laufende Aufzeichnungen können nicht gelöscht werden');
 const date=new Date(Number(id.split('-')[0])).toLocaleString('de-AT');
 const {response}=await confirm({
  type:'question',title:'Aufzeichnung löschen',
  message:`Aufzeichnung vom ${date} löschen?`,
  detail:'Die Aufzeichnung wird in den lokalen Papierkorb verschoben und kann dort wiederhergestellt werden. Gelernte Abdeckung bleibt erhalten.',
  buttons:['Abbrechen','In Papierkorb verschieben'],defaultId:1,cancelId:0,noLink:true
 });
 if(response!==1)return false;
 recordings.remove(id);return true;
}
module.exports={confirmDelete};
