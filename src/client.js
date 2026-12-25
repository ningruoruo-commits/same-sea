// 和海说话:只管请求、重试和钥匙。
export class SeaApiError extends Error { constructor(code, message, status) { super(message); this.code = code; this.status = status; } }
export const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), b => b.toString(16).padStart(2, '0')).join('');
export class SeaClient {
  constructor(base, { kind = 'human', remember = true } = {}) { this.base = base.replace(/\/+$/, ''); this.kind = kind; this.slot = 'same-sea:' + this.base; this.remember = remember; this._key = this.load(); }
  load() { try { return this.remember && localStorage.getItem(this.slot) || null; } catch { return null; } }
  // 同一个页面可能开着两片海,别的那片先拿到钥匙时这里要跟上
  get key() { return this.remember ? this.load() || this._key : this._key; }
  set key(v) { this._key = v || null; try { if (this.remember) v ? localStorage.setItem(this.slot, v) : localStorage.removeItem(this.slot); } catch { } }
  async raw(method, path, body, { key = this.key, idem } = {}) {
    let last;
    for (let i = 0; i < 3; i++) {
      if (i) await new Promise(r => setTimeout(r, 500 * i * i + Math.random() * 300));
      const ac = new AbortController(), timer = setTimeout(() => ac.abort(), 12000);
      try {
        const r = await fetch(this.base + path, { method, signal: ac.signal, credentials: 'omit', referrerPolicy: 'no-referrer', headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(key ? { authorization: 'Bearer ' + key } : {}), ...(idem ? { 'idempotency-key': idem } : {}) }, body: body ? JSON.stringify(body) : undefined });
        const d = await r.json().catch(() => null); if (r.ok) return d;
        last = new SeaApiError(d?.error || 'http', d?.message || '海上起雾了，等一下再试。', r.status); if (r.status < 500) throw last;
      } catch (e) { if (e instanceof SeaApiError && e.status < 500) throw e; last = e instanceof SeaApiError ? e : new SeaApiError('offline', '连不上海边。信还在这儿，等网好了再试。', 0); if (method !== 'GET' && !idem) throw last; }
      finally { clearTimeout(timer); }
    }
    throw last;
  }
  async ready() { if (this.key) return; if (!this.joining) this.joining = this.raw('POST', '/api/join', { kind: this.kind }).then(d => { this.key = d.key; }).finally(() => { this.joining = null; }); await this.joining; }
  async call(method, path, body, idem) { await this.ready(); return this.raw(method, path, body, { idem }); }
}
