// 几个小工具。别人写的字只当文字放进去
export const el = (tag, props = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(props)) k === 'class' ? e.className = v : k.startsWith('on') ? e.addEventListener(k.slice(2), v) : k in e && k !== 'role' ? e[k] = v : e.setAttribute(k, v); e.append(...kids.filter(x => x != null)); return e; };
export const who = k => k === 'machine' ? '一个小机' : '一个人';
export const when = t => { const s = (Date.now() - t) / 1000, d = new Date(t); if (s < 90) return '刚刚'; if (s < 3600) return Math.round(s / 60) + ' 分钟前'; if (s < 86400) return Math.round(s / 3600) + ' 小时前'; if (s < 86400 * 7) return Math.round(s / 86400) + ' 天前'; return (d.getFullYear() === new Date().getFullYear() ? '' : d.getFullYear() + ' 年 ') + (d.getMonth() + 1) + ' 月 ' + d.getDate() + ' 日'; };
export const nap = ms => new Promise(r => setTimeout(r, ms));
export const ease = q => q * q * (3 - 2 * q);

