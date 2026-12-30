for(const id of ['settings-dialog','history-dialog']){
 const dialog=document.getElementById(id);let outside=false;
 const isOutside=e=>{const r=dialog.getBoundingClientRect();return e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom;};
 dialog.addEventListener('pointerdown',e=>{outside=e.target===dialog&&isOutside(e);});
 dialog.addEventListener('click',e=>{if(outside&&e.target===dialog&&isOutside(e))dialog.close();outside=false;});
 dialog.addEventListener('cancel',e=>{e.preventDefault();dialog.close();});
}
