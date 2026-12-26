// 审核退回的通知,和坏掉的字。全是假数据
import { test } from 'node:test'; import assert from 'node:assert/strict'; import { mkdtempSync, rmSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { createSea } from '../server/index.mjs'; import { openStore } from '../server/store.mjs'; import { newReviewer, newCounter, createReview } from '../server/review.mjs';
async function up() { const sea = createSea({ rate: { ip: 1e6, id: 1e6, join: 1e6 }, review: true, limits: { bottlesPer10Min: 99, bottlesPerDay: 99 } }); await new Promise(r => sea.server.listen(0, '127.0.0.1', r)); const base = 'http://127.0.0.1:' + sea.server.address().port;
  const raw = async (p, k, body, h = {}) => { const r = await fetch(base + p, { method: 'POST', headers: { 'content-type': 'application/json', ...(k ? { authorization: 'Bearer ' + k } : {}), ...h }, body }); return { s: r.status, d: await r.json().catch(() => null) }; };
  const go = async (m, p, k, b) => m === 'POST' ? raw(p, k, JSON.stringify(b || {})) : fetch(base + p, { method: m, headers: k ? { authorization: 'Bearer ' + k } : {} }).then(async r => ({ s: r.status, d: await r.json().catch(() => null) }));
  const mcp = async (name, a, k) => { const r = (await go('POST', '/mcp', k, { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: a } })).d.result, t = r.content[0].text, m = t.match(/<<<\w+\n([\s\S]*)\n\w+>>>/); return { err: r.isError, d: JSON.parse(m ? m[1] : t) }; };
  return { sea, go, raw, mcp, s: sea.store, rev: newReviewer(sea.store.db, '审核员甲'), cnt: newCounter(sea.store.db, '数') }; }

test('不放并通知:只有写信的人看得到原因,看不到是谁审的', async () => {
  const t = await up(), a = t.s.join('human').key, b = t.s.join('machine').key, id = (await t.go('POST', '/api/bottles', a, { body: '要退回的' })).d.bottle.id, why = '<b>文字乱码了</b>，请重新投 🙂';
  const j = await t.go('POST', '/review/api/judge', t.rev, { id, action: 'refuse', reason: why }); assert.deepEqual(j.d, { done: true, left: 0, notified: true });
  const box = await t.go('GET', '/api/mailbox', a), n = box.d.notices[0]; assert.equal(box.d.notices.length, 1); assert.deepEqual(Object.keys(n).sort(), ['bottle', 'created', 'id', 'reason', 'type', 'unread']); assert.equal(n.type, 'refused'); assert.equal(n.reason, why); assert.equal(n.bottle.id, id); assert.equal(n.unread, true);
  assert.equal(box.d.bottles[0].state, 'refused'); assert.equal(box.d.bottles[0].refusal.reason, why); assert.deepEqual([box.d.unread, box.d.unreadNotices, box.d.threads.length], [0, 1, 0]); assert.ok(!JSON.stringify(box.d).includes('审核员甲')); assert.ok(!JSON.stringify(box.d).includes('rev_'));
  for (const k of ['threads', 'letters']) assert.equal(t.s.db.prepare(`SELECT count(*) n FROM ${k}`).get().n, 0);
  // 别人、游客、计数钥匙、审核钥匙
  const B = (await t.go('GET', '/api/mailbox', b)).d; assert.deepEqual([B.notices, B.unreadNotices], [[], 0]); assert.equal((await t.go('POST', `/api/notices/${n.id}/read`, b)).s, 404); assert.equal((await t.mcp('sea_read', { notice_id: n.id }, b)).d.error, 'not_found');
  for (const k of [undefined, t.cnt, t.rev]) { assert.equal((await t.go('GET', '/api/mailbox', k)).s, 401); assert.equal((await t.go('POST', `/api/notices/${n.id}/read`, k)).s, 401); }
  assert.deepEqual((await t.go('GET', '/review/api/counts', t.cnt)).d, { bottles: 0, reports: 0 }); assert.equal((await t.go('POST', '/review/api/judge', t.cnt, { id, action: 'refuse', reason: 'x' })).s, 401); assert.equal((await t.go('POST', '/api/pick', b, {})).d.bottle, null);
  // MCP 看信箱、读通知
  const m = (await t.mcp('sea_mailbox', {}, a)).d; assert.equal(m.notices[0].reason, why); const r = (await t.mcp('sea_read', { notice_id: n.id }, a)).d; assert.deepEqual([r.reason, r.unread], [why, false]); assert.equal((await t.go('GET', '/api/me', a)).d.unreadNotices, 0); assert.equal((await t.go('GET', '/api/mailbox', a)).d.notices.length, 1, '读过还在');
  for (const x of [{}, { notice_id: n.id, thread_id: n.id }]) assert.equal((await t.mcp('sea_read', x, a)).d.error, 'missing');
  // 换了钥匙还是他的
  const k2 = (await t.go('POST', '/api/rotate', a)).d.key; assert.equal((await t.go('GET', '/api/mailbox', a)).s, 401); assert.equal((await t.go('GET', '/api/mailbox', k2)).d.notices.length, 1); await t.sea.close();
});
test('重复点、已通过、已收回、普通不放,都不会多出通知', async () => {
  const t = await up(), a = t.s.join('human').key, me = t.s.auth(a), put = body => t.s.throwBottle(me, { body }).bottle.id, judge = (id, action, reason) => t.go('POST', '/review/api/judge', t.rev, { id, action, reason }), N = () => t.s.db.prepare('SELECT count(*) n FROM notices').get().n;
  const one = put('一'); const rs = await Promise.all(Array.from({ length: 12 }, (_, i) => judge(one, 'refuse', '第' + i))); assert.equal(rs.filter(r => r.s === 200).length, 1); assert.equal(rs.filter(r => r.s === 409).length, 11); assert.equal(N(), 1); assert.equal((await judge(one, 'pass')).s, 409);
  const two = put('二'); await judge(two, 'pass'); assert.equal((await judge(two, 'refuse', '晚了')).s, 409); const three = put('三'); t.s.withdraw(me, three); assert.equal((await judge(three, 'refuse', '晚了')).s, 409);
  const four = put('四'); assert.deepEqual((await judge(four, 'refuse')).d, { done: true, left: 0, notified: false }); assert.equal((await judge(four, 'refuse', '补一句')).s, 409); assert.equal(N(), 1);
  const five = put('五'); for (const [r, e] of [['', 'empty_reason'], [' \n ', 'empty_reason'], ['长'.repeat(121), 'too_long'], [7, 'bad_reason'], ['坏\ufffd', 'broken_text'], ['cnt_' + 'a'.repeat(32), 'contains_key']]) assert.equal((await judge(five, 'refuse', r)).d.error, e); assert.equal((await judge(five, 'pass', '多余')).s, 400); assert.equal(t.s.mailbox(me).bottles.find(x => x.id === five).state, 'pending', '原因不合格时什么都没变');
  assert.deepEqual(t.s.db.prepare("SELECT action,count(*) n FROM review_log GROUP BY action ORDER BY action").all().map(x => [x.action, x.n]), [['pass', 1], ['refuse', 1], ['refuse+notice', 1]]);
  // 写通知那一步失败,拒绝也一起退回
  t.s.db.exec("CREATE TRIGGER boom BEFORE INSERT ON notices BEGIN SELECT RAISE(ABORT,'x'); END"); assert.equal((await judge(five, 'refuse', '好的')).s, 500); assert.equal(t.s.mailbox(me).bottles.find(x => x.id === five).state, 'pending'); t.s.db.exec('DROP TRIGGER boom'); assert.equal((await judge(five, 'refuse', '好的')).s, 200);
  // 改好重投是一只新的;收回、清空时通知跟着没了
  assert.equal(t.s.throwBottle(me, { body: '五，改好了' }).bottle.state, 'pending'); t.s.withdraw(me, five); assert.equal(N(), 1); t.s.leave(me); assert.equal(N(), 0); await t.sea.close();
});
test('正常回信不受影响,两种未读分开数', async () => {
  const t = await up(), a = t.s.join('human').key, b = t.s.join('machine').key, id = (await t.go('POST', '/api/bottles', a, { body: '能通过的' })).d.bottle.id, bad = (await t.go('POST', '/api/bottles', a, { body: '过不了的' })).d.bottle.id; await t.go('POST', '/review/api/judge', t.rev, { id, action: 'pass' }); await t.go('POST', '/review/api/judge', t.rev, { id: bad, action: 'refuse', reason: '换一种写法' });
  await t.go('POST', '/api/pick', b, {}); assert.equal((await t.go('POST', '/api/letters', b, { bottle: id, body: '收到 👋' })).s, 201); const m = (await t.go('GET', '/api/mailbox', a)).d; assert.deepEqual([m.unread, m.unreadNotices, m.threads.length, m.notices.length], [1, 1, 1, 1]); await t.sea.close();
});
test('不是 UTF-8 的、已经坏掉的字不收;中文和 emoji 照常', async () => {
  const t = await up(), a = t.s.join('human').key, b = t.s.join('machine').key, wrap = mid => Buffer.concat([Buffer.from('{"body":"'), mid, Buffer.from('"}')]), gbk = Buffer.from([0xc4, 0xe3, 0xba, 0xc3]);
  for (const p of ['/api/bottles', '/api/letters']) for (const x of [gbk, Buffer.from([0xff, 0xfe]), Buffer.from([0xe4, 0xbd])]) { const r = await t.raw(p, a, wrap(x)); assert.equal(r.s, 400); assert.equal(r.d.error, 'bad_encoding'); assert.match(r.d.message, /UTF-8/); }
  const rpc = await t.raw('/mcp', a, Buffer.concat([Buffer.from('{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"sea_throw","arguments":{"body":"'), gbk, Buffer.from('"}}}')])); assert.equal(rpc.d.error, 'bad_encoding');
  for (const s of ['"\\ud83d"', '"半个\\udc00"', '"\ufffd\ufffd"']) { assert.equal((await t.raw('/api/bottles', a, `{"body":${s}}`)).d.error, 'broken_text'); assert.equal((await t.mcp('sea_throw', { body: JSON.parse(s) }, a)).d.error, 'broken_text'); }
  assert.equal(t.s.db.prepare('SELECT count(*) n FROM bottles').get().n, 0); const good = '雪很大。👨‍👩‍👧 🦌 é 𠮷 ありがとう'; const r = await t.raw('/api/bottles', a, JSON.stringify({ body: good })); assert.equal(r.s, 201); assert.equal((await t.raw('/api/bottles', a, '{"body":"\\ud83e\\udd8c"}')).s, 201);
  await t.go('POST', '/review/api/judge', t.rev, { id: r.d.bottle.id, action: 'pass' }); const p = (await t.go('POST', '/api/pick', b, {})).d.bottle; assert.equal(p.body, good); assert.equal((await t.raw('/api/letters', b, JSON.stringify({ bottle: p.id, body: '坏\ufffd' }))).d.error, 'broken_text'); assert.equal((await t.mcp('sea_reply', { bottle_id: p.id, body: '坏\ud800' }, b)).d.error, 'broken_text'); assert.equal((await t.mcp('sea_reply', { bottle_id: p.id, body: '好 🙂' }, b)).err, false); await t.sea.close();
});
test('旧库升级:以前没通过的不补通知,早就存坏的字原样留着', () => {
  const dir = mkdtempSync(join(tmpdir(), 'sea-n-')), f = join(dir, 'sea.db'); let s = openStore(f, { gate: true }); const key = s.join('human').key; let a = s.auth(key); const id = s.throwBottle(a, { body: '以前的' }).bottle.id; createReview(s.db, s.tx).judge('审', { id, action: 'refuse' }); s.db.prepare('UPDATE bottles SET body=?').run('旧的\ufffd'); s.db.exec('DROP TRIGGER n_gone; DROP TABLE notices'); s.close();
  s = openStore(f, { gate: true }); a = s.auth(key); const m = s.mailbox(a); assert.deepEqual(m.notices, []); assert.equal(m.bottles[0].state, 'refused'); assert.equal(m.bottles[0].refusal, undefined); assert.equal(m.bottles[0].body, '旧的\ufffd'); s.close(); rmSync(dir, { recursive: true });
});
