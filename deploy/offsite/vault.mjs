#!/usr/bin/env node
// 备份的封条。没有依赖,Mac、Linux 上有 Node 22 以上就能用。
//   vault.mjs keygen <放钥匙的目录>                        在自己的电脑上跑一次
//   vault.mjs seal <公钥> <备份目录> <封好放哪>             在跑海的机器上跑,只需要公钥
//   vault.mjs open <私钥> <封好的文件> [解开后存到哪]        解开并检查;不写存到哪就只检查
import { generateKeyPairSync, publicEncrypt, privateDecrypt, randomBytes, createCipheriv, createDecipheriv, createHash, createPublicKey, constants as C } from 'node:crypto';
import { readFileSync, writeFileSync, readdirSync, renameSync, mkdirSync, mkdtempSync, rmSync, existsSync, chmodSync } from 'node:fs'; import { join } from 'node:path'; import { tmpdir } from 'node:os';
const [cmd, a, b, c] = process.argv.slice(2), MAGIC = Buffer.from('SAMESEA1'), pad = { padding: C.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' };
const mark = k => createHash('sha256').update(createPublicKey(k).export({ type: 'spki', format: 'der' })).digest('hex').slice(0, 16);
if (cmd === 'keygen' && a) {
  mkdirSync(a, { recursive: true, mode: 0o700 }); const k = join(a, 'same-sea-backup.key'), p = join(a, 'same-sea-backup.pub.pem'); if (existsSync(k)) throw Error('这里已经有一把了,不覆盖: ' + k);
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 3072, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
  writeFileSync(k, privateKey, { mode: 0o600, flag: 'wx' }); writeFileSync(p, publicKey, { mode: 0o644 }); console.log(`好了。\n私钥 ${k}  只留在这台电脑,再另存一份\n公钥 ${p}  交给跑海的机器\n公钥指纹 ${mark(publicKey)}`);
} else if (cmd === 'seal' && c) {
  const f = readdirSync(b).filter(x => /^sea-\w+\.db$/.test(x)).sort().at(-1); if (!f) throw Error('没有备份可封'); const pub = readFileSync(a), key = randomBytes(32), iv = randomBytes(12), wrapped = publicEncrypt({ key: pub, ...pad }, key);
  const head = Buffer.concat([MAGIC, Buffer.from(Uint16Array.of(wrapped.length).buffer), wrapped, iv]), e = createCipheriv('aes-256-gcm', key, iv).setAAD(head), body = Buffer.concat([e.update(readFileSync(join(b, f))), e.final()]);
  writeFileSync(c + '.new', Buffer.concat([head, e.getAuthTag(), body]), { mode: 0o640 }); chmodSync(c + '.new', 0o640); renameSync(c + '.new', c); console.log('封好了 ' + f + ' 公钥指纹 ' + mark(pub));
} else if (cmd === 'open' && b) {
  const v = readFileSync(b); if (!v.subarray(0, 8).equals(MAGIC)) throw Error('这不是封好的备份'); const n = v.readUInt16LE(8), h = 10 + n + 12, head = v.subarray(0, h); let db;
  try { const key = privateDecrypt({ key: readFileSync(a), ...pad }, v.subarray(10, 10 + n)), d = createDecipheriv('aes-256-gcm', key, v.subarray(10 + n, h)).setAAD(head).setAuthTag(v.subarray(h, h + 16)); db = Buffer.concat([d.update(v.subarray(h + 16)), d.final()]); } catch { console.error('打不开:钥匙不对,或者文件被改过'); process.exit(1); }
  const { DatabaseSync } = await import('node:sqlite'), t = mkdtempSync(join(tmpdir(), 'sea-open-')), p = join(t, 'sea.db');
  try { writeFileSync(p, db, { mode: 0o600 }); const q = new DatabaseSync(p); if (q.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok' || q.prepare('PRAGMA foreign_key_check').all().length) throw Error('备份是坏的');
    const k = x => q.prepare(`SELECT count(*) n FROM ${x}`).get().n; console.log(`解开了,完整。信箱 ${k('ids')},瓶子 ${k('bottles')},回信 ${k('letters')}`); q.close(); if (c) { writeFileSync(c, db, { mode: 0o600, flag: 'wx' }); console.log('存到 ' + c); } } finally { rmSync(t, { recursive: true, force: true }); }
} else { console.log(readFileSync(new URL(import.meta.url), 'utf8').split('\n').slice(1, 5).join('\n').replace(/^\/\/ ?/gm, '')); process.exitCode = 1; }
