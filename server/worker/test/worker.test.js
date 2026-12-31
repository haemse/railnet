import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import worker, { cellOf, regionOf, refresh } from '../src/index.js';

const secret = () => randomBytes(32).toString('hex');
const hash = value => createHash('sha256').update(value).digest('hex');
function setup() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(readFileSync(new URL('../migrations/0001_pilot.sql', import.meta.url), 'utf8'));
  const prepare = sql => ({
    bind(...args) { this.args = args; return this; },
    all() { return { results: sqlite.prepare(sql).all(...(this.args || [])) }; },
    first() { return sqlite.prepare(sql).get(...(this.args || [])); },
    execute() {
      const stmt = sqlite.prepare(sql);
      return stmt.columns().length ? this.all() : { results: [], changes: stmt.run(...(this.args || [])).changes };
    }
  });
  const DB = { prepare, batch(statements) {
    sqlite.exec('BEGIN');
    try {
      const result = statements.map(stmt => stmt.execute());
      sqlite.exec('COMMIT');
      return result;
    } catch (error) { sqlite.exec('ROLLBACK'); throw error; }
  } };
  const call = (path, method, token, body) => worker.fetch(new Request('https://test.example' + path, {
    method, headers: token ? { authorization: 'Bearer ' + token } : {},
    body: body === undefined ? undefined : JSON.stringify(body)
  }), { DB });
  const invite = () => {
    const code = secret();
    sqlite.prepare('INSERT INTO invites VALUES (?,?,NULL)').run(hash(code), Date.now() + 60000);
    return code;
  };
  return { sqlite, DB, call, invite };
}

test('pilot invite, precise-track consent, separate viewer response and deletion', async () => {
  const { sqlite, DB, call, invite } = setup();
  const tokens = [secret(), secret(), secret()];
  const location = { lat: 48.19157, lon: 16.37681 };
  const cell = cellOf(location);
  const region = regionOf(cell);
  const row = { ...location, day: new Date().toISOString().slice(0, 10), cell: cell.join(':'),
    source: 'phone-hotspot', provider: 'unknown', kind: 'fair', failureRate: .1, medianMs: 200,
    track: randomUUID(), trackStep: 1, phoneModel: 'Example A' };
  const upload = (token, sample, precise = true) => call('/v2/contributions', 'POST', token, {v:2, precise, samples:[sample]});
  const read = () => call('/v2/coverage?region=' + region, 'GET').then(r => r.json());
  assert.equal((await upload(secret(), { ...row, id: randomUUID() })).status, 403);
  for (const [i, token] of tokens.entries()) {
    const code = invite();
    for (let retry = 0; retry < 2; retry++) {
      const response = await call('/v2/enroll', 'POST', token, {code});
      assert.equal(response.status, 200);
    }
    assert.equal((await call('/v2/enroll', 'POST', secret(), {code})).status, 403);
    const sample = { ...row, id: randomUUID() };
    assert.equal((await upload(token, sample, false)).status, 400);
    const coarse = { ...sample, lat:undefined, lon:undefined };
    assert.deepEqual((await (await upload(token, coarse)).json()).rejected, [sample.id]);
    for (let retry = 0; retry < 2; retry++) {
      const response = await upload(token, sample);
      assert.equal(response.status, 200);
      assert.deepEqual((await response.json()).accepted, [sample.id]);
    }
    await refresh(DB);
    if (i < 2) assert.deepEqual(await read(), []);
  }
  assert.equal(sqlite.prepare('SELECT count(*) AS n FROM measurements').get().n, 3);
  assert.equal(sqlite.prepare('SELECT count(lat) AS n FROM measurements').get().n, 3);
  assert.equal(sqlite.prepare('SELECT count(track) AS n FROM measurements').get().n, 3);
  const [tile] = await read();
  assert.equal(tile.contributors, 3);
  assert.equal(tile.fair, 3);
  assert.equal(tile.lat, undefined);
  assert.equal(tile.phoneModel, undefined);
  const inconsistent = { ...row, id: randomUUID(), lat: 47 };
  assert.deepEqual((await (await upload(tokens[0], inconsistent)).json()).rejected, [inconsistent.id]);
  assert.equal((await call('/v2/contributions', 'DELETE', tokens[0])).status, 200);
  assert.deepEqual(await read(), []);
  await refresh(DB);
  assert.deepEqual(await read(), []);
  assert.equal((await upload(tokens[0], { ...row, id: randomUUID() })).status, 403);
});

test('daily write budget reports retry without acknowledging a discarded measurement', async () => {
  const { sqlite, call, invite } = setup();
  const token = secret();
  await call('/v2/enroll','POST',token,{code:invite()});
  sqlite.prepare('INSERT INTO daily_usage VALUES (?,date(\'now\'),?)').run('*',2400);
  const id = randomUUID();
  const fix = {lat:47.81,lon:13.05};
  const response = await call('/v2/contributions','POST',token,{v:2,precise:true,samples:[{
    ...fix, id, cell:cellOf(fix).join(':'), day:new Date().toISOString().slice(0,10), source:'oebb-wifi', provider:'ÖBB',kind:'good',
    track:randomUUID(), trackStep:1
  }]});
  assert.equal(response.status,200);
  assert.deepEqual(await response.json(),{accepted:[],rejected:[],retry:[id]});
});
