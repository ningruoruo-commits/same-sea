// 海浪声:现场合成,不下载文件。iPhone 上要在手指点下去的那一刻开,并且告诉系统这是在放声音,静音键才不会把它掐掉。
function silentWav() { const n = 4000, b = new DataView(new ArrayBuffer(44 + n)), s = (o, x) => { for (let i = 0; i < x.length; i++) b.setUint8(o + i, x.charCodeAt(i)); }; s(0, 'RIFF'); b.setUint32(4, 36 + n, true); s(8, 'WAVEfmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true); b.setUint32(24, 8000, true); b.setUint32(28, 8000, true); b.setUint16(32, 1, true); b.setUint16(34, 8, true); s(36, 'data'); b.setUint32(40, n, true); for (let i = 0; i < n; i++) b.setUint8(44 + i, 128); return URL.createObjectURL(new Blob([b.buffer], { type: 'audio/wav' })); }
function buildWaves(A, out) {
  const n = Math.floor(A.sampleRate * 7), f = 6000, buf = A.createBuffer(2, n, A.sampleRate);
  for (let ch = 0; ch < 2; ch++) { const d = buf.getChannelData(ch); let a = 0, b = 0, c = 0; for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; a = .997 * a + w * .03; b = .96 * b + w * .11; c = .6 * c + w * .2; d[i] = (a + b + c) * .55; } for (let i = 0; i < f; i++) { const k = i / f; d[i] = d[i] * Math.sqrt(k) + d[n - f + i] * Math.sqrt(1 - k); } }
  // 手机喇叭放不出低音,所以中间那一层要够亮。三层各涨各的潮
  for (const [type, hz, q, g, per, at] of [['lowpass', 520, .4, .75, 11, 0], ['bandpass', 1150, .5, .95, 8.3, 1.3], ['highpass', 2600, .3, .34, 8.3, 2.6]]) { const s = A.createBufferSource(); s.buffer = buf; s.loop = true; s.loopEnd = (n - f) / A.sampleRate; const l = A.createBiquadFilter(); l.type = type; l.frequency.value = hz; l.Q.value = q; const v = A.createGain(); v.gain.value = g * .56; const o = A.createOscillator(), og = A.createGain(); o.frequency.value = 1 / per; og.gain.value = g * .42; o.connect(og); og.connect(v.gain); s.connect(l); l.connect(v); v.connect(out); s.start(0, at); o.start(); }
}
class Waves {
  constructor(tell) { this.tell = tell; this.wanted = false; }
  get live() { return this.wanted && this.A?.state === 'running'; }
  say() { this.tell(this.live); }
  async play() {
    this.wanted = true; try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { }
    try {
      if (!this.A || this.A.state === 'closed') { const A = this.A = new (window.AudioContext || window.webkitAudioContext)(); this.gain = A.createGain(); this.gain.gain.value = 0; this.gain.connect(A.destination); buildWaves(A, this.gain); A.onstatechange = () => this.say(); }
      // 老一点的 iOS 没有 audioSession,放一段无声的音频也能绕过静音键
      if (!navigator.audioSession && /iP(hone|ad|od)|Macintosh.*Mobile/.test(navigator.userAgent)) { this.el ??= Object.assign(document.createElement('audio'), { src: silentWav(), loop: true, playsInline: true }); this.el.play().catch(() => { }); }
      const up = this.A.resume(); await Promise.race([up, new Promise(r => setTimeout(r, 1500))]);
    } catch { }
    if (this.A?.state !== 'running') { this.wanted = false; this.say(); return false; }
    const g = this.gain.gain, now = this.A.currentTime; g.cancelScheduledValues(now); g.setTargetAtTime(.8, now, .5); this.say(); return true;
  }
  stop() { this.wanted = false; this.say(); if (!this.A) return; this.gain.gain.setTargetAtTime(0, this.A.currentTime, .25); this.el?.pause(); clearTimeout(this.off); this.off = setTimeout(() => { if (!this.wanted) { this.A.suspend().catch(() => { }); try { if (navigator.audioSession) navigator.audioSession.type = 'auto'; } catch { } } }, 1200); }
  rest() { if (this.wanted) { this.el?.pause(); this.A?.suspend().catch(() => { }); } }
  // 来电、切走再回来:先自己恢复,系统不让就等下一次点屏幕
  back() { if (!this.wanted || this.A.state === 'running') return; const go = () => { if (this.wanted) { this.el?.play().catch(() => { }); this.A.resume().catch(() => { }); } }; go(); addEventListener('pointerup', go, { once: true }); }
  close() { this.wanted = false; this.el?.pause(); this.A?.close().catch(() => { }); }
}
export { Waves, buildWaves };
