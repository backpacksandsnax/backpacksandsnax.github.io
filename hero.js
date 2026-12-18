// Homepage hero (2026-12-17): our Tetons photo in layers. As you scroll, the sun sets behind the ampersand,
// the sky runs from afternoon haze to a Teton night, and the name turns moon colored and lights the range.
// Ben's picks: Taggart relit at sunset, Archivo Black, upright serif ampersand, flat letters.
//
// The motion itself lives in home.css as scroll-driven animations, so it runs on the compositor in step
// with the scroll. This file only:
//   - measures where the ampersand sits, so the sun starts behind it (--sun-x0, --sun-y0, --sun-size)
//   - feeds the moonlight worker (moon-worker.js) the name's position after sunset
//   - turns on the letters' soft inner edge after sunset (.lit)
//   - loads the sunset photo once the visitor scrolls
//   - in browsers without scroll-driven animations, steps the same CSS animations itself
// Without JavaScript the page shows the afternoon frame and all text; with reduced motion, nothing moves.

const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const native = CSS.supports("animation-timeline: view()");
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));

const hero = document.getElementById("hero");
const pin = hero.querySelector(".scene-pin");
const word = hero.querySelector(".wordmark");
const amp = word.querySelector("em");
const ridgeImg = hero.querySelector(".ridge");
const relitImg = hero.querySelector(".ridge-relit");
const horizonImg = hero.querySelector(".dayscape .horizon");
const feature = document.querySelector(".feature");

// Layout is read only on load, resize, and font load. Every frame works from scrollY and these numbers.
let geo = null;
const progress = () => clamp((scrollY - geo.top) / Math.max(1, geo.h - innerHeight));
const rel = (el, pr) => { const r = el.getBoundingClientRect(); return { l: r.left - pr.left, t: r.top - pr.top, w: r.width, h: r.height }; };
const meas = document.createElement("canvas").getContext("2d");
function measure() {
  const vh = innerHeight, hr = hero.getBoundingClientRect(), pr = pin.getBoundingClientRect();
  const p = reduce ? 0 : clamp(-hr.top / Math.max(1, hr.height - vh));
  const w = rel(word, pr), r = rel(ridgeImg, pr);
  w.t -= p * vh * .34; r.t -= p * vh * .06;   // back out the scroll offsets: the name sinks 34vh, the range 6vh
  const fr = feature.getBoundingClientRect();
  geo = { top: hr.top + scrollY, h: hr.height, word: w, ridge: r, ftop: fr.top + scrollY, ovl: Math.max(1, -parseFloat(getComputedStyle(feature).marginTop)) };
  // the sun: centered on the ampersand's ink, about twice its size
  const a = rel(amp, pr), cs = getComputedStyle(amp), fs = parseFloat(cs.fontSize);
  meas.font = `${cs.fontStyle} ${cs.fontWeight} ${fs}px ${cs.fontFamily}`;
  const m = meas.measureText(amp.textContent);
  const asc = m.fontBoundingBoxAscent || fs * .8, desc = m.fontBoundingBoxDescent || fs * .2;
  const base = a.t - p * vh * .34 + asc + (a.h - (asc + desc)) / 2;
  const s = hero.style;
  s.setProperty("--sun-x0", (a.l + (m.actualBoundingBoxRight - m.actualBoundingBoxLeft) / 2).toFixed(1) + "px");
  s.setProperty("--sun-y0", (base - (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2).toFixed(1) + "px");
  s.setProperty("--sun-size", (Math.max(m.actualBoundingBoxLeft + m.actualBoundingBoxRight, m.actualBoundingBoxAscent + m.actualBoundingBoxDescent) * 1.95).toFixed(1) + "px");
}

// ---------- moonlight: the glowing name lights the range ----------
// The math runs in moon-worker.js on its own thread. Browsers without OffscreenCanvas skip the moonlight.
const MW = 480, MH = 360;
let worker = null, lastT = -1;
function startMoon() {
  if (worker || !("transferControlToOffscreen" in HTMLCanvasElement.prototype)) return;
  worker = new Worker("moon-worker.js");
  const m = hero.querySelector(".moonlight").transferControlToOffscreen();
  const b = hero.querySelector(".moonbeams").transferControlToOffscreen();
  worker.postMessage({ init: true, moon: m, beams: b, srcs: ["img/home/moon-a.webp", "img/home/moon-b.webp"].map(u => new URL(u, location.href).href) }, [m, b]);
}
function drawMoonlight(t, p) {
  if (!worker || (t < .01 && lastT < .01)) return;
  lastT = t;
  const vh = innerHeight;
  const rl = geo.ridge.l, rt = geo.ridge.t + p * vh * .06, sx = MW / geo.ridge.w, sy = MH / geo.ridge.h;
  const wl = geo.word.l, ww = geo.word.w, wt = geo.word.t + p * vh * .34, wh = geo.word.h;
  worker.postMessage({ t,
    x0: (wl + ww * .08 - rl) * sx, x1: (wl + ww * .92 - rl) * sx,
    y0: (wt + wh * .18 - rt) * sy, y1: (wt + wh * .82 - rt) * sy });
}

// ---------- browsers without scroll-driven animations: step the CSS animations ourselves ----------
let heroAnims = [], featAnims = [];
function collect() {
  heroAnims = pin.getAnimations({ subtree: true }).filter(a => a.animationName !== "twinkle");
  featAnims = feature.getAnimations({ subtree: true });
}

// ---------- the frame ----------
function draw() {
  const p = reduce ? 0 : progress();
  const t = clamp((p - .58) / .14);           // after sunset: 0 at 58%, 1 at 72%
  word.classList.toggle("lit", t > 0);
  if (!native && !reduce) {
    // into the vineyard: the same ranges as home.css, counted in pixels from the moment the vineyard's top
    // edge appears (s), against the overlap (ovl)
    const vh = innerHeight, s = scrollY + vh - geo.ftop, ovl = geo.ovl;
    const into = {
      "day-out": clamp(s / (ovl + vh * .1)),
      "day-in": clamp((s - ovl * .5) / (ovl * .5 + vh * .22)),
      "align": clamp(s / ovl),
    };
    into["word-haze"] = into["word-tint"] = into["day-in"];
    for (const a of heroAnims) a.currentTime = (a.animationName in into ? into[a.animationName] : p) * 1000;
    for (const a of featAnims) a.currentTime = into["day-in"] * 1000;
  }
  if (t > 0) startMoon();
  drawMoonlight(t, p);
}

// ---------- stars: seeded so they're the same on every visit; denser up high, cold blue-white ----------
// They only show after sunset, so they're drawn on the first scroll, not on arrival.
function makeStars() {
  let seed = 20220906;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const COLORS = ["#FFFFFF", "#EEF3FF", "#DCE6FF", "#C9D8FF", "#B8CCFF", "#FFF6EA"];
  const make = (n, big) => {
    const out = [];
    for (let i = 0; i < n; i++) {
      const x = (rnd() * 100).toFixed(2), y = (Math.pow(rnd(), 1.5) * 62).toFixed(2);
      const c = COLORS[Math.floor(rnd() * COLORS.length)];
      const sp = big ? (rnd() < .5 ? .6 : 1) : (rnd() < .82 ? 0 : .4);
      out.push(`${x}vw ${y}vh ${big ? 2 : 0}px ${sp}px ${c}`);
    }
    return out.join(",");
  };
  const st = hero.querySelectorAll(".st");
  [[260, false], [90, false], [18, true], [14, true]].forEach(([n, big], i) => { if (st[i]) st[i].style.boxShadow = make(n, big); });
}
let starsMade = false;

// ---------- loop ----------
let queued = false;
function tick() { queued = false; if (!geo) { measure(); if (!native) collect(); } draw(); }
function queue() { if (!queued) { queued = true; requestAnimationFrame(tick); } }
// the sunset photo waits until the visitor scrolls, so the first view stays light
function lateLoad() {
  // the vineyard's horizon, under the name at the end of the hero, loads on the same cue
  if (horizonImg && !horizonImg.getAttribute("src")) {
    horizonImg.srcset = horizonImg.dataset.srcset;
    horizonImg.src = horizonImg.dataset.src;
    if (!native) horizonImg.addEventListener("load", () => { collect(); queue(); }, { once: true });
  }
  // the vineyard's own layers: browsers fetch lazy images well ahead of a tall hero, so these wait for a scroll too
  for (const img of feature.querySelectorAll("img[data-src]:not(.f-top)")) {
    img.srcset = img.dataset.srcset; img.src = img.dataset.src; img.removeAttribute("data-src");
  }
  if (relitImg && !relitImg.getAttribute("src")) {
    relitImg.srcset = relitImg.dataset.srcset;
    relitImg.src = relitImg.dataset.src;
    if (!native) relitImg.addEventListener("load", () => { collect(); queue(); }, { once: true });
  }
  if (!starsMade) { starsMade = true; makeStars(); }
  removeEventListener("scroll", lateLoad);
}
if (!reduce) {
  addEventListener("scroll", queue, { passive: true });
  addEventListener("scroll", lateLoad, { passive: true });
} else {
  // reduced motion: no hero scene, so the vineyard photo (just below the first screen) loads now
  for (const img of feature.querySelectorAll("img.f-top, img.f-day")) { img.srcset = img.dataset.srcset; img.src = img.dataset.src; }
}
addEventListener("resize", () => { geo = null; queue(); });
document.fonts.ready.then(() => { geo = null; queue(); });
tick();
