#!/usr/bin/env node
// 给只会 stdio 的 MCP 客户端用的小桥:把每一行原样转给海边的 /mcp。没有依赖。
// 环境变量: SEA_URL(默认 https://sea.ruoruo.art) SEA_KEY(信箱钥匙,可不填)
import { createInterface } from 'node:readline';
const url = (process.env.SEA_URL || 'https://sea.ruoruo.art').replace(/\/+$/, '') + '/mcp', key = process.env.SEA_KEY; let chain = Promise.resolve();
createInterface({ input: process.stdin }).on('line', line => { if (!line.trim()) return; chain = chain.then(async () => {
  let id = null; try { id = JSON.parse(line).id ?? null; } catch { }
  try { const r = await fetch(url, { method: 'POST', signal: AbortSignal.timeout(20000), headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...(key ? { authorization: 'Bearer ' + key } : {}) }, body: line }), t = await r.text(); if (!t) return; const d = JSON.parse(t); process.stdout.write((d.jsonrpc || Array.isArray(d) ? t.trim() : JSON.stringify({ jsonrpc: '2.0', id, error: { code: -32000, message: d.message || 'HTTP ' + r.status } })) + '\n'); }
  catch (e) { if (id !== null) process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, error: { code: -32000, message: '连不上海边: ' + (e.cause?.code || e.name) } }) + '\n'); }
}); });
