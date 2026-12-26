import { createSea, light } from './sea.js';
import { bottleImage, drawBottle } from './bottle.js';
import { drawLite } from './lite.js';
import { Waves } from './waves.js';
import { SeaClient, newId } from './client.js';
import { el, who, when, nap, ease } from './dom.js';
import { art, postmark, look, onlook, thing } from './art.js';
import { openMailbox } from './mailbox.js';
import CSS from './style.css';

const LINKS = new Set();
// 不写 api 时,用这个脚本自己来的那片海
const HOME = (() => { try { return new URL(document.currentScript.src).origin; } catch { return ''; } })();

export class SameSea extends (globalThis.HTMLElement || class { }) {
  static observedAttributes = ['theme', 'api'];
  connectedCallback() {
    if (this.r) { this.wake(); return; }
    const r = this.r = this.attachShadow({ mode: 'closed' });
    try { const s = new CSSStyleSheet(); s.replaceSync(CSS); r.adoptedStyleSheets = [s]; } catch { r.append(el('style', { textContent: CSS })); }
    this.calm = matchMedia('(prefers-reduced-motion: reduce)');
    this.client = new SeaClient(this.getAttribute('api') || HOME || location.origin, { kind: this.getAttribute('kind') === 'machine' ? 'machine' : 'human', remember: this.getAttribute('storage') !== 'none' });
    this.water = el('canvas', { class: 'water', 'aria-hidden': 'true' }); this.float = el('canvas', { class: 'float', 'aria-hidden': 'true' });
    this.sayEl = el('p', { class: 'word', role: 'status' });
    this.boxBtn = el('button', { class: 'ic', type: 'button', 'aria-label': '信箱', onclick: () => this.openBox() }, art('box'), el('i', { class: 'dot' }));
    this.sndBtn = el('button', { class: 'ic', type: 'button', 'aria-label': '海浪声', 'aria-pressed': 'false', onclick: () => this.sound() }, art('sound'));
    this.root = el('div', { class: 'root' }, el('div', { class: 'shore' }, this.water, this.float, el(this.full ? 'h1' : 'div', { class: 'name', role: this.full ? null : 'img', 'aria-label': '同一片海' }, art('title', 'mark-title'), el('small', {}, '投一封信，捡一封信')), el('div', { class: 'top' }, this.sndBtn, this.boxBtn), this.sayEl,
      el('div', { class: 'acts' }, el('button', { type: 'button', onclick: e => { this.choose(e); this.write(); } }, el('i', { class: 'thing sheetlet' }, this.pageArt = thing('paper', 50, 60)), el('span', {}, '写一封')), el('button', { type: 'button', onclick: e => { this.choose(e); this.pick(); } }, el('i', { class: 'thing glasslet' }, this.glassArt = thing('bottle', 91, 42)), el('span', {}, '捞一只')))));
    r.append(this.root); this.bottles = []; this.t = 0;
    // 装进别家 App 的全屏页时,外面可以在网址里留出刘海和返回键的位置: ?left=44&top=47&bottom=34
    if (this.full) { const u = new URLSearchParams(location.search); for (const [k, v] of [['left', '--pl'], ['top', '--pt'], ['bottom', '--pb']]) { const n = Math.min(120, Math.max(0, parseInt(u.get(k), 10) || 0)); if (n) this.style.setProperty(v, n + 'px'); } }
    this.sea = createSea(this.water, { time: this.themeTime(), quality: this.full ? 1 : .85, still: this.calm.matches }); this.sea.onframe = (t, dt) => this.tick(t, dt);
    this.calm.addEventListener?.('change', () => { this.sea.gentle = this.calm.matches; });
    this.ro = new ResizeObserver(() => this.fit()); this.ro.observe(this); this.fit(); this.tint();
    this.float.addEventListener('pointerdown', e => { this.down = [e.offsetX, e.offsetY]; });
    this.float.addEventListener('pointerup', e => { if (!this.down || Math.hypot(e.offsetX - this.down[0], e.offsetY - this.down[1]) > 12) return; const b = this.hit(e.offsetX, e.offsetY); if (b) return this.pick(b); const w = this.sea.unproject(e.offsetX, e.offsetY); if (w && w.z > 4.4 && w.z < 30) this.sea.ripple(w.x, w.z); });
    this.float.addEventListener('pointermove', e => { if (e.pointerType === 'mouse') this.float.style.cursor = this.hit(e.offsetX, e.offsetY) ? 'pointer' : ''; });
    this.io = new IntersectionObserver(x => { this.seen = x[0].isIntersecting; this.seen ? this.wake() : this.sea.stop(); }); this.io.observe(this);
    this.vis = () => { if (document.hidden) { this.sea.stop(); this.waves?.rest(); } else { this.wake(); this.waves?.back(); } }; document.addEventListener('visibilitychange', this.vis); addEventListener('pageshow', this.vis); addEventListener('focus', this.vis);
    this.poll = setInterval(() => { if (!document.hidden && this.seen) { this.tide(); this.unread(); } }, 60000); this.tide(true); this.unread(); LINKS.add(this); this.redress = () => this.dress(); onlook.add(this.redress);
  }
  disconnectedCallback() { queueMicrotask(() => { if (this.isConnected) return; clearInterval(this.poll); this.ro.disconnect(); this.io.disconnect(); document.removeEventListener('visibilitychange', this.vis); removeEventListener('pageshow', this.vis); removeEventListener('focus', this.vis); this.waves?.close(); this.sea.destroy(); LINKS.delete(this); onlook.delete(this.redress); this.gone = true; }); }
  attributeChangedCallback(n) { if (!this.sea) return; if (n === 'theme') { this.sea.setTime(this.themeTime()); this.tint(); this.tick(this.sea.t, 0); } if (n === 'api') { this.client = new SeaClient(this.getAttribute('api'), { kind: this.client.kind }); this.tide(true); this.unread(); } }
  get full() { return this.getAttribute('mode') === 'full'; }
  themeTime() { const h = { day: 10.5, dusk: 17.7, night: 22 }[this.getAttribute('theme')]; if (!h) return null; const d = new Date(); d.setHours(Math.floor(h), h % 1 * 60, 0, 0); return d; }
  wake() { if (!document.hidden && !this.gone) { this.sea.start(); } }
  tint() { const L = this.sea.light || light(), k = L.night && L.dusk < .4 ? 'night' : L.dusk > .45 ? 'dusk' : 'day'; if (k === this.mood) return; this.mood = k; this.root.className = 'root ' + k + (this.busy ? ' busy' : ''); this.old = bottleImage(1 - Math.max(L.day, L.dusk * .8), L.dusk); this.dress(); }
  // 换上这个天色的瓶子和信纸;图还没解开时先用线描的顶着
  dress() { this.img = look('bottle', this.mood) || this.old; this.pageArt.show(this.mood); look('paper', this.mood) && this.pageArt.show(this.mood); this.glassArt.show(this.mood); if (this.c && this.sea) this.tick(this.sea.t, 0); }
  fit() { const d = Math.min(devicePixelRatio || 1, 2); this.W = this.clientWidth; this.H = this.clientHeight; if (!this.W) return; this.float.width = this.W * d; this.float.height = this.H * d; this.c = this.float.getContext('2d'); this.c.setTransform(d, 0, 0, d, 0, 0); this.sea.resize(); this.sea.draw(); this.tick(this.sea.t, 0); }
  choose(e) { const b = e.currentTarget; b.classList.add('chosen'); setTimeout(() => b.classList.remove('chosen'), 900); }
  setBusy(v) { this.busy = v; this.root.classList.toggle('busy', v); }
  say(t, ms = 4600) { clearTimeout(this.st); this.sayEl.textContent = t; this.sayEl.classList.add('on'); this.st = setTimeout(() => this.sayEl.classList.remove('on'), ms); }

  /* ---- 海面上的瓶子 ---- */
  span(z) { return this.W / this.H * this.sea.cam.fov / 2 * z; }
  spawn(far) { const z = 5.7 + Math.random() * 4.2, s = this.span(z), dir = Math.random() < .5 ? -1 : 1; return { x: far ? -dir * (s + .6) : this.roomy(z, s), z, v: dir * (.05 + Math.random() * .05), p: Math.random() * 9, flip: Math.random() < .5 ? -1 : 1, tilt: -.16 - Math.random() * .24, a: far ? 1 : 0 }; }
  // 挑一处离别的瓶子远一点的水面
  roomy(z, s) { let best = 0, m = -1; for (let i = 0; i < 8; i++) { const x = (Math.random() * 1.6 - .8) * s, d = Math.min(9, ...this.bottles.map(b => Math.hypot(x / z - b.x / b.z, (1 / z - 1 / b.z) * 2))); if (d > m) { m = d; best = x; } } return best; }
  async tide(first) { try { const d = await this.client.raw('GET', '/api/tide', null, { key: null }), n = Math.min(d.drifting, this.W < 420 || this.H < 340 ? 3 : 5); this.known = d.drifting; this.gate = !!d.reviewed; while (this.bottles.length < n) this.bottles.push(this.spawn(!first)); while (this.bottles.length > n) this.bottles.pop(); } catch { } }
  pose(b, t) { const s = this.sea.project(b.x, b.z), k = Math.min(1.5, Math.max(.7, 560 / this.H)); return { x: s.x, y: s.y - s.s * .05 * (1 + Math.sin(t * .95 + b.p)), size: Math.max(30, s.s * .8 * Math.max(1, k * .9)) * (this.H < 360 ? 1.15 : 1), ang: b.tilt * b.flip + Math.sin(t * .8 + b.p * 2) * .09 }; }
  tick(t, dt) {
    if (!this.c) return; const c = this.c; c.clearRect(0, 0, this.W, this.H); if (!this.sea.ok) drawLite(c, this.W, this.H, t, this.sea.light, this.sea.cam); if ((this.nt = (this.nt || 0) + dt) > 20) { this.nt = 0; this.tint(); }
    const foam = this.mood === 'night' ? 'rgba(150,176,215,' : this.mood === 'dusk' ? 'rgba(255,228,215,' : 'rgba(255,255,255,';
    for (const b of [...this.bottles].sort((a, b) => b.z - a.z)) { b.x += b.v * dt; b.z += Math.sin(t * .11 + b.p) * .012 * dt; const s = this.span(b.z) + .7; if (Math.abs(b.x) > s && Math.sign(b.x) === Math.sign(b.v)) Object.assign(b, this.spawn(true)); b.a = Math.min(1, b.a + dt * .7); const p = this.pose(b, t); c.save(); c.globalAlpha = b.a; this.flipped(c, p.x, b.flip, () => drawBottle(c, this.img, p.x, p.y, p.size, p.ang * b.flip, 1, foam)); c.restore(); b.s = p; }
    if (this.hero) { const h = this.hero; c.save(); c.globalAlpha = h.a ?? 1; this.flipped(c, h.x, h.flip || 1, () => drawBottle(c, this.img, h.x, h.y, h.size, h.ang * (h.flip || 1), h.sink || 0, foam)); c.restore(); }
  }
  flipped(c, x, f, fn) { if (f < 0) { c.translate(x, 0); c.scale(-1, 1); c.translate(-x, 0); } fn(); }
  hit(x, y) { let r = null, m = 1e9; for (const b of this.bottles) if (b.s) { const d = Math.hypot(b.s.x - x, (b.s.y - y) * 1.3); if (d < Math.max(34, b.s.size * .6) && d < m) { m = d; r = b; } } return r; }
  anim(ms, f) { if (this.calm.matches) { f(1); return nap(30); } return new Promise(ok => { const t0 = performance.now(); const g = t => { const q = Math.min(1, Math.max(0, (t - t0) / ms)); f(q); if (!this.sea.ok) this.tick(this.sea.t, 0); q < 1 && !document.hidden ? next() : (f(1), ok()); }; let id, late; const next = () => { const go = () => { cancelAnimationFrame(id); clearTimeout(late); g(performance.now()); }; id = requestAnimationFrame(go); late = setTimeout(go, 120); }; next(); }); }
  get big() { return Math.min(this.W * .62, this.H * .62, 300); }
  // 从水里捞起来:先被浪推近,再离开水面
  async lift(b) {
    if (!b) b = this.bottles[0] || this.spawn(false); this.bottles = this.bottles.filter(x => x !== b); const a = b.s || this.pose(b, this.sea.t), h = this.hero = { ...a, flip: b.flip, sink: 1, a: 1 }; const w = this.sea.project(b.x * .35, 5.1);
    await this.anim(900, q => { const e = ease(q); h.x = a.x + (w.x - a.x) * e; h.y = a.y + (w.y - a.y) * e; h.size = a.size + (a.size * .5) * e; h.ang = a.ang + Math.sin(q * 9) * .07; }); this.sea.ripple(b.x * .35, 5.1); const s0 = { ...h };
    await this.anim(950, q => { const e = ease(q); h.sink = Math.max(0, 1 - q * 3.2); h.x = s0.x + (this.W / 2 - s0.x) * e; h.y = s0.y + (this.H * .46 - s0.y) * e; h.size = s0.size + (this.big - s0.size) * e; h.ang = s0.ang + (-.12 * h.flip - s0.ang) * e; });
    await this.anim(520, q => { h.ang = -.12 * h.flip + Math.sin(q * 16) * .05 * (1 - q); });
  }
  async lower() { const h = this.hero; if (h) await this.anim(300, q => { h.a = 1 - q; }); this.hero = null; this.tick(this.sea.t, 0); }
  // 抛出去:一道弧线,入水,晃几下,漂远
  async toss() {
    const z = 7.6 + Math.random() * 1.6, x = (Math.random() - .5) * this.span(z) * .9, p = this.sea.project(x, z), flip = x < 0 ? -1 : 1, h = this.hero = { x: this.W / 2, y: this.H * .5, size: this.big, ang: -.12 * flip, flip, sink: 0, a: 0 }, end = Math.max(30, p.s * .8);
    await this.anim(420, q => { h.a = q; h.y = this.H * (.5 + .03 * Math.sin(q * 3.14)); }); const y0 = h.y, up = Math.min(this.H * .30, 200);
    await this.anim(1150, q => { const e = 1 - Math.pow(1 - q, 1.6); h.x = this.W / 2 + (p.x - this.W / 2) * e; h.y = y0 + (p.y - y0) * q - Math.sin(q * Math.PI) * up; h.size = this.big + (end - this.big) * (1 - Math.pow(1 - q, 2.2)); h.ang = (-.12 + q * 6.0) * flip; });
    this.sea.ripple(x, z); this.splash?.(); const b = { x, z, v: flip * .07, p: Math.random() * 9, flip, tilt: -.26, a: 1 };
    await this.anim(700, q => { h.sink = q; h.y = p.y + Math.sin(q * 9) * 4 * (1 - q) * Math.min(1, end / 40); h.ang = (-.4 + Math.sin(q * 8) * .3 * (1 - q)) * flip; }); this.hero = null; if (this.bottles.length > 5) this.bottles.shift(); this.bottles.push(b); setTimeout(() => this.sea.ripple(b.x, b.z), 500); this.tick(this.sea.t, 0);
  }

  /* ---- 信纸 ---- */
  sheet(cls = '') {
    const paper = el('article', { class: 'paper ' + cls, tabIndex: -1 }), rolls = [el('i', { class: 'roll' }), el('i', { class: 'roll' })], foot = el('div', { class: 'foot' }), d = el('dialog', { class: 'sheet' }); const S = { d, paper, foot, onclose: null };
    const x = el('button', { class: 'ic x', type: 'button', 'aria-label': '合上', onclick: () => S.close() }, art('x')); d.append(x, el('div', { class: 'lay' }, el('div', { class: 'scroll' }, paper, ...rolls), foot)); d.addEventListener('cancel', e => { e.preventDefault(); S.close(); });
    const roll = async out => {
      if (this.calm.matches) return; const h = paper.offsetHeight, o = { duration: out ? 950 : 620, easing: out ? 'cubic-bezier(.25,.7,.2,1)' : 'cubic-bezier(.6,0,.75,.4)', fill: 'both' }, m = Math.max(0, h / 2 - 11), dir = out ? 'normal' : 'reverse'; const op = { ...o, direction: dir, easing: out ? o.easing : 'cubic-bezier(.25,.6,.4,1)' };
      const a = [paper.animate([{ clipPath: `inset(${m}px -40px)` }, { clipPath: 'inset(-60px -40px)' }], op), rolls[0].animate([{ top: m + 'px', opacity: 1 }, { opacity: 1, offset: .75 }, { top: '-8px', opacity: 0 }], op), rolls[1].animate([{ bottom: m + 'px', opacity: 1 }, { opacity: 1, offset: .75 }, { bottom: '-8px', opacity: 0 }], op), foot.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 0, transform: 'translateY(8px)', offset: .6 }, { opacity: 1, transform: 'none' }], op), x.animate([{ opacity: 0 }, { opacity: 1 }], op)];
      await Promise.all(a.map(y => y.finished.catch(() => { }))); if (out) a.forEach(y => y.cancel());
    };
    S.open = async () => { this.r.append(d); d.showModal(); paper.focus({ preventScroll: true }); await roll(true); this.sea.lazy = true; };
    S.shut = async () => { if (S.shutting) return; S.shutting = true; this.sea.lazy = false; await roll(false); d.classList.add('closing'); await nap(this.calm.matches ? 0 : 260); d.close(); d.remove(); };
    S.close = async () => { if (S.lock || S.shutting) return; await S.shut(); await S.onclose?.(); };
    return S;
  }
  head(t, at) { return el('header', { class: 'head' }, el('span', {}, t), postmark(at)); }
  composer({ place, go, send, lead, draft }) {
    const ta = el('textarea', { placeholder: place, 'aria-label': place, maxLength: 2400, spellcheck: false }), note = el('p', { class: 'note', role: 'status' }), btn = el('button', { type: 'button' }, go); let idem = newId(), sure = false; const slot = draft && this.client.slot + ':draft:' + draft;
    try { if (slot) ta.value = localStorage.getItem(slot) || ''; } catch { }
    const grow = () => { if (!window.CSS?.supports?.('field-sizing', 'content')) { ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 'px'; } };
    ta.addEventListener('input', () => { idem = newId(); sure = false; btn.textContent = go; const n = [...ta.value].length; note.className = 'note soft'; note.textContent = n > 1000 ? (n > 1200 ? `多了 ${n - 1200} 个字` : `还能写 ${1200 - n} 个字`) : ''; grow(); clearTimeout(this.dt); this.dt = setTimeout(() => { try { if (slot) ta.value ? localStorage.setItem(slot, ta.value) : localStorage.removeItem(slot); } catch { } }, 400); });
    btn.addEventListener('click', async () => { if (!ta.value.trim()) { ta.focus(); return; } btn.disabled = true; note.textContent = ''; const clear = () => { clearTimeout(this.dt); try { if (slot) localStorage.removeItem(slot); } catch { } }; try { await send(ta.value, sure, idem, clear); clear(); } catch (e) { note.className = 'note'; note.textContent = e.message; if (e.code === 'looks_private') { sure = true; btn.textContent = '就这样' + (go === '寄出去' ? '寄' : '装进去'); } } finally { btn.disabled = false; } });
    const tell = el('small', { class: 'tell' }, go === '寄出去' ? '对方不知道你是谁。信没有端到端加密，看管这片海的人看得到。' : this.gate !== false && go === '装进瓶子里' ? '看管这片海的人会先读这封信，通过了才会漂进海里。捡到的人不知道你是谁。别写不想让人知道的事。' : '捡到的人不知道你是谁。信没有端到端加密，看管这片海的人看得到，别写不想让人知道的事。'); return { ta, note, btn, lead, grow, tell };
  }
  async write() {
    if (this.busy) return; this.setBusy(true); const S = this.sheet(); S.onclose = () => this.setBusy(false);
    const c = this.composer({ place: '写给一个还不认识的人。', go: '装进瓶子里', draft: 'bottle', send: async (body, sure, idem) => { S.lock = true; let r; try { r = await this.client.call('POST', '/api/bottles', { body, confirmPrivate: sure }, idem); } finally { S.lock = false; } await S.shut(); const st = r?.bottle?.state; if (st === 'refused') { this.setBusy(false); return this.say('这封之前没有通过，不会入海。', 4200); } await this.toss(); this.setBusy(false); if (st === 'pending') { this.tide(); return this.say('交给看海的人了。看过以后，它才会漂进海里。进展在右上角的信箱里，钥匙也在里头，记得抄一份。', 7000); } let first = false; try { first = !localStorage.getItem(this.client.slot + ':told'); localStorage.setItem(this.client.slot + ':told', '1'); } catch { } this.say(first ? '漂走了。回信会来右上角的信箱，钥匙也在里头，记得抄一份。' : '漂走了。', first ? 6500 : 3600); } });
    S.paper.append(this.head('写给陌生人', Date.now()), c.ta, c.tell, c.note); S.foot.append(c.btn); await S.open(); c.grow(); c.ta.focus({ preventScroll: true });
  }
  async pick(b) {
    if (this.busy) return; this.setBusy(true); this.sayEl.classList.remove('on'); let d, err; const idem = newId(); const ask = this.client.call('POST', '/api/pick', {}, idem).then(x => { d = x; }, e => { err = e; });
    if (!this.bottles.length) await ask; else { await Promise.race([ask, nap(180)]); if (!err && !(d && !d.bottle)) await Promise.all([this.lift(b), ask]); else await ask; }
    if (err || !d.bottle) { if (this.hero) { await this.lower(); this.bottles.push(this.spawn(true)); } this.setBusy(false); this.say(err ? err.message : this.known ? '这会儿漂着的你都见过了。晚点再来。' : '海里还没有瓶子。你来投第一只吧。', 5200); return; }
    if (!this.hero) await this.lift(this.spawn(false)); this.letter(d.bottle);
  }
  async letter(m, kept) {
    const S = this.sheet(), id = m.id, done = async back => { S.onclose = null; await S.shut(); if (back) { await this.toss(); this.say('它又漂走了。', 3000); } else await this.lower(); this.setBusy(false); };
    const act = (fn, ...a) => async e => { const btn = e.currentTarget; btn.disabled = true; try { await fn(...a); } catch (x) { note.textContent = x.message; btn.disabled = false; } }; const note = el('p', { class: 'note', role: 'status' });
    const back = act(async () => { await this.client.call('POST', `/api/bottles/${id}/release`, {}); await done(true); });
    const view = () => { S.paper.replaceChildren(this.head(`${who(m.from)}写的`, m.created), el('p', { class: 'text' }, m.body), el('p', { class: 'from' }, when(m.created)), note); note.textContent = '';
      S.foot.replaceChildren(el('button', { type: 'button', onclick: reply }, '回信'), kept ? el('button', { type: 'button', onclick: act(async () => { await this.client.call('POST', `/api/bottles/${id}/keep`, { keep: false }); await done(false); }) }, '不留了') : el('button', { type: 'button', onclick: act(async () => { await this.client.call('POST', `/api/bottles/${id}/keep`, {}); await done(true); this.say('信留在信箱里了，瓶子继续漂。', 4200); }) }, '收藏'), kept ? null : el('button', { type: 'button', onclick: back }, '放回海里'), el('button', { type: 'button', class: 'quiet', onclick: more }, '不想看到'));
      for (const x of [...S.foot.childNodes]) if (x.nodeType === 3) x.remove(); };
    const more = () => { S.foot.replaceChildren(el('button', { type: 'button', onclick: act(async () => { await this.client.call('POST', '/api/report', { bottle: id }); await done(false); this.say('收到了，会有人来看。', 3600); }) }, '举报这封信'), el('button', { type: 'button', onclick: act(async () => { await this.client.call('POST', '/api/block', { bottle: id }); await done(false); this.say('以后不会再遇见。', 3600); }) }, '不再遇见这个人'), el('button', { type: 'button', class: 'quiet', onclick: view }, '算了')); };
    const reply = () => { const c = this.composer({ place: '写点什么给对方。', go: '寄出去', draft: 'r' + id, send: async (body, sure, idem) => { S.lock = true; try { await this.client.call('POST', '/api/letters', { bottle: id, body, confirmPrivate: sure }, idem); } finally { S.lock = false; } await done(true); this.say('回信寄出去了。', 4200); } });
      S.paper.replaceChildren(this.head(`回给${who(m.from)}`, Date.now()), el('div', { class: 'quote' }, m.body), c.ta, c.tell, c.note); S.foot.replaceChildren(c.btn, el('button', { type: 'button', class: 'quiet', onclick: view }, '先不写')); c.grow(); c.ta.focus({ preventScroll: true }); };
    S.onclose = async () => { if (!kept) { this.client.call('POST', `/api/bottles/${id}/release`, {}).catch(() => { }); await this.toss(); } this.setBusy(false); }; view(); if (this.hero) this.anim(500, q => { if (this.hero) this.hero.a = 1 - q; }).then(() => { this.hero = null; }); await S.open();
  }
  async thread(id) {
    this.setBusy(true); let t; try { t = await this.client.call('POST', `/api/threads/${id}/read`, {}); } catch (e) { this.setBusy(false); return this.say(e.message); }
    const S = this.sheet('thread'); S.onclose = () => { this.setBusy(false); this.unread(); };
    const note = el('p', { class: 'note', role: 'status' }), run = fn => async e => { e.currentTarget.disabled = true; try { await fn(); } catch (x) { note.textContent = x.message; } };
    const view = () => { const L = t.letters.map(l => el('div', { class: 'l' + (l.mine ? ' me' : '') }, el('p', l.hidden ? { class: 'gone' } : {}, l.hidden ? '这封信收起来了。' : l.body), el('time', {}, `${l.mine ? '我' : who(t.with)}，${when(l.created)}`)));
      S.paper.replaceChildren(this.head(t.mine ? '我投的瓶子' : `和${who(t.with)}`, t.bottle.created), el('div', { class: 'l' + (t.mine ? ' me' : '') }, el('p', t.bottle.body ? {} : { class: 'gone' }, t.bottle.body || '瓶子已经被收回了。'), el('time', {}, `瓶子里的信，${when(t.bottle.created)}`)), el('hr', { class: 'ln' }), ...L); let c;
      if (t.canWrite) { c = this.composer({ place: '接着写。', go: '寄出去', draft: 't' + id, send: async (body, sure, idem, clear) => { await this.client.call('POST', '/api/letters', { thread: id, body, confirmPrivate: sure }, idem); clear(); t = await this.client.call('POST', `/api/threads/${id}/read`, {}); view(); S.d.scrollTo({ top: S.d.scrollHeight, behavior: 'smooth' }); } }); S.paper.append(c.ta, c.tell, c.note); } else S.paper.append(el('p', { class: 'note soft' }, t.ended ? '停在这里了。' : '回信已经送到。等对方也想写，再接着聊。')); S.paper.append(note);
      const theirs = t.letters.filter(l => !l.mine && !l.hidden).at(-1); S.foot.replaceChildren(...[c?.btn, t.ended ? null : el('button', { type: 'button', class: 'quiet', onclick: run(async () => { await this.client.call('POST', `/api/threads/${id}/end`, {}); t.ended = true; t.canWrite = false; view(); }) }, '停在这里'), el('button', { type: 'button', class: 'quiet', onclick: run(async () => { await this.client.call('POST', '/api/block', { thread: id }); t.ended = true; t.canWrite = false; await S.close(); this.say('以后不会再遇见。', 3600); }) }, '不再遇见'), theirs ? el('button', { type: 'button', class: 'quiet', onclick: run(async () => { await this.client.call('POST', '/api/report', { letter: theirs.id }); theirs.hidden = true; view(); }) }, '举报') : null].filter(Boolean)); c?.grow(); };
    view(); await S.open(); if (t.letters.length > 2) S.d.scrollTo({ top: S.d.scrollHeight, behavior: 'smooth' });
  }
  async mine(b) { this.setBusy(true); const S = this.sheet(); S.onclose = () => this.setBusy(false); const note = el('p', { class: 'note', role: 'status' }); S.paper.append(this.head('我投的', b.created), el('p', { class: 'text' }, b.body), el('p', { class: 'from' }, `${when(b.created)}投的，` + (b.state === 'pending' ? '看海的人还没看，先没入海' : b.state === 'refused' ? '没有通过，不会入海' : b.hidden ? '被举报后收起来了' : b.found ? `被捡起过 ${b.found} 次` : '还在漂')), ...(b.refusal ? [el('p', { class: 'why' }, el('b', {}, '审核退回'), b.refusal.reason)] : []), note); let sure = false; if (b.refusal) this.client.raw('POST', `/api/notices/${b.refusal.notice}/read`, {}).then(() => this.unread(), () => { });
    S.foot.append(el('button', { type: 'button', class: 'quiet', onclick: async e => { const x = e.currentTarget; if (!sure) { sure = true; x.textContent = '真的收回'; note.textContent = b.state === 'pending' || b.state === 'refused' ? '收回后内容会删掉，它不会入海。' : '收回后内容会删掉，已有的来信还在。'; return; } x.disabled = true; try { await this.client.call('DELETE', '/api/bottles/' + b.id); await S.close(); this.say('收回来了。', 3000); this.tide(); } catch (y) { note.textContent = y.message; x.disabled = false; } } }, '收回这只瓶子')); await S.open(); }

  /* ---- 信箱 ---- */
  async unread() { if (!this.client.key) return; try { const d = await this.client.raw('GET', '/api/me'); const back = d.unreadNotices || 0; this.boxBtn.classList.toggle('on', d.unread + back > 0); this.boxBtn.setAttribute('aria-label', ['信箱', d.unread && `${d.unread} 封新来信`, back && `${back} 条审核通知`].filter(Boolean).join('，')); } catch (e) { if (e.status === 401) this.client.key = null; } }
  openBox(tab = 0) { if (!this.busy) return openMailbox(this, tab); }
  // 海浪声。按钮亮不亮只看声音真的响没响
  async sound() {
    this.waves ??= new Waves(on => { this.sndBtn.setAttribute('aria-pressed', String(on)); this.sndBtn.setAttribute('aria-label', on ? '海浪声，开着' : '海浪声，关着'); });
    if (this.waves.wanted) return this.waves.stop(); if (!await this.waves.play()) this.say('声音没响起来，再点一下试试。', 3600);
  }
}
if (globalThis.customElements && !customElements.get('same-sea')) customElements.define('same-sea', SameSea);
