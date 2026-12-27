// 同一片海 · HTTP 服务。没有第三方依赖。
import { createServer } from 'node:http';
import { readFileSync, mkdirSync, existsSync, statSync, readdirSync } from 'node:fs';
import { createHash, randomBytes } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { dirname, join as pj, extname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openStore, SeaError } from './store.mjs';
import { createReview, createKnock } from './review.mjs';
import { createMcp } from './mcp.mjs';

const ROOT = pj(dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
const CSP = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; media-src blob:; connect-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

function bucket(max, ms) { // 令牌桶,只在内存里;键是加了随机盐的散列,不留 IP
  const m = new Map();
  return { hit(k, cost = 1) { const t = Date.now(); let b = m.get(k); if (!b) { if (m.size > 50000) m.clear(); m.set(k, b = { n: max, t }); } b.n = Math.min(max, b.n + (t - b.t) * max / ms); b.t = t; if (b.n < cost) return Math.ceil((cost - b.n) * ms / max / 1000); b.n -= cost; return 0; }, sweep() { const t = Date.now(); for (const [k, b] of m) if (t - b.t > ms) m.delete(k); } };
}
export function createSea({ dbFile = ':memory:', trustProxy = false, unlisted = false, limits = {}, rate = {}, now, frames = [], review = false, gate = review, notify = '' } = {}) {
  if (gate && !review) throw Error('SEA_GATE 要和 SEA_REVIEW=1 一起开,不然没有人能放瓶子入海');
  for (const f of frames) if (!/^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(f) && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(f)) throw Error('SEA_FRAMES 里只能写 https 网址的开头，例如 https://example.com');
  const PAGE_CSP = CSP.replace("frame-ancestors 'none'", 'frame-ancestors ' + (frames.length ? frames.join(' ') : "'none'"));
  const store = openStore(dbFile, { limits, now, gate, onReport: () => knock() }), salt = randomBytes(16);
  const R = { ip: 240, id: 90, join: 20, ...rate };
  const perIp = bucket(R.ip, 60e3), perId = bucket(R.id, 60e3), joins = bucket(R.join, 3600e3);
  const over = s => { if (s) throw new SeaError(429, 'slow_down', '慢一点，海不会跑。', { retryAfter: s }); };
  const doJoin = (kind, ctx) => { if (kind !== 'human' && kind !== 'machine') throw new SeaError(400, 'bad_kind', 'kind 只能是 human 或 machine。'); over(joins.hit(ctx.ip)); return store.join(kind); };
  const mcp = createMcp(store, { join: doJoin, limit: me => over(perId.hit(me.id)) });
  const desk = review ? createReview(store.db, store.tx) : null, knock = createKnock(notify, store.pendingReports), tries = bucket(20, 900e3);
  const files = new Map();
  const load = (dir, base) => { if (existsSync(dir)) for (const f of readdirSync(dir, { recursive: true })) { const p = pj(dir, f); if (!statSync(p).isFile() || !TYPES[extname(p)]) continue; const raw = readFileSync(p); files.set(base + relative(dir, p), { raw, gz: /text|json|svg|javascript/.test(TYPES[extname(p)]) ? gzipSync(raw, { level: 9 }) : null, type: TYPES[extname(p)], etag: '"' + createHash('sha256').update(raw).digest('hex').slice(0, 20) + '"' }); } };
  load(pj(ROOT, 'web'), '/'); load(pj(ROOT, 'embed'), '/embed/'); if (files.has('/index.html')) files.set('/', files.get('/index.html')); if (!review) { files.delete('/review.html'); files.delete('/review.js'); }

  const ipOf = req => createHash('sha256').update(salt).update(String(trustProxy && req.headers['cf-connecting-ip'] || req.socket.remoteAddress)).digest('base64');
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type, idempotency-key, mcp-protocol-version, mcp-session-id, accept', 'access-control-allow-methods': 'GET, POST, DELETE, OPTIONS', 'access-control-max-age': '86400', 'access-control-expose-headers': 'retry-after' };
  const send = (res, status, data, extra = {}) => { const b = data == null ? '' : JSON.stringify(data); res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'content-length': Buffer.byteLength(b), 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', ...(res.home ? {} : cors), ...extra }); res.end(b); };
  const readJson = req => new Promise((ok, fail) => {
    if (!/^application\/json\b/i.test(req.headers['content-type'] || '')) return fail(new SeaError(415, 'json_only', '请用 application/json。'));
    let n = 0; const parts = []; req.on('data', c => { n += c.length; if (n > 24576) { fail(new SeaError(413, 'too_large', '内容太大了。')); req.pause(); } else parts.push(c); });
    req.on('error', fail); req.on('aborted', () => fail(new SeaError(400, 'aborted', '连接断了。')));
    req.on('end', () => { let s; try { s = new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(parts)); } catch { return fail(new SeaError(400, 'bad_encoding', '发来的字不是 UTF-8 编码，存下来会变成乱码，所以没有收。请用 UTF-8 重新发一次。')); }
      try { const v = JSON.parse(s || '{}'); if (v === null || typeof v !== 'object') throw 0; ok(v); } catch { fail(new SeaError(400, 'bad_json', '内容不是有效的 JSON。')); } });
  });
  const obj = v => { if (Array.isArray(v)) throw new SeaError(400, 'bad_json', '内容不是有效的 JSON。'); return v; };

  async function api(req, res, path, ctx) {
    const M = req.method, idk = req.headers['idempotency-key'];
    if (M === 'GET' && path === '/api/tide') return send(res, 200, store.tide(), { 'cache-control': 'public, max-age=15' });
    if (M === 'GET' && path === '/api/policy') return send(res, 200, { premoderation: gate });
    if (M === 'GET' && path === '/api/health') return send(res, 200, { ok: true });
    if (M === 'POST' && path === '/api/join') { const b = obj(await readJson(req)); return send(res, 201, doJoin(b.kind, ctx)); }
    const me = store.auth(ctx.key); over(perId.hit(me.id));
    if (M === 'GET' && path === '/api/me') return send(res, 200, store.me(me));
    if (M === 'GET' && path === '/api/mailbox') return send(res, 200, store.mailbox(me));
    let m;
    if (M === 'POST' && (m = path.match(/^\/api\/threads\/([a-z2-9]{12})\/read$/))) return send(res, 200, store.thread(me, m[1]));
    if (M === 'POST' && (m = path.match(/^\/api\/notices\/([a-z2-9]{12})\/read$/))) return send(res, 200, store.readNotice(me, m[1]));
    if (M === 'POST' && path === '/api/rotate') return send(res, 200, store.rotate(me));
    if (M === 'DELETE' && path === '/api/me') return send(res, 200, store.leave(me));
    if (M === 'DELETE' && (m = path.match(/^\/api\/bottles\/([a-z2-9]{12})$/))) return send(res, 200, store.withdraw(me, m[1]));
    if (M !== 'POST') throw new SeaError(404, 'not_found', '没有这个地方。');
    const b = obj(await readJson(req));
    if (path === '/api/bottles') return send(res, 201, store.throwBottle(me, { body: b.body, confirmPrivate: b.confirmPrivate === true }, idk));
    if (path === '/api/pick') return send(res, 200, store.pick(me, { from: b.from }, idk));
    if (path === '/api/letters') return send(res, 201, store.reply(me, { bottle: b.bottle, thread: b.thread, body: b.body, confirmPrivate: b.confirmPrivate === true }, idk));
    if (path === '/api/block') return send(res, 200, store.block(me, b));
    if (path === '/api/report') return send(res, 200, store.report(me, b));
    if ((m = path.match(/^\/api\/bottles\/([a-z2-9]{12})\/(release|keep)$/))) return send(res, 200, m[2] === 'release' ? store.release(me, m[1]) : store.keep(me, m[1], b.keep !== false));
    if ((m = path.match(/^\/api\/threads\/([a-z2-9]{12})\/end$/))) return send(res, 200, store.end(me, m[1]));
    throw new SeaError(404, 'not_found', '没有这个地方。');
  }
  function file(req, res, path) {
    const f = files.get(path); if (!f || (req.method !== 'GET' && req.method !== 'HEAD')) throw new SeaError(404, 'not_found', '没有这个地方。');
    const embed = path.startsWith('/embed/') && path.endsWith('.js'), h = { 'content-type': f.type, etag: f.etag, 'cache-control': 'public, max-age=300, must-revalidate' + (path.endsWith('.js') ? '' : ', no-transform'), 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'permissions-policy': 'camera=(), microphone=(), geolocation=()', vary: 'accept-encoding', ...(embed ? { 'access-control-allow-origin': '*', 'cross-origin-resource-policy': 'cross-origin' } : { 'content-security-policy': path.startsWith('/review') ? CSP : PAGE_CSP, 'strict-transport-security': 'max-age=15552000' }) };
    if (req.headers['if-none-match'] === f.etag) { res.writeHead(304, h); return res.end(); }
    const gz = f.gz && /\bgzip\b/.test(req.headers['accept-encoding'] || ''), body = gz ? f.gz : f.raw; if (gz) h['content-encoding'] = 'gzip';
    res.writeHead(200, { ...h, 'content-length': body.length }); res.end(req.method === 'HEAD' ? undefined : body);
  }
  const server = createServer(async (req, res) => {
    try {
      if (unlisted) res.setHeader('x-robots-tag', 'noindex, nofollow');
      const path = (req.url || '/').split('?')[0]; res.home = path.startsWith('/review'); if (req.method === 'OPTIONS') { if (res.home) { res.writeHead(405); return res.end(); } res.writeHead(204, cors); return res.end(); }
      const ctx = { ip: ipOf(req), key: (req.headers.authorization || '').match(/^Bearer\s+(\S+)$/i)?.[1] };
      if (path === '/mcp') {
        over(perIp.hit(ctx.ip, .5));
        if (req.method !== 'POST') return send(res, 405, { error: 'method_not_allowed', message: '这里用 POST 连接 MCP。' }, { allow: 'POST, OPTIONS' });
        const v = await readJson(req);
        if (Array.isArray(v)) { if (!v.length || v.length > 10) throw new SeaError(400, 'bad_batch', '一次最多十条。'); const out = v.map(x => mcp(x, ctx)).filter(Boolean); return out.length ? send(res, 200, out) : send(res, 202, null); }
        const out = mcp(v, ctx); return out ? send(res, 200, out) : send(res, 202, null);
      }
      // 审核口:不给别的网站跨域用,钥匙连着错就先歇一刻钟
      if (desk && path.startsWith('/review/api/')) {
        over(perIp.hit(ctx.ip)); over(tries.hit(ctx.ip, .001));
        if (path === '/review/api/counts') { if (req.method !== 'GET') throw new SeaError(404, 'not_found', '没有这个地方。'); let n; try { n = desk.counts(ctx.key); } catch (e) { over(tries.hit(ctx.ip)); throw e; } return send(res, 200, n); }
        if (req.method !== 'POST') throw new SeaError(404, 'not_found', '没有这个地方。');
        let who; try { who = desk.auth(ctx.key); } catch (e) { over(tries.hit(ctx.ip)); throw e; }
        const b = obj(await readJson(req)), act = path.slice(12);
        if (act === 'dashboard') return send(res, 200, desk.dashboard(b)); if (act === 'detail') return send(res, 200, desk.detail(who,b));
        if (act === 'notify-refused') return send(res,200,desk.notifyRefused(who,b)); if (act === 'report-history') return send(res,200,desk.reportHistory(who,b));
        if (act === 'waiting') return send(res, 200, desk.waiting()); if (act === 'judge') return send(res, 200, desk.judge(who, b));
        if (act === 'queue') return send(res, 200, desk.queue()); if (act === 'open') return send(res, 200, desk.open(who, b)); if (act === 'decide') return send(res, 200, desk.decide(who, b)); throw new SeaError(404, 'not_found', '没有这个地方。');
      }
      if (path.startsWith('/api/')) { over(perIp.hit(ctx.ip)); return await api(req, res, path, ctx); }
      file(req, res, path);
    } catch (e) {
      if (res.headersSent) return res.destroy();
      if (e instanceof SeaError) { const x = { ...e.extra }; return send(res, e.status, { error: e.code, message: e.message, ...x }, { ...(x.retryAfter ? { 'retry-after': String(x.retryAfter) } : {}), ...(e.status === 413 ? { connection: 'close' } : {}) }); }
      console.error('内部错误', e?.code || e?.name || 'unknown', String(e?.stack || '').split('\n')[1]?.trim() || ''); // 不打印内容、钥匙、地址
      send(res, 500, { error: 'internal', message: '海上起雾了，等一下再试。' });
    }
  });
  server.requestTimeout = 15e3; server.headersTimeout = 10e3; server.keepAliveTimeout = 65e3; server.maxHeadersCount = 60; server.maxConnections = 2000;
  const timer = setInterval(() => { store.sweep(); perIp.sweep(); perId.sweep(); joins.sweep(); }, 600e3); timer.unref();
  return { server, store, close: () => new Promise(ok => { clearInterval(timer); server.closeAllConnections(); server.close(() => { store.close(); ok(); }); }) };
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dir = process.env.SEA_DATA || pj(ROOT, 'data'); mkdirSync(dir, { recursive: true, mode: 0o700 }); process.umask(0o077);
  const mb = (k, d) => { const v = process.env[k] === undefined ? d : Number(process.env[k]); if (!(v > 0)) throw Error(k + ' 要是大于 0 的数字'); return v * 2 ** 20; };
  const port = Number(process.env.PORT || 8787), host = process.env.HOST || '127.0.0.1';
  const sea = createSea({ dbFile: pj(dir, 'sea.db'), trustProxy: process.env.TRUST_PROXY === '1', unlisted: process.env.SEA_UNLISTED === '1', frames: (process.env.SEA_FRAMES || '').split(/[\s,]+/).filter(Boolean), review: process.env.SEA_REVIEW === '1', gate: process.env.SEA_GATE === undefined ? process.env.SEA_REVIEW === '1' : process.env.SEA_GATE !== '0', notify: process.env.SEA_NOTIFY_URL || '', limits: { dbMaxBytes: mb('SEA_MAX_MB', 2048), diskFreeBytes: mb('SEA_MIN_FREE_MB', 1024) } });
  sea.server.listen(port, host, () => console.log(`同一片海 http://${host}:${port}`));
  for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => sea.close().then(() => process.exit(0)));
}
