// Moonlight worker for hero.js (2026-12-17). The per-pixel light and the valley beams run here, off the main
// thread, so scrolling never waits on them. The page sends the name's box in map pixels; the worker always
// draws the newest box it has and skips any it fell behind on.
// ---------- moonlight: the glowing name lights the range ----------
// Maps (from the HQ tool moonlight_maps.py, 480x360): A = skyline normal + rim + rock alpha, B = slope
// orientation + spill + albedo. Rim light on the crests that face the name, cold and fading with distance,
// plus beams that fall through the notches between peaks and run down the valleys below.
const MW = 480, MH = 360;
const RS = 2, RW = MW / RS, RH = MH / RS;
const rayOut = new Float32Array(RW * RH);
let mctx, bctx, moonOut, beamOut, moon = null, moonShown = false;
async function loadMoon(srcs) {
  const [a, b] = await Promise.all(srcs.map(u => fetch(u).then(r => r.blob()).then(createImageBitmap)));
  const c = new OffscreenCanvas(MW, MH), x = c.getContext("2d", { willReadFrequently: true });
  x.drawImage(a, 0, 0); const A = x.getImageData(0, 0, MW, MH).data;
  x.clearRect(0, 0, MW, MH); x.drawImage(b, 0, 0); const B = x.getImageData(0, 0, MW, MH).data;
  const idx = [];
  for (let i = 0; i < MW * MH; i++) if (A[i * 4 + 3] > 8 && (A[i * 4 + 2] > 2 || B[i * 4 + 2] > 3)) idx.push(i);
  moon = { A, B, idx: Uint32Array.from(idx), notches: findNotches(A) };
  latest = latest || last;
  pump();
}
function findNotches(A) {
  const sky = new Float32Array(RW);
  for (let x = 0; x < RW; x++) {
    let y = 0; const cx = x * RS + 1;
    while (y < MH && A[(y * MW + cx) * 4 + 3] < 128) y++;
    sky[x] = y / RS;
  }
  const W = 14, dip = new Float32Array(RW);
  for (let x = 0; x < RW; x++) {
    let a = 0, n = 0;
    for (let k = -W; k <= W; k++) { const xx = x + k; if (xx >= 0 && xx < RW) { a += sky[xx]; n++; } }
    dip[x] = Math.max(0, sky[x] - a / n);
  }
  const out = [];
  for (let x = 3; x < RW - 3; x++) {
    let best = true;
    for (let k = -10; k <= 10; k++) if (k && x + k >= 0 && x + k < RW && dip[x + k] > dip[x]) best = false;
    if (best && dip[x] > 2.2) out.push({ x, y: sky[x], s: Math.min(1, dip[x] / 7) });
  }
  return out;
}
function moonRays(x0, x1, y0, y1) {
  rayOut.fill(0);
  const bx0 = x0 / RS, bx1 = x1 / RS, by0 = y0 / RS, by1 = y1 / RS, cx = (bx0 + bx1) / 2, LEN = RH * .55;
  for (const n of moon.notches) {
    const inX = Math.min(1, Math.max(0, Math.min(n.x - bx0, bx1 - n.x) / 6 + 1));
    const inY = n.y < by0 ? Math.exp(-(by0 - n.y) / 8) : n.y > by1 + 10 ? .45 : 1;
    const a0 = n.s * inX * inY;
    if (a0 < .03) continue;
    const fan = (n.x - cx) / RW * .25;
    for (let dy = 0; dy < LEN * 2.5 && n.y + dy < RH; dy++) {
      const y = (n.y + dy) | 0, w = 3 + dy * .16, c = n.x + dy * fan, a = a0 * Math.exp(-dy / LEN) * Math.min(1, (dy + 1) / 8);
      const xa = Math.max(0, (c - 3 * w) | 0), xb = Math.min(RW - 1, (c + 3 * w) | 0);
      for (let x = xa; x <= xb; x++) { const e = (x - c) / w; rayOut[y * RW + x] += a * Math.exp(-e * e * .5); }
    }
  }
}
function drawMoonlight({ t, x0, x1, y0, y1 }) {
  if (t < .01 || !moon) {
    if (moonShown) { mctx.clearRect(0, 0, MW, MH); bctx.clearRect(0, 0, RW, RH); moonShown = false; }
    return;
  }
  const R2 = (MW * .12) ** 2, near = MW * .035, cold = MW * .05;
  const o = moonOut.data; o.fill(0);
  const { A, B, idx } = moon;
  for (let k = 0; k < idx.length; k++) {
    const i = idx[k], px = i % MW, py = (i / MW) | 0, j = i * 4;
    const qx = px < x0 ? x0 : px > x1 ? x1 : px, qy = py < y0 ? y0 : py > y1 ? y1 : py;
    const dx = qx - px, dy = qy - py, d2 = dx * dx + dy * dy, d = Math.sqrt(d2);
    const behind = Math.exp(-d / near);
    let vx = dx, vy = dy - near; const vl = Math.hypot(vx, vy); vx /= vl; vy /= vl;
    const fall = 1 / (1 + d2 / R2);
    const rf = Math.max(behind, (A[j] - 127.5) / 127.5 * vx + (A[j + 1] - 127.5) / 127.5 * vy);
    const sf = Math.max(behind * .6, (B[j] - 127.5) / 127.5 * vx + (B[j + 1] - 127.5) / 127.5 * vy);
    const rim = (A[j + 2] / 255) * rf * rf;
    const spill = (B[j + 2] / 255) * sf * sf * sf * (.15 + .85 * B[j + 3] / 255);
    const v = Math.min(1, (rim * .55 + spill * .1) * fall * t) * (A[j + 3] / 255);
    if (v < .004) continue;
    const c = Math.min(1, d / cold);
    o[j] = 222 - 26 * c; o[j + 1] = 232 - 16 * c; o[j + 2] = 255; o[j + 3] = v * 255;
  }
  mctx.putImageData(moonOut, 0, 0);
  moonRays(x0, x1, y0, y1);
  const bo = beamOut.data;
  for (let k = 0; k < rayOut.length; k++) {
    bo[k * 4] = 196; bo[k * 4 + 1] = 216; bo[k * 4 + 2] = 255; bo[k * 4 + 3] = Math.min(1, rayOut[k]) * .5 * t * 255;
  }
  bctx.putImageData(beamOut, 0, 0);
  moonShown = true;
}


let latest = null, last = null, busy = false;
function pump() {
  if (busy || !latest) return;
  busy = true;
  const job = latest; latest = null;
  drawMoonlight(job);
  busy = false;
  if (latest) setTimeout(pump, 0);
}
onmessage = ({ data }) => {
  if (data.init) {
    mctx = data.moon.getContext("2d"); bctx = data.beams.getContext("2d");
    moonOut = mctx.createImageData(MW, MH); beamOut = bctx.createImageData(RW, RH);
    loadMoon(data.srcs).catch(() => {});
    return;
  }
  latest = last = data; pump();
};
