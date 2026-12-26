let key = ''; const $ = id => document.getElementById(id), say = t => { $('say').textContent = t; };
const el = (tag, text, on) => { const e = document.createElement(tag); if (text) e.textContent = text; if (on) e.addEventListener('click', on); return e; };
async function call(path, body) { const r = await fetch('/review/api/' + path, { method: 'POST', headers: { authorization: 'Bearer ' + key, 'content-type': 'application/json' }, body: JSON.stringify(body || {}) }), v = await r.json(); if (!r.ok) throw Error(v.message); return v; }
async function load() {
  const [{ total, waiting }, { pending }] = await Promise.all([call('waiting'), call('queue')]); $('in').hidden = true; $('desk').hidden = false;
  say(total || pending.length ? `${total} 只瓶子等着入海，${pending.length} 封被举报。` : '没有要处理的。');
  $('wait').replaceChildren(...waiting.map(x => { const li = el('li'), q = el('blockquote'); q.textContent = x.body; const bs = [];
    const act = a => async () => { bs.forEach(b => { b.disabled = true; }); try { await call('judge', { id: x.id, action: a }); await load(); } catch (e) { await load().catch(() => { }); say(e.message); } };
    bs.push(el('button', '让它入海', act('pass')), el('button', '不放', act('refuse'))); li.append(el('p', new Date(x.created).toLocaleString()), q, ...bs); return li; }), ...(waiting.length ? [] : [el('li', '没有。')]));
  $('list').replaceChildren(...pending.map(x => { const li = el('li'), open = el('button', '打开看', async () => { try { const v = await call('open', x); open.remove(); const q = el('blockquote'); q.textContent = v.body ?? '这封信已经被写信的人清掉了。'; li.append(q); if (v.reasons.length) li.append(el('p', '举报的人说：' + v.reasons.join('；')));
    const act = a => async () => { try { await call('decide', { ...x, action: a }); await load(); } catch (e) { say(e.message); } }; li.append(el('button', '收起来', act('hide')), el('button', '没问题，放回去', act('restore'))); } catch (e) { say(e.message); } });
    li.append(el('p', `${x.type === 'bottle' ? '瓶子' : '回信'}，被举报 ${x.times} 次，${new Date(x.last).toLocaleString()}`), open); return li; }));
}
$('in').addEventListener('submit', async e => { e.preventDefault(); key = $('key').value.trim(); $('key').value = ''; try { await load(); } catch (x) { key = ''; say(x.message); } });
