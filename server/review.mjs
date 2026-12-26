// 审核。默认关着,SEA_REVIEW=1 才有。审核的人只看得到等着入海的和被举报的,看不到是谁写的、谁举报的,也封不了人。
import { createHash, randomBytes } from 'node:crypto';
import { SeaError, UNGATED, cleanReason, newId } from './store.mjs';
const sha = s => createHash('sha256').update(s).digest('hex'), no = (st, code, msg) => { throw new SeaError(st, code, msg); };
export const schema = `CREATE TABLE IF NOT EXISTS reviewers(id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, hash TEXT NOT NULL UNIQUE, created INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS review_log(id INTEGER PRIMARY KEY, reviewer TEXT NOT NULL, action TEXT NOT NULL, type TEXT NOT NULL, target TEXT NOT NULL, at INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS counters(id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, hash TEXT NOT NULL UNIQUE, created INTEGER NOT NULL);`;
// 只能数数的钥匙:拿着它只看得到两个数字
export function newCounter(db, name) { const token = 'cnt_' + randomBytes(24).toString('base64url'); db.prepare('INSERT INTO counters(name,hash,created) VALUES(?,?,?)').run(name, sha(token), Date.now()); return token; }
export function newReviewer(db, name) { const token = 'rev_' + randomBytes(24).toString('base64url'); db.prepare('INSERT INTO reviewers(name,hash,created) VALUES(?,?,?)').run(name, sha(token), Date.now()); return token; }
export function createReview(db, tx) {
  db.exec(schema);
  const get = (s, ...a) => db.prepare(s).get(...a), run = (s, ...a) => db.prepare(s).run(...a);
  const pendingCount = () => get('SELECT count(*) n FROM (SELECT 1 FROM reports WHERE handled=0 GROUP BY type,target)').n;
  const waiting = () => get("SELECT count(*) n FROM gate g JOIN bottles b ON b.id=g.bottle WHERE g.verdict='wait' AND b.state='hidden'").n;
  const pick = b => { const type = b?.type, id = b?.id; if ((type !== 'bottle' && type !== 'letter') || !/^[a-z2-9]{12}$/.test(id || '')) no(400, 'bad_id', '编号不对。'); if (!get('SELECT 1 FROM reports WHERE type=? AND target=? AND handled=0', type, id)) no(404, 'not_found', '这一封没有待处理的举报。'); return { type, id }; };
  const log = (who, act, x) => run('INSERT INTO review_log(reviewer,action,type,target,at) VALUES(?,?,?,?,?)', who, act, x.type, x.id, Date.now());
  return {
    pendingCount,
    auth(t) { const r = /^rev_[\w-]{32}$/.test(t || '') && get('SELECT name FROM reviewers WHERE hash=?', sha(t)); return r ? r.name : no(401, 'no_entry', '这把审核钥匙不对，或者已经收回了。'); },
    counts(t) { if (!(/^cnt_[\w-]{32}$/.test(t || '') && get('SELECT 1 FROM counters WHERE hash=?', sha(t)))) no(401, 'no_entry', '这把计数钥匙不对，或者已经收回了。'); return { bottles: waiting(), reports: pendingCount() }; },
    // 等着入海的,先来的先看。只给正文和时间
    waiting: () => ({ total: waiting(), waiting: db.prepare("SELECT b.id,b.body,b.created FROM gate g JOIN bottles b ON b.id=g.bottle WHERE g.verdict='wait' AND b.state='hidden' ORDER BY g.created,b.id LIMIT 30").all() }),
    // 只有还在等、还没收回的才能定。定过一次就不能再改,所以同时点两下、或者正好被收回,都不会让它活过来
    judge(who, b) { const id = b?.id; if (!/^[a-z2-9]{12}$/.test(id || '')) no(400, 'bad_id', '编号不对。'); if (b.action !== 'pass' && b.action !== 'refuse') no(400, 'bad_action', '只能放它入海，或者不放。');
      const why = b.reason == null ? null : b.action === 'refuse' ? cleanReason(b.reason) : no(400, 'bad_action', '放它入海时不用写原因。'); // 带了原因,就在同一笔里给写信的人留一条
      return tx(() => { const ok = get("SELECT i.banned FROM gate g JOIN bottles b ON b.id=g.bottle JOIN ids i ON i.id=b.author WHERE g.bottle=? AND g.verdict='wait' AND b.state='hidden'", id); if (!ok) no(409, 'already', '这只已经看过，或者被收回了。'); if (ok.banned && b.action === 'pass') no(409, 'banned', '写它的信箱已经停用，不能入海。');
        run("UPDATE gate SET verdict=?,decided=? WHERE bottle=? AND verdict='wait'", b.action === 'pass' ? 'pass' : 'no', Date.now(), id); if (b.action === 'pass') run("UPDATE bottles SET state='sea' WHERE id=? AND state='hidden'", id);
        if (why) run('INSERT INTO notices(id,bottle,reason,created) VALUES(?,?,?,?)', newId(), id, why, Date.now());
        log(who, why ? 'refuse+notice' : b.action, { type: 'bottle', id }); return { done: true, left: waiting(), ...(b.action === 'refuse' ? { notified: !!why } : {}) }; }); },
    queue: () => ({ pending: db.prepare('SELECT type,target id,count(*) times,min(created) first,max(created) last FROM reports WHERE handled=0 GROUP BY type,target ORDER BY times DESC,last LIMIT 100').all() }),
    open(who, b) { const x = pick(b); return tx(() => { const r = get(x.type === 'bottle' ? "SELECT body,state!='sea' hidden FROM bottles WHERE id=?" : 'SELECT body,hidden FROM letters WHERE id=?', x.id); log(who, 'open', x); return { ...x, body: r ? r.body : null, hidden: !!r?.hidden, reasons: db.prepare("SELECT DISTINCT reason FROM reports WHERE type=? AND target=? AND handled=0 AND reason!='' LIMIT 20").all(x.type, x.id).map(v => v.reason) }; }); },
    decide(who, b) { const x = pick(b); if (b.action !== 'hide' && b.action !== 'restore') no(400, 'bad_action', '只能收起来，或者放回去。');
      return tx(() => { if (b.action === 'hide') x.type === 'bottle' ? run("UPDATE bottles SET state='hidden' WHERE id=? AND state='sea'", x.id) : run('UPDATE letters SET hidden=1 WHERE id=?', x.id);
        else x.type === 'bottle' ? run("UPDATE bottles SET state='sea' WHERE id=? AND state='hidden' AND " + UNGATED, x.id) : run('UPDATE letters SET hidden=0 WHERE id=?', x.id);
        run('UPDATE reports SET handled=1 WHERE type=? AND target=?', x.type, x.id); log(who, b.action, x); return { done: true, left: pendingCount() }; }); },
  };
}
// 有人举报时敲一下门:只说有几件没处理,不带信、理由、编号和人。一分钟最多敲一次。
export function createKnock(url, count, wait = 60e3) {
  if (!url) return () => { }; const u = new URL(url); if (u.protocol !== 'https:' && !['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname)) throw Error('SEA_NOTIFY_URL 要用 https');
  let last = 0, timer; const go = () => { timer = null; last = Date.now(); fetch(u, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ event: 'same-sea.report', pending: count() }), redirect: 'error', signal: AbortSignal.timeout(8000) }).then(r => { if (!r.ok) console.error('举报通知没送到', r.status); }, () => console.error('举报通知没送到')); };
  return () => { if (!timer) { timer = setTimeout(go, Math.max(0, last + wait - Date.now())); timer.unref?.(); } };
}
