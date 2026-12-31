const kinds = ['good', 'fair', 'poor', 'offline'];
const sources = ['phone-hotspot', 'oebb-wifi', 'other'];
const dayMs = 86400000;
const day = (time = Date.now()) => new Date(time).toISOString().slice(0, 10);
const cutoff = () => day(Date.now() - 13 * dayMs);
const secretPattern = /^[a-f0-9]{64}$/;
const uuidPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const regionPattern = /^-?\d{1,4}:-?\d{1,4}$/;

const json = (body, status = 200, headers = {}) => Response.json(body, {
  status, headers: { 'cache-control': 'no-store', ...headers }
});
async function digest(value) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes), x => x.toString(16).padStart(2, '0')).join('');
}
async function readJson(request) {
  const reader = request.body?.getReader();
  if (!reader) throw Error('missing body');
  const chunks = [];
  let size = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 32768) {
      await reader.cancel();
      throw Error('body too large');
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return JSON.parse(new TextDecoder().decode(bytes));
}
const range = (n, min, max) => Number.isFinite(n) && n >= min && n <= max;
const point = (lat, lon) => range(lat, 46, 49.2) && range(lon, 9.4, 17.4);
const parseCell = cell => typeof cell === 'string' && /^\d{1,6}:\d{1,6}$/.test(cell)
  ? cell.split(':').map(Number) : null;
const cellOf = ({ lat, lon }) =>
  [Math.floor(lat * 111320 / 150), Math.floor(lon * 111320 * Math.cos(lat * Math.PI / 180) / 150)];
const regionOf = ([y, x]) => [Math.floor(y / 256), Math.floor(x / 256)].join(':');
function validSample(sample, precise) {
  if (!sample || !uuidPattern.test(sample.id ?? '') || !sources.includes(sample.source)
      || !kinds.includes(sample.kind) || typeof sample.provider !== 'string'
      || !['unknown', 'ÖBB'].includes(sample.provider) && !/^\d{5,6}$/.test(sample.provider)) return null;
  if (sample.provider === 'ÖBB' && sample.source !== 'oebb-wifi') return null;
  if (/^\d{5,6}$/.test(sample.provider) && sample.source !== 'phone-hotspot') return null;
  if (typeof sample.day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(sample.day)
      || !Number.isFinite(Date.parse(sample.day)) || day(Date.parse(sample.day)) !== sample.day
      || sample.day < cutoff() || sample.day > day(Date.now() + dayMs)) return null;
  const cell = parseCell(sample.cell);
  if (!cell) return null;
  const lat = (cell[0] + 0.5) * 150 / 111320;
  const lon = (cell[1] + 0.5) * 150 / (111320 * Math.cos(lat * Math.PI / 180));
  if (!point(lat, lon)) return null;
  if (precise && (!point(sample.lat, sample.lon) || cellOf(sample).join(':') !== sample.cell)) return null;
  for (const [key, max] of [['medianMs', 30000], ['p95Ms', 30000], ['failureRate', 1]]) {
    if (sample[key] != null && !range(sample[key], 0, max)) return null;
  }
  if (sample.phoneModel != null && (typeof sample.phoneModel !== 'string'
      || !/^[\p{L}\p{N} ._()+/-]{1,64}$/u.test(sample.phoneModel))) return null;
  if (precise && (!uuidPattern.test(sample.track ?? '') || !Number.isInteger(sample.trackStep)
      || !range(sample.trackStep, 1, 100000))) return null;
  return { ...sample, region: regionOf(cell), lat: precise ? sample.lat : null, lon: precise ? sample.lon : null };
}
async function redeem(db, installation, request) {
  const body = await readJson(request);
  if (!secretPattern.test(body.code ?? '')) return json({ error: 'invalid_invite' }, 403);
  const code = await digest(body.code);
  await db.batch([
    db.prepare(`UPDATE invites SET redeemed_by=? WHERE code_hash=? AND expires>? AND redeemed_by IS NULL
      AND NOT EXISTS (SELECT 1 FROM installations WHERE id=?)`).bind(installation, code, Date.now(), installation),
    db.prepare(`INSERT OR IGNORE INTO installations(id) SELECT ? FROM invites
      WHERE code_hash=? AND redeemed_by=?`).bind(installation, code, installation)
  ]);
  const result = await db.prepare(`SELECT 1 FROM invites JOIN installations ON redeemed_by=id
    WHERE code_hash=? AND redeemed_by=? AND revoked=0`).bind(code, installation).first();
  return result ? json({ enrolled: true }) : json({ error: 'invalid_invite' }, 403);
}
async function contribute(db, installation, request) {
  const body = await readJson(request);
  if (body.v !== 2 || typeof body.precise !== 'boolean'
      || !Array.isArray(body.samples) || !body.samples.length || body.samples.length > 40) {
    return json({ error: 'invalid_batch' }, 400);
  }
  const allowed = await db.prepare('SELECT revoked FROM installations WHERE id=?').bind(installation).first();
  if (allowed?.revoked !== 0) return json({ error: 'invite_required' }, 403);
  const accepted = [], rejected = [], retry = [], statements = [], ids = [];
  const unique = new Set();
  for (const raw of body.samples) {
    if (!uuidPattern.test(raw?.id ?? '') || unique.has(raw.id)) return json({ error: 'invalid_id' }, 400);
    unique.add(raw.id);
    const s = validSample(raw, body.precise);
    if (!s) {
      rejected.push(raw.id);
      continue;
    }
    ids.push(s.id);
    statements.push(db.prepare(`INSERT OR IGNORE INTO measurements VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .bind(installation, s.id, s.region, s.cell, s.source, s.provider, s.kind, s.day,
        s.lat, s.lon, s.medianMs ?? null, s.p95Ms ?? null, s.failureRate ?? null, s.phoneModel ?? null, body.precise ? s.track : null, body.precise ? s.trackStep : null, Date.now()));
    statements.push(db.prepare(`SELECT 1 AS present FROM measurements WHERE installation=? AND (
      id=? OR (cell=? AND source=? AND provider=? AND day=?)) LIMIT 1`)
      .bind(installation, s.id, s.cell, s.source, s.provider, s.day));
  }
  if (statements.length) {
    const results = await db.batch(statements);
    ids.forEach((id, i) => (results[i * 2 + 1].results.length ? accepted : retry).push(id));
  }
  return json({ accepted, rejected, retry });
}
async function remove(db, installation) {
  await db.batch([
    db.prepare('INSERT OR IGNORE INTO dirty_regions SELECT DISTINCT region FROM measurements WHERE installation=?').bind(installation),
    db.prepare('DELETE FROM snapshots WHERE region IN (SELECT DISTINCT region FROM measurements WHERE installation=?)').bind(installation),
    db.prepare('DELETE FROM measurements WHERE installation=?').bind(installation),
    db.prepare('UPDATE installations SET revoked=1 WHERE id=?').bind(installation),
    db.prepare('DELETE FROM invites WHERE redeemed_by=?').bind(installation)
  ]);
  return json({ deleted: true });
}

export async function refresh(db) {
  await db.batch([
    db.prepare('INSERT OR IGNORE INTO dirty_regions SELECT DISTINCT region FROM measurements WHERE day<?').bind(cutoff()),
    db.prepare('DELETE FROM measurements WHERE day<?').bind(cutoff()),
    db.prepare('DELETE FROM daily_usage WHERE day<date(\'now\',\'-2 days\')'),
    db.prepare('DELETE FROM invites WHERE expires<? AND redeemed_by IS NULL').bind(Date.now())
  ]);
  const dirty = await db.prepare('SELECT region FROM dirty_regions ORDER BY region LIMIT 48').all();
  for (const { region } of dirty.results) {
    // The dirty flag, snapshot, and observations are updated in one D1 transaction.
    await db.batch([
      db.prepare(`INSERT INTO snapshots(region,payload)
        SELECT ?, COALESCE(json_group_array(json_object(
          'cell',cell,'source',source,'provider',provider,'contributors',contributors,
          'good',good,'fair',fair,'poor',poor,'offline',offline)), '[]')
        FROM (
          SELECT cell,source,provider,COUNT(DISTINCT installation) AS contributors,
            SUM(kind='good') AS good,SUM(kind='fair') AS fair,SUM(kind='poor') AS poor,SUM(kind='offline') AS offline
          FROM measurements WHERE region=? AND day>=? GROUP BY cell,source,provider
          HAVING COUNT(DISTINCT installation)>=3
          ORDER BY cell,source,provider LIMIT 2500
        ) WHERE true ON CONFLICT(region) DO UPDATE SET payload=excluded.payload`).bind(region, region, cutoff()),
      db.prepare('DELETE FROM dirty_regions WHERE region=?').bind(region)
    ]);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const route = request.method + ' ' + url.pathname;
    if (route === 'GET /health') return json({ service: 'railnet-community', v: 2 });
    try {
      if (env.PILOT_LIMIT) {
        const { success } = await env.PILOT_LIMIT.limit({ key: request.headers.get('CF-Connecting-IP') || 'local' });
        if (!success) return json({ error: 'rate_limited' }, 429, { 'retry-after': '60' });
      }
      if (route === 'GET /v2/coverage') {
        const region = url.searchParams.get('region') ?? '';
        if (!regionPattern.test(region)) return json({ error: 'invalid_region' }, 400);
        const row = await env.DB.prepare('SELECT payload FROM snapshots WHERE region=?').bind(region).first();
        return new Response(row?.payload ?? '[]', { headers: {
          'content-type': 'application/json', 'cache-control': 'public, max-age=300'
        } });
      }
      if (!['POST /v2/enroll', 'POST /v2/contributions', 'DELETE /v2/contributions'].includes(route)) return json({ error: 'not_found' }, 404);
      const token = request.headers.get('authorization')?.replace(/^Bearer /, '') ?? '';
      if (!secretPattern.test(token)) return json({ error: 'invalid_token' }, 401);
      const installation = await digest(token);
      if (route === 'POST /v2/enroll') return await redeem(env.DB, installation, request);
      if (route === 'DELETE /v2/contributions') return await remove(env.DB, installation);
      return await contribute(env.DB, installation, request);
    } catch (error) {
      if (error instanceof SyntaxError || ['missing body', 'body too large'].includes(error.message)) return json({ error: 'invalid_body' }, 400);
      return json({ error: 'temporarily_unavailable' }, 503, { 'retry-after': '300' });
    }
  },
  scheduled(_event, env, ctx) {
    ctx.waitUntil(refresh(env.DB));
  }
};
export { cellOf, regionOf };
