// 把 src 拼成一个文件:embed/same-sea.js。网页版用的也是它。不需要任何打包工具。
import { readFileSync, writeFileSync } from 'node:fs'; import { createHash } from 'node:crypto';
const rd = f => readFileSync(new URL('./src/' + f, import.meta.url), 'utf8'), strip = s => s.replace(/^import .*$/gm, '').replace(/^export (?=(class|function|const|async))/gm, '').replace(/^export \{.*$/gm, '');
const PARTS = ['sea', 'bottle', 'client', 'lite', 'waves', 'dom', 'art', 'mailbox'];
const pics = Object.fromEntries(['bottle', 'paper'].flatMap(n => ['day', 'dusk', 'night'].map(m => [`${n}-${m}`, readFileSync(new URL(`./src/art/${n}-${m}.webp`, import.meta.url)).toString('base64')])));
const css = rd('style.css').replace(/\/\*[^]*?\*\//g, '').replace(/\n\s*/g, ''); 
writeFileSync(new URL('./embed/same-sea.js', import.meta.url), `/*! 同一片海 same-sea 1.0.0 | MIT */\n(() => {\n'use strict';\n${PARTS.map(f => strip(rd(f + '.js'))).join('\n')}\nconst PICTURES = ${JSON.stringify(pics)};\nconst CSS_TEXT = ${JSON.stringify(css)};\n${strip(rd('shore.js')).replace(/replaceSync\(CSS\)/, 'replaceSync(CSS_TEXT)').replace('textContent: CSS }', 'textContent: CSS_TEXT }')}\n})();\n`);
// 网页引用时带上内容的指纹,换了新版手机不会还拿着旧的
const page = new URL('./web/index.html', import.meta.url), tag = createHash('sha256').update(readFileSync(new URL('./embed/same-sea.js', import.meta.url))).digest('hex').slice(0, 10);
writeFileSync(page, readFileSync(page, 'utf8').replace(/same-sea\.js(\?v=\w+)?"/, `same-sea.js?v=${tag}"`));
console.log('embed/same-sea.js 好了');
