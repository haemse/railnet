import { randomBytes, createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const code = randomBytes(32).toString('hex');
const digest = createHash('sha256').update(code).digest('hex');
const expires = Date.now() + 7 * 86400000;
const workerDir = fileURLToPath(new URL('../', import.meta.url));
const file = fileURLToPath(new URL('../invite-' + digest.slice(0, 10) + '.local.txt', import.meta.url));
const result = spawnSync(process.execPath, [
  'node_modules/wrangler/bin/wrangler.js', 'd1', 'execute', 'railnet-community',
  process.argv.includes('--remote') ? '--remote' : '--local',
  '--command', `INSERT INTO invites(code_hash,expires) VALUES ('${digest}',${expires})`
], {cwd:workerDir,stdio:'inherit'});
if (result.status !== 0) process.exit(1);
fs.writeFileSync(file, code + '\n', {mode:0o600,flag:'wx'});
console.log('Einladung gespeichert unter ' + file);
