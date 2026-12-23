// Steal our trips!: drive the Maritime Loop as you scroll (Ben, 2026-12-22: "the map where the pin moves
// through the road circuit as you scroll. I liked that.").
// The map and the stop list are plain HTML and SVG from tools/home/build_route.py, so without this script,
// or with reduced motion, visitors get the whole route and every stop as a list. With it, the map stays put,
// the road draws itself, the marker drives it, and it pauses at each stop while that stop's card shows.
// Work per frame: one dash offset, one point on the path, and class changes only when the stop changes.

const sec = document.getElementById("steal");
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

// Stop photos load once the visitor scrolls and the section is about two screens away, never with the hero.
if (sec) {
  const load = () => sec.querySelectorAll("img[data-src]").forEach(img => {
    img.srcset = img.dataset.srcset;
    img.src = img.dataset.src;
    img.removeAttribute("data-src");
  });
  const io = new IntersectionObserver(es => {
    if (es.some(e => e.isIntersecting)) { load(); io.disconnect(); }
  }, { rootMargin: "200% 0px" });
  const start = () => io.observe(sec);
  if (scrollY > 0) start();
  else addEventListener("scroll", start, { once: true, passive: true });
}

if (sec && !reduce) {
  const line = sec.querySelector("#route-line");
  const car = sec.querySelector("#route-car");
  const legs = [...sec.querySelectorAll(".leg")];
  const pins = [...sec.querySelectorAll(".stop")];
  const F = legs.map(l => +l.dataset.f);
  const K = legs.length - 1;
  const len = line.getTotalLength();
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const ease = u => u * u * (3 - 2 * u);
  const DWELL = .3;            // share of each stretch of scroll spent parked at a stop

  line.style.strokeDasharray = `${len} ${len}`;
  sec.style.setProperty("--legs", K);
  sec.classList.add("live");

  let top = 0, span = 1, shown = -1, lastF = -1, queued = false;
  const measure = () => {
    const r = sec.getBoundingClientRect();
    top = r.top + scrollY;
    span = Math.max(1, r.height - innerHeight);
  };

  function show(i) {
    if (i === shown) return;
    shown = i;
    legs.forEach((l, j) => l.classList.toggle("on", j === i));
    pins.forEach(p => p.classList.toggle("here", +p.dataset.i === i));
  }

  function frame() {
    queued = false;
    const x = clamp((scrollY - top) / span) * K;
    const k = Math.min(K - 1, Math.floor(x));
    const u = x - k;
    const m = u < DWELL ? 0 : ease((u - DWELL) / (1 - DWELL));
    const f = F[k] + (F[k + 1] - F[k]) * m;
    show(m > .85 ? k + 1 : k);
    if (f === lastF) return;
    lastF = f;
    line.style.strokeDashoffset = len * (1 - f);
    const pt = line.getPointAtLength(f * len);
    car.setAttribute("transform", `translate(${pt.x.toFixed(1)} ${pt.y.toFixed(1)})`);
    for (const p of pins) p.classList.toggle("seen", F[+p.dataset.i] <= f + .0005);
  }
  const queue = () => { if (!queued) { queued = true; requestAnimationFrame(frame); } };

  measure();
  frame();
  addEventListener("scroll", queue, { passive: true });
  addEventListener("resize", () => { measure(); queue(); });
  document.fonts.ready.then(() => { measure(); queue(); });
  // the page above holds lazy images and a tall hero: re-measure once everything has its size
  addEventListener("load", () => { measure(); queue(); });
}
