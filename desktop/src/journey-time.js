// Journey time includes recording pauses and never wraps at midnight.
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.RailJourneyTime=factory();})(globalThis,()=>({
 duration(ms){const seconds=Math.floor(Math.max(0,Number.isFinite(ms)?ms:0)/1000);return [Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60].map(n=>String(n).padStart(2,'0')).join(':');},
 start(ms){return new Date(ms).toLocaleString('de-AT',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});}
}));
