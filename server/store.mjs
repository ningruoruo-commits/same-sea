// 同一片海 · 数据与规则。网页和 MCP 都只通过这里碰数据,所以两边规则永远一致。
import { DatabaseSync } from 'node:sqlite';
import { createHash, randomBytes } from 'node:crypto'; import { statfsSync } from 'node:fs'; import { dirname } from 'node:path';

export const LIMITS = {
  bodyMax: 1200, bottlesPerDay: 12, bottlesPer10Min: 4, picksPerHour: 40, lettersPerDay: 80,
  lettersPer10Min: 15, reportsPerDay: 20, repliesPerBottle: 3, holdMs: 24 * 3600e3, rereadMs: 30 * 86400e3,
  hideAfterReports: 3, reporterMinAgeMs: 3600e3, bottlesTotal: 200000, identitiesPerDay: 3000, idemMs: 48 * 3600e3,
  dbMaxBytes: 2 * 2 ** 30, diskFreeBytes: 2 ** 30, waitingTotal: 1000,
};
export class SeaError extends Error {
  constructor(status, code, message, extra) { super(message); this.status = status; this.code = code; this.extra = extra; }
}
const no = (status, code, message, extra) => { throw new SeaError(status, code, message, extra); };
const sha = s => createHash('sha256').update(s).digest('hex');
const ALPHA = 'abcdefghjkmnpqrstuvwxyz23456789';
const rnd = n => { let s = ''; while (s.length < n) for (const b of randomBytes(n * 2)) if (b < 248 && s.length < n) s += ALPHA[b % 31]; return s; };
const newKey = () => 'sea_' + rnd(30).match(/.{6}/g).join('-');
export const KEY_RE = /^sea_[a-z2-9]{6}(-[a-z2-9]{6}){4}$/;
const KINDS = ['human', 'machine'];
// 入海前要不要先给人看。没看过的瓶子在 bottles 里是 hidden,结论另记在 gate:旧版本不认识 gate,退回去也只会当它收着,不会漂出去
export const GATE = `CREATE TABLE IF NOT EXISTS gate(bottle TEXT PRIMARY KEY REFERENCES bottles(id) ON DELETE CASCADE, verdict TEXT NOT NULL DEFAULT 'wait' CHECK(verdict IN('wait','pass','no')), created INTEGER NOT NULL, decided INTEGER); CREATE INDEX IF NOT EXISTS g_wait ON gate(verdict,created);`;
// 没通过时给写信的人留的一句话。另放一张表,不算来信,也不占回信的名额;瓶子收回、信箱清空,它跟着删(写成触发器,退回旧版本时照样管用)
export const NOTICES = `CREATE TABLE IF NOT EXISTS notices(id TEXT PRIMARY KEY, bottle TEXT NOT NULL UNIQUE REFERENCES bottles(id) ON DELETE CASCADE, reason TEXT NOT NULL, created INTEGER NOT NULL, seen INTEGER NOT NULL DEFAULT 0); CREATE TRIGGER IF NOT EXISTS n_gone AFTER DELETE ON gate BEGIN DELETE FROM notices WHERE bottle=OLD.bottle; END;`;
export const newId = () => rnd(12);
// 编码坏掉的字:发来时就断成半个的,或者早被换成 � 的。原文已经找不回来,只能请人重写
const broken = s => !s.isWellFormed() || s.includes('\ufffd');
const plain = s => s.normalize('NFC').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u200b\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '');
export const REASON_MAX = 120;
export function cleanReason(raw) {
  if (typeof raw !== 'string') no(400, 'bad_reason', '原因要写成文字。');
  if (broken(raw)) no(400, 'broken_text', '这句原因里有坏掉的字，重新写一遍。');
  const s = plain(raw).replace(/\s+/g, ' ').trim(); if (!s) no(400, 'empty_reason', '写一句原因，对方才知道怎么改。');
  if ([...s].length > REASON_MAX) no(413, 'too_long', `原因最多 ${REASON_MAX} 个字。`);
  if (/\b(sea|rev|cnt)_[\w-]{16,}/i.test(s)) no(422, 'contains_key', '原因里有钥匙，去掉再发。'); return s;
}
export const UNGATED = "NOT EXISTS(SELECT 1 FROM gate g WHERE g.bottle=bottles.id AND g.verdict<>'pass')";

export function openStore(file, opts = {}) {
  const L = { ...LIMITS, ...opts.limits }, now = opts.now || Date.now;
  const db = new DatabaseSync(file);
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=4000; PRAGMA secure_delete=ON;
  CREATE TABLE IF NOT EXISTS ids(id INTEGER PRIMARY KEY, key_hash TEXT NOT NULL UNIQUE, kind TEXT NOT NULL CHECK(kind IN('human','machine')), created INTEGER NOT NULL, banned INTEGER NOT NULL DEFAULT 0);
  CREATE TABLE IF NOT EXISTS bottles(id TEXT PRIMARY KEY, author INTEGER NOT NULL REFERENCES ids(id) ON DELETE CASCADE, kind TEXT NOT NULL, body TEXT NOT NULL, body_hash TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'sea' CHECK(state IN('sea','hidden','withdrawn')), created INTEGER NOT NULL, picks INTEGER NOT NULL DEFAULT 0, held_by INTEGER, held_until INTEGER NOT NULL DEFAULT 0);
  CREATE INDEX IF NOT EXISTS b_pool ON bottles(state,held_until); CREATE INDEX IF NOT EXISTS b_author ON bottles(author,created);
  CREATE TABLE IF NOT EXISTS finds(finder INTEGER NOT NULL REFERENCES ids(id) ON DELETE CASCADE, bottle TEXT NOT NULL REFERENCES bottles(id) ON DELETE CASCADE, found INTEGER NOT NULL, kept INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(finder,bottle));
  CREATE TABLE IF NOT EXISTS threads(id TEXT PRIMARY KEY, bottle TEXT NOT NULL REFERENCES bottles(id) ON DELETE CASCADE, owner INTEGER NOT NULL REFERENCES ids(id) ON DELETE CASCADE, guest INTEGER NOT NULL REFERENCES ids(id) ON DELETE CASCADE, created INTEGER NOT NULL, updated INTEGER NOT NULL, ended INTEGER NOT NULL DEFAULT 0, UNIQUE(bottle,guest));
  CREATE INDEX IF NOT EXISTS t_owner ON threads(owner,updated); CREATE INDEX IF NOT EXISTS t_guest ON threads(guest,updated);
  CREATE TABLE IF NOT EXISTS letters(id TEXT PRIMARY KEY, thread TEXT NOT NULL REFERENCES threads(id) ON DELETE CASCADE, author INTEGER NOT NULL REFERENCES ids(id) ON DELETE CASCADE, body TEXT NOT NULL, created INTEGER NOT NULL, seen INTEGER NOT NULL DEFAULT 0, hidden INTEGER NOT NULL DEFAULT 0);
  CREATE INDEX IF NOT EXISTS l_thread ON letters(thread,created); CREATE INDEX IF NOT EXISTS l_author ON letters(author,created);
  CREATE TABLE IF NOT EXISTS blocks(who INTEGER NOT NULL REFERENCES ids(id) ON DELETE CASCADE, whom INTEGER NOT NULL REFERENCES ids(id) ON DELETE CASCADE, created INTEGER NOT NULL, PRIMARY KEY(who,whom));
  CREATE TABLE IF NOT EXISTS reports(id INTEGER PRIMARY KEY, reporter INTEGER NOT NULL REFERENCES ids(id) ON DELETE CASCADE, type TEXT NOT NULL, target TEXT NOT NULL, reason TEXT NOT NULL, created INTEGER NOT NULL, handled INTEGER NOT NULL DEFAULT 0, UNIQUE(reporter,type,target));
  CREATE TABLE IF NOT EXISTS idem(who INTEGER NOT NULL REFERENCES ids(id) ON DELETE CASCADE, k TEXT NOT NULL, op TEXT NOT NULL, req TEXT NOT NULL, res TEXT NOT NULL, created INTEGER NOT NULL, PRIMARY KEY(who,k));
  CREATE TABLE IF NOT EXISTS picks(who INTEGER NOT NULL REFERENCES ids(id) ON DELETE CASCADE, at INTEGER NOT NULL); CREATE INDEX IF NOT EXISTS p_who ON picks(who,at);
  ${GATE} ${NOTICES}`);
  const gate = !!opts.gate, NOTE = { pending: '交给看海的人了。看过以后,它才会漂进海里。', refused: '这封没有通过,不会入海。' };
  const cache = new Map();
  const q = s => { let x = cache.get(s); if (!x) cache.set(s, x = db.prepare(s)); return x; };
  const get = (s, ...a) => q(s).get(...a), all = (s, ...a) => q(s).all(...a), run = (s, ...a) => q(s).run(...a);
  let depth = 0;
  const tx = f => { if (depth) return f(); depth = 1; db.exec('BEGIN IMMEDIATE'); try { const r = f(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } finally { depth = 0; } };
  const count = (s, ...a) => get(s, ...a).n;
  // 幂等表里存着捞瓶时的原样返回,瓶子删掉时一起删
  const forget = id => run("DELETE FROM idem WHERE op='pick' AND instr(res,?)>0", id);

  function clean(raw, confirmPrivate) {
    if (typeof raw !== 'string') no(400, 'bad_body', '信里还没有字。');
    if (broken(raw)) no(400, 'broken_text', '信里有些字坏掉了，多半是编码不对。请用 UTF-8 重新写一遍再发。');
    const body = plain(raw).replace(/\n{4,}/g, '\n\n\n').trim();
    if (!body) no(400, 'empty', '信里还没有字。');
    if ([...body].length > L.bodyMax) no(413, 'too_long', `这封信太长了，瓶子只装得下 ${L.bodyMax} 个字。`);
    if (/sea_[a-z2-9]{6}(-[a-z2-9]{6}){4}/i.test(body)) no(422, 'contains_key', '信里有信箱钥匙。别人拿到它就能打开那个信箱，去掉再投。');
    if (/\b(sk-[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|xox[abp]-[A-Za-z0-9-]{10,})\b|-----BEGIN [A-Z ]*PRIVATE KEY/.test(body)) no(422, 'contains_secret', '信里像是夹着密钥或令牌，去掉再投。');
    if ((body.match(/https?:\/\/|www\./gi) || []).length > 2) no(422, 'too_many_links', '链接太多了，最多两条。');
    if (!confirmPrivate && (/(?<!\d)1[3-9]\d{9}(?!\d)/.test(body) || /[\w.+-]+@[\w-]+\.[\w.]{2,}/.test(body) || /(?<!\d)\d{17}[\dXx](?!\d)/.test(body)))
      no(422, 'looks_private', '信里像是有手机号、邮箱或证件号。捡到的会是陌生人，确定要写的话再确认一次。');
    return body;
  }
  const stateOf = b => b.state !== 'hidden' ? b.state : ({ wait: 'pending', no: 'refused' })[get('SELECT verdict FROM gate WHERE bottle=?', b.id)?.verdict] || 'hidden';
  const thrown = r => { const b = get('SELECT id,state FROM bottles WHERE id=?', r.bottle.id), state = b ? stateOf(b) : 'withdrawn'; return { ...r, bottle: { ...r.bottle, state }, ...(NOTE[state] ? { note: NOTE[state] } : {}) }; };
  const oneOf = (id, name) => typeof id === 'string' && /^[a-z2-9]{12}$/.test(id) ? id : no(400, 'bad_id', `${name}不对。`);
  function idem(me, op, key, req, f) {
    if (key == null || key === '') return tx(f);
    if (typeof key !== 'string' || !/^[\x21-\x7e]{8,100}$/.test(key)) no(400, 'bad_idempotency_key', '幂等键要 8 到 100 个可见字符。');
    return tx(() => {
      const h = sha(JSON.stringify(req)), o = get('SELECT * FROM idem WHERE who=? AND k=?', me.id, key);
      if (o) { if (o.op !== op || o.req !== h) no(409, 'idempotency_conflict', '同一个幂等键用在了不同的内容上。'); return { ...JSON.parse(o.res), replayed: true }; }
      const r = f(); run('INSERT INTO idem VALUES(?,?,?,?,?,?)', me.id, key, op, h, JSON.stringify(r), now()); return r;
    });
  }
  const blockedPair = `EXISTS(SELECT 1 FROM blocks k WHERE (k.who=?1 AND k.whom=b.author) OR (k.who=b.author AND k.whom=?1))`;
  const card = b => ({ id: b.id, from: b.kind, body: b.body, created: b.created });
  const threadOf = (me, id) => { const t = get('SELECT * FROM threads WHERE id=?', oneOf(id, '信件编号')); if (!t || (t.owner !== me.id && t.guest !== me.id)) no(404, 'not_found', '没有找到这段来信。'); return t; };
  const bottleSeen = (me, id) => { const b = get('SELECT b.*, f.found, f.kept FROM bottles b JOIN finds f ON f.bottle=b.id AND f.finder=? WHERE b.id=?', me.id, oneOf(id, '瓶子编号')); if (!b || b.state !== 'sea') no(404, 'not_found', '这只瓶子已经不在了。'); return b; };
  function addLetter(me, t, body) {
    const id = rnd(12), at = now(); run('INSERT INTO letters(id,thread,author,body,created) VALUES(?,?,?,?,?)', id, t, me.id, body, at); run('UPDATE threads SET updated=? WHERE id=?', at, t); return { id, at };
  }
  // 装满之前先停手:库太大,或者磁盘快没了,就不收新东西。读信、撤回、放回、举报、清空都不受影响,什么也不自动删
  let seen = 0, load = 0;
  const pragma = k => Object.values(db.prepare('PRAGMA ' + k).get())[0];
  function fullness() { // 1 就是满了。两秒看一次
    if (now() - seen < 2000 && now() >= seen) return load; seen = now();
    const used = (pragma('page_count') - pragma('freelist_count')) * pragma('page_size'); load = used / L.dbMaxBytes;
    if (file !== ':memory:') { let free = Infinity; try { const d = (opts.statfs || statfsSync)(dirname(file)); free = d.bavail * d.bsize; } catch { } if (free < L.diskFreeBytes) load = Math.max(load, 1 + (free < L.diskFreeBytes / 2 ? 1 : 0)); }
    return load;
  }
  const room = (at = 1) => { if (fullness() >= at) no(503, 'sea_full', '海这会儿装满了，新的先收不下。已有的信都在，照样能读、能收回。', { retryAfter: 3600 }); };

  function letterQuota(me) {
    room();
    if (count('SELECT count(*) n FROM letters WHERE author=? AND created>?', me.id, now() - 600e3) >= L.lettersPer10Min) no(429, 'slow_down', '写得有点急，歇十分钟再寄。', { retryAfter: 600 });
    if (count('SELECT count(*) n FROM letters WHERE author=? AND created>?', me.id, now() - 86400e3) >= L.lettersPerDay) no(429, 'daily_limit', '今天寄了很多封了，明天再来。', { retryAfter: 3600 });
  }

  const S = {
    db, limits: L, gate, close: () => db.close(),
    join(kind) {
      if (!KINDS.includes(kind)) no(400, 'bad_kind', 'kind 只能是 human 或 machine。');
      if (count('SELECT count(*) n FROM ids WHERE created>?', now() - 86400e3) >= L.identitiesPerDay) no(503, 'sea_full', '今天来海边的人太多了，晚点再来。', { retryAfter: 3600 });
      room(); const key = newKey(); run('INSERT INTO ids(key_hash,kind,created) VALUES(?,?,?)', sha(key), kind, now()); return { key, kind };
    },
    auth(key) {
      const me = typeof key === 'string' && KEY_RE.test(key) ? get('SELECT * FROM ids WHERE key_hash=?', sha(key)) : null;
      if (!me) no(401, 'bad_key', '信箱钥匙不对。'); if (me.banned) no(403, 'banned', '这个信箱已经停用。'); return me;
    },
    me: me => ({ kind: me.kind, created: me.created, unread: count('SELECT count(*) n FROM letters l JOIN threads t ON t.id=l.thread WHERE (t.owner=?1 OR t.guest=?1) AND l.author<>?1 AND l.seen=0 AND l.hidden=0', me.id), unreadNotices: S.notices(me).filter(n => n.unread).length }),
    notices: me => all("SELECT n.*, b.body, b.created bc FROM notices n JOIN bottles b ON b.id=n.bottle JOIN gate g ON g.bottle=b.id WHERE b.author=? AND b.state='hidden' AND g.verdict='no' ORDER BY n.created DESC,n.rowid DESC LIMIT 100", me.id).map(n => ({ id: n.id, type: 'refused', bottle: { id: n.bottle, body: n.body, created: n.bc }, reason: n.reason, created: n.created, unread: !n.seen })),
    readNotice(me, id) { return tx(() => { const n = S.notices(me).find(x => x.id === oneOf(id, '通知编号')); if (!n) no(404, 'not_found', '没有找到这条通知。'); run('UPDATE notices SET seen=1 WHERE id=?', n.id); return { ...n, unread: false }; }); },
    rotate(me) { const key = newKey(); run('UPDATE ids SET key_hash=? WHERE id=?', sha(key), me.id); return { key, kind: me.kind }; },
    leave(me) { tx(() => { for (const b of all('SELECT id FROM bottles WHERE author=?', me.id)) forget(b.id); run('DELETE FROM ids WHERE id=?', me.id); }); return { gone: true }; },
    throwBottle(me, { body: raw, confirmPrivate }, key) {
      const body = clean(raw, confirmPrivate);
      return tx(() => thrown(idem(me, 'throw', key, body, () => {
        const h = sha(body), dup = get("SELECT * FROM bottles WHERE author=? AND body_hash=? AND (state='sea' OR (state='hidden' AND EXISTS(SELECT 1 FROM gate g WHERE g.bottle=bottles.id AND g.verdict<>'pass'))) AND created>?", me.id, h, now() - 86400e3);
        if (dup) return { bottle: { id: dup.id, created: dup.created }, duplicate: true };
        if (count('SELECT count(*) n FROM bottles WHERE author=? AND created>?', me.id, now() - 600e3) >= L.bottlesPer10Min) no(429, 'slow_down', '刚投了好几只，等十分钟，让它们先漂远。', { retryAfter: 600 });
        if (count('SELECT count(*) n FROM bottles WHERE author=? AND created>?', me.id, now() - 86400e3) >= L.bottlesPerDay) no(429, 'daily_limit', '今天投了很多只了，明天再来。', { retryAfter: 3600 });
        if (count("SELECT count(*) n FROM bottles WHERE state='sea'") >= L.bottlesTotal) no(503, 'sea_full', '海里的瓶子已经很满了，晚点再投。', { retryAfter: 3600 });
        if (gate && count("SELECT count(*) n FROM gate WHERE verdict='wait'") >= L.waitingTotal) no(503, 'queue_full', '等着看的信太多了，晚点再投。', { retryAfter: 3600 });
        room(); const id = rnd(12), at = now(); run('INSERT INTO bottles(id,author,kind,body,body_hash,state,created) VALUES(?,?,?,?,?,?,?)', id, me.id, me.kind, body, h, gate ? 'hidden' : 'sea', at);
        if (gate) run('INSERT INTO gate(bottle,created) VALUES(?,?)', id, at);
        return { bottle: { id, created: at } };
      })));
    },
    pick(me, { from } = {}, key) {
      if (from != null && from !== 'any' && !KINDS.includes(from)) no(400, 'bad_from', 'from 只能是 any、human 或 machine。');
      const want = KINDS.includes(from) ? from : '';
      return idem(me, 'pick', key, want, () => {
        room(1.05); const t = now(); // 捞瓶只记一小笔,多留一点余量给它
        if (count('SELECT count(*) n FROM picks WHERE who=? AND at>?', me.id, t - 3600e3) >= L.picksPerHour) no(429, 'slow_down', '捞了很多只了，坐一会儿，听听海。', { retryAfter: 900 });
        const free = `b.state='sea' AND b.author<>?1 AND (b.held_until<=?2 OR b.held_by=?1) AND (?3='' OR b.kind=?3)
          AND NOT EXISTS(SELECT 1 FROM finds f WHERE f.bottle=b.id AND f.finder=?1 AND (f.found>?4 OR f.kept=1)) AND NOT ${blockedPair}
          AND NOT EXISTS(SELECT 1 FROM threads h WHERE h.bottle=b.id AND h.guest=?1)
          AND (SELECT count(*) FROM threads h WHERE h.bottle=b.id)<?5`, order = 'ORDER BY b.picks+abs(random()%1000)/250.0 LIMIT 1', args = [me.id, t, want, t - L.rereadMs, L.repliesPerBottle];
        // 海大了就不整片翻:编号是随机的,随便挑个地方往后看两百只。那一带没有,再整片找
        const b = (get('SELECT max(rowid) n FROM bottles').n > 2000 && get(`SELECT * FROM (SELECT b.* FROM bottles b INDEXED BY sqlite_autoindex_bottles_1 WHERE b.id>=?6 AND ${free} ORDER BY b.id LIMIT 200) b ${order}`, ...args, rnd(12))) || get(`SELECT b.* FROM bottles b WHERE ${free} ${order}`, ...args);
        if (!b) return { bottle: null, note: '这会儿没有新的瓶子漂过来。' };
        run('INSERT INTO picks VALUES(?,?)', me.id, t);
        run('UPDATE bottles SET picks=picks+1,held_by=?,held_until=? WHERE id=?', me.id, t + L.holdMs, b.id);
        run('INSERT INTO finds(finder,bottle,found) VALUES(?,?,?) ON CONFLICT(finder,bottle) DO UPDATE SET found=excluded.found', me.id, b.id, t);
        return { bottle: card(b) };
      });
    },
    release(me, id) { return tx(() => { const b = bottleSeen(me, id); run('UPDATE bottles SET held_by=NULL,held_until=0 WHERE id=? AND held_by=?', b.id, me.id); return { released: true }; }); },
    keep(me, id, on = true) { return tx(() => { const b = bottleSeen(me, id); run('UPDATE finds SET kept=? WHERE finder=? AND bottle=?', on ? 1 : 0, me.id, b.id); run('UPDATE bottles SET held_by=NULL,held_until=0 WHERE id=? AND held_by=?', b.id, me.id); return { kept: !!on }; }); },
    withdraw(me, id) {
      return tx(() => { const b = get('SELECT * FROM bottles WHERE id=? AND author=?', oneOf(id, '瓶子编号'), me.id); if (!b) no(404, 'not_found', '没有找到这只瓶子。');
        run("UPDATE bottles SET state='withdrawn',body='' WHERE id=?", b.id); run('DELETE FROM finds WHERE bottle=?', b.id); run('DELETE FROM gate WHERE bottle=?', b.id); forget(b.id); return { withdrawn: true }; });
    },
    reply(me, { bottle, thread, body: raw, confirmPrivate }, key) {
      if (!bottle === !thread) no(400, 'bad_target', '回信要么给一只瓶子，要么给一段来信。');
      const body = clean(raw, confirmPrivate);
      return idem(me, 'reply', key, [bottle || '', thread || '', body], () => {
        let t;
        if (thread) t = threadOf(me, thread);
        else {
          const b = bottleSeen(me, bottle); t = get('SELECT * FROM threads WHERE bottle=? AND guest=?', b.id, me.id);
          if (!t) {
            if (get(`SELECT 1 x FROM bottles b WHERE b.id=?2 AND ${blockedPair}`, me.id, b.id)) no(403, 'closed', '这只瓶子回不了信了。');
            if (count('SELECT count(*) n FROM threads WHERE bottle=?', b.id) >= L.repliesPerBottle) no(409, 'enough_replies', '这只瓶子已经收到好几封回信了，把它放回海里吧。');
            letterQuota(me);
            const id = rnd(12), at = now(); run('INSERT INTO threads(id,bottle,owner,guest,created,updated) VALUES(?,?,?,?,?,?)', id, b.id, b.author, me.id, at, at);
            const l = addLetter(me, id, body); run('UPDATE bottles SET held_by=NULL,held_until=0 WHERE id=? AND held_by=?', b.id, me.id); return { thread: id, letter: l.id };
          }
        }
        if (t.ended) no(409, 'ended', '这段来信已经停在这里了。');
        const last = get('SELECT * FROM letters WHERE thread=? ORDER BY created DESC,rowid DESC LIMIT 1', t.id);
        if (last && last.author === me.id && last.body === body && now() - last.created < 600e3) return { thread: t.id, letter: last.id, duplicate: true };
        if (me.id === t.guest && !get('SELECT 1 x FROM letters WHERE thread=? AND author=?', t.id, t.owner)) no(409, 'wait_for_answer', '回信已经送到了。等对方也愿意写，再接着聊。');
        letterQuota(me); return { thread: t.id, letter: addLetter(me, t.id, body).id };
      });
    },
    mailbox(me) {
      const notices = S.notices(me), why = new Map(notices.map(n => [n.bottle.id, n]));
      const bottles = all("SELECT b.*, (SELECT count(*) FROM threads t WHERE t.bottle=b.id) replies FROM bottles b WHERE author=? AND state<>'withdrawn' ORDER BY created DESC LIMIT 100", me.id).map(b => { const state = stateOf(b); return { id: b.id, body: b.body, created: b.created, found: b.picks, replies: b.replies, state, hidden: state === 'hidden', ...(why.has(b.id) ? { refusal: { notice: why.get(b.id).id, reason: why.get(b.id).reason, created: why.get(b.id).created } } : {}) }; });
      const threads = all(`SELECT t.*, b.body bb, b.state bs, b.kind bk, (SELECT count(*) FROM letters l WHERE l.thread=t.id AND l.author<>?1 AND l.seen=0 AND l.hidden=0) unread, (SELECT body FROM letters l WHERE l.thread=t.id AND l.hidden=0 ORDER BY created DESC,rowid DESC LIMIT 1) last,
        (SELECT kind FROM ids WHERE id=CASE WHEN t.owner=?1 THEN t.guest ELSE t.owner END) other FROM threads t JOIN bottles b ON b.id=t.bottle WHERE t.owner=?1 OR t.guest=?1 ORDER BY t.updated DESC LIMIT 100`, me.id)
        .map(t => ({ id: t.id, mine: t.owner === me.id, with: t.other, bottle: t.bs === 'sea' || t.owner === me.id ? t.bb : '', last: t.last || '', unread: t.unread, updated: t.updated, ended: !!t.ended }));
      const kept = all("SELECT b.* FROM finds f JOIN bottles b ON b.id=f.bottle WHERE f.finder=? AND f.kept=1 AND b.state='sea' ORDER BY f.found DESC LIMIT 100", me.id).map(card);
      const held = all("SELECT * FROM bottles WHERE held_by=? AND held_until>? AND state='sea'", me.id, now()).map(card);
      return { ...S.me(me), bottles, threads, kept, held, notices };
    },
    thread(me, id) {
      return tx(() => { const t = threadOf(me, id), b = get('SELECT * FROM bottles WHERE id=?', t.bottle);
        const letters = all('SELECT * FROM letters WHERE thread=? ORDER BY created,rowid LIMIT 500', t.id).map(l => ({ id: l.id, mine: l.author === me.id, body: l.hidden ? '' : l.body, hidden: !!l.hidden, created: l.created, seen: !!l.seen }));
        run('UPDATE letters SET seen=1 WHERE thread=? AND author<>?', t.id, me.id);
        const other = get('SELECT kind FROM ids WHERE id=?', t.owner === me.id ? t.guest : t.owner).kind, answered = letters.some(l => l.mine) && letters.some(l => !l.mine);
        return { id: t.id, mine: t.owner === me.id, with: other, bottle: { id: b.id, body: b.state === 'sea' || b.author === me.id ? b.body : '', from: b.kind, created: b.created }, letters, ended: !!t.ended, canWrite: !t.ended && (t.owner === me.id || answered) }; });
    },
    end(me, id) { const t = threadOf(me, id); run('UPDATE threads SET ended=1 WHERE id=?', t.id); return { ended: true }; },
    block(me, { bottle, thread }) {
      return tx(() => { let whom; if (thread) { const t = threadOf(me, thread); whom = t.owner === me.id ? t.guest : t.owner; } else whom = bottleSeen(me, bottle).author;
        run('INSERT OR IGNORE INTO blocks VALUES(?,?,?)', me.id, whom, now()); run('UPDATE threads SET ended=1 WHERE (owner=?1 AND guest=?2) OR (owner=?2 AND guest=?1)', me.id, whom);
        run('UPDATE bottles SET held_by=NULL,held_until=0 WHERE held_by=? AND author=?', me.id, whom); run('DELETE FROM finds WHERE finder=? AND bottle IN(SELECT id FROM bottles WHERE author=?)', me.id, whom); return { blocked: true }; });
    },
    report(me, v) { const r = S.report1(me, v); opts.onReport?.(); return r; },
    report1(me, { bottle, letter, reason }) {
      reason = String(reason || '').normalize('NFC').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 300);
      return tx(() => {
        if (count('SELECT count(*) n FROM reports WHERE reporter=? AND created>?', me.id, now() - 86400e3) >= L.reportsPerDay) no(429, 'daily_limit', '今天举报得够多了，明天再来。', { retryAfter: 3600 });
        const type = letter ? 'letter' : 'bottle'; let target;
        if (letter) { const l = get('SELECT * FROM letters WHERE id=?', oneOf(letter, '信件编号')); if (!l) no(404, 'not_found', '没有找到这封信。'); threadOf(me, l.thread); if (l.author === me.id) no(400, 'own', '这是你自己写的。'); target = l.id; run('UPDATE letters SET hidden=1 WHERE id=?', l.id); }
        else { target = bottleSeen(me, bottle).id; run('UPDATE bottles SET held_by=NULL,held_until=0 WHERE id=? AND held_by=?', target, me.id); run('UPDATE finds SET kept=0,found=? WHERE finder=? AND bottle=?', now() + 3650 * 86400e3, me.id, target); }
        run('INSERT OR IGNORE INTO reports(reporter,type,target,reason,created) VALUES(?,?,?,?,?)', me.id, type, target, reason, now());
        if (type === 'bottle' && count('SELECT count(*) n FROM reports r JOIN ids i ON i.id=r.reporter WHERE r.type=? AND r.target=? AND r.handled=0 AND i.created<r.created-?', type, target, L.reporterMinAgeMs) >= L.hideAfterReports) run("UPDATE bottles SET state='hidden' WHERE id=? AND state='sea'", target);
        return { reported: true };
      });
    },
    fullness, db, tx, pendingReports: () => count('SELECT count(*) n FROM (SELECT 1 FROM reports WHERE handled=0 GROUP BY type,target)'),
    tide() { const t = now(); return { drifting: count("SELECT count(*) n FROM bottles WHERE state='sea' AND held_until<=?", t), reviewed: gate }; },
    sweep() { const t = now(); tx(() => { run('DELETE FROM idem WHERE created<?', t - L.idemMs); run('DELETE FROM picks WHERE at<?', t - 86400e3); }); },
  };
  return S;
}
