// 画不了 WebGL 的机器用这个:几条会动的浪,很轻,但不是一张死图
const mixc = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t), css = (v, a = 1) => `rgba(${v.map(Math.round).join()},${a})`;
function drawLite(c, W, H, t, L, cam) {
  const N = 1 - Math.max(L.day, L.dusk * .85), P = (d, u, n) => mixc(mixc(d, u, L.dusk * .9), n, N), hy = H * (1 - cam.hz); let g = c.createLinearGradient(0, 0, 0, hy); g.addColorStop(0, css(P([140, 194, 220], [138, 132, 172], [10, 18, 40]))); g.addColorStop(1, css(P([216, 236, 239], [248, 197, 159], [30, 46, 78]))); c.fillStyle = g; c.fillRect(0, 0, W, hy + 1);
  const shore = hy + (H - hy) * (H > W ? .52 : .8); g = c.createLinearGradient(0, hy, 0, shore); g.addColorStop(0, css(P([92, 146, 166], [150, 128, 142], [12, 22, 44]))); g.addColorStop(.4, css(P([47, 114, 137], [84, 88, 122], [8, 18, 36]))); g.addColorStop(1, css(P([112, 184, 184], [128, 118, 140], [18, 36, 58]))); c.fillStyle = css(P([222, 208, 181], [184, 145, 128], [22, 24, 36])); c.fillRect(0, hy, W, H - hy); const tide = Math.sin(t * .42) * (H - hy) * .035;
  const line = (y, amp, len, sp, ph) => { for (let x = 0; x <= W + 12; x += 12) c.lineTo(x, y + Math.sin(x / len + t * sp + ph) * amp + Math.sin(x / (len * .43) - t * sp * .7 + ph) * amp * .4); };
  c.beginPath(); c.moveTo(0, hy); line(shore + tide, 9, W * .19 + 40, .32, 0); c.lineTo(W, hy); c.closePath(); c.fillStyle = g; c.fill();
  c.lineCap = 'round'; for (let i = 0; i < 15; i++) { const k = ((i + t * .055) % 15) / 15, y = hy + (shore - hy) * k * k * .96 + tide * k; c.beginPath(); line(y, 1 + k * 5, 26 + k * 110, .5 + (i % 3) * .13, i * 2.1); c.strokeStyle = css(P([235, 250, 250], [255, 222, 196], [130, 158, 206]), .06 + .22 * Math.sin(k * Math.PI)); c.lineWidth = .7 + k * 2; c.stroke(); }
  c.beginPath(); line(shore + tide, 9, W * .19 + 40, .32, 0); c.strokeStyle = css(P([255, 255, 255], [255, 236, 224], [160, 182, 220]), .85); c.lineWidth = 5; c.stroke();
}
export { drawLite };
