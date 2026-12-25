import { fileURLToPath } from 'node:url';
import test from 'node:test'; import assert from 'node:assert/strict'; import { mkdtempSync, rmSync, readdirSync, readFileSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path'; import { execFileSync, spawn } from 'node:child_process';
import { createSea } from '../server/index.mjs';
const at = f => fileURLToPath(new URL('../' + f, import.meta.url));
test('看管命令:看举报、收起、放回、封掉、备份', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'sea-')); t.after(() => rmSync(dir, { recursive: true, force: true })); const sea = createSea({ dbFile: join(dir, 'sea.db') }), s = sea.store, run = (...a) => execFileSync(process.execPath, [at('server/admin.mjs'), ...a], { env: { ...process.env, SEA_DATA: dir }, encoding: 'utf8' });
  const a = s.auth(s.join('human').key), bk = s.join('machine').key, b = s.auth(bk), id = s.throwBottle(a, { body: '一只\u001b[31m被举报的瓶子' }).bottle.id; s.pick(b, {}); s.report(b, { bottle: id, reason: '测试' });
  const out = run('reports'); assert.match(out, /被举报的瓶子/); assert.ok(!out.includes('\u001b[31m'), '终端控制符要去掉'); run('hide', id); assert.equal(s.tide().drifting, 0); assert.match(run('reports'), /没有要处理的/); run('restore', id); assert.equal(s.tide().drifting, 1);
  run('ban', id); assert.equal(s.tide().drifting, 0); assert.match(run('stats'), /收起来的/); run('backup', join(dir, 'b'), '1'); await new Promise(r => setTimeout(r, 1100)); run('backup', join(dir, 'b'), '1'); assert.equal(readdirSync(join(dir, 'b')).length, 1); await sea.close();
});
test('stdio 小桥:握手、列工具、投瓶', async t => {
  const sea = createSea({}); await new Promise(r => sea.server.listen(0, '127.0.0.1', r)); t.after(() => sea.close()); const p = spawn(process.execPath, [at('mcp/stdio.mjs')], { env: { ...process.env, SEA_URL: 'http://127.0.0.1:' + sea.server.address().port, SEA_KEY: sea.store.join('machine').key } }); t.after(() => p.kill()); let buf = ''; p.stdout.on('data', d => { buf += d; });
  for (const m of [{ id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } } }, { method: 'notifications/initialized' }, { id: 2, method: 'tools/list' }, { id: 3, method: 'tools/call', params: { name: 'sea_throw', arguments: { body: '从 stdio 来的' } } }]) p.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\n');
  for (let i = 0; i < 100 && buf.split('\n').length < 4; i++) await new Promise(r => setTimeout(r, 50)); const L = buf.trim().split('\n').map(x => JSON.parse(x)); assert.deepEqual(L.map(x => x.id), [1, 2, 3]); assert.equal(L[1].result.tools.length, 12); assert.equal(sea.store.tide().drifting, 1);
});
test('嵌入文件和源码一致,别的网站也能取', async t => {
  const was = readFileSync(at('embed/same-sea.js'), 'utf8'); execFileSync(process.execPath, [at('build.mjs')]); assert.equal(readFileSync(at('embed/same-sea.js'), 'utf8'), was); assert.ok(!/innerHTML|insertAdjacentHTML|\beval\(/.test(was));
  const sea = createSea({}); await new Promise(r => sea.server.listen(0, '127.0.0.1', r)); t.after(() => sea.close()); const r = await fetch(`http://127.0.0.1:${sea.server.address().port}/embed/same-sea.js`, { headers: { origin: 'https://elsewhere.example' } }); assert.equal(r.headers.get('access-control-allow-origin'), '*'); assert.equal(r.headers.get('cross-origin-resource-policy'), 'cross-origin'); await r.text();
});
