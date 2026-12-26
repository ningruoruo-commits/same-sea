let key = ''; const $ = id => document.getElementById(id), say = t => { $('say').textContent = t; };
const el = (tag, text, on) => { const e = document.createElement(tag); if (text) e.textContent = text; if (on) e.addEventListener('click', on); return e; };
const WHY = ['文字乱码了，请用 UTF-8 编码重新投一次。', '信里有私人信息，删掉以后可以重新投。', '这封不适合放进公开的海里。'];
async function call(path, body) { const r = await fetch('/review/api/' + path, { method: 'POST', headers: { authorization: 'Bearer ' + key, 'content-type': 'application/json' }, body: JSON.stringify(body || {}) }), v = await r.json(); if (!r.ok) throw Error(v.message); return v; }
async function load() {
  const [{ total, waiting }, { pending }] = await Promise.all([call('waiting'), call('queue')]); $('in').hidden = true; $('desk').hidden = false;
  say(total || pending.length ? `${total} 只瓶子等着入海，${pending.length} 封被举报。` : '没有要处理的。');
  $('wait').replaceChildren(...waiting.map(x => { const li = el('li'), q = el('blockquote'); q.textContent = x.body; const bs = [];
    const act = a => async () => { bs.forEach(b => { b.disabled = true; }); try { await call('judge', { id: x.id, action: a }); await load(); } catch (e) { await load().catch(() => { }); say(e.message); } };
    // 不放的时候可以顺手写一句,写信的人在自己的信箱里看得到。点最后那一下才算数
    const why = el('fieldset'), own = el('input'), pick = v => { why.dataset.v = v; tell.disabled = v === '' ? !own.value.trim() : false; own.hidden = v !== ''; if (v === '') own.focus(); }; why.hidden = true; own.hidden = true; own.maxLength = 120; own.placeholder = '写一句原因，或者怎么改'; own.setAttribute('aria-label', '自己写原因'); own.addEventListener('input', () => { tell.disabled = !own.value.trim(); });
    const send = reason => async () => { bs.forEach(b => { b.disabled = true; }); try { await call('judge', { id: x.id, action: 'refuse', ...(reason ? { reason: why.dataset.v || own.value.trim() } : {}) }); await load(); if (reason) say('退回去了，原因放进了他的信箱。'); } catch (e) { bs.forEach(b => { b.disabled = false; }); say(e.message); if (/已经看过/.test(e.message)) await load().then(() => say(e.message), () => { }); } };
    const tell = el('button', '不放并通知', send(true)); tell.disabled = true; const quiet = el('button', '不放，不通知', send(false)), back = el('button', '算了', () => { why.hidden = true; pass.hidden = refuse.hidden = false; });
    const radio = (text, v) => { const l = el('label'), i = el('input'); i.type = 'radio'; i.name = 'why-' + x.id; i.addEventListener('change', () => pick(v)); l.append(i, text); return l; };
    why.append(el('legend', '告诉他为什么'), ...WHY.map(t => radio(t, t)), radio('自己写一句', ''), own, tell, quiet, back);
    const pass = el('button', '让它入海', act('pass')), refuse = el('button', '不放', () => { why.hidden = false; pass.hidden = refuse.hidden = true; }); bs.push(pass, refuse, tell, quiet, back); li.append(el('p', new Date(x.created).toLocaleString()), q, pass, refuse, why); return li; }), ...(waiting.length ? [] : [el('li', '没有。')]));
  $('list').replaceChildren(...pending.map(x => { const li = el('li'), open = el('button', '打开看', async () => { try { const v = await call('open', x); open.remove(); const q = el('blockquote'); q.textContent = v.body ?? '这封信已经被写信的人清掉了。'; li.append(q); if (v.reasons.length) li.append(el('p', '举报的人说：' + v.reasons.join('；')));
    const act = a => async () => { try { await call('decide', { ...x, action: a }); await load(); } catch (e) { say(e.message); } }; li.append(el('button', '收起来', act('hide')), el('button', '没问题，放回去', act('restore'))); } catch (e) { say(e.message); } });
    li.append(el('p', `${x.type === 'bottle' ? '瓶子' : '回信'}，被举报 ${x.times} 次，${new Date(x.last).toLocaleString()}`), open); return li; }));
}
$('in').addEventListener('submit', async e => { e.preventDefault(); key = $('key').value.trim(); $('key').value = ''; try { await load(); } catch (x) { key = ''; say(x.message); } });
