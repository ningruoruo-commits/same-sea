import { test } from 'node:test'; import assert from 'node:assert/strict'; import { mkdtempSync, rmSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { openStore } from '../server/store.mjs'; import { createSea } from '../server/index.mjs';
const full = f => assert.throws(f, e => e.status === 503 && e.code === 'sea_full' && e.extra.retryAfter > 0);
const life = (s, fill, clock) => {
  const a = s.auth(s.join('human').key), kb = s.join('machine').key, b = s.auth(kb), one = s.throwBottle(a, { body: '满之前的一封' }, 'k-throw-0001').bottle.id, two = s.throwBottle(a, { body: '满之前的第二封' }).bottle.id;
  const got = s.pick(b, {}).bottle.id, th = s.reply(b, { bottle: got, body: '满之前的回信' }).thread; fill(); clock.t += 3000;
  full(() => s.join('human')); full(() => s.throwBottle(a, { body: '新的' })); full(() => s.reply(a, { thread: th, body: '再写' }));
  assert.equal(s.throwBottle(a, { body: '满之前的一封' }, 'k-throw-0001').bottle.id, one, '重试旧的还认');
  assert.equal(s.mailbox(a).threads.length, 1); assert.equal(s.thread(a, th).letters.length >= 1, true); assert.ok(s.rotate(b).key); s.report(b, { bottle: got }); s.withdraw(a, got === one ? two : one); s.end(a, th);
  assert.equal(s.db.prepare('SELECT count(*) n FROM bottles').get().n >= 1, true); s.leave(a);
};
test('库到了上限:不收新的,旧的照样能读能删,清出地方又能收', () => {
  const clock = { t: Date.now() }, limits = { dbMaxBytes: 1 << 20 }, s = openStore(':memory:', { limits, now: () => clock.t });
  life(s, () => { s.db.exec('CREATE TABLE stuffing(x)'); s.db.prepare('INSERT INTO stuffing VALUES(zeroblob(?))').run(1.2 * 2 ** 20); }, clock); s.db.exec('DROP TABLE stuffing'); clock.t += 3000; const c = s.auth(s.join('human').key); assert.ok(s.throwBottle(c, { body: '又能投了' }).bottle.id); s.close();
});
test('磁盘快没了:一样先停手,回来就恢复', () => {
  const d = mkdtempSync(join(tmpdir(), 'sea-full-')), clock = { t: Date.now() }; let free = 5e9; const s = openStore(join(d, 'sea.db'), { now: () => clock.t, statfs: () => ({ bavail: free / 4096, bsize: 4096 }) });
  life(s, () => { free = 6e8; }, clock); free = 1e8; clock.t += 3000; free = 5e9; clock.t += 3000; assert.ok(s.join('human').key); s.close(); rmSync(d, { recursive: true });
});
test('装满时网页接口和 MCP 都说得清楚,服务还是好的', async () => {
  const sea = createSea({ limits: { dbMaxBytes: 1 } }); await new Promise(r => sea.server.listen(0, '127.0.0.1', r)); const u = 'http://127.0.0.1:' + sea.server.address().port, post = (p, b) => fetch(u + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) });
  const r = await post('/api/join', { kind: 'human' }); assert.equal(r.status, 503); assert.ok(r.headers.get('retry-after')); assert.equal((await r.json()).error, 'sea_full'); assert.equal((await fetch(u + '/api/health')).status, 200); assert.equal((await fetch(u + '/api/tide')).status, 200);
  const m = await (await post('/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'sea_join', arguments: { kind: 'machine' } } })).json(); assert.equal(m.result.isError, true); assert.match(m.result.content[0].text, /装满/); await sea.close();
});
