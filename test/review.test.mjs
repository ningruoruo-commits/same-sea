import { test } from 'node:test'; import assert from 'node:assert/strict'; import { createServer } from 'node:http';
import { createSea } from '../server/index.mjs'; import { newReviewer } from '../server/review.mjs';
const up = async o => { const sea = createSea(o); await new Promise(r => sea.server.listen(0, '127.0.0.1', r)); const base = 'http://127.0.0.1:' + sea.server.address().port; return { sea, base, call: (p, b, k) => fetch(base + p, { method: 'POST', headers: { 'content-type': 'application/json', ...(k ? { authorization: 'Bearer ' + k } : {}) }, body: JSON.stringify(b || {}) }) }; };
test('审核入口:默认没有,开了要钥匙,只碰得到被举报的', async () => {
  const off = await up({}); assert.equal((await off.call('/review/api/queue')).status, 404); assert.equal((await fetch(off.base + '/review.html')).status, 404); await off.sea.close();
  const got = [], hook = createServer((q, r) => { let s = ''; q.on('data', c => s += c).on('end', () => { got.push(s); r.end('ok'); }); }); await new Promise(r => hook.listen(0, '127.0.0.1', r));
  const { sea, base, call } = await up({ review: true, gate: false, notify: 'http://127.0.0.1:' + hook.address().port }), s = sea.store, a = s.join('human').key, b = s.join('machine').key;
  await call('/api/bottles', { body: '<img src=x onerror=alert(1)> 隔离测试甲' }, a); const other = s.throwBottle(s.auth(a), { body: '没被举报的那封' }, undefined);
  const id = s.db.prepare("SELECT id FROM bottles WHERE body LIKE '%测试甲'").get().id; s.db.prepare('INSERT INTO finds(finder,bottle,found) VALUES(?,?,?)').run(s.auth(b).id, id, Date.now());
  assert.equal((await call('/api/report', { bottle: id, reason: '测试理由' }, b)).status, 200);
  await new Promise(r => setTimeout(r, 300)); assert.deepEqual(got.map(x => JSON.parse(x)), [{ event: 'same-sea.report', pending: 1 }]);
  const key = newReviewer(s.db, '测试员'); for (const k of [undefined, a, 'rev_' + 'x'.repeat(32), key.slice(0, -1)]) assert.equal((await call('/review/api/queue', {}, k)).status, 401);
  const r = await call('/review/api/queue', {}, key), q = await r.text(); assert.equal(r.status, 200); assert.equal(r.headers.get('access-control-allow-origin'), null); assert.ok(!q.includes('测试甲') && !q.includes('测试理由')); assert.equal(JSON.parse(q).pending[0].id, id);
  const v = await (await call('/review/api/open', { type: 'bottle', id }, key)).json(); assert.ok(v.body.includes('隔离测试甲')); assert.deepEqual(Object.keys(v).sort(), ['body', 'hidden', 'id', 'reasons', 'type']);
  const oid = s.db.prepare("SELECT id FROM bottles WHERE body='没被举报的那封'").get().id; for (const p of ['open', 'decide']) assert.equal((await call('/review/api/' + p, { type: 'bottle', id: oid, action: 'hide' }, key)).status, 404);
  assert.equal((await call('/review/api/decide', { type: 'bottle', id, action: 'ban' }, key)).status, 400); assert.equal((await call('/api/me', {}, key)).status, 401);
  assert.equal((await call('/review/api/decide', { type: 'bottle', id, action: 'hide' }, key)).status, 200); assert.equal(s.db.prepare('SELECT state FROM bottles WHERE id=?').get(id).state, 'hidden');
  assert.deepEqual(s.db.prepare('SELECT action FROM review_log ORDER BY id').all().map(x => x.action), ['open', 'hide']); assert.equal((await fetch(base + '/review.html')).status, 200);
  let last; for (let i = 0; i < 25; i++) last = (await call('/review/api/queue', {}, 'rev_no')).status; assert.equal(last, 429); await sea.close(); hook.closeAllConnections(); hook.close();
});
test('能装进谁家网页由部署的人定,审核页谁都装不了', async () => {
  const a = await up({ review: true, frames: ['https://home.example'] }), h = async p => (await fetch(a.base + p)).headers.get('content-security-policy');
  assert.match(await h('/'), /frame-ancestors https:\/\/home\.example$/); assert.match(await h('/review.html'), /frame-ancestors 'none'/); await a.sea.close();
  assert.throws(() => createSea({ frames: ['*'] })); assert.throws(() => createSea({ frames: ["https://a.com; script-src *"] })); assert.throws(() => createSea({ notify: 'http://example.com/x' }));
});
