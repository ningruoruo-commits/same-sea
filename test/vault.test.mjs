import { fileURLToPath } from 'node:url';
import { test } from 'node:test'; import assert from 'node:assert/strict'; import { spawnSync } from 'node:child_process'; import { mkdtempSync, readFileSync, writeFileSync, rmSync, statSync, mkdirSync } from 'node:fs'; import { join } from 'node:path'; import { tmpdir } from 'node:os'; import { openStore } from '../server/store.mjs';
const V = fileURLToPath(new URL('../deploy/offsite/vault.mjs', import.meta.url)), A = fileURLToPath(new URL('../server/admin.mjs', import.meta.url)), run = (f, a, env = {}) => spawnSync(process.execPath, [f, ...a], { encoding: 'utf8', env: { ...process.env, ...env } });
test('加密备份:没有私钥打不开,改过打不开,恢复后原钥匙还能进', () => {
  const d = mkdtempSync(join(tmpdir(), 'sea-v-')), j = (...x) => join(d, ...x); mkdirSync(j('data')); const s = openStore(j('data', 'sea.db')), k = s.join('human').key; s.throwBottle(s.auth(k), { body: '隔离测试信' }); s.close();
  assert.equal(run(A, ['backup', j('b'), '3'], { SEA_DATA: j('data') }).status, 0); assert.equal(run(V, ['keygen', j('k')]).status, 0); assert.equal(run(V, ['keygen', j('w')]).status, 0); assert.notEqual(run(V, ['keygen', j('k')]).status, 0); assert.equal(statSync(j('k', 'same-sea-backup.key')).mode & 0o77, 0);
  assert.equal(run(V, ['seal', j('k', 'same-sea-backup.pub.pem'), j('b'), j('x')]).status, 0); assert.ok(!readFileSync(j('x')).includes('隔离测试信')); assert.equal(run(V, ['open', j('w', 'same-sea-backup.key'), j('x')]).status, 1);
  for (const at of [12, 400, 410, 2000]) { const v = readFileSync(j('x')); v[at] ^= 1; writeFileSync(j('y'), v); assert.equal(run(V, ['open', j('k', 'same-sea-backup.key'), j('y')]).status, 1); }
  mkdirSync(j('new')); const r = run(V, ['open', j('k', 'same-sea-backup.key'), j('x'), j('new', 'sea.db')]); assert.equal(r.status, 0, r.stderr); const n = openStore(j('new', 'sea.db')); assert.ok(n.auth(k)); assert.equal(n.tide().drifting, 1); n.close(); rmSync(d, { recursive: true });
});
