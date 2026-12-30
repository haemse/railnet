const https=require('node:https');const {distance}=require('./quality');
function json(endpoint){return new Promise(resolve=>{let settled=false;const finish=v=>{if(!settled){settled=true;clearTimeout(timer);resolve(v);}};const req=https.get('https://railnet.oebb.at/api/'+endpoint,{headers:{Accept:'application/json'},rejectUnauthorized:true},res=>{let bytes=0,chunks=[];res.on('data',b=>{bytes+=b.length;if(bytes>32768){finish({error:'too-large'});req.destroy();}else chunks.push(b);});res.on('end',()=>{try{if(res.statusCode!==200)throw Error('http-'+res.statusCode);finish({value:JSON.parse(Buffer.concat(chunks).toString())});}catch(e){finish({error:e.message});}});res.on('error',()=>finish({error:'response-error'}));});const timer=setTimeout(()=>{finish({error:'timeout'});req.destroy();},2000);req.on('error',e=>finish({error:e.code||'unavailable'}));});}
function numeric(value){
 if(typeof value==='number')return value;
 if(typeof value==='string'&&value.trim())return Number(value);
 return NaN;
}
class Oebb{
 constructor(enabled,position,onUpdate=()=>{},fetchEndpoint=json){
  Object.assign(this,{enabled,position,onUpdate,fetchEndpoint});
  this.latest=null;this.running=false;this.revision=0;
  this.timer=setInterval(()=>this.tick(),5000);this.timer.unref();
 }
 reset(){this.revision++;this.latest=null;}
 async tick(){
  if(!this.enabled()){this.reset();return;}
  if(this.running)return;
  this.running=true;
  const revision=this.revision;
  try{
   const [gps,speed]=await Promise.all(['gps','speed'].map(async name=>{
    try{return await this.fetchEndpoint(name);}catch{return {error:'unavailable'};}
   }));
   if(revision!==this.revision||!this.enabled())return;
   const lat=numeric(gps.value?.Latitude),lon=numeric(gps.value?.Longitude),v=numeric(speed.value);
   const valid=Number.isFinite(lat)&&Math.abs(lat)<=90&&Number.isFinite(lon)&&Math.abs(lon)<=180&&(lat!==0||lon!==0);
   const speedValid=Number.isFinite(v)&&v>=0&&v<=450;
   const previous=this.latest,now=Date.now(),unchanged=valid&&previous?.lat===lat&&previous?.lon===lon;
   const fix=this.position();
   this.latest={source:'oebb-railnet-api',queriedAtMs:now,lat:valid?lat:null,lon:valid?lon:null,
    speedKmh:speedValid?v:null,unchangedSinceMs:unchanged?previous.unchangedSinceMs:now,
    sourceTimestampMs:null,accuracyM:null,gpsError:gps.error||(!valid?'invalid-data':null),
    speedError:speed.error||(!speedValid?'invalid-data':null),
    phoneDifferenceM:valid&&fix&&!fix.isMock?Math.round(distance(fix,{lat,lon})):null,
    rawGps:gps.value??null,rawSpeed:speed.value??null};
   this.onUpdate(this.latest);
  }finally{this.running=false;}
 }
 close(){clearInterval(this.timer);this.reset();}
}
module.exports={Oebb};
