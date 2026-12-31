const fs = require('node:fs');
const crypto = require('node:crypto');
const https = require('node:https');
const http = require('node:http');
const { contribution, cell } = require('./planner');

const consentVersion = 3;
const previousConsentVersion = 2;
const retentionMs = 14 * 86400000;
const defaultUrl = require('./community-endpoint.json').url;
const randomToken = () => crypto.randomBytes(32).toString('hex');

function serverOrigin(value) {
  const url = new URL(value);
  if (url.username || url.password || url.search || url.hash || url.pathname !== '/' ||
      !(url.protocol === 'https:' || (url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname)))) {
    throw Error('Gib eine Serveradresse mit HTTPS ein. HTTP ist für lokale Tests erlaubt.');
  }
  return url.origin;
}
function fetchJson(url, { method = 'GET', body, token, signal } = {}) {
  const data = body == null ? null : Buffer.from(JSON.stringify(body));
  return new Promise((resolve, reject) => {
    const headers = token ? { Authorization: 'Bearer ' + token } : {};
    if (data) Object.assign(headers, { 'Content-Type': 'application/json', 'Content-Length': data.length });
    const request = (url.protocol === 'https:' ? https : http).request(url, { method, headers, signal }, response => {
      const chunks = [];
      let size = 0;
      response.on('data', chunk => {
        size += chunk.length;
        if (size > 2 * 1048576) request.destroy(Error('Antwort zu groß'));
        else chunks.push(chunk);
      });
      response.on('error', reject);
      response.on('end', () => {
        if (response.statusCode !== 200) {
          const message = {403: 'Einladung ungültig, abgelaufen oder bereits verwendet.', 429: 'Zu viele Anfragen. RailNet versucht es später erneut.'};
          return reject(Error(message[response.statusCode] || 'Community-Server HTTP ' + response.statusCode));
        }
        try { resolve(JSON.parse(Buffer.concat(chunks).toString())); }
        catch (error) { reject(error); }
      });
    });
    const timer = setTimeout(() => request.destroy(Error('Community-Server nicht erreichbar.')), 8000);
    timer.unref();
    request.on('close', () => clearTimeout(timer));
    request.on('error', reject);
    request.end(data);
  });
}

function regionFor(fix) {
  return cell(fix).split(':').map(n => Math.floor(Number(n) / 256)).join(':');
}
function sampleFor(point, choices) {
  if (point.fix?.isMock || point.fix?.accuracyM > 75 || point.ageAtReceiptMs > 5000) return null;
  const measured = point.internet?.quality?.probeFix;
  if (!measured || !Number.isFinite(measured.lat) || !Number.isFinite(measured.lon) ||
      measured.lat < 46 || measured.lat > 49.2 || measured.lon < 9.4 || measured.lon > 17.4) return null;
  const evidence = point.railEvidence;
  // Share measurement positions only near mapped tracks or with recent onboard data near this fix.
  if (!evidence || !(evidence.onboard || (Number.isFinite(evidence.railDistanceM) && evidence.railDistanceM <= 90))) return null;
  const fix = { ...point.fix, ...measured };
  const shared = contribution({ ...point, fix });
  if (!shared) return null;
  const sample = {
    id: shared.id, cell: shared.cell, day: shared.day, source: shared.source, kind: shared.kind,
    medianMs: shared.medianMs, p95Ms: shared.p95Ms, failureRate: shared.failureRate,
    provider: shared.source === 'oebb-wifi' ? 'ÖBB' : 'unknown', lat: fix.lat, lon: fix.lon
  };
  const context = point.internet.quality.context;
  if (shared.source === 'phone-hotspot' && context.hotspotVerified) {
    const network = context.networkCode || context.provider || '';
    if (choices.provider && /^\d{5,6}$/.test(network)) sample.provider = network;
    if (choices.model && context.phoneModel) sample.phoneModel = context.phoneModel;
  }
  return sample;
}

class Community {
  constructor(file, planner, notify = () => {}) {
    this.file = file;
    this.planner = planner;
    this.notify = notify;
    this.data = { version: 0, mode: 'viewer', url: defaultUrl, token: randomToken(), enrolled: false,
      model: true, provider: true, queue: [], purge: null };
    try {
      const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
      if ([previousConsentVersion, consentVersion].includes(saved.version)) {
        const { precise, ...settings } = saved;
        Object.assign(this.data, settings, { url: saved.url || defaultUrl });
        if (saved.mode === 'viewer' || precise === true) this.data.version = consentVersion;
        if (saved.version === previousConsentVersion && saved.mode === 'viewer' && !saved.enrolled) {
          this.data.model = this.data.provider = true;
        }
        this.data.queue = this.data.queue.filter(sample => Number.isFinite(sample.lat) && Number.isFinite(sample.lon));
      }
      else if (saved.url) this.data.url = defaultUrl || serverOrigin(saved.url);
    } catch {}
    this.lastStatus = 'Bereit';
    this.seen = new Map(this.data.queue.map(sample => [this.key(sample), Date.now()]));
    this.regions = new Map();
    this.pendingRegions = new Map();
    this.syncController = null;
    this.nextSync = 0;
    this.track = null;
  }
  save() {
    fs.writeFileSync(this.file + '.tmp', JSON.stringify(this.data), { mode: 0o600 });
    fs.renameSync(this.file + '.tmp', this.file);
  }
  state() {
    const { version, mode, url, model, provider, enrolled, queue } = this.data;
    return { onboarded: version === consentVersion, needsConfirmation: version === previousConsentVersion,
      mode, url, model, provider,
      enrolled, queued: queue.length, status: this.lastStatus, pendingDeletion: !!this.data.purge };
  }
  async configure(config) {
    if (this.configuring) throw Error('Community-Einstellungen werden bereits gespeichert.');
    this.configuring = true;
    try {
      const { mode } = config;
      if (!['viewer', 'contributor'].includes(mode)) throw Error('Wähle einen Modus.');
      const url = config.url?.trim() ? serverOrigin(config.url.trim()) : defaultUrl;
      const changedServer = url !== this.data.url;
      if (changedServer && (this.data.enrolled || this.data.purge)) {
        throw Error('Lösche zuerst deine Beiträge beim bisherigen Pilot-Server oder behalte dessen Adresse.');
      }
      const token = changedServer ? randomToken() : this.data.token;
      let enrolled = !changedServer && this.data.enrolled;
      if (mode === 'contributor' && !enrolled && config.invite?.trim()) {
        if (!url) throw Error('Trage zuerst die Pilot-Serveradresse ein.');
        const code = config.invite.trim().toLowerCase();
        if (!/^[a-f0-9]{64}$/.test(code)) throw Error('Der Einladungscode besteht aus 64 Hex-Zeichen.');
        // Keep the installation token across offline retries and restarts, including a lost reply.
        let pending = this.data.pendingEnrollment;
        if (!pending || pending.url !== url || pending.consent !== consentVersion) {
          pending = this.data.pendingEnrollment = { url, token, consent: consentVersion };
          this.save();
        }
        const reply = await fetchJson(new URL('/v2/enroll', url), {
          method: 'POST', body: { code }, token: pending.token
        });
        if (reply.enrolled !== true) throw Error('Einladung nicht bestätigt.');
        enrolled = true;
      }
      this.syncController?.abort();
      const choices = {
        model: typeof config.model === 'boolean' ? config.model : this.data.model,
        provider: typeof config.provider === 'boolean' ? config.provider : this.data.provider
      };
      const queue = mode === 'viewer' || changedServer ? [] : this.data.queue.map(sample => {
        const next = { ...sample };
        if (!choices.model) delete next.phoneModel;
        if (!choices.provider && next.source !== 'oebb-wifi') next.provider = 'unknown';
        return next;
      });
      const chosenToken = this.data.pendingEnrollment?.url === url && enrolled
        ? this.data.pendingEnrollment.token : token;
      Object.assign(this.data, { version: consentVersion, mode, url, token: chosenToken, enrolled, queue,
        pendingEnrollment: enrolled ? null : this.data.pendingEnrollment, ...choices });
      this.save();
      this.lastStatus = mode === 'viewer' ? 'Viewer · keine Beiträge' : enrolled ? 'Pilot freigeschaltet' : 'Einladung für Uploads nötig';
      if (changedServer) {
        this.regions.clear();
        this.planner.clearCommunity?.();
      }
      this.nextSync = 0;
      this.notify();
      return this.state();
    } finally { this.configuring = false; }
  }
  key(s) { return [s.cell, s.source, s.provider, s.day].join('|'); }
  add(point, railEvidence, journeyId) {
    const data = this.data;
    if (this.configuring || data.version !== consentVersion || data.mode !== 'contributor' || !data.enrolled) return;
    if (point.fix.isMock || point.fix.accuracyM > 75 || point.ageAtReceiptMs > 5000) return;
    const sample = sampleFor({ ...point, railEvidence }, data);
    if (!sample) return;
    const key = this.key(sample);
    if (this.seen.has(key)) return;
    if (!this.track || this.track.journeyId !== journeyId) this.track = { journeyId, id: crypto.randomUUID(), step: 0 };
    sample.track = this.track.id;
    sample.trackStep = ++this.track.step;
    this.seen.set(key, Date.now());
    if (this.seen.size > 20000) this.seen.delete(this.seen.keys().next().value);
    data.queue = [...data.queue.filter(s => Date.parse(s.day) > Date.now() - retentionMs), sample].slice(-6000);
    this.save();
  }
  async sync() {
    if (this.configuring || this.syncController || Date.now() < this.nextSync) return;
    const { mode, enrolled, url, token, queue, purge, version } = this.data;
    if (!purge && (version !== consentVersion || mode !== 'contributor' || !enrolled || !url || !queue.length)) return;
    const controller = this.syncController = new AbortController();
    try {
      if (purge) {
        const result = await fetchJson(new URL('/v2/contributions', purge.url),
          { method: 'DELETE', token: purge.token, signal: controller.signal });
        if (result.deleted !== true) throw Error('Löschung wurde nicht bestätigt.');
        this.data.purge = null;
        this.lastStatus = 'Serverbeiträge gelöscht';
      } else {
        const batch = queue.slice(0, 40);
        const reply = await fetchJson(new URL('/v2/contributions', url), {
          method: 'POST', body: { v: 2, precise: true, samples: batch }, token, signal: controller.signal
        });
        if (controller.signal.aborted) return;
        if (!Array.isArray(reply.accepted) || !Array.isArray(reply.rejected) || !Array.isArray(reply.retry)) throw Error('Ungültige Serverantwort.');
        const sent = new Set(batch.map(s => s.id));
        const done = new Set([...reply.accepted, ...reply.rejected].filter(id => sent.has(id)));
        this.data.queue = this.data.queue.filter(s => !done.has(s.id));
        this.lastStatus = reply.retry.length ? 'Tageslimit erreicht · Beiträge warten lokal' : 'Beiträge synchronisiert';
        if (reply.retry.length) this.nextSync = Date.now() + 1800000;
      }
      this.save();
    } catch (error) {
      if (!controller.signal.aborted) {
        this.lastStatus = (purge ? 'Löschung vorgemerkt · ' : 'Upload wartet · ') + error.message;
        this.nextSync = Date.now() + 300000;
      }
    } finally {
      if (this.syncController === controller) this.syncController = null;
      this.notify();
    }
  }
  async erase() {
    if (this.configuring) throw Error('Community-Einstellungen werden gerade gespeichert.');
    this.syncController?.abort();
    const identity = this.data.enrolled ? { url: this.data.url, token: this.data.token } : null;
    if (!this.data.purge && identity?.url) this.data.purge = identity;
    Object.assign(this.data, { mode: 'viewer', token: randomToken(), enrolled: false, queue: [], pendingEnrollment: null });
    this.seen.clear();
    this.nextSync = 0;
    this.lastStatus = this.data.purge ? 'Serverlöschung vorgemerkt' : 'Viewer · keine Beiträge';
    this.save();
    await this.sync();
    return this.state();
  }
  async coverage(fix) {
    if (this.data.version !== consentVersion || !this.data.url ||
        !Number.isFinite(fix?.lat) || !Number.isFinite(fix?.lon) || Math.abs(fix.lat) > 90 || Math.abs(fix.lon) > 180) return [];
    const url = this.data.url;
    const region = regionFor(fix);
    const cached = this.regions.get(region);
    if (cached && Date.now() - cached.at < 15 * 60000) return cached.rows;
    if (this.pendingRegions.has(region)) return this.pendingRegions.get(region);
    const job = (async () => {
      try {
        const result = await fetchJson(new URL('/v2/coverage?region=' + encodeURIComponent(region), url));
        if (url !== this.data.url || !Array.isArray(result)) return [];
        const rows = result.slice(0, 2500).filter(row => row && /^\d{1,6}:\d{1,6}$/.test(row.cell) &&
          ['phone-hotspot', 'oebb-wifi', 'other'].includes(row.source) &&
          typeof row.provider === 'string' && !row.provider.includes('|') && row.provider.length <= 60 &&
          Number.isInteger(row.contributors) && row.contributors >= 3 &&
          ['good', 'fair', 'poor', 'offline'].every(k => Number.isInteger(row[k]) && row[k] >= 0));
        this.regions.set(region, { at: Date.now(), rows });
        if (this.regions.size > 20) this.regions.delete(this.regions.keys().next().value);
        this.planner.mergeCommunity?.(region, rows);
        return rows;
      } catch {
        const rows = cached?.rows ?? this.planner.communityRows?.(region) ?? [];
        this.regions.set(region, {at:Date.now()-14*60000, rows});
        if(this.regions.size>20)this.regions.delete(this.regions.keys().next().value);
        return rows;
      } finally { this.pendingRegions.delete(region); }
    })();
    this.pendingRegions.set(region, job);
    return job;
  }
  close() { this.syncController?.abort(); }
}
module.exports = { Community, sampleFor, regionFor, serverOrigin };
