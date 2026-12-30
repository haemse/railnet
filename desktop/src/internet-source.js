const dns=require('node:dns').promises,os=require('node:os'),{execFile}=require('node:child_process');
function privateIP(ip){return /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip||'');}
function route(){return new Promise(resolve=>execFile('/sbin/route',['-n','get','default'],{timeout:1000},(e,out)=>resolve(e?null:{interface:out.match(/interface:\s*(\S+)/)?.[1],gateway:out.match(/gateway:\s*(\S+)/)?.[1]})));}
function decide({route,phonePeer,connected,knownHotspot,phoneCellular,oebbLocal,oebbValid}){if(!route||route.interface?.startsWith('utun'))return {source:'unknown',reason:'Keine eindeutige lokale Standardroute (z. B. VPN)'};
 const wifi=connected?.interface===route.interface&&!!connected?.name;
 if(wifi&&connected.name==='OEBB')return {source:'oebb-wifi',reason:'Mac mit dem WLAN OEBB verbunden'};
 if(oebbLocal&&oebbValid)return {source:'oebb-wifi',reason:'Lokale ÖBB-Bord-API liefert gültige Zugdaten'};
 if(phonePeer&&route.gateway===phonePeer)return {source:'phone-hotspot',reason:'Gekoppeltes Handy ist Standardgateway'};
 if(wifi&&knownHotspot)return {source:'phone-hotspot',reason:'Bekannter WLAN-Name des Hotspots'};
 return {source:'unknown',reason:'Verbindung nicht eindeutig erkannt · bei Bedarf zuordnen'};}
async function onboardAvailable(){try{const answers=await dns.lookup('railnet.oebb.at',{all:true});return answers.length>0&&answers.every(a=>privateIP(a.address));}catch{return false;}}
function locationFor(mode,source,train,now=Date.now()){
 if(mode==='phone'||mode==='oebb')return mode;
 const fresh=train&&!train.gpsError&&Number.isFinite(train.lat)&&Number.isFinite(train.lon)
  &&now>=train.queriedAtMs&&now-train.queriedAtMs<10000;
 const frozen=train?.speedKmh>10&&now-train.unchangedSinceMs>30000;
 return source==='oebb-wifi'&&fresh&&!frozen?'oebb':'phone';
}
module.exports={locationFor,route,decide,onboardAvailable,privateIP};
