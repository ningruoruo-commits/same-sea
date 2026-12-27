import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
let SameSea;
runInNewContext(readFileSync(new URL('../embed/same-sea.js', import.meta.url), 'utf8'), {
  HTMLElement: class {},
  customElements: { get() {}, define(name, Class) { if (name === 'same-sea') SameSea = Class; } },
  clearTimeout,
});
assert.ok(SameSea);

function fixture(state, fail = false) {
  const calls = [];
  let onSend;
  const S = {
    paper: { append() {} }, foot: { append() {} },
    async open() {}, async shut() { calls.push('shut'); },
  };
  const sea = {
    busy: false,
    setBusy(value) { this.busy = value; calls.push(['busy', value]); },
    sheet() { return S; },
    composer(spec) { onSend = spec.send; return { ta: { focus() {} }, grow() {} }; },
    head() {},
    client: { async call(method, path, body, idem) {
      calls.push(['request', method, path, body, idem]);
      if (fail) throw new Error('离线');
      return { bottle: { state } };
    }},
    sayEl: { classList: { remove(name) { calls.push(['hide', name]); } } },
    async toss() { calls.push('toss'); },
    tide() { calls.push('tide'); },
    say(text) { calls.push(['say', text]); },
  };
  return { sea, S, calls, async send() {
    await SameSea.prototype.write.call(sea);
    await onSend('测试信件', true, 'test-id');
  }};
}

for (const state of ['pending', 'drifting']) {
  test(`成功投递 ${state}：仅动画，无屏幕提示，保留原请求和刷新`, async () => {
    const f = fixture(state);
    await f.send();
    assert.deepEqual(JSON.parse(JSON.stringify(f.calls.find(x => Array.isArray(x) && x[0] === 'request'))),
      ['request', 'POST', '/api/bottles', { body: '测试信件', confirmPrivate: true }, 'test-id']);
    assert.equal(f.calls.filter(x => x === 'toss').length, 1);
    assert.equal(f.calls.filter(x => Array.isArray(x) && x[0] === 'say').length, 0);
    assert.ok(f.calls.some(x => Array.isArray(x) && x[0] === 'hide'));
    assert.equal(f.calls.includes('tide'), state === 'pending');
    assert.equal(f.sea.busy, false);
    assert.equal(f.S.lock, false);
  });
}
test('既有退回和失败仍如实告知，不播放成功动画', async () => {
  const refused = fixture('refused');
  await refused.send();
  assert.ok(refused.calls.some(x => Array.isArray(x) && x[0] === 'say' && /没有通过/.test(x[1])));
  assert.equal(refused.calls.includes('toss'), false);
  const failed = fixture('pending', true);
  await assert.rejects(failed.send(), /离线/);
  assert.equal(failed.calls.includes('toss'), false);
  assert.equal(failed.S.lock, false);
});

test('信箱待审状态用简洁准确的待入海，仍保留审核和退回告知', () => {
  const js = readFileSync(new URL('../embed/same-sea.js', import.meta.url), 'utf8');
  assert.equal((js.match(/b.state === 'pending' \? '待入海'/g) || []).length, 2);
  assert.doesNotMatch(js, /等看海的人看过|看海的人还没看，先没入海|看管这片海的人/);
  assert.match(js, /入海前会先进入审核，请勿写入隐私。/);
  assert.match(js, /没有通过，不会入海/);
  assert.match(js, /对方不知道你是谁，请勿写入隐私。/);
  assert.match(js, /信件存放在这片海的服务器上，并非只有收发双方能看。/);
  assert.doesNotMatch(js, /运营者可读取|信件非端到端加密/);
});
