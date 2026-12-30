const crypto=require('node:crypto');
function uuid(b,i){
 const id=b.subarray(i,i+16).toString('hex');
 return id.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/,'$1-$2-$3-$4-$5');
}
function decode(token,aad,encoded,journey,activeDevice){
 if(journey.phase!=='running'||typeof encoded!=='string'||encoded.length>320)return null;
 const packet=Buffer.from(encoded,'base64url');
 if(packet.length<129)return null;
 const key=crypto.createHash('sha256').update('railnet-gps-v1:'+token).digest();
 const cipher=crypto.createDecipheriv('aes-256-gcm',key,packet.subarray(0,12));
 cipher.setAAD(Buffer.from(aad));
 cipher.setAuthTag(packet.subarray(-16));
 const b=Buffer.concat([cipher.update(packet.subarray(12,-16)),cipher.final()]);
 const long=i=>Number(b.readBigInt64BE(i)),float=i=>b.readFloatBE(i);
 if(long(0)!==journey.revision||uuid(b,8)!==activeDevice)return null;
 const network={};
 if(b.length>101){
  const [code,roaming,rat,mcc,mnc,area,cellId,dbm,ageMs,snapshotAgeMs,simCarrier,phoneModel,simCode]=JSON.parse(b.toString('utf8',101));
  if(code||simCarrier||simCode)Object.assign(network,{simCarrier,phoneModel,simCode,networkCode:code,isRoaming:roaming,attribution:'active-data-subscription'});
  if(rat)network.radio={snapshotAgeMs,servingCells:[{registered:true,rat,mcc,mnc,area,cellId,dbm,ageMs}]};
 }
 return {v:1,device:{id:activeDevice},sessionId:uuid(b,24),seq:long(40),sentAtServerMs:long(48),clockUncertaintyMs:1000,network,
  fix:{measuredAtMs:long(56),ageAtSendMs:b.readUInt32BE(64),lat:b.readDoubleBE(68),lon:b.readDoubleBE(76),
   accuracyM:float(84),speedMps:float(88)<0?null:float(88),bearingDeg:float(92)<0?null:float(92),altitudeM:float(96),isMock:!!b[100]}};
}
module.exports={decode};
