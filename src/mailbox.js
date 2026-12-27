// 信箱:一本收信的册子。前面三页是信,最后一页管钥匙。
import { el, who, when, nap } from './dom.js';
import { art } from './art.js';
const EMPTY = [['还没有来信', '投一只瓶子，也许会有人回。', '写一封'], ['还没投过瓶子', '写好的信会漂在海里，也会记在这一页。', '写一封'], ['还没留下什么', '捡到舍不得放手的，点「收藏」就夹在这里。', '捞一只']];
function openMailbox(sea, tab = 0) {
  const c = sea.client, slot = c.slot + ':saved', mem = (v) => { try { return v === undefined ? localStorage.getItem(slot) : v ? localStorage.setItem(slot, v) : localStorage.removeItem(slot); } catch { return null; } };
  let data = null; const list = el('div', { class: 'list', role: 'tabpanel' }), foot = el('div', { class: 'admin' }), page = el('div', { class: 'page' }), d = el('dialog', { class: 'box', 'aria-label': '信箱' });
  const shut = async () => { d.classList.add('closing'); await nap(sea.calm.matches ? 0 : 380); d.close(); d.remove(); }, go = fn => async () => { await shut(); fn(); };
  const tabs = ['来信', '我投的', '留下的'].map((n, i) => el('button', { type: 'button', role: 'tab', onclick: () => { tab = i; letters(); } }, el('span', {}, n), el('em', {})));
  tabs.forEach((t, i) => t.addEventListener('keydown', e => { const k = { ArrowRight: 1, ArrowLeft: 2 }[e.key]; if (k) { tab = (i + k) % 3; letters(); tabs[tab].focus(); } }));
  const bar = el('div', { class: 'tabs', role: 'tablist' }, ...tabs), x = el('button', { class: 'ic x', type: 'button', 'aria-label': '关上信箱', onclick: shut }, art('x'));
  d.append(el('div', { class: 'book' }, bar, page), x); d.addEventListener('cancel', e => { e.preventDefault(); shut(); }); d.addEventListener('click', e => { if (e.target === d) shut(); });
  const row = (pic, text, side, sub, fn, fresh) => el('button', { type: 'button', class: 'row' + (fresh ? ' new' : ''), onclick: go(fn) }, art(pic, 'pic'), el('span', { class: 'mid' }, el('b', {}, text || '（收起来了）'), el('small', {}, fresh ? el('u', {}, fresh === 'back' ? '新通知' : '新来信') : null, sub)), el('time', {}, side));
  const hold = (m, kept) => () => { sea.setBusy(true); sea.letter(m, kept); };
  const letters = () => {
    bar.hidden = false; tabs.forEach((t, i) => { t.setAttribute('aria-selected', String(i === tab)); t.tabIndex = i === tab ? 0 : -1; }); page.className = 'page p' + tab; page.replaceChildren(list, foot);
    const D = data || { threads: [], bottles: [], kept: [], held: [] }, back = D.notices || [], held = D.held.filter(h => !D.kept.some(k => k.id === h.id)); [D.threads.filter(t => t.unread).length + back.filter(n => n.unread).length, 0, 0].forEach((n, i) => { tabs[i].lastChild.textContent = n || ''; });
    const cut = s => { const a = [...s.replace(/\s+/g, ' ')]; return a.length > 14 ? a.slice(0, 14).join('') + '…' : a.join(''); };
    const L = [() => [...back.map(n => [n.created, row('mine', n.reason, when(n.created), `审核退回，你投的「${cut(n.bottle.body)}」`, () => sea.mine({ ...n.bottle, state: 'refused', refusal: { notice: n.id, reason: n.reason } }), n.unread && 'back')]), ...D.threads.map(t => [t.updated, row(t.unread ? 'sealed' : 'opened', t.last, when(t.updated), who(t.with) + (t.ended ? '，停在这里了' : ''), () => sea.thread(t.id), t.unread)])].sort((a, b) => b[0] - a[0]).map(x => x[1]),
      () => D.bottles.map(b => row('mine', b.body, when(b.created), b.state === 'pending' ? '待入海' : b.state === 'refused' ? b.refusal ? '没有通过：' + b.refusal.reason : '没有通过' : b.hidden ? '被举报后收起来了' : b.replies ? `${b.replies} 封回信` : b.found ? `被捡起过 ${b.found} 次` : '还在漂', () => sea.mine(b))),
      () => [...held.map(m => row('opened', m.body, when(m.created), `${who(m.from)}写的，还在你手里`, hold(m))), ...D.kept.map(m => row('kept', m.body, when(m.created), `${who(m.from)}写的`, hold(m, true)))]][tab]();
    const [h, p, act] = EMPTY[tab]; list.replaceChildren(...(L.length ? L : !data ? [el('p', { class: 'wait', role: 'status' }, '正在翻信……')] : [el('div', { class: 'none' }, art('empty'), el('h2', {}, h), el('p', {}, p), el('button', { type: 'button', class: 'ink', onclick: go(() => act === '写一封' ? sea.write() : sea.pick()) }, act))]));
    foot.replaceChildren(el('button', { type: 'button', class: 'keyrow', onclick: keys }, art('key'), el('span', {}, c.key ? '钥匙和信箱管理' : '我有信箱钥匙'), c.key && !mem() ? el('small', {}, '钥匙还没抄') : null));
  };
  // 钥匙那一页:号码平时遮着,点了才露出来,翻走就又遮上
  const keys = () => {
    bar.hidden = true; page.className = 'page manage'; page.scrollTop = 0; const say = el('p', { class: 'say', role: 'status' }), kids = [el('button', { type: 'button', class: 'back', onclick: letters }, art('back'), el('span', {}, '回到信箱'))];
    const sure = (warn, yes, fn) => { const box = el('div', { class: 'sure', hidden: true }, el('p', {}, warn), el('button', { type: 'button', class: 'ink red', onclick: async e => { const b = e.currentTarget; b.disabled = true; try { await fn(); } catch (z) { say.textContent = z.message; } b.disabled = false; } }, yes), el('button', { type: 'button', class: 'ink soft', onclick: () => { box.hidden = true; } }, '算了')); return box; };
    if (c.key) {
      const MASK = 'sea_' + Array(5).fill('••••').join('-'), code = el('code', { 'aria-label': '钥匙已遮住' }, MASK); let open = false, timer; const eye = el('button', { type: 'button', class: 'ink', 'aria-pressed': 'false' }, '显示');
      const show = v => { open = v; clearTimeout(timer); code.textContent = v ? c.key : MASK; code.setAttribute('aria-label', v ? '信箱钥匙' : '钥匙已遮住'); code.classList.toggle('open', v); eye.textContent = v ? '遮上' : '显示'; eye.setAttribute('aria-pressed', String(v)); if (v) timer = setTimeout(() => show(false), 30000); }; eye.addEventListener('click', () => show(!open));
      const swap = sure('换了以后，旧钥匙马上作废，用旧钥匙的设备都会打不开。瓶子和来信不变。', '换一把新的', async () => { const k = await c.call('POST', '/api/rotate', {}); c.key = k.key; mem(''); keys(); page.querySelector('.say').textContent = '换好了。新的这把还没抄。'; });
      const leave = sure('你投的瓶子、收到的信、写过的回信都会删掉，找不回来。', '全部清空', async () => { await c.call('DELETE', '/api/me'); c.key = null; mem(''); sea.boxBtn.classList.remove('on'); await shut(); sea.say('都清干净了。', 4000); });
      kids.push(el('h2', {}, '信箱钥匙'), el('p', {}, '这片海不认识你，只认钥匙。换手机、换电脑时带着它，就能打开同一个信箱。丢了没有办法找回。'), code, el('div', { class: 'line' }, eye, el('button', { type: 'button', class: 'ink', onclick: async () => { try { await navigator.clipboard.writeText(c.key); mem('1'); say.textContent = '复制好了，找个只有你看得到的地方存着。'; } catch { show(true); say.textContent = '这里不让自动复制，长按上面那行来抄。'; } } }, '复制')), say,
        el('div', { class: 'opt' }, el('button', { type: 'button', onclick: () => { swap.hidden = !swap.hidden; leave.hidden = true; } }, el('b', {}, '换一把钥匙'), el('small', {}, '怕被别人看见过的时候用')), swap), el('div', { class: 'opt' }, el('button', { type: 'button', onclick: () => { leave.hidden = !leave.hidden; swap.hidden = true; } }, el('b', {}, '清空离开'), el('small', {}, '删掉这个信箱和里面的一切')), leave));
    }
    const msg = el('p', { class: 'say', role: 'status' }), inp = el('input', { type: 'password', placeholder: 'sea_', 'aria-label': '另一把信箱钥匙', autocomplete: 'off', spellcheck: false }); let twice = false;
    const use = async e => { e.preventDefault(); const k = inp.value.trim(), old = c.key; if (!k) return inp.focus(); try { await c.raw('GET', '/api/me', null, { key: k }); if (old && old !== k && !twice) { twice = true; msg.textContent = '会换成那个信箱。现在这把没抄的话就找不回来了，再点一次确定。'; return; } c.key = k; mem('1'); await shut(); sea.unread(); openMailbox(sea); } catch (z) { msg.textContent = z.message; } };
    kids.push(el('form', { class: 'other', onsubmit: use }, el('h2', {}, c.key ? '打开另一个信箱' : '用钥匙打开信箱'), el('div', { class: 'line' }, inp, el('button', { type: 'submit', class: 'ink' }, '打开')), msg), el('p', { class: 'fine' }, '信件存放在这片海的服务器上，并非只有收发双方能看。请勿写入隐私。在别人的网站里打开时，那个网站也读得到这把钥匙，只在你信得过的地方用。')); page.replaceChildren(...kids);
  };
  letters(); sea.r.append(d); d.showModal(); tabs[tab].focus({ preventScroll: true });
  if (!c.key) { data = { threads: [], bottles: [], kept: [], held: [] }; letters(); return; }
  return c.raw('GET', '/api/mailbox').then(v => { data = v; if (!bar.hidden) letters(); sea.boxBtn.classList.toggle('on', v.unread + (v.unreadNotices || 0) > 0); }, e => { if (e.status === 401) { c.key = null; data = { threads: [], bottles: [], kept: [], held: [] }; letters(); } else list.replaceChildren(el('p', { class: 'wait' }, e.message)); });
}
export { openMailbox };
