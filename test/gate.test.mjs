import { test } from 'node:test'; import assert from 'node:assert/strict'; import { mkdtempSync, rmSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join, dirname } from 'node:path'; import { spawnSync } from 'node:child_process'; import { fileURLToPath } from 'node:url'; import { DatabaseSync } from 'node:sqlite';
import { createSea } from '../server/index.mjs'; import { openStore, SeaError } from '../server/store.mjs'; import { newReviewer, newCounter, createReview } from '../server/review.mjs';
const ADMIN = join(dirname(fileURLToPath(import.meta.url)), '../server/admin.mjs');
async function up(o = {}) { const sea = createSea({ rate: { ip: 1e6, id: 1e6, join: 1e6 }, review: true, limits: { bottlesPer10Min: 99, bottlesPerDay: 99 }, ...o }); await new Promise(r => sea.server.listen(0, '127.0.0.1', r)); const base = 'http://127.0.0.1:' + sea.server.address().port;
  const go = async (m, p, k, b) => { const r = await fetch(base + p, { method: m, headers: { ...(b ? { 'content-type': 'application/json' } : {}), ...(k ? { authorization: 'Bearer ' + k } : {}) }, body: b && JSON.stringify(b) }); return { s: r.status, h: r.headers, d: await r.json().catch(() => null) }; };
  const tool = async (name, a, k) => (await go('POST', '/mcp', k, { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: a } })).d.result.content[0].text;
  return { sea, base, go, tool, s: sea.store, rev: newReviewer(sea.store.db, '审'), cnt: newCounter(sea.store.db, '数') }; }
const code = f => { try { f(); return 'ok'; } catch (e) { assert.ok(e instanceof SeaError, e.stack); return e.code; } };

test('新瓶子没通过之前,网页和 MCP 都捞不到、数不到;通过了才入海', async () => {
  const t = await up(), a = t.s.join('human').key, b = t.s.join('machine').key;
  const x = await t.go('POST', '/api/bottles', a, { body: '网页投的' }); assert.equal(x.s, 201); assert.equal(x.d.bottle.state, 'pending'); const y = JSON.parse(await t.tool('sea_throw', { body: 'MCP 投的' }, a)); assert.equal(y.bottle.state, 'pending'); assert.equal(y.note, '待入海');
  for (const from of ['any', 'human']) assert.equal((await t.go('POST', '/api/pick', b, { from })).d.bottle, null); assert.match(await t.tool('sea_pick', {}, b), /"bottle": null/); assert.deepEqual((await t.go('GET', '/api/tide')).d, { drifting: 0, reviewed: true }); assert.deepEqual((await t.go('GET', '/api/policy')).d, { premoderation: true });
  const id = x.d.bottle.id; for (const p of ['release', 'keep']) assert.equal((await t.go('POST', `/api/bottles/${id}/${p}`, b, {})).s, 404); assert.equal((await t.go('POST', '/api/letters', b, { bottle: id, body: '猜到编号' })).s, 404); assert.equal((await t.go('POST', '/api/report', b, { bottle: id })).s, 404);
  const w = (await t.go('POST', '/review/api/waiting', t.rev, {})).d; assert.equal(w.total, 2); for (const v of w.waiting) assert.deepEqual(Object.keys(v).sort(), ['body', 'created', 'id']);
  assert.equal((await t.go('POST', '/review/api/judge', t.rev, { id, action: 'pass' })).d.left, 1); assert.equal((await t.go('POST', '/review/api/judge', t.rev, { id: y.bottle.id, action: 'refuse' })).s, 200);
  assert.deepEqual((await t.go('GET', '/api/mailbox', a)).d.bottles.map(v => [v.id === id, v.state, v.hidden]).sort(), [[false, 'refused', false], [true, 'sea', false]]);
  assert.equal((await t.go('GET', '/api/tide')).d.drifting, 1); assert.equal((await t.go('POST', '/api/pick', b, {})).d.bottle.id, id); assert.equal((await t.go('POST', '/api/pick', t.s.join('human').key, {})).d.bottle, null);
  assert.equal(t.s.throwBottle(t.s.auth(a), { body: 'MCP 投的' }).bottle.state, 'refused', '没通过的原样再投,不会重新排队');
  const L = (await t.go('POST', '/mcp', null, { jsonrpc: '2.0', id: 1, method: 'tools/list' })).d.result.tools; assert.match(L.find(v => v.name === 'sea_throw').description, /新瓶入海前会先进入审核。/); const I = (await t.go('POST', '/mcp', null, { jsonrpc: '2.0', id: 1, method: 'initialize' })).d.result.instructions; assert.match(I, /新瓶入海前会先进入审核。/); assert.match(I, /信件存放在这片海的服务器上，并非只有收发双方能看。/); assert.doesNotMatch(I, /运营者可读取|人工审核|非端到端加密/); await t.sea.close();
});
test('审核、计数、信箱三种钥匙互不通用,计数只有两个数字', async () => {
  const t = await up(), a = t.s.join('human').key, id = t.s.throwBottle(t.s.auth(a), { body: '等着' }).bottle.id;
  const c = await t.go('GET', '/review/api/counts', t.cnt); assert.deepEqual(c.d, { bottles: 1, reports: 0 }); assert.equal(c.h.get('access-control-allow-origin'), null);
  for (const k of [undefined, a, t.rev]) assert.equal((await t.go('GET', '/review/api/counts', k)).s, 401);
  for (const k of [undefined, a, t.cnt]) for (const p of ['waiting', 'judge', 'queue', 'open', 'decide']) assert.equal((await t.go('POST', '/review/api/' + p, k, { id, action: 'pass' })).s, 401);
  assert.equal((await t.go('GET', '/api/mailbox', t.cnt)).s, 401); assert.equal(t.s.tide().drifting, 0); await t.sea.close();
});
test('定过、收回、清空以后都不会再活过来;重试也看得到现状', () => {
  const s = openStore(':memory:', { gate: true, limits: { bottlesPer10Min: 99, waitingTotal: 4 } }), d = createReview(s.db, s.tx), k = s.join('human').key, a = s.auth(k), put = (body, key) => s.throwBottle(a, { body }, key).bottle.id;
  const one = put('一'); s.withdraw(a, one); assert.equal(code(() => d.judge('审', { id: one, action: 'pass' })), 'already'); assert.equal(s.mailbox(a).bottles.length, 0);
  const two = put('二', 'retry-key-0002'); d.judge('审', { id: two, action: 'refuse' }); assert.equal(code(() => d.judge('审', { id: two, action: 'pass' })), 'already'); assert.equal(s.throwBottle(a, { body: '二' }, 'retry-key-0002').bottle.state, 'refused');
  const three = put('三', 'retry-key-0003'); d.judge('审', { id: three, action: 'pass' }); assert.equal(code(() => d.judge('审', { id: three, action: 'refuse' })), 'already'); assert.equal(s.throwBottle(a, { body: '三' }, 'retry-key-0003').bottle.state, 'sea'); s.withdraw(a, three); assert.equal(code(() => d.judge('审', { id: three, action: 'pass' })), 'already'); assert.equal(s.tide().drifting, 0);
  for (let i = 0; i < 4; i++) put('排队' + i); assert.equal(code(() => put('排不下')), 'queue_full'); const id = d.waiting().waiting[0].id; s.leave(a); assert.equal(code(() => d.judge('审', { id, action: 'pass' })), 'already'); assert.equal(d.waiting().total, 0); s.close();
});
test('旧库直接升级,原来的瓶子照漂;命令行放不出没审的;退回旧版也不会漏', () => {
  const dir = mkdtempSync(join(tmpdir(), 'sea-g-')), f = join(dir, 'sea.db'); let s = openStore(f), a = s.auth(s.join('human').key); const old = s.throwBottle(a, { body: '老瓶子' }).bottle.id; s.db.exec('DROP TABLE gate'); s.close();
  s = openStore(f, { gate: true }); a = s.db.prepare('SELECT * FROM ids').get(); assert.equal(s.tide().drifting, 1); assert.equal(s.mailbox(a).bottles[0].state, 'sea'); const id = s.throwBottle(a, { body: '新瓶子' }).bottle.id, d = createReview(s.db, s.tx);
  const run = (...x) => spawnSync(process.execPath, [ADMIN, ...x], { env: { ...process.env, SEA_DATA: dir }, encoding: 'utf8' }); assert.equal(run('restore', id).status, 1); assert.equal(s.tide().drifting, 1); assert.match(run('counter', 'add', '巡检').stdout, /^cnt_[\w-]{32}\n$/);
  assert.equal(s.db.prepare("SELECT count(*) n FROM bottles WHERE state='sea'").get().n, 1, '旧版本只看这一列'); s.close(); s = openStore(f, { gate: false }); assert.equal(s.tide().drifting, 1, '关掉审核也不会放出还在等的');
  run('ban', old); assert.equal(code(() => createReview(s.db, s.tx).judge('审', { id, action: 'pass' })), 'already'); s.close(); rmSync(dir, { recursive: true });
});
test('要审核却没开审核入口,就不启动', () => { assert.throws(() => createSea({ gate: true })); });
