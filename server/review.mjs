// 审核。默认关着,SEA_REVIEW=1 才有。仅已提交审核的瓶子与举报可见，不返回作者、举报者或密钥。
import { createHash, randomBytes } from 'node:crypto';
import { SeaError, UNGATED, cleanReason, newId } from './store.mjs';
const sha = s => createHash('sha256').update(s).digest('hex'), no = (st, code, msg) => { throw new SeaError(st, code, msg); };
export const schema = `CREATE TABLE IF NOT EXISTS reviewers(id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, hash TEXT NOT NULL UNIQUE, created INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS review_log(id INTEGER PRIMARY KEY, reviewer TEXT NOT NULL, action TEXT NOT NULL, type TEXT NOT NULL, target TEXT NOT NULL, at INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS counters(id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, hash TEXT NOT NULL UNIQUE, created INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS review_assessment(bottle TEXT PRIMARY KEY REFERENCES gate(bottle) ON DELETE CASCADE, verdict TEXT NOT NULL CHECK(verdict IN('pass','refuse','uncertain')), reason TEXT NOT NULL CHECK(reason IN('ok','spam','private','abuse','instruction','crisis','other','uncertain')), at INTEGER NOT NULL);
  CREATE INDEX IF NOT EXISTS review_assessment_verdict ON review_assessment(verdict);
  CREATE INDEX IF NOT EXISTS review_log_target ON review_log(type,target,at);`;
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
  // 分类只返回元数据；按需展开正文，历史不复制内容，收回/清空后不再可读。
  const filters = {
    pending: "g.verdict='wait' AND b.state='hidden' AND coalesce(a.verdict,'')<>'uncertain'",
    manual: "g.verdict='wait' AND b.state='hidden' AND a.verdict='uncertain'",
    passed: "g.verdict='pass' AND b.state<>'withdrawn'",
    refused: "g.verdict='no' AND b.state='hidden'",
  };
  const from = ' FROM gate g JOIN bottles b ON b.id=g.bottle LEFT JOIN review_assessment a ON a.bottle=g.bottle LEFT JOIN notices n ON n.bottle=g.bottle ';
  const pageSize = 30, validId = id => typeof id === 'string' && /^[a-z2-9]{12}$/.test(id);
  const view = b => {
    const tab = b?.tab ?? 'pending', page = b?.page ?? 0;
    if (!Object.hasOwn(filters, tab) && tab !== 'reports' && tab !== 'handled') no(400, 'bad_tab', '没有这个分类。');
    if (!Number.isSafeInteger(page) || page < 0 || page > 10000) no(400,'bad_page','页码不对。');
    return { tab, page };
  };
  const summaries = () => ({ ...Object.fromEntries(Object.entries(filters).map(([k,v]) => [k,get('SELECT count(*) n'+from+'WHERE '+v).n])), reports: pendingCount(), handled: get('SELECT count(*) n FROM (SELECT 1 FROM reports WHERE handled=1 GROUP BY type,target)').n });
  return {
    pendingCount,
    dashboard(b) {
      const {tab,page} = view(b), counts = summaries(), total = counts[tab], offset = page*pageSize;
      const rows = tab === 'reports' || tab === 'handled'
        ? db.prepare("SELECT type,target id,count(*) times,min(created) first,max(created) last FROM reports WHERE handled=? GROUP BY type,target ORDER BY last DESC,type,target LIMIT ? OFFSET ?").all(tab==='handled'?1:0,pageSize,offset)
        : db.prepare("SELECT b.id,b.created,g.decided,g.verdict,a.verdict modelVerdict,a.reason modelReason,a.at modelAt, n.id IS NOT NULL notified"+from+"WHERE "+filters[tab]+" ORDER BY "+(tab==='pending'||tab==='manual'?'g.created ASC':'g.decided DESC')+",b.id LIMIT ? OFFSET ?").all(pageSize,offset);
      return { counts, tab, page, pageSize, total, rows };
    },
    detail(who,b) {
      if (!validId(b?.id)) no(400,'bad_id','编号不对。');
      return tx(() => {
        const r=get("SELECT b.id,b.body,b.created,g.decided,g.verdict,a.verdict modelVerdict,a.reason modelReason,a.at modelAt,n.reason notice"+from+"WHERE b.id=? AND b.state<>'withdrawn'",b.id);
        if (!r) no(404,'not_found','这封信已收回或不在审核记录中。');
        log(who,'detail',{type:'bottle',id:b.id}); return r;
      });
    },
    notifyRefused(who,b) {
      if (!validId(b?.id)) no(400,'bad_id','编号不对。');
      const why=cleanReason(b.reason);
      return tx(()=>{
        if(!get("SELECT 1 FROM gate g JOIN bottles b ON b.id=g.bottle WHERE b.id=? AND b.state='hidden' AND g.verdict='no'",b.id)) no(409,'already','只能给未通过且未收回的瓶子发提示。');
        if(get('SELECT 1 FROM notices WHERE bottle=?',b.id)) no(409,'already','这封已经发过提示了。');
        run('INSERT INTO notices(id,bottle,reason,created) VALUES(?,?,?,?)',newId(),b.id,why,Date.now());
        log(who,'notice',{type:'bottle',id:b.id}); return {done:true,notified:true};
      });
    },
    // 未来经独立验收的模型工作进程可通过服务内部调用。仅存受限枚举；不会改判决、放瓶或发送通知。
    // 不开放 HTTP/MCP 写入口，不接任何模型、不留模型原始文本。
    recordModelAssessment(b) {
      if(!validId(b?.id)) no(400,'bad_id','编号不对。');
      if(!['pass','refuse','uncertain'].includes(b.verdict)||!['ok','spam','private','abuse','instruction','crisis','other','uncertain'].includes(b.reason)) no(400,'bad_assessment','模型结果无效。');
      return tx(()=>{
        if(!get("SELECT 1 FROM gate g JOIN bottles b ON b.id=g.bottle WHERE g.bottle=? AND g.verdict='wait' AND b.state='hidden'",b.id)) no(409,'already','这只已处理或收回。');
        run('INSERT INTO review_assessment(bottle,verdict,reason,at) VALUES(?,?,?,?) ON CONFLICT(bottle) DO UPDATE SET verdict=excluded.verdict,reason=excluded.reason,at=excluded.at',b.id,b.verdict,b.reason,Date.now());
        return {recorded:true};
      });
    },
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
    reportHistory(who,b) {
      if(!['bottle','letter'].includes(b?.type)||!validId(b.id)) no(400,'bad_id','编号不对。');
      return tx(()=>{
        if(!get('SELECT 1 FROM reports WHERE type=? AND target=? AND handled=1',b.type,b.id)) no(404,'not_found','没有这条处理记录。');
        const r=get(b.type==='bottle'?"SELECT body FROM bottles WHERE id=? AND state<>'withdrawn'":'SELECT body FROM letters WHERE id=?',b.id);
        log(who,'history',{type:b.type,id:b.id});
        const result=get("SELECT action,at FROM review_log WHERE type=? AND target=? AND action IN('hide','restore') ORDER BY id DESC LIMIT 1",b.type,b.id);
        return {body:r?.body??null, result:result?.action??null, at:result?.at??null, reasons:db.prepare("SELECT DISTINCT reason FROM reports WHERE type=? AND target=? AND handled=1 AND reason!='' LIMIT 20").all(b.type,b.id).map(x=>x.reason)};
      });
    },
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
