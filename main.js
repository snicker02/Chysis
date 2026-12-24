// Chysis — acrylic paint pouring simulator. MIT © 2026 Brad Stefanov (snicker02)
import { Sim, rgb2od } from './engine/sim.js?v=2.1.0';
import { PALETTES, TECHNIQUES, Cup, hexToRgb, rgbToHex, randomPalette, rock, pourPath, wait, normalizeEntry, defaultDensity, PATTERNS, patternStrokes } from './engine/cup.js?v=2.1.0';
import { Recorder, recordingSupport } from './engine/recorder.js?v=2.1.0';
import { PourString, rasterizeString, makeStringField } from './engine/string.js?v=2.1.0';
import { buildBar, setBtn, Gallery } from './ui/simple.js?v=2.1.0';

const VERSION = '2.1.0';
const STORE = 'chysis.settings.v1';
const REF = 768;               // reference resolution: physics constants are tuned here
const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const coarse = matchMedia('(pointer: coarse)').matches;

document.getElementById('ver').textContent = 'v' + VERSION;
document.querySelectorAll('.vv').forEach(e => { e.textContent = VERSION; });

// ─────────────── settings ───────────────
const DEFAULTS = {
  tool: 'pour', baseH: 0.08, toolSize: 0.03, toolStrength: 0.5, pourRate: 0.04, heat: 1.2,
  pourFrom: 'cup', pourColor: 0, pourPattern: 'stream', autoRefill: true, swipeColor: '#ffffff', stringDip: 'none',
  cupMode: 'layered', cupLayers: 3, cupVolume: 0.12, dirt: 0.2,
  bubbles: 0.3, sink: 0.4, spinSpeed: 0.6,
  pourEven: false, silMode: 'drops', pattern: 'Waves', patSize: 0.38, patWidth: 1, patAngle: 0, patFresh: true, patRock: false,
  K: 40, G: 1, tau: 0.0008, cellRate: 0.3, cellR: 3, Mg: 1.2, qDiff: 0.04, speed: 12,
  tiltMax: 0.045, gloss: 0.65, dry: 0, bump: 0.4, light: 125, lace: 0.6, sparkle: 1,
  baseColor: '#ffffff', boardColor: '#efece6', bgColor: '#2a2b30', shape: '1:1', res: coarse ? 512 : 768,
  techBase: true, pngScale: 2, recFmt: 'mp4', recFps: 30, mbps: 12,
  lastPour: 'Flip cup',
  palName: 'Ocean', palette: PALETTES.Ocean.map(normalizeEntry),
};
let P = { ...DEFAULTS, palette: DEFAULTS.palette.map(e => ({ ...e })) };
try {
  const s = JSON.parse(localStorage.getItem(STORE) || 'null');
  if (s && typeof s === 'object') Object.assign(P, s);
  if (!Array.isArray(P.palette) || !P.palette.length) P.palette = DEFAULTS.palette.map(e => ({ ...e }));
  P.palette = P.palette.map(normalizeEntry);       // palettes saved before density / iridescence / glaze existed
} catch (e) { /* ignore */ }
let saveT = 0;
function persist() { clearTimeout(saveT); saveT = setTimeout(() => { try { localStorage.setItem(STORE, JSON.stringify(P)); } catch (e) { /* full */ } }, 300); }

// ─────────────── GL + sim ───────────────
const canvas = $('gl');
const view = $('view');
let gl = null, sim = null;
function fatal(msg) { const f = $('fatal'); f.hidden = false; f.textContent = msg; }
try {
  gl = canvas.getContext('webgl', { alpha: false, antialias: false, premultipliedAlpha: false, preserveDrawingBuffer: false })
    || canvas.getContext('experimental-webgl');
  if (!gl) throw new Error('WebGL is not available in this browser.');
  sim = new Sim(gl);
} catch (e) {
  fatal('Chysis could not start: ' + e.message);
  throw e;
}
if (coarse) sim.undoMax = 2;

// GPU context loss (phones reclaim it when the tab is backgrounded). The painting exists only on the GPU,
// so it is copied to memory whenever the page is hidden; on restore the simulation is rebuilt and the
// copy put back. If this device can't read float textures back, the board restarts empty.
let glLost = false, started = false;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { if (!glLost) sim.stash(); }
  else if (!glLost) sim.dropStash();
});
canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); glLost = true; });
canvas.addEventListener('webglcontextrestored', () => {
  try {
    const back = sim.restoreContext();
    glLost = false;
    resetString(); updateUndo();
    toast(back ? 'Graphics restored' : 'Graphics were reset by the browser; the board restarted', 2600);
  } catch (e) { fatal('Chysis could not restore WebGL: ' + e.message); }
});

function boardSize() {
  const N = +P.res;
  if (P.shape === 'round') return { w: N, h: N, round: true };
  const [a, b] = P.shape.split(':').map(Number);
  return a >= b ? { w: N, h: Math.round(N * b / a), round: false } : { w: Math.round(N * a / b), h: N, round: false };
}
let N = REF, rs = 1;   // long side, and N / REF
function allocate(keep) {
  const bs = boardSize();
  const sameShape = sim.w && (sim.round === bs.round) && Math.abs(sim.w / sim.h - bs.w / bs.h) < 1e-3;
  sim.setup(bs.w, bs.h, bs.round, keep && sameShape);
  N = Math.max(bs.w, bs.h); rs = N / REF;
  resetString();
  fitView();
  updateUndo();
}

// physics constants -> per-substep values at this resolution
const SIM_DT = () => (1 / 720) / rs;              // sim seconds per substep
function applyPhysics() {
  const p = sim.p;
  p.K = P.K; p.G = P.G * rs; p.tau = P.tau; p.Mg = P.Mg * rs;
  p.cellRate = 0.00015 * P.cellRate * P.cellRate / rs;
  p.heatRate = 0.007 / rs;
  p.cellR = P.cellR * rs;
  p.qDiff = Math.min(0.22, P.qDiff * rs);
  p.qDecay = Math.pow(0.999, 1 / rs);
  p.sink = 0.00035 * P.sink / rs;                  // heavy-over-light layer swap per substep
  p.pop = 0.002 / rs;                              // air bubbles popping
  p.crater = 0.00015 * Math.min(1, P.bubbles * 2) / rs;  // late pops leave craters
  p.boardOD = rgb2od(hexToRgb(P.boardColor));
  p.silSpawn = 0.03 / rs;                          // fresh silicone pops cells fast
  p.silFade = Math.pow(0.997, 1 / rs);
}

// ─────────────── view ───────────────
const V = { scale: 1, cx: 0, cy: 0, cw: 1, ch: 1, dpr: 1 };
function resizeCanvas() {
  const r = view.getBoundingClientRect();
  V.dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.max(2, Math.round(r.width * V.dpr)), h = Math.max(2, Math.round(r.height * V.dpr));
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  const first = V.cw <= 1;
  V.cw = w; V.ch = h;
  if (first || V.autoFit) fitView();
}
function fitView() {
  if (!sim.w) return;
  const tabbed = document.body.classList.contains('tabbed'), plain = document.body.classList.contains('sk-nosecs');
  const d = V.dpr;
  // keep the board clear of the overlays (tool strip, cup gauge)
  const pad = plain ? (!tabbed ? { l: 18, r: 90, t: 18, b: 88 } : V.cw > V.ch ? { l: 8, r: 66, t: 8, b: 72 } : { l: 10, r: 10, t: 10, b: 148 })   // Simple / My setup: the bar under the board
    : tabbed ? { l: 8, r: 46, t: 8, b: 60 } : { l: 18, r: 136, t: 18, b: 34 };   // tool strip + cup gauge on the right (palettes open on the left)
  const aw = Math.max(40, V.cw - (pad.l + pad.r) * d), ah = Math.max(40, V.ch - (pad.t + pad.b) * d);
  V.scale = Math.max(sim.w / aw, sim.h / ah);
  const acx = (pad.l * d + V.cw - pad.r * d) / 2, acy = (pad.b * d + V.ch - pad.t * d) / 2;
  V.cx = sim.w / 2 - (acx - V.cw / 2) * V.scale;
  V.cy = sim.h / 2 - (acy - V.ch / 2) * V.scale;
  V.autoFit = true; V.fit = { scale: V.scale, cx: V.cx, cy: V.cy };
}
function viewMoved() { const f = V.fit; return !!f && (Math.abs(V.scale / f.scale - 1) > 0.01 || Math.hypot(V.cx - f.cx, V.cy - f.cy) > 0.01 * N); }
function toSim(clientX, clientY) {
  const r = canvas.getBoundingClientRect();
  const px = (clientX - r.left) * V.dpr, py = (r.bottom - clientY) * V.dpr;
  return [(px - V.cw / 2) * V.scale + V.cx, (py - V.ch / 2) * V.scale + V.cy];
}
new ResizeObserver(() => resizeCanvas()).observe(view);

// ─────────────── cup ───────────────
const cup = new Cup();
function refill(mode, layersMul = 1, volMul = 1) {
  cup.build(P.palette, mode || P.cupMode, Math.max(1, Math.round(P.cupLayers * layersMul)), P.cupVolume * volMul);
  drawCup();
}
function entryRGB(i) { const e = P.palette[i] || P.palette[0]; return hexToRgb(e.color); }
function pickWeighted() {
  const parts = P.palette.map(e => Math.max(0.05, +e.parts || 1));
  let r = Math.random() * parts.reduce((a, b) => a + b, 0), i = 0;
  while (r > parts[i] && i < parts.length - 1) { r -= parts[i]; i++; }
  return i;
}
// a stream source at board coords (x, y in 0..1), volume rate in board coats / sim second
function streamSource(x, y, rateCoats, dt, idx, width) {
  const e = P.palette[idx] || P.palette[0];
  const pxVol = rateCoats * dt * sim.w * sim.h;
  let R = Math.max(2, 0.012 * N * (width || 1));
  let peak = pxVol / (0.7 * Math.PI * R * R);
  const cap = 0.3;
  if (peak > cap) { R = Math.sqrt(pxVol / (0.7 * Math.PI * cap)); peak = cap; }
  return { x: x * sim.w, y: y * sim.h, r: R, peak, ...paintProps(e), bury: 0.35 };
}
// a source carrying a given volume (px · thickness) this substep — for lines of even thickness
function volumeSource(x, y, pxVol, idx, width) {
  const e = P.palette[idx] || P.palette[0];
  let R = Math.max(2, 0.012 * N * (width || 1));
  let peak = pxVol / (0.7 * Math.PI * R * R);
  const cap = 0.3;
  if (peak > cap) { R = Math.sqrt(pxVol / (0.7 * Math.PI * cap)); peak = cap; }
  return { x: x * sim.w, y: y * sim.h, r: R, peak, ...paintProps(e), bury: 0.35 };
}
// line thickness for even-line pouring (follows the Pour rate)
function lineH() { return 0.22 * Math.sqrt(P.pourRate / 0.04); }
// what a source carries for a palette colour
function paintProps(e) {
  return { rgb: hexToRgb(e.color), sil: +e.cells || 0, metal: +e.metal || 0, dens: e.dens ?? defaultDensity(e), irid: +e.irid || 0, glaze: +e.glaze || 0, bubbles: P.bubbles };
}
function cupStream(x, y, dt, opts = {}) {
  const rate = P.pourRate * (opts.rate || 1);
  let idx;
  if (opts.single) { if (opts._i == null) opts._i = pickWeighted(); idx = opts._i; }
  else idx = cup.take(rate * dt, P.dirt);
  if (idx < 0) return [];
  return [streamSource(x, y, rate, dt, idx, opts.width)];
}

// ─────────────── director (scripted pours) ───────────────
let pendingBase = false;
const ctx = {
  rng: Math.random,
  clear() { sim.clear(); },
  baseCoat() { if (P.techBase) pendingBase = true; },
  refill(mode, layersMul, volMul) { refill(mode, layersMul, volMul); },
  cupStream,
  cupSeconds(rate) { return cup.remaining() / (P.pourRate * (rate || 1)) + 0.02; },
  swipeAction(a, b, dur) {
    return {
      dur,
      tick(u, dt) {
        const x = a[0] + (b[0] - a[0]) * u, y = a[1] + (b[1] - a[1]) * u;
        const steps = dur / dt;
        const dx = (b[0] - a[0]) * sim.w / steps, dy = (b[1] - a[1]) * sim.h / steps;
        const half = 0.62 * sim.w;
        return { tool: { type: 3, x: x * sim.w, y: y * sim.h, r: half, strength: 0.25, dx, dy }, srcs: swipeCoat(x * sim.w, y * sim.h, dx, dy, half) };
      },
    };
  },
  // pour strokes (board units) at an even line thickness from the cup, pen up between strokes
  patternAction(strokes, width) {
    const segs = [];
    let L = 0;
    for (const st of strokes) for (let i = 1; i < st.length; i++) {
      const a = st[i - 1], b = st[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (l > 1e-6) { segs.push({ a, b, s0: L, l }); L += l; }
    }
    const dur = Math.min(18, Math.max(4, L / 0.4));
    let si = 0, last = 0, filled = false;
    return {
      dur,
      tick(u) {
        if (!filled) {          // fill the cup with just what the pattern needs, so all its layers come out along the way
          filled = true;
          const need = lineH() * 2 * Math.max(2, 0.012 * N * width) * L * N / (sim.w * sim.h);
          refill(null, 1, need * 1.02 / P.cupVolume);
        }
        const s = u * L, ds = s - last; last = s;
        while (si < segs.length - 1 && segs[si].s0 + segs[si].l < s) si++;
        const g = segs[si]; if (!g) return null;
        const f = Math.min(1, Math.max(0, (s - g.s0) / g.l));
        const x = g.a[0] + (g.b[0] - g.a[0]) * f, y = g.a[1] + (g.b[1] - g.a[1]) * f;
        const R = Math.max(2, 0.012 * N * width);
        const pxVol = lineH() * 2 * R * ds * N;
        let idx = cup.take(pxVol / (sim.w * sim.h), P.dirt * 0.25);   // little bleed: flecks show badly in thin lines
        if (idx < 0) { refill(); idx = cup.take(pxVol / (sim.w * sim.h), P.dirt * 0.25); }
        return idx < 0 ? null : { srcs: [volumeSource(x, y, pxVol, idx, width)] };
      },
    };
  },
  // the cup poured through a colander: many thin streams at once (4 holes per substep, round robin)
  colanderAction(cx, cy, radius, rate) {
    const holes = [];
    const ring = (r, n, ph) => { for (let i = 0; i < n; i++) holes.push([cx + r * Math.cos(ph + i / n * 6.2832), cy + r * Math.sin(ph + i / n * 6.2832)]); };
    holes.push([cx, cy]); ring(radius * 0.5, 6, 0.3); ring(radius, 12, 0.1);
    let k = 0;
    return {
      dur: cup.remaining() / (P.pourRate * rate) + 0.02,
      tick(u, dt) {
        const idx = cup.take(P.pourRate * rate * dt, P.dirt);
        if (idx < 0) return null;
        const out = [];
        for (let j = 0; j < 4; j++) { const h = holes[(k++) % holes.length]; out.push(streamSource(h[0], h[1], P.pourRate * rate / 4, dt, idx, 0.35)); }
        return { srcs: out };
      },
    };
  },
  // a balloon pressed into the paint and lifted: pushes the film out from under it
  balloonAction(x, y, dur) {
    return {
      dur,
      tick(u) {
        const env = Math.sin(Math.PI * Math.min(1, u * 1.4));
        return { tool: { type: 7, x: x * sim.w, y: y * sim.h, r: (0.07 + 0.08 * env) * N, strength: 1.4 * env } };
      },
    };
  },
  blowAction(a, b, dur) {
    return {
      dur,
      tick(u, dt) {
        const x = a[0] + (b[0] - a[0]) * u, y = a[1] + (b[1] - a[1]) * u;
        const steps = dur / dt;
        return { tool: { type: 1, x: x * sim.w, y: y * sim.h, r: 0.07 * N, strength: 0.3, dx: (b[0] - a[0]) * sim.w / steps, dy: (b[1] - a[1]) * sim.h / steps } };
      },
    };
  },
  // lay a string along pts (board units, tail first) and pull its head by pull (board units) over dur
  stringAction(pts, pull, dur) {
    let h0 = null;
    return {
      dur,
      tick(u) {
        if (!h0) { str.lay(pts.map(p => [p[0] * sim.w, p[1] * sim.h])); h0 = str.head(); }
        strTarget = [h0[0] + pull[0] * sim.w * u, h0[1] + pull[1] * sim.h * u];
        strPull = 1.4;
        return null;
      },
    };
  },
  liftString() { liftString(false); },
  stirAction(path, dur) {
    return {
      dur,
      tick(u, dt) {
        const [x, y] = path(u), du = dt / dur, [x2, y2] = path(Math.min(1, u + du));
        return { tool: { type: 2, x: x * sim.w, y: y * sim.h, r: 0.02 * N, strength: 1.4, dx: (x2 - x) * sim.w, dy: (y2 - y) * sim.h } };
      },
    };
  },
};
// thin coat laid by a swipe blade: 4 discs along the blade
function swipeCoat(x, y, dx, dy, half) {
  const len = Math.hypot(dx, dy);
  if (len < 1e-4) return [];
  const nx = -dy / len, ny = dx / len;
  const e = hexToRgb(P.swipeColor);
  const out = [];
  const r = half / 2.3;
  for (let k = 0; k < 4; k++) {
    const o = (k - 1.5) / 1.5 * half * 0.78;
    out.push({ x: x + nx * o, y: y + ny * o, r, peak: 0.00012 * (1 + 2 * Math.min(1, len)), rgb: e, sil: 1, metal: 0, dens: defaultDensity({ color: P.swipeColor }), bury: 0, opacity: 0.8 });
  }
  return out;
}

const director = {
  gen: null, act: null, t: 0, name: '',
  run(gen, name) { this.gen = gen; this.act = null; this.name = name || ''; },
  stop() { this.gen = null; this.act = null; this.name = ''; },
  get busy() { return !!(this.gen || this.act); },
  substep(dt) {
    let guard = 0;
    while (!this.act && this.gen && guard++ < 50) {
      const r = this.gen.next();
      if (r.done) { this.gen = null; this.name = ''; break; }
      this.act = r.value; this.t = 0;
    }
    if (!this.act) return null;
    this.t += dt;
    const u = Math.min(1, this.t / Math.max(1e-6, this.act.dur));
    const out = this.act.tick(u, dt) || null;
    if (this.t >= this.act.dur) this.act = null;
    return out;
  },
};
function runTechnique(name) {
  const fn = TECHNIQUES[name];
  if (!fn) return;
  poured(name);
  sim.snapshot(); updateUndo();
  paused = false; syncPause();
  liftString(false);
  director.run(fn(ctx), name);
  toast(name);
}
function runPattern(name) {
  const strokes = patternStrokes(name, P.patSize, P.patAngle * Math.PI / 180);
  if (!strokes.length) return;
  poured(name);
  sim.snapshot(); updateUndo();
  paused = false; syncPause();
  liftString(false);
  director.run((function* () {
    if (P.patFresh) { ctx.clear(); ctx.baseCoat(); }
    yield ctx.patternAction(strokes, P.patWidth);
    if (P.patRock) yield rock(ctx, 5, 0.6);
    yield wait(1);
  })(), name);
  toast('Pattern: ' + name);
}
// what is on the board: the last one-tap pour, until you work on it by hand (then a new palette only fills the cup)
let byHand = false;
function poured(name) { P.lastPour = name; byHand = false; persist(); }
function pourNow(name) {
  if (TECHNIQUES[name]) runTechnique(name);
  else if (PATTERNS[name]) { P.pattern = name; $('patSel').value = name; runPattern(name); }
}
function newColors(pal, name) {
  setPalette(pal, name);
  if (byHand) toast('The cup has your new colors'); else pourNow(P.lastPour);
}
function* flipAt(x, y) {
  if (cup.remaining() < P.cupVolume * 0.05) refill();
  const ph = Math.random() * 6.28;
  yield pourPath(ctx, (u) => [x + 0.012 * Math.cos(ph + u * 9), y + 0.012 * Math.sin(ph + u * 9)], { rate: 3.2, width: 2.4 });
}

// ─────────────── input ───────────────
const pointers = new Map();
let stroke = null;          // { tool, pos:[x,y] sim px, last:[x,y], start:[x,y], t }
let gesture = null;         // pinch / pan
let tiltPad = [0, 0], tiltDev = null, tiltDrag = null;
let spinOn = false;         // turntable switched on by the user
let paused = false;

// ─────────────── the string ───────────────
const str = new PourString();
let strField = null;        // half-res velocity field, rasterised on the CPU
let strTarget = null;       // where the string's head should be pulled to this frame (sim px)
let strPull = 1;            // drag strength of the pull now in progress
function strR() { return Math.max(2, P.toolSize * N * 0.4); }
function resetString() {
  str.clear(); strTarget = null;
  if (sim.Str) { strField = makeStringField(sim.Str.w, sim.Str.h); sim.uploadStringField(strField.data); }
}
function liftString(say) { if (!str.active) return; str.clear(); strTarget = null; if (say) toast('String lifted'); }

function startStroke(sp) {
  const tool = P.tool;
  if (tool !== 'tilt') byHand = true;
  if (tool === 'string') {
    const grabR = Math.max(0.04 * N, 16 * V.dpr * V.scale);
    if (str.active && str.grab(sp, grabR)) {
      sim.snapshot(); updateUndo();
      stroke = { tool, mode: 'pull', pos: sp.slice(), last: sp.slice(), start: sp.slice(), t: 0 };
    } else {
      str.clear();
      if (P.stringDip !== 'none') { sim.snapshot(); updateUndo(); }
      stroke = { tool, mode: 'lay', pts: [sp.slice()], pos: sp.slice(), last: sp.slice(), start: sp.slice(), t: 0 };
    }
    if (paused) { paused = false; syncPause(); }
    return;
  }
  if (tool === 'flip') {
    sim.snapshot(); updateUndo();
    director.run(flipAt(clamp(sp[0] / sim.w, 0, 1), clamp(sp[1] / sim.h, 0, 1)), 'Flip cup');
    paused = false; syncPause();
    return;
  }
  if (tool !== 'tilt') { sim.snapshot(); updateUndo(); }
  if (tool === 'pour' && P.pourFrom === 'cup' && cup.remaining() <= 0) {
    if (P.autoRefill) refill(); else toast('The cup is empty — refill it');
  }
  stroke = { tool, pos: sp.slice(), last: sp.slice(), start: sp.slice(), t: 0 };
  if (paused && tool !== 'tilt') { paused = false; syncPause(); }
}
canvas.addEventListener('pointerdown', (e) => {
  canvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (e.pointerType === 'mouse' && e.button !== 0) {
    V.autoFit = false;
    gesture = { mode: 'pan', id: e.pointerId, x: e.clientX, y: e.clientY, cx: V.cx, cy: V.cy };
    return;
  }
  if (pointers.size === 2) {
    V.autoFit = false;
    endStroke(); tiltDrag = null;
    const [a, b] = [...pointers.values()];
    gesture = { mode: 'pinch', d0: Math.hypot(a.x - b.x, a.y - b.y) || 1, s0: V.scale, m0: toSim((a.x + b.x) / 2, (a.y + b.y) / 2) };
    return;
  }
  if (pointers.size === 1 && !gesture) startStroke(toSim(e.clientX, e.clientY));
});
canvas.addEventListener('pointermove', (e) => {
  if (!pointers.has(e.pointerId)) return;
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (gesture && gesture.mode === 'pan') {
    V.cx = gesture.cx - (e.clientX - gesture.x) * V.dpr * V.scale;
    V.cy = gesture.cy + (e.clientY - gesture.y) * V.dpr * V.scale;
    return;
  }
  if (gesture && gesture.mode === 'pinch' && pointers.size >= 2) {
    const [a, b] = [...pointers.values()];
    const d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
    V.scale = clamp(gesture.s0 * gesture.d0 / d, 0.05, 20);
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    const r = canvas.getBoundingClientRect();
    const px = (mx - r.left) * V.dpr, py = (r.bottom - my) * V.dpr;
    V.cx = gesture.m0[0] - (px - V.cw / 2) * V.scale;
    V.cy = gesture.m0[1] - (py - V.ch / 2) * V.scale;
    return;
  }
  if (stroke) stroke.pos = toSim(e.clientX, e.clientY);
});
canvas.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') hover = toSim(e.clientX, e.clientY); });
canvas.addEventListener('pointerleave', () => { hover = null; });
function endStroke() {
  if (stroke && stroke.tool === 'string' && stroke.mode === 'lay') {
    stroke.pts.push(stroke.pos.slice());
    if (str.lay(stroke.pts)) toast(coarse ? 'String laid — drag either end to pull it' : 'String laid — drag either end (the orange dots) to pull it', 2600);
  }
  stroke = null;
}
function endPointer(e) {
  pointers.delete(e.pointerId);
  if (gesture) { if (pointers.size === 0) gesture = null; return; }
  if (pointers.size === 0) endStroke();
}
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  V.autoFit = false;
  const before = toSim(e.clientX, e.clientY);
  V.scale = clamp(V.scale * Math.exp(e.deltaY * 0.0015), 0.05, 20);
  const after = toSim(e.clientX, e.clientY);
  V.cx += before[0] - after[0]; V.cy += before[1] - after[1];
}, { passive: false });

// pattern offsets for the pour tool (board units)
function patternOffset(t) {
  switch (P.pourPattern) {
    case 'ring': return [0.025 * Math.sin(t * Math.PI * 2 * 2.0), 0];
    case 'spiral': { const r = Math.min(0.16, 0.008 + 0.012 * t), a = t * 4.5; return [r * Math.cos(a), r * Math.sin(a)]; }
    case 'zigzag': { const tri = 2 * Math.abs(((t * 0.8) % 1) - 0.5) * 2 - 1; return [0.07 * tri, 0.012 * Math.sin(t * 9)]; }
    default: return [0, 0];
  }
}

// ─────────────── frame loop ───────────────
let lastT = performance.now(), fps = 60, frames = 0, fpsT = lastT;
let rockOn = false;

// tool ring under the pointer (mouse: while hovering; touch: while pressed)
let hover = null;
function toolRadius(t) {
  const R = P.toolSize * N;
  switch (t) {
    case 'pour': return Math.max(2, 0.012 * N * (P.toolSize / 0.03));
    case 'flip': return 0.012 * N * 2.4;
    case 'swipe': return R * 2;
    case 'blow': return R * 2.2;
    case 'torch': return R * 1.6;
    case 'stir': return R;
    case 'knife': return R * 2.2;
    case 'silicone': return P.silMode === 'mist' ? R * 1.6 : R * 1.4;
    case 'string': return strR();
    default: return 0;
  }
}
function cursorRing() {
  const pos = stroke ? stroke.pos : hover;
  const r = toolRadius(P.tool);
  if (!pos || !r || gesture) return [0, 0, 0, 0];
  const hot = P.tool === 'torch' && stroke;
  return [pos[0], pos[1], r, hot ? 1 : 0.7];
}
function look() {
  return {
    cursor: cursorRing(),
    gloss: P.gloss, wet: 1 - 0.85 * P.dry, bump: P.bump * (1 - 0.3 * P.dry), light: P.light * Math.PI / 180,
    lace: P.lace, sparkle: P.sparkle, board: hexToRgb(P.boardColor), bg: hexToRgb(P.bgColor),
  };
}

function frame(now) {
  requestAnimationFrame(frame);
  if (glLost || (pic && pic.open())) { lastT = now; return; }   // nothing flows behind the pictures
  const dtReal = Math.min(0.1, (now - lastT) / 1000); lastT = now;
  frames++;
  if (now - fpsT > 500) { fps = frames * 1000 / (now - fpsT); frames = 0; fpsT = now; updateStat(); }

  if (!paused) {
    simulate(Math.max(1, Math.round(P.speed * rs)));
    if (director.busy || (stroke && stroke.tool === 'pour')) drawCupThrottled(now);
  }
  sim.render(null, V.cw, V.ch, V, look(), false);
  drawOverlay();
  if (rec.active) recordFrame();
  if (!director.busy && rockOn) { rockOn = false; $('bRock').classList.remove('on'); }
}

// the string, drawn over the view (and into recordings)
const ov = $('ov'), ovx = ov.getContext('2d');
let ovDirty = false;
function drawOverlay() {
  if (ov.width !== V.cw || ov.height !== V.ch) { ov.width = V.cw; ov.height = V.ch; ovDirty = true; }
  const laying = stroke && stroke.tool === 'string' && stroke.mode === 'lay';
  const pts = laying ? stroke.pts : (str.active ? str.polyline() : null);
  if (!ovDirty && !(pts && pts.length > 1)) return;
  ovx.clearRect(0, 0, ov.width, ov.height); ovDirty = false;
  if (!pts || pts.length < 2) return;
  ovDirty = true;
  const cx = (p) => (p[0] - V.cx) / V.scale + V.cw / 2, cy = (p) => V.ch - ((p[1] - V.cy) / V.scale + V.ch / 2);
  const w = Math.max(1.6 * V.dpr, 0.7 * strR() / V.scale);
  ovx.lineCap = 'round'; ovx.lineJoin = 'round';
  ovx.beginPath(); ovx.moveTo(cx(pts[0]), cy(pts[0]));
  for (let i = 1; i < pts.length; i++) ovx.lineTo(cx(pts[i]), cy(pts[i]));
  ovx.strokeStyle = 'rgba(0,0,0,0.45)'; ovx.lineWidth = w + 2 * V.dpr; ovx.stroke();
  const dip = P.stringDip !== 'none' && P.palette[+P.stringDip];
  ovx.strokeStyle = dip ? dip.color : '#f3ecdc'; ovx.lineWidth = w; ovx.stroke();
  if (!laying && !(stroke && stroke.mode === 'pull')) {      // grab handles at both ends
    for (const e of [pts[0], pts[pts.length - 1]]) {
      ovx.beginPath(); ovx.arc(cx(e), cy(e), 6 * V.dpr, 0, Math.PI * 2);
      ovx.fillStyle = '#e0783c'; ovx.fill(); ovx.lineWidth = 1.5 * V.dpr; ovx.strokeStyle = '#fff'; ovx.stroke();
    }
  }
}

// n substeps of the simulation (one frame's worth)
function simulate(n) {
  {
    applyPhysics();
    const dt = SIM_DT();
    const s0 = stroke ? stroke.last.slice() : null;
    // the string: move its head once per frame, then rasterise its velocity (px / substep) for the passes
    let strTool = null;
    if (stroke && stroke.tool === 'string' && stroke.mode === 'pull') { strTarget = stroke.pos.slice(); strPull = 0.6 + 1.2 * P.toolStrength; }
    if (str.active && strTarget) {
      const moved = str.pullTo(strTarget);
      if (rasterizeString(strField, moved > 0 ? str.polyline() : null, moved / n, strR())) sim.uploadStringField(strField.data);
      if (moved > 0) strTool = { type: 5, x: 0, y: 0, r: 1, strength: strPull };
    } else if (strField && strField.dirty) {
      rasterizeString(strField, null, 0, 0); sim.uploadStringField(strField.data);
    }
    strTarget = null;
    for (let k = 0; k < n; k++) {
      let tool = null, srcs = [], tilt = null, spinNow = spinOn ? 1 : 0;
      if (pendingBase) {
        srcs.push({ x: sim.w / 2, y: sim.h / 2, r: 2 * N, peak: P.baseH, rgb: hexToRgb(P.baseColor), sil: 0, metal: 0, dens: defaultDensity({ color: P.baseColor }), bubbles: 0.2 * P.bubbles, bury: 1 });
        pendingBase = false;
      }
      const d = director.substep(dt);
      if (d) {
        if (d.tool) tool = d.tool;
        if (d.srcs) srcs.push(...d.srcs);
        if (d.tilt) tilt = d.tilt;
        if (d.spin != null) spinNow = d.spin;
        if (!director.busy) { drawCup(); }
      }
      if (stroke && s0) {
        const f = (k + 1) / n;
        const x = s0[0] + (stroke.pos[0] - s0[0]) * f, y = s0[1] + (stroke.pos[1] - s0[1]) * f;
        const dx = (stroke.pos[0] - s0[0]) / n, dy = (stroke.pos[1] - s0[1]) / n;
        stroke.t += dt;
        const R = P.toolSize * N;
        switch (stroke.tool) {
          case 'pour': {
            const off = patternOffset(stroke.t);
            const bx = x / sim.w + off[0] * N / sim.w, by = y / sim.h + off[1] * N / sim.h;
            const width = P.toolSize / 0.03;
            if (P.pourEven) {             // like a squeeze bottle: paint comes out by distance moved, so lines stay even
              const step = Math.hypot(dx, dy);
              if (step < 1e-3) break;
              const pxVol = lineH() * 2 * Math.max(2, 0.012 * N * width) * step;
              let idx = P.pourFrom === 'color' ? clamp(+P.pourColor, 0, P.palette.length - 1) : cup.take(pxVol / (sim.w * sim.h), P.dirt * 0.25);
              if (idx < 0 && P.autoRefill) { refill(); idx = cup.take(pxVol / (sim.w * sim.h), P.dirt * 0.25); }
              if (idx >= 0) srcs.push(volumeSource(bx, by, pxVol, idx, width));
              break;
            }
            if (P.pourFrom === 'color') srcs.push(streamSource(bx, by, P.pourRate, dt, clamp(+P.pourColor, 0, P.palette.length - 1), width));
            else {
              let s = cupStream(bx, by, dt, { width });
              if (!s.length && P.autoRefill) { refill(); s = cupStream(bx, by, dt, { width }); }
              srcs.push(...s);
            }
            break;
          }
          case 'swipe': tool = { type: 3, x, y, r: R * 2, strength: 0.25, dx, dy }; srcs.push(...swipeCoat(x, y, dx, dy, R * 2)); break;
          case 'blow': tool = { type: 1, x, y, r: R * 2.2, strength: P.toolStrength * 0.6, dx, dy }; break;
          case 'torch': tool = { type: 4, x, y, r: R * 1.6, heat: P.heat * (0.4 + P.toolStrength) }; break; // ring radius: toolRadius('torch')
          case 'stir': tool = { type: 2, x, y, r: R, strength: 0.6 + P.toolStrength * 1.6, dx, dy }; break;
          case 'knife': tool = { type: 6, x, y, r: R * 2.2, strength: 0.6 + P.toolStrength * 0.8, dx, dy }; break;
          case 'silicone': {
            if (P.silMode === 'mist') {           // a fine spray: silicone builds up wherever you hold it
              tool = { type: 0, sil: [x, y, R * 1.6, 0.016 * (0.3 + P.toolStrength) * rs] };
            } else if (Math.random() < 0.06 * (0.3 + P.toolStrength) / rs) {   // drops shaken off a stick / pipette
              const a = Math.random() * 6.2832, rr = Math.sqrt(Math.random()) * R * 1.4;
              tool = { type: 0, sil: [x + Math.cos(a) * rr, y + Math.sin(a) * rr, R * (0.15 + 0.2 * Math.random()), 0.7] };
            }
            break;
          }
          case 'string': {
            if (stroke.mode !== 'lay') break;
            stroke.pts.push([x, y]);
            if (P.stringDip !== 'none') {           // a dipped string leaves a thin bead of paint where it lies
              const e = P.palette[clamp(+P.stringDip, 0, P.palette.length - 1)];
              const step = Math.hypot(dx, dy);
              if (e && step > 1e-3) srcs.push({ x, y, r: strR() * 1.3, peak: Math.min(0.03, 0.0125 * step / (0.5 * strR())), ...paintProps(e), bubbles: 0, bury: 0.35 });
            }
            break;
          }
          case 'tilt': {
            const tx = (stroke.pos[0] - stroke.start[0]) / (0.25 * N), ty = (stroke.pos[1] - stroke.start[1]) / (0.25 * N);
            const m = Math.hypot(tx, ty);
            tilt = m > 1 ? [tx / m, ty / m] : [tx, ty];
            break;
          }
        }
      }
      if (strTool && !tool) tool = strTool;
      if (!tilt) tilt = tiltDev || tiltPad;
      sim.p.tilt = [tilt[0] * P.tiltMax, tilt[1] * P.tiltMax];
      // turntable: outward force at the rim, plus a swirl (the board turns under the paint)
      const sp = spinNow * 0.06 * P.spinSpeed;
      sim.p.spin = [sp, sp * 0.35];
      sim.step(tool, srcs.slice(0, 4));
    }
    if (stroke) stroke.last = stroke.pos.slice();
  }
}

// ─────────────── UI wiring ───────────────
function toast(msg, ms = 1800) {
  const t = $('toast'); t.textContent = msg; t.classList.add('on');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), ms);
}
function updateStat() {
  const busy = director.name ? ' · ' + director.name : '';
  $('stat').textContent = `${sim.w}×${sim.h} · ${sim.fname} · ${Math.round(fps)} fps${busy}`;
  // Simple has no Detail setting: a device that can't keep up gets less of it by itself, between pours
  if (window.__kit && !window.__kit.itemShown('res')) {
    updateStat.slow = !paused && fps < 22 && performance.now() > 8000 && !document.hidden ? (updateStat.slow || 0) + 1 : 0;
    if (updateStat.slow > 8 && P.res > 384 && !director.busy && !stroke) { updateStat.slow = 0; P.res = P.res > 768 ? 768 : P.res > 512 ? 512 : 384; $('res').value = String(P.res); persist(); allocate(true); }
    return;
  }
  // one gentle nudge if this device can't keep up
  if (!paused && fps < 22 && performance.now() > 8000 && !updateStat.warned) {
    updateStat.warned = true;
    toast('Running slowly here — a lower Detail (Look tab) or Flow speed (Paint tab) will help', 5000);
  }
}
function updateUndo() { $('bUndo').disabled = !sim.canUndo(); if (window.__kit) window.__kit.syncHistory(); }
function syncPause() { $('bPause').textContent = paused ? '▶ Play' : '⏸ Pause'; $('bPause').classList.toggle('on', paused); }

const FMT = {
  baseH: v => v.toFixed(3), toolSize: v => (v * 100).toFixed(1) + '%', toolStrength: v => v.toFixed(2), pourRate: v => v.toFixed(3),
  heat: v => v.toFixed(2), cupLayers: v => String(v), cupVolume: v => v.toFixed(3), dirt: v => v.toFixed(2),
  K: v => String(v), G: v => v.toFixed(2), tau: v => (v * 1000).toFixed(1), cellRate: v => v.toFixed(2), cellR: v => v.toFixed(1),
  Mg: v => v.toFixed(2), qDiff: v => v.toFixed(3), speed: v => v + '×', tiltMax: v => v.toFixed(3), gloss: v => v.toFixed(2),
  bubbles: v => v.toFixed(2), sink: v => v.toFixed(2), spinSpeed: v => v.toFixed(2),
  patSize: v => v.toFixed(2), patWidth: v => v.toFixed(2) + '×', patAngle: v => v + '°',
  dry: v => v.toFixed(2), bump: v => v.toFixed(2), light: v => v + '°', lace: v => v.toFixed(2), sparkle: v => v.toFixed(2), mbps: v => String(v),
};
function bindSliders() {
  document.querySelectorAll('input[type=range][data-k]').forEach((inp) => {
    const k = inp.dataset.k, out = inp.parentElement.querySelector('output');
    const show = () => { if (out) out.textContent = (FMT[k] || String)(+inp.value); };
    inp.value = P[k];
    show();
    inp.addEventListener('input', () => { P[k] = +inp.value; show(); persist(); });
  });
}
function syncSliders() {
  document.querySelectorAll('input[type=range][data-k]').forEach((inp) => {
    const k = inp.dataset.k, out = inp.parentElement.querySelector('output');
    inp.value = P[k]; if (out) out.textContent = (FMT[k] || String)(+inp.value);
  });
}
function bindSelect(id, key, onChange, num) {
  const el = $(id);
  el.value = String(P[key]);
  el.addEventListener('change', () => { P[key] = num ? +el.value : el.value; persist(); if (onChange) onChange(); });
}
function bindColor(id, key) { const el = $(id); el.value = P[key]; el.addEventListener('input', () => { P[key] = el.value; persist(); }); }
function bindCheck(id, key) { const el = $(id); el.checked = !!P[key]; el.addEventListener('change', () => { P[key] = el.checked; persist(); }); }

const TOOL_NOTES = {
  pour: 'Drag to pour from the cup. The cup pours its layers in order — watch the gauge. Pattern adds a tree-ring wiggle, spiral or zigzag.',
  flip: 'Tap where the flipped cup should land: the whole cup is released at once, then tilt or Rock to spread it.',
  swipe: 'Drag across the paint to swipe a thin coat (swipe colour) over it. The coat carries lots of cell agent, so cells open through it.',
  blow: 'Drag to blow the paint outward like a hair dryer or straw (Dutch pour).',
  torch: 'Hold over the paint to heat it: cells rise and pop open under the flame (more in paint with cell agent), and the paint loosens. Heat sets how fierce it is.',
  stir: 'Drag to pull the paint along like a stick or string.',
  tilt: 'Drag to tilt the board while you hold; let go to level it. The Tilt tab has a pad that stays tilted.',
  silicone: 'Add silicone straight onto the wet paint. Drops: drips of silicone land around the pointer and pop cells right where they fall. Mist: a fine spray that builds up where you hold it, raising lots of small cells. Strength sets how much; it works best on layered paint (a different colour underneath).',
  knife: 'Drag a palette knife flat through the paint: it scrapes the paint along with the blade, thinning it behind and piling it ahead. Size sets the blade width.',
  string: 'Draw a string across the paint, then drag either end (orange dots) to pull it. The string slides along its own curves and drags the paint with it — loop it, zigzag it, then pull. Size sets its thickness, Strength how much paint it grips. Dip it to lay a bead of colour as you draw.',
};
const TOUCH_HINTS = { pour: 'drag to pour', flip: 'tap to flip the cup', swipe: 'drag to swipe', blow: 'drag to blow', torch: 'hold to heat', stir: 'drag to stir', tilt: 'drag to tilt', string: 'draw a string, then drag an end to pull', knife: 'drag the knife', silicone: 'hold to add silicone' };
function setTool(t) {
  P.tool = t; persist();
  document.querySelectorAll('#tools button').forEach(b => b.classList.toggle('on', b.dataset.tool === t));
  const tb = document.querySelector(`#tools button[data-tool="${t}"]`);
  if (tb && document.body.classList.contains('tabbed')) {   // keep the active tool visible in the scrolling strip
    const strip = $('tools'), l = tb.offsetLeft, r = l + tb.offsetWidth;
    if (l < strip.scrollLeft) strip.scrollLeft = l - 4; else if (r > strip.scrollLeft + strip.clientWidth) strip.scrollLeft = r - strip.clientWidth + 4;
  }
  $('toolNote').textContent = TOOL_NOTES[t] || '';
  document.querySelectorAll('[class*="tool-"]').forEach((el) => {
    const show = [...el.classList].some(c => c === 'tool-' + t);
    el.style.display = show ? '' : 'none';
  });
  $('hint').textContent = coarse
    ? `${TOUCH_HINTS[t]} · pinch to zoom · two fingers to pan`
    : `${TOUCH_HINTS[t]} · wheel to zoom · right-drag to pan · keys 1–9, 0 tools, Space pause`;
}

// palette editor
function fillPourColor() {
  const sel = $('pourColor');
  sel.innerHTML = P.palette.map((e, i) => `<option value="${i}">${i + 1}. ${e.color}</option>`).join('');
  P.pourColor = clamp(+P.pourColor || 0, 0, P.palette.length - 1);
  sel.value = String(P.pourColor);
  sel.style.display = P.pourFrom === 'color' ? '' : 'none';
  const dip = $('stringDip');
  if (P.stringDip !== 'none' && +P.stringDip >= P.palette.length) P.stringDip = 'none';
  dip.innerHTML = '<option value="none">Not dipped</option>' + P.palette.map((e, i) => `<option value="${i}">Dipped in ${i + 1}. ${e.color}</option>`).join('');
  dip.value = String(P.stringDip);
}
function renderPalette() {
  const list = $('palList');
  list.innerHTML = '';
  P.palette.forEach((e, i) => {
    const row = document.createElement('div');
    row.className = 'pal';
    row.innerHTML = `<input type="color" value="${e.color}" title="Colour">
      <label title="How much of this colour goes in the cup">parts <input type="range" min="0.25" max="6" step="0.25" value="${e.parts}"></label>
      <label title="Silicone / cell agent">cells <input type="range" min="0" max="1" step="0.01" value="${e.cells}"></label>
      <label title="Density: heavy paint sinks through lighter paint, and the lighter paint rises through it as cells">heavy <input type="range" min="0" max="1" step="0.01" value="${e.dens}"></label>
      <button title="Remove this colour">✕</button>
      <span></span>
      <label title="Metallic flakes (they line up with the flow)">metal <input type="range" min="0" max="1" step="0.01" value="${e.metal}"></label>
      <label title="Iridescent / interference: the colour shifts with the light">irid. <input type="range" min="0" max="1" step="0.01" value="${e.irid}"></label>
      <label title="Glaze: transparent paint that tints what is beneath it">glaze <input type="range" min="0" max="1" step="0.01" value="${e.glaze}"></label>`;
    const [c, parts, cells, dens, metal, irid, glaze] = row.querySelectorAll('input');
    c.addEventListener('input', () => { e.color = c.value; persist(); fillPourColor(); drawCup(); });
    parts.addEventListener('input', () => { e.parts = +parts.value; persist(); });
    cells.addEventListener('input', () => { e.cells = +cells.value; persist(); });
    dens.addEventListener('input', () => { e.dens = +dens.value; persist(); });
    metal.addEventListener('input', () => { e.metal = +metal.value; persist(); });
    irid.addEventListener('input', () => { e.irid = +irid.value; persist(); });
    glaze.addEventListener('input', () => { e.glaze = +glaze.value; persist(); });
    row.querySelector('button').addEventListener('click', () => {
      if (P.palette.length <= 1) return;
      P.palette.splice(i, 1); persist(); renderPalette(); refill();
    });
    list.append(row);
  });
  fillPourColor();
}
function setPalette(pal, name) {
  P.palette = pal.map(normalizeEntry);
  P.palName = name || 'Custom';
  const sel = $('palSel');
  if (![...sel.options].some(o => o.value === P.palName)) P.palName = 'Custom';
  sel.value = P.palName;
  persist(); renderPalette(); refill();
}

// cup gauge
const cupc = $('cupc'), cupx = cupc.getContext('2d');
let cupDrawT = 0;
function drawCupThrottled(now) { if (now - cupDrawT > 120) { cupDrawT = now; drawCup(); } }
function drawCup() {
  const w = cupc.width, h = cupc.height;
  cupx.clearRect(0, 0, w, h);
  cupx.fillStyle = '#0c0d10'; cupx.fillRect(2, 2, w - 4, h - 4);
  if (cup.total > 0) {
    let acc = 0, y = h - 2;
    const scale = (h - 4) / cup.total;
    for (const s of cup.segs) {
      const a = Math.max(acc, cup.pos), b = acc + s.v;
      acc = b;
      if (b <= a) continue;
      const hh = (b - a) * scale;
      const e = P.palette[s.i]; cupx.fillStyle = e ? e.color : '#888';
      cupx.fillRect(2, y - hh, w - 4, hh + 0.5);
      y -= hh;
    }
  }
  cupx.strokeStyle = '#6b6f7a'; cupx.lineWidth = 1.5; cupx.strokeRect(1.5, 1.5, w - 3, h - 3);
}

// tilt pad + device tilt
function bindTiltPad() {
  const pad = $('tiltPad'), dot = pad.querySelector('.dot');
  const show = () => { dot.style.left = (50 + tiltPad[0] * 42) + '%'; dot.style.top = (50 - tiltPad[1] * 42) + '%'; };
  const set = (e) => {
    const r = pad.getBoundingClientRect();
    let x = ((e.clientX - r.left) / r.width - 0.5) / 0.42, y = -((e.clientY - r.top) / r.height - 0.5) / 0.42;
    const m = Math.hypot(x, y); if (m > 1) { x /= m; y /= m; }
    tiltPad = [x, y]; show();
  };
  let on = false;
  pad.addEventListener('pointerdown', (e) => { on = true; pad.setPointerCapture(e.pointerId); set(e); if (paused) { paused = false; syncPause(); } });
  pad.addEventListener('pointermove', (e) => { if (on) set(e); });
  pad.addEventListener('pointerup', () => { on = false; });
  pad.addEventListener('pointercancel', () => { on = false; });
  $('bLevel').addEventListener('click', () => { tiltPad = [0, 0]; show(); });
  show();
  bindTiltPad.show = show;
}
function onOrient(e) {
  if (e.beta == null || e.gamma == null) return;
  let x = clamp(e.gamma / 40, -1, 1), y = clamp(-e.beta / 40, -1, 1);
  const ang = ((screen.orientation && screen.orientation.angle) || window.orientation || 0) * Math.PI / 180;
  const c = Math.cos(ang), s = Math.sin(ang);
  const rx = x * c + y * s, ry = -x * s + y * c;
  const dead = (v) => (Math.abs(v) < 0.06 ? 0 : v);
  tiltDev = [dead(rx), dead(ry)];
}
async function setDeviceTilt(on) {
  if (on) {
    try {
      if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
        const r = await DeviceOrientationEvent.requestPermission();
        if (r !== 'granted') throw new Error('permission denied');
      }
      window.addEventListener('deviceorientation', onOrient);
      toast('Tilt the device to tilt the board');
    } catch (err) { $('devTilt').checked = false; toast('Device tilt unavailable: ' + err.message); }
  } else { window.removeEventListener('deviceorientation', onOrient); tiltDev = null; }
}

// ─────────────── export ───────────────
function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
function boardBlob(scale) {
  const img = sim.exportPixels(scale, { ...look(), cursor: [0, 0, 0, 0] });
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
  c.getContext('2d').putImageData(new ImageData(img.data, img.width, img.height), 0, 0);
  return new Promise((res, rej) => c.toBlob(b => (b ? res(b) : rej(new Error('PNG encode failed'))), 'image/png'));
}
async function savePng() {
  try { const b = await boardBlob(+P.pngScale); download(b, 'chysis.png'); toast('PNG saved'); }
  catch (e) { toast('PNG failed: ' + e.message); }
}

// video: the board region of the view, cropped into its own canvas
const rec = new Recorder(document.createElement('canvas'));
const recCanvas = rec.canvas, recCtx = recCanvas.getContext('2d');
let recRect = null, recTimer = 0;
function boardRectOnCanvas() {
  const x0 = (0 - V.cx) / V.scale + V.cw / 2, x1 = (sim.w - V.cx) / V.scale + V.cw / 2;
  const yb = (0 - V.cy) / V.scale + V.ch / 2, yt = (sim.h - V.cy) / V.scale + V.ch / 2;
  return { sx: x0, sy: V.ch - yt, sw: x1 - x0, sh: yt - yb };
}
function recordFrame() {
  const r = boardRectOnCanvas();
  recCtx.fillStyle = P.bgColor; recCtx.fillRect(0, 0, recCanvas.width, recCanvas.height);
  recCtx.drawImage(canvas, r.sx, r.sy, r.sw, r.sh, 0, 0, recCanvas.width, recCanvas.height);
  if (str.active) recCtx.drawImage(ov, r.sx, r.sy, r.sw, r.sh, 0, 0, recCanvas.width, recCanvas.height);
  rec.onFrame();
}
async function toggleRec() {
  if (rec.active) {
    clearInterval(recTimer); $('recbadge').hidden = true;
    ['bRec', 'bRec2'].forEach(id => $(id).classList.remove('recording'));
    $('bRec').textContent = '● Rec'; $('bRec2').textContent = '● Record';
    try {
      const blob = await rec.stop();
      download(blob, 'chysis.' + (rec.format === 'mp4' ? 'mp4' : 'webm'));
      toast('Video saved');
    } catch (e) { toast('Recording failed: ' + e.message, 4000); }
    return;
  }
  const r = boardRectOnCanvas();
  const k = Math.min(1, 1920 / Math.max(r.sw, r.sh));
  recCanvas.width = Math.max(2, Math.floor(r.sw * k / 2) * 2);
  recCanvas.height = Math.max(2, Math.floor(r.sh * k / 2) * 2);
  recRect = r;
  recordFrame();
  try { await rec.start(P.recFmt, +P.recFps, +P.mbps); }
  catch (e) { toast(e.message, 4000); return; }
  ['bRec', 'bRec2'].forEach(id => $(id).classList.add('recording'));
  $('bRec').textContent = '■ Stop'; $('bRec2').textContent = '■ Stop recording';
  $('recbadge').hidden = false;
  recTimer = setInterval(() => { const s = Math.floor(rec.elapsed()); $('rectime').textContent = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }, 250);
}
function recNote() {
  const sup = recordingSupport();
  const how = P.recFmt === 'mp4' ? (sup.mp4 === 'mediarecorder' ? 'native MP4 recorder' : sup.mp4 === 'webcodecs' ? 'H.264 via WebCodecs' : 'not supported in this browser') : (sup.webm ? 'MediaRecorder' : 'not supported in this browser');
  $('recNote').textContent = `${P.recFmt.toUpperCase()}: ${how}. Records the board as you see it.`;
}

// palette from an image (k-means in RGB on a small copy)
async function paletteFromImage(file) {
  const bmp = await createImageBitmap(file);
  const c = document.createElement('canvas'); c.width = 64; c.height = 64;
  const x = c.getContext('2d'); x.drawImage(bmp, 0, 0, 64, 64);
  const d = x.getImageData(0, 0, 64, 64).data;
  const px = [];
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 128) px.push([d[i], d[i + 1], d[i + 2]]);
  if (!px.length) throw new Error('no opaque pixels');
  const k = 5;
  let cs = Array.from({ length: k }, (_, i) => px[Math.floor((i + 0.5) / k * px.length)].slice());
  let counts = new Array(k).fill(0);
  for (let it = 0; it < 10; it++) {
    const sum = cs.map(() => [0, 0, 0]); counts = new Array(k).fill(0);
    for (const p of px) {
      let best = 0, bd = 1e9;
      for (let j = 0; j < k; j++) { const dd = (p[0] - cs[j][0]) ** 2 + (p[1] - cs[j][1]) ** 2 + (p[2] - cs[j][2]) ** 2; if (dd < bd) { bd = dd; best = j; } }
      counts[best]++; sum[best][0] += p[0]; sum[best][1] += p[1]; sum[best][2] += p[2];
    }
    cs = cs.map((c0, j) => (counts[j] ? sum[j].map(v => v / counts[j]) : c0));
  }
  const tot = px.length;
  const pal = cs.map((c0, j) => ({ c0, n: counts[j] })).filter(o => o.n > 0)
    .sort((a, b) => (a.c0[0] * 0.3 + a.c0[1] * 0.59 + a.c0[2] * 0.11) - (b.c0[0] * 0.3 + b.c0[1] * 0.59 + b.c0[2] * 0.11))
    .map((o, i) => ({ color: rgbToHex(o.c0[0] / 255, o.c0[1] / 255, o.c0[2] / 255), parts: clamp(Math.round(o.n / tot * 10 * 4) / 4, 0.5, 5), cells: i === 0 ? 0.3 : 0.65, metal: 0 }));
  setPalette(pal, 'Custom');
  toast('Palette pulled from the image');
}

// ─────────────── buttons ───────────────
function init() {
  bindSliders();
  bindSelect('pourFrom', 'pourFrom', fillPourColor);
  $('pourColor').addEventListener('change', () => { P.pourColor = +$('pourColor').value; persist(); });
  bindSelect('pourPattern', 'pourPattern');
  bindSelect('cupMode', 'cupMode', () => refill());
  bindSelect('shape', 'shape');
  bindSelect('res', 'res', null, true);
  bindSelect('pngScale', 'pngScale', null, true);
  bindSelect('recFmt', 'recFmt', recNote);
  bindSelect('recFps', 'recFps', null, true);
  bindColor('baseColor', 'baseColor'); bindColor('swipeColor', 'swipeColor');
  bindColor('boardColor', 'boardColor'); bindColor('bgColor', 'bgColor');
  bindCheck('techBase', 'techBase'); bindCheck('autoRefill', 'autoRefill');
  document.querySelectorAll('[data-k="cupLayers"],[data-k="cupVolume"]').forEach(el => el.addEventListener('change', () => refill()));

  const palSel = $('palSel');
  palSel.innerHTML = Object.keys(PALETTES).map(n => `<option>${n}</option>`).join('') + '<option>Custom</option>';
  palSel.value = PALETTES[P.palName] ? P.palName : 'Custom';
  palSel.addEventListener('change', () => { if (PALETTES[palSel.value]) setPalette(PALETTES[palSel.value], palSel.value); });
  $('bPalRand').addEventListener('click', () => setPalette(randomPalette(), 'Custom'));
  $('bAddColor').addEventListener('click', () => {
    if (P.palette.length >= 10) { toast('Ten colours is the limit'); return; }
    P.palette.push(normalizeEntry({ color: rgbToHex(Math.random(), Math.random(), Math.random()), parts: 1, cells: 0.6, metal: 0 }));
    P.palName = 'Custom'; palSel.value = 'Custom'; persist(); renderPalette(); refill();
  });
  $('bPalImg').addEventListener('click', () => $('palFile').click());
  $('palFile').addEventListener('change', async () => {
    const f = $('palFile').files[0]; $('palFile').value = '';
    if (f) { try { await paletteFromImage(f); } catch (e) { toast('Could not read that image: ' + e.message); } }
  });
  if (window.SnickerGradients) {
    const [pick, rnd] = window.SnickerGradients.buttons({
      title: 'Palette from a gradient',
      onPick: (rec0) => {
        const n = Math.max(3, P.palette.length);
        const pal = [];
        for (let i = 0; i < n; i++) {
          const c = window.SnickerGradients.sample(rec0, n === 1 ? 0.5 : i / (n - 1));
          const old = P.palette[i] || { parts: 1, cells: 0.6, metal: 0 };
          pal.push({ color: rgbToHex(c[0], c[1], c[2]), parts: old.parts, cells: old.cells, metal: old.metal, irid: old.irid || 0, glaze: old.glaze || 0 });
        }
        setPalette(pal, 'Custom');
        toast('Palette from “' + (rec0.name || 'gradient') + '”');
      },
    });
    const lab = document.createElement('label'); lab.textContent = 'Gradient';
    $('irisRow').append(lab, pick, rnd);
  } else $('irisRow').remove();

  // techniques
  const techs = $('techs');
  for (const name of Object.keys(TECHNIQUES)) {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = name;
    b.addEventListener('click', () => runTechnique(name));
    techs.append(b);
  }
  // patterns
  const patSel = $('patSel');
  patSel.innerHTML = Object.keys(PATTERNS).map(n => `<option>${n}</option>`).join('');
  patSel.value = PATTERNS[P.pattern] ? P.pattern : 'Waves';
  patSel.addEventListener('change', () => { P.pattern = patSel.value; persist(); });
  bindCheck('patFresh', 'patFresh'); bindCheck('patRock', 'patRock');
  $('bPattern').addEventListener('click', () => runPattern(P.pattern));
  const surprise = () => {
    setPalette(randomPalette(), 'Custom');
    const names = Object.keys(TECHNIQUES);
    P.light = Math.floor(Math.random() * 360); syncSliders(); persist();
    runTechnique(names[Math.floor(Math.random() * names.length)]);
  };
  $('bSurprise').addEventListener('click', surprise);
  $('bSurprise2').addEventListener('click', surprise);

  document.querySelectorAll('#tools button').forEach(b => b.addEventListener('click', () => setTool(b.dataset.tool)));
  $('bPause').addEventListener('click', () => { paused = !paused; syncPause(); });
  $('bUndo').addEventListener('click', doUndo);
  const clearAll = () => { sim.snapshot(); updateUndo(); director.stop(); liftString(false); sim.clear(); refill(); byHand = true; };
  $('bClear').addEventListener('click', clearAll);
  $('stringDip').addEventListener('change', () => { P.stringDip = $('stringDip').value; persist(); });
  bindSelect('silMode', 'silMode', () => setTool(P.tool));
  bindCheck('pourEven', 'pourEven');
  $('bLift').addEventListener('click', () => { if (str.active) liftString(true); else toast('No string on the board'); });
  const resetAll = async () => {
    director.stop(); stroke = null; gesture = null; pointers.clear(); rockOn = false; $('bRock').classList.remove('on');
    if (rec.active) await toggleRec();
    P = { ...DEFAULTS, palette: DEFAULTS.palette.map(e => ({ ...e })) };
    window.chysis.P = P;
    try { localStorage.removeItem(STORE); } catch (e) { /* ignore */ }
    tiltPad = [0, 0]; if (bindTiltPad.show) bindTiltPad.show();
    if ($('devTilt').checked) { $('devTilt').checked = false; setDeviceTilt(false); }
    pendingBase = false; paused = false; syncPause();
    if (spinOn) $('bSpin').click();
    applyAllUI();
    sim.setup(0, 0, false, false);      // drop the old fields (and undo) before re-allocating
    allocate(false);
    refill();
    persist();
    toast('Everything reset to defaults');
  };
  $('bReset').addEventListener('click', resetAll);
  $('bReset2').addEventListener('click', resetAll);
  $('bBase').addEventListener('click', () => { sim.snapshot(); updateUndo(); pendingBase = true; paused = false; syncPause(); });
  $('bBase2').addEventListener('click', () => $('bBase').click());
  $('bRefill').addEventListener('click', () => { refill(); toast('Cup refilled'); });
  $('bRefill2').addEventListener('click', () => { refill(); toast('Cup refilled'); });
  $('bFit').addEventListener('click', fitView);
  $('bPng').addEventListener('click', savePng); $('bPng2').addEventListener('click', savePng);
  $('bRec').addEventListener('click', toggleRec); $('bRec2').addEventListener('click', toggleRec);
  $('bRock').addEventListener('click', () => {
    if (director.busy) { director.stop(); rockOn = false; $('bRock').classList.remove('on'); return; }
    director.run((function* () { yield rock(ctx, 7, 1); yield wait(0.1); })(), 'Rock');
    rockOn = true; $('bRock').classList.add('on'); paused = false; syncPause();
  });
  $('devTilt').addEventListener('change', () => setDeviceTilt($('devTilt').checked));
  $('bSpin').addEventListener('click', () => {
    spinOn = !spinOn; $('bSpin').classList.toggle('on', spinOn); $('bSpin').textContent = spinOn ? '■ Stop turntable' : '⟳ Spin the turntable';
    if (spinOn && paused) { paused = false; syncPause(); }
  });
  $('bApplyRes').addEventListener('click', () => { allocate(true); toast(`Board ${sim.w}×${sim.h}`); });

  $('bSaveSet').addEventListener('click', () => download(new Blob([JSON.stringify({ app: 'Chysis', version: VERSION, settings: P }, null, 2)], { type: 'application/json' }), 'chysis-settings.json'));
  $('bLoadSet').addEventListener('click', () => $('setFile').click());
  $('setFile').addEventListener('change', async () => {
    const f = $('setFile').files[0]; $('setFile').value = '';
    if (!f) return;
    try {
      const j = JSON.parse(await f.text());
      const s = j.settings || j;
      for (const k of Object.keys(DEFAULTS)) if (k in s) P[k] = s[k];
      persist(); applyAllUI(); allocate(true); refill();
      toast('Settings loaded');
    } catch (e) { toast('Not a Chysis settings file'); }
  });

  // shelf
  if (window.SnickerShelf) {
    const shelf = window.SnickerShelf.mount({
      app: 'Chysis', button: $('bShelf'),
      getImage: () => boardBlob(1),
      getMeta: () => ({ name: 'chysis.png' }),
      onImage: (file) => paletteFromImage(file),
    });
    $('bShelf2').addEventListener('click', () => shelf.open());
  } else {
    $('bShelf').addEventListener('click', () => toast('The shared shelf loads from snicker02.github.io — not reachable right now'));
    $('bShelf2').addEventListener('click', () => $('bShelf').click());
  }

  // keyboard
  window.addEventListener('keydown', (e) => {
    const tg = e.target;
    if (tg && (tg.tagName === 'INPUT' || tg.tagName === 'SELECT' || tg.tagName === 'TEXTAREA' || tg.isContentEditable)) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); doUndo(); return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const tools = ['pour', 'flip', 'swipe', 'blow', 'torch', 'stir', 'string', 'tilt', 'knife', 'silicone'];
    if (e.key >= '0' && e.key <= '9') { setTool(tools[e.key === '0' ? 9 : +e.key - 1]); return; }
    if (e.key === 'Escape' && str.active) { liftString(true); return; }
    switch (e.key.toLowerCase()) {
      case ' ': e.preventDefault(); paused = !paused; syncPause(); break;
      case 'c': $('bClear').click(); break;
      case 'b': $('bBase').click(); break;
      case 's': $('bSurprise').click(); break;
      case 'p': savePng(); break;
      case 'r': $('bRefill').click(); break;
      case 'f': fitView(); break;
    }
  });
}
// ─────────────── the controls on the picture (Simple and My setup; ui/kit-glue.js decides which show) ───────────────
const fileOf = (n) => n.toLowerCase().replace(/[^a-z0-9]+/g, '-');
let pic = null;
if (window.SnickerKit) {
  const bar = buildBar(view, [
    ['pours', 'pictures', 'Pours', 'Pick a pour by its picture', () => pic.pours.open()],
    ['colors', 'colors', 'Colors', 'Pick the colors in the cup', () => pic.colors.open()],
    ['again', 'again', 'Pour again', 'The same pour, but it never comes out the same', () => pourNow(P.lastPour)],
    ['surprise', 'surprise', 'Surprise me', 'New colors and a new pour', () => $('bSurprise').click()],
    ['play', 'pause', 'Pause', 'Stop or start the paint', () => { $('bPause').click(); syncPic(); }],
    ['view', 'view', 'Reset view', 'Fit the board again', () => { fitView(); syncPic(); }],
  ]);
  const one = (names, pre = '') => names.map((n) => ({ key: n, name: n, file: pre + fileOf(n) }));
  pic = {
    btn: bar.btn, open: () => pic.pours.isOpen || pic.colors.isOpen,
    pours: new Gallery({ host: view, title: 'Pours', version: VERSION, current: () => P.lastPour,
      groups: () => [['Techniques', one(Object.keys(TECHNIQUES))], ['Lines and shapes', one(Object.keys(PATTERNS))], ['Pour it yourself', [{ key: '', name: 'A clean board' }]]],
      onPick: (k) => { if (k) pourNow(k); else { $('bClear').click(); toast('Pick a tool and drag on the board'); } } }),
    colors: new Gallery({ host: view, title: 'Colors', version: VERSION, current: () => P.palName,
      groups: () => [['', one(Object.keys(PALETTES), 'colors-')], ['', [{ key: '', name: '🎲 Random colors' }]]],
      onPick: (k) => (k ? newColors(PALETTES[k], k) : newColors(randomPalette(), 'Custom')) }),
  };
  let on = null;
  const syncPic = () => {
    const m = !viewMoved(); if (bar.btn.view.hidden !== m) bar.btn.view.hidden = m;
    if (on !== !paused) { on = !paused; setBtn(bar.btn.play, on ? 'pause' : 'play', on ? 'Pause' : 'Play'); }
  };
  setInterval(syncPic, 300);
}
function doUndo() { director.stop(); if (sim.undo()) toast('Undone'); updateUndo(); }
// for the snicker-kit glue (ui/kit-glue.js): board size, a render at a whole-number scale, undo
window.chysisKit = {
  size: () => [sim.w, sim.h],
  render(scale) {
    const img = sim.exportPixels(scale, { ...look(), cursor: [0, 0, 0, 0] });
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    c.getContext('2d').putImageData(new ImageData(img.data, img.width, img.height), 0, 0);
    return c;
  },
  undo: doUndo, canUndo: () => sim.canUndo(), fit: () => fitView(), pic,
  // the setup changed: use a tool that shows, fit the board to the new layout, and never start Simple on an empty board
  shown() {
    const kit = window.__kit, ok = (t) => kit.itemShown('tool.' + t);
    if (!ok(P.tool)) { const t = [...document.querySelectorAll('#tools button')].map((b) => b.dataset.tool).find(ok); if (t) setTool(t); }
    if (V.autoFit !== false) requestAnimationFrame(fitView);
    if (kit.level === 'simple' && !started && !director.busy) pourNow(P.lastPour);
    started = true;
  },
  // tools/thumbs.py: the pictures of the pours and the palettes
  pictures: () => [...Object.keys(TECHNIQUES), ...Object.keys(PATTERNS)].map((n) => [n, 'Ocean', fileOf(n)]).concat(Object.keys(PALETTES).map((n) => ['Swirl', n, 'colors-' + fileOf(n)])),
  async picture(name, pal, side) {
    paused = true; P.shape = '8:5'; P.res = side; P.pattern = name; allocate(false); setPalette(PALETTES[pal], pal); pourNow(name); paused = true;
    let k = 0; while (director.busy && k++ < 4000) { simulate(16); if (k % 8 === 0) await new Promise((r) => setTimeout(r)); }
    return this.render(480 / sim.w);
  }
};
function applyAllUI() {
  syncSliders();
  for (const [id, k] of [['pourFrom', 'pourFrom'], ['pourPattern', 'pourPattern'], ['cupMode', 'cupMode'], ['shape', 'shape'], ['res', 'res'], ['pngScale', 'pngScale'], ['recFmt', 'recFmt'], ['recFps', 'recFps']]) $(id).value = String(P[k]);
  for (const [id, k] of [['baseColor', 'baseColor'], ['swipeColor', 'swipeColor'], ['boardColor', 'boardColor'], ['bgColor', 'bgColor']]) $(id).value = P[k];
  $('techBase').checked = !!P.techBase; $('autoRefill').checked = !!P.autoRefill;
  $('pourEven').checked = !!P.pourEven; $('silMode').value = P.silMode;
  $('patFresh').checked = !!P.patFresh; $('patRock').checked = !!P.patRock; $('patSel').value = PATTERNS[P.pattern] ? P.pattern : 'Waves';
  $('palSel').value = PALETTES[P.palName] ? P.palName : 'Custom';
  renderPalette(); setTool(P.tool); recNote();
}

// ─────────────── start ───────────────
init();
bindTiltPad();
resizeCanvas();
allocate(false);
applyAllUI();
refill();
syncPause();
requestAnimationFrame(frame);

// first visit: pour something so the board isn't blank
if (!localStorage.getItem('chysis.seen')) {
  try { localStorage.setItem('chysis.seen', '1'); } catch (e) { /* ignore */ }
  setTimeout(() => runTechnique('Flip cup'), 300);
}

// hooks for tests / the console
window.chysis = { sim, P, simulate, simSeconds: (t) => { let k = Math.round(t / SIM_DT()); while (k > 0) { const m = Math.min(k, 64); simulate(m); k -= m; } }, render: () => sim.render(null, V.cw, V.ch, V, look(), false), look, director, cup, view: V, str, runTechnique, runPattern, setTool, refill, savePng, fitView, VERSION, get paused() { return paused; }, set paused(v) { paused = v; syncPause(); } };
