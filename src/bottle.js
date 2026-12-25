// 瓶子:画一次存成图,再按海浪的角度贴上去。坐标以瓶子中心为原点,长 200,躺着,瓶口朝右。
export function bottleImage(night = 0, dusk = 0) {
  const k = 2, cv = document.createElement('canvas'); cv.width = 260 * k; cv.height = 120 * k; const c = cv.getContext('2d'); c.scale(k, k); c.translate(130, 60);
  const mixc = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t)), rgb = (v, a = 1) => `rgba(${v.join()},${a})`;
  const T = v => mixc(mixc(v, [255, 190, 150], dusk * .22), [70, 92, 138], night * .52);
  const glass = new Path2D('M-92 -20Q-98 -27 -84 -30L22 -31C48 -31 50 -13 68 -12.5L88 -12.5Q92 -12.5 92 -9V9Q92 12.5 88 12.5L68 12.5C50 13 48 31 22 31L-84 30Q-98 27 -92 20Q-86 0 -92 -20Z');
  c.save(); c.shadowColor = 'rgba(10,40,55,.28)'; c.shadowBlur = 9; c.shadowOffsetY = 5; c.fillStyle = rgb(T([176, 216, 212]), .30); c.fill(glass); c.restore();
  c.save(); c.clip(glass);
  // 卷着的信
  c.save(); c.rotate(-.045); const pg = c.createLinearGradient(0, -14, 0, 15); pg.addColorStop(0, rgb(T([255, 249, 234]))); pg.addColorStop(.45, rgb(T([247, 233, 206]))); pg.addColorStop(1, rgb(T([205, 180, 143]))); c.fillStyle = pg; c.beginPath(); c.roundRect(-70, -13, 92, 27, 6); c.fill();
  c.fillStyle = rgb(T([226, 206, 170])); c.beginPath(); c.ellipse(20, .5, 5.2, 13.4, 0, 0, 7); c.fill(); c.strokeStyle = rgb(T([170, 142, 103]), .8); c.lineWidth = 1.1; c.beginPath(); c.ellipse(20, .5, 3, 8.6, 0, 0, 7); c.stroke(); c.beginPath(); c.ellipse(20.4, .8, 1.2, 4, 0, 0, 7); c.stroke();
  c.fillStyle = rgb(T([190, 84, 78])); c.fillRect(-30, -13.6, 5, 28); c.beginPath(); c.moveTo(-27.5, -2); c.quadraticCurveTo(-42, -10, -40, -1); c.quadraticCurveTo(-39, 5, -27.5, 0); c.quadraticCurveTo(-15, 5, -14, -2); c.quadraticCurveTo(-14, -9, -27.5, -2); c.fill(); c.restore();
  // 玻璃的明暗
  let g = c.createLinearGradient(0, -31, 0, 31); g.addColorStop(0, rgb(T([222, 244, 240]), .55)); g.addColorStop(.16, rgb(T([190, 226, 222]), .10)); g.addColorStop(.62, rgb(T([120, 178, 176]), .10)); g.addColorStop(1, rgb(T([58, 124, 128]), .52)); c.fillStyle = g; c.fillRect(-100, -40, 200, 80);
  g = c.createLinearGradient(-96, 0, -70, 0); g.addColorStop(0, rgb(T([92, 156, 156]), .55)); g.addColorStop(1, rgb(T([92, 156, 156]), 0)); c.fillStyle = g; c.fillRect(-100, -40, 34, 80);
  c.lineCap = 'round'; c.strokeStyle = rgb(mixc([255, 255, 255], [170, 195, 240], night), .86); c.lineWidth = 4.2; c.beginPath(); c.moveTo(-76, -22); c.lineTo(8, -22.6); c.stroke(); c.lineWidth = 2.4; c.beginPath(); c.moveTo(17, -22.4); c.quadraticCurveTo(38, -21, 47, -11); c.stroke(); c.strokeStyle = rgb([255, 255, 255], .30); c.lineWidth = 2; c.beginPath(); c.moveTo(-70, 23); c.lineTo(20, 23.4); c.stroke(); c.restore();
  c.strokeStyle = rgb(T([98, 158, 158]), .75); c.lineWidth = 1.4; c.stroke(glass); c.fillStyle = rgb(T([176, 214, 210]), .75); c.beginPath(); c.roundRect(84, -15, 9, 30, 3.6); c.fill(); c.stroke();
  const ck = c.createLinearGradient(0, -10, 0, 11); ck.addColorStop(0, rgb(T([222, 180, 128]))); ck.addColorStop(1, rgb(T([152, 106, 66]))); c.fillStyle = ck; c.beginPath(); c.moveTo(93, -9.5); c.lineTo(109, -11.5); c.quadraticCurveTo(112, 0, 109, 11.5); c.lineTo(93, 9.5); c.closePath(); c.fill(); c.fillStyle = rgb(T([120, 80, 48]), .5); for (const [x, y] of [[98, -4], [103, 3], [100, 6], [106, -6]]) c.fillRect(x, y, 2, 1.4);
  return cv;
}
// 画在水里:下半截没进水里,周围一圈细白边
export function drawBottle(c, img, x, y, size, ang, sink = 1, foam = 'rgba(255,255,255,') {
  const w = size * 1.3, h = w * 120 / 260;
  if (sink > 0) { c.save(); c.globalAlpha = .20 * sink; c.translate(x, y + h * .40); c.scale(1, -.55); c.rotate(-ang); c.drawImage(img, -w / 2, -h / 2, w, h); c.restore(); }
  c.save(); if (sink > 0) { c.beginPath(); c.rect(x - w, y - w, w * 2, w + h * (.17 + (1 - sink) * 1.2)); c.clip(); } c.translate(x, y); c.rotate(ang); c.drawImage(img, -w / 2, -h / 2, w, h); if (size < 110) c.drawImage(img, -w / 2, -h / 2, w, h); c.restore();
  if (sink > .3) { c.save(); c.lineCap = 'round'; for (const [r, a, l] of [[.40, .55, .055], [.52, .20, .035]]) { c.strokeStyle = foam + a * sink + ')'; c.lineWidth = Math.max(.8, h * l); c.beginPath(); c.ellipse(x, y + h * .17, w * r, h * .12 + (r - .4) * h * .5, 0, .06 * Math.PI, .94 * Math.PI); c.stroke(); } c.restore(); }
}
