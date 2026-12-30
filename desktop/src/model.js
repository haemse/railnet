const { timingSafeEqual } = require('node:crypto');

function authenticated(header, token) {
  const supplied = Buffer.from(header || '');
  const expected = Buffer.from(`Bearer ${token}`);
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}
function finite(value, min, max) { return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max; }
function cleanRadio(r){
 if(!r||typeof r!=='object')return null;const out={};for(const k of ['dataRat','note'])if(typeof r[k]==='string')out[k]=r[k].slice(0,100);
 for(const k of ['dataRatCode','dataState','dataActivity','snapshotAgeMs'])if(finite(r[k],0,86400000))out[k]=r[k];
 out.servingCells=Array.isArray(r.servingCells)?r.servingCells.slice(0,8).map(c=>{const v={registered:c.registered===true};for(const k of ['rat','mcc','mnc'])if(typeof c[k]==='string')v[k]=c[k].slice(0,12);for(const k of ['connectionStatus','ageMs','cellId','area','pci','channel','bandwidthKhz','rsrpDbm','rsrqDb','sinrDb','timingAdvance','dbm','ssRsrpDbm','ssRsrqDb','ssSinrDb','csiRsrpDbm','csiRsrqDb','csiSinrDb'])if(finite(c[k],-200,1e12))v[k]=c[k];return v;}):[];return out;
}
function validate(p) {
  if (!p || p.v !== 1 || typeof p.sessionId !== 'string' || !/^[a-f0-9-]{36}$/.test(p.sessionId) || !Number.isSafeInteger(p.seq) || p.seq < 1) throw Error('Ungültige Sitzung');
  const f = p.fix;
  if (!f || !finite(f.lat, -90, 90) || !finite(f.lon, -180, 180) || !finite(f.accuracyM, 0, 100000)) throw Error('Ungültige Position');
  if (!finite(f.measuredAtMs, 1, 9e15) || !finite(f.ageAtSendMs, 0, 86400000) || !finite(p.sentAtServerMs, 1, 9e15) || !finite(p.clockUncertaintyMs, 0, 30000)) throw Error('Ungültige Messzeit');
  if (f.speedMps != null && !finite(f.speedMps, 0, 200)) throw Error('Ungültige Geschwindigkeit');
  if (f.bearingDeg != null && !finite(f.bearingDeg, 0, 360)) throw Error('Ungültige Richtung');
  const n = p.network || {};
  let device=null;
  if(p.device){if(typeof p.device.id!=='string'||! /^[a-f0-9-]{36}$/.test(p.device.id))throw Error('Ungültige Gerätekennung');device={id:p.device.id,name:typeof p.device.name==='string'?p.device.name.replace(/[\u0000-\u001f\u007f]/g,'').trim().slice(0,60):'Android-Handy'};}
  const cleanText = v => typeof v === 'string' ? v.slice(0, 80) : null;
  return { v: 1, device, sessionId: p.sessionId, seq: p.seq, sentAtServerMs: p.sentAtServerMs, clockUncertaintyMs: p.clockUncertaintyMs,
    fix: {lat:f.lat,lon:f.lon,accuracyM:f.accuracyM,altitudeM:finite(f.altitudeM,-500,10000)?f.altitudeM:null,altitudeReference:f.altitudeReference==='msl'?'msl':'wgs84',measuredAtMs:f.measuredAtMs,ageAtSendMs:f.ageAtSendMs,speedMps:f.speedMps ?? null,bearingDeg:f.bearingDeg ?? null,isMock:f.isMock === true,source:'android-fused'},
    network: { phoneModel:cleanText(n.phoneModel),simCode:cleanText(n.simCode),phoneTransport:cleanText(n.phoneTransport),phoneUnderlyingTransport:cleanText(n.phoneUnderlyingTransport),simCarrier:cleanText(n.simCarrier),visitedCarrier:cleanText(n.visitedCarrier),networkCode:cleanText(n.networkCode),isRoaming: typeof n.isRoaming === 'boolean' ? n.isRoaming : null,attribution:cleanText(n.attribution),radio:cleanRadio(n.radio)} };
}
function ageAtReceipt(p, now) { return p.fix.ageAtSendMs + Math.max(0, now - p.sentAtServerMs); }
class LocationStore {
  constructor() { this.reset(); }
  reset() { this.latest = null; this.trail = []; this.sessions = new Map(); }
  accept(raw, now = Date.now()) {
    const p = validate(raw);
    if (p.sentAtServerMs > now + Math.max(2000,p.clockUncertaintyMs)) throw Error('Zeitabgleich erforderlich');
    if (ageAtReceipt(p,now) > 30000) throw Error('Position älter als 30 Sekunden');
    const previous = this.sessions.get(p.sessionId) || 0;
    if (p.seq <= previous) return null;
    if (this.latest && p.fix.measuredAtMs < this.latest.fix.measuredAtMs && p.sessionId === this.latest.sessionId) throw Error('Veraltete Messreihenfolge');
    this.sessions.set(p.sessionId,p.seq);
    if (this.sessions.size > 20) this.sessions.delete(this.sessions.keys().next().value);
    const next = {...p, receivedAtMs:now, ageAtReceiptMs:ageAtReceipt(p,now),transport:'hotspot-ip'};
    this.latest = next;
    this.trail.push(next);
    if (this.trail.length > 7200) this.trail.shift();
    return next;
  }
}
module.exports = {authenticated,validate,ageAtReceipt,LocationStore};
