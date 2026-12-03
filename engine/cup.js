// Chysis — palettes, the pour cup, and scripted pour techniques.
//
// A palette colour: { color, parts, cells, metal, dens, irid, glaze }
//   parts  how much of it goes in the cup          cells  silicone (cell agent), 0..1
//   metal  metallic flakes, 0..1                    dens   density, 0..1 (heavy paint sinks through lighter)
//   irid   iridescent / interference, 0..1          glaze  transparency, 0..1 (tints what is beneath)
// dens may be left out: defaultDensity() estimates it the way real pigments behave (whites heavy, darks light).

export const PALETTES = {
  'Ocean': [
    { color: '#0b2a4a', parts: 3, cells: 0.2, metal: 0 },
    { color: '#1f6f8b', parts: 3, cells: 0.6, metal: 0 },
    { color: '#46c2cb', parts: 2, cells: 0.8, metal: 0 },
    { color: '#f4f1de', parts: 2, cells: 0.3, metal: 0 },
    { color: '#c9a227', parts: 1, cells: 0.4, metal: 1 },
  ],
  'Galaxy': [
    { color: '#0a0a1a', parts: 4, cells: 0.3, metal: 0 },
    { color: '#3d1a78', parts: 2, cells: 0.7, metal: 0 },
    { color: '#c2185b', parts: 2, cells: 0.7, metal: 0 },
    { color: '#29b6f6', parts: 1, cells: 0.8, metal: 0 },
    { color: '#e8e8f0', parts: 1, cells: 0.5, metal: 0, irid: 0.8 },
  ],
  'Sunset': [
    { color: '#2b0f3a', parts: 2, cells: 0.3, metal: 0 },
    { color: '#c0392b', parts: 2, cells: 0.6, metal: 0 },
    { color: '#f39c12', parts: 2, cells: 0.7, metal: 0 },
    { color: '#f7dc6f', parts: 1, cells: 0.8, metal: 0 },
    { color: '#fdfefe', parts: 2, cells: 0.4, metal: 0 },
  ],
  'Coral reef': [
    { color: '#ff6f61', parts: 2, cells: 0.7, metal: 0 },
    { color: '#ffd6a5', parts: 2, cells: 0.5, metal: 0 },
    { color: '#00a6a6', parts: 2, cells: 0.7, metal: 0 },
    { color: '#ffffff', parts: 2, cells: 0.3, metal: 0 },
    { color: '#08415c', parts: 1, cells: 0.4, metal: 0 },
  ],
  'Gold & ink': [
    { color: '#0d0d0d', parts: 3, cells: 0.4, metal: 0 },
    { color: '#ffffff', parts: 2, cells: 0.6, metal: 0 },
    { color: '#d4af37', parts: 2, cells: 0.6, metal: 1 },
    { color: '#5a5a5a', parts: 1, cells: 0.5, metal: 0.4 },
  ],
  'Opal': [
    { color: '#10131c', parts: 3, cells: 0.4, metal: 0 },
    { color: '#e9f1f7', parts: 2, cells: 0.6, metal: 0, irid: 1 },
    { color: '#7fd1c7', parts: 1, cells: 0.7, metal: 0, irid: 0.6 },
    { color: '#c9b6ff', parts: 1, cells: 0.7, metal: 0, irid: 0.8 },
    { color: '#ffffff', parts: 1, cells: 0.4, metal: 0 },
  ],
  'Stained glass': [
    { color: '#ffffff', parts: 3, cells: 0.4, metal: 0 },
    { color: '#1e88e5', parts: 1, cells: 0.6, metal: 0, glaze: 0.85 },
    { color: '#e53935', parts: 1, cells: 0.6, metal: 0, glaze: 0.85 },
    { color: '#fdd835', parts: 1, cells: 0.6, metal: 0, glaze: 0.85 },
    { color: '#111111', parts: 1, cells: 0.5, metal: 0 },
  ],
  'Copper patina': [
    { color: '#1b2a2f', parts: 3, cells: 0.4, metal: 0 },
    { color: '#b87333', parts: 2, cells: 0.6, metal: 1 },
    { color: '#3fa796', parts: 2, cells: 0.7, metal: 0 },
    { color: '#9fd8c8', parts: 1, cells: 0.7, metal: 0, glaze: 0.5 },
    { color: '#f2ead8', parts: 1, cells: 0.4, metal: 0 },
  ],
  'Pastel': [
    { color: '#f8c8dc', parts: 2, cells: 0.7, metal: 0 },
    { color: '#c3e5f9', parts: 2, cells: 0.7, metal: 0 },
    { color: '#fff1b5', parts: 2, cells: 0.7, metal: 0 },
    { color: '#cdb4db', parts: 2, cells: 0.7, metal: 0 },
    { color: '#ffffff', parts: 2, cells: 0.3, metal: 0, irid: 0.4 },
  ],
  'Forest': [
    { color: '#1b3a2a', parts: 3, cells: 0.4, metal: 0 },
    { color: '#6b8f47', parts: 2, cells: 0.7, metal: 0 },
    { color: '#c8b273', parts: 2, cells: 0.6, metal: 0.5 },
    { color: '#8b4a2b', parts: 1, cells: 0.6, metal: 0 },
    { color: '#efe9d9', parts: 1, cells: 0.4, metal: 0 },
  ],
  'Fire opal': [
    { color: '#1a0500', parts: 2, cells: 0.4, metal: 0 },
    { color: '#ff4500', parts: 2, cells: 0.8, metal: 0 },
    { color: '#ffb300', parts: 2, cells: 0.8, metal: 0.6 },
    { color: '#00c2a8', parts: 1, cells: 0.9, metal: 0, irid: 0.5 },
    { color: '#fff8e7', parts: 1, cells: 0.4, metal: 0 },
  ],
  'Monochrome': [
    { color: '#111111', parts: 3, cells: 0.5, metal: 0 },
    { color: '#555555', parts: 2, cells: 0.6, metal: 0 },
    { color: '#aaaaaa', parts: 2, cells: 0.6, metal: 0.5 },
    { color: '#ffffff', parts: 3, cells: 0.5, metal: 0 },
  ],
};

export function hexToRgb(hex) {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map(c => c + c).join('') : h, 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}
export function rgbToHex(r, g, b) {
  const c = v => Math.max(0, Math.min(255, Math.round(v * 255))).toString(16).padStart(2, '0');
  return '#' + c(r) + c(g) + c(b);
}
function hsl(h, s, l) {
  const k = n => (n + h * 12) % 12, a = s * Math.min(l, 1 - l);
  const f = n => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return rgbToHex(f(0), f(8), f(4));
}
// like real pigments: titanium white and the light opaques are heavy; dark, transparent organics are
// light; metallic and interference paints (mica flakes in a light binder) sit in the middle
export function defaultDensity(e) {
  const [r, g, b] = hexToRgb(e.color);
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const d = 0.22 + 0.58 * lum;
  return Math.round(((+e.metal || 0) > 0.5 || (+e.irid || 0) > 0.5 ? 0.45 : d) * 100) / 100;
}
// fill in the newer per-colour properties for palettes saved before they existed
export function normalizeEntry(e) {
  const o = { color: e.color, parts: e.parts ?? 1, cells: e.cells ?? 0.5, metal: e.metal ?? 0, irid: e.irid ?? 0, glaze: e.glaze ?? 0 };
  o.dens = e.dens ?? defaultDensity(o);
  return o;
}

export function randomPalette(rng = Math.random) {
  const n = 4 + Math.floor(rng() * 3);
  const base = rng();
  const scheme = Math.floor(rng() * 4); // analogous, complementary, triad, split
  const offs = [[0, 0.06, 0.12, -0.06, 0.18], [0, 0.5, 0.04, 0.54, -0.04], [0, 0.333, 0.667, 0.05, 0.38], [0, 0.42, 0.58, 0.03, 0.47]][scheme];
  const out = [];
  for (let i = 0; i < n; i++) {
    const hue = (base + offs[i % offs.length] + (rng() - 0.5) * 0.04 + 1) % 1;
    const light = i === 0 ? 0.08 + rng() * 0.15 : 0.3 + rng() * 0.45;
    const special = rng();
    out.push({
      color: hsl(hue, 0.45 + rng() * 0.5, light), parts: 1 + Math.floor(rng() * 3), cells: Math.round((0.3 + rng() * 0.6) * 100) / 100,
      metal: special < 0.14 ? 1 : 0, irid: special >= 0.14 && special < 0.22 ? 0.8 : 0, glaze: special >= 0.22 && special < 0.3 ? 0.7 : 0,
    });
  }
  if (rng() < 0.7) out.push({ color: rng() < 0.8 ? '#ffffff' : '#f3ead8', parts: 2, cells: 0.4, metal: 0 });
  return out.map(normalizeEntry);
}

// ─────────────── the cup ───────────────
// segments, in pour order: [{ i: palette index, v: volume }]. Volumes are in "board coats"
// (1.0 would cover the whole board 1 unit thick).
export class Cup {
  constructor() { this.segs = []; this.pos = 0; this.total = 0; this.rng = Math.random; }
  build(palette, mode, layers, volume, rng = Math.random) {
    this.rng = rng;
    const segs = [];
    const n = palette.length;
    if (!n) { this.segs = []; this.total = 0; this.pos = 0; return this; }
    const parts = palette.map(p => Math.max(0.05, +p.parts || 1));
    const sum = parts.reduce((a, b) => a + b, 0);
    if (mode === 'dirty') {
      const count = Math.max(n, Math.round(layers * n));
      let last = -1;
      for (let k = 0; k < count; k++) {
        let r = rng() * sum, i = 0;
        while (r > parts[i] && i < n - 1) { r -= parts[i]; i++; }
        if (i === last && n > 1) i = (i + 1 + Math.floor(rng() * (n - 1))) % n;
        last = i;
        segs.push({ i, v: (0.4 + rng() * 1.2) * parts[i] });
      }
    } else if (mode === 'split') {
      const rounds = Math.max(2, Math.round(layers * 4));
      for (let k = 0; k < rounds; k++) for (let i = 0; i < n; i++) segs.push({ i, v: parts[i] * (0.7 + rng() * 0.6) });
    } else { // layered
      for (let k = 0; k < Math.max(1, Math.round(layers)); k++) for (let i = 0; i < n; i++) segs.push({ i, v: parts[i] });
    }
    const tv = segs.reduce((a, s) => a + s.v, 0);
    for (const s of segs) s.v *= volume / tv;
    this.segs = segs; this.total = volume; this.pos = 0;
    return this;
  }
  remaining() { return Math.max(0, this.total - this.pos); }
  frac() { return this.total > 0 ? this.remaining() / this.total : 0; }
  // palette index at the current pour position (with a little "dirty" bleed between neighbours)
  colorAt(pos, dirt) {
    let acc = 0;
    for (let k = 0; k < this.segs.length; k++) {
      const s = this.segs[k];
      if (pos < acc + s.v || k === this.segs.length - 1) {
        if (dirt > 0 && this.rng() < dirt * 0.25) {
          const j = Math.max(0, Math.min(this.segs.length - 1, k + (this.rng() < 0.5 ? -1 : 1)));
          return this.segs[j].i;
        }
        return s.i;
      }
      acc += s.v;
    }
    return 0;
  }
  // take vol from the cup; returns palette index or -1 when empty
  take(vol, dirt) {
    if (this.pos >= this.total || !this.segs.length) return -1;
    const i = this.colorAt(this.pos, dirt);
    this.pos += vol;
    return i;
  }
}

// ─────────────── scripted techniques ───────────────
// A technique is a generator. It may call ctx.* directly (instant steps) and yields actions:
//   { dur: sim seconds, tick(u, dt) -> { tool, srcs, tilt, spin } }   u = 0..1 progress
// Positions are board coordinates 0..1 (x right, y up).
export const TECHNIQUES = {
  'Flip cup': flipCup,
  'Dirty puddle': dirtyPuddle,
  'Tree ring': treeRing,
  'Swirl': swirl,
  'Puddles': puddles,
  'Swipe': swipe,
  'Dutch bloom': dutchBloom,
  'String pull': stringPull,
  'Spin pour': spinPour,
  'Pendulum': pendulum,
  'Colander': colander,
  'Balloon smash': balloonSmash,
};

export const wait = (dur) => ({ dur, tick: () => null });
export function rock(ctx, dur, amp = 1) {
  const ph = ctx.rng() * Math.PI * 2, turns = 1.5 + ctx.rng();
  return {
    dur,
    tick(u) {
      const env = Math.sin(Math.PI * Math.min(1, u * 1.15));
      const a = ph + u * turns * Math.PI * 2;
      return { tilt: [Math.cos(a) * env * amp, Math.sin(a) * env * amp] };
    },
  };
}
export function pourPath(ctx, path, opts = {}) {
  // path(u) -> [x, y] ; pours from the cup until dur (or the cup empties)
  const dur = opts.dur || ctx.cupSeconds(opts.rate || 1);
  return { dur, tick(u, dt) { const [x, y] = path(u); return { srcs: ctx.cupStream(x, y, dt, opts) }; } };
}
// turntable: spins up, holds, spins down (amp 1 = the Spin speed setting)
export function spin(ctx, dur, amp = 1) {
  return { dur, tick(u) { return { spin: amp * Math.min(1, u * 5, (1 - u) * 4) }; } };
}

function* flipCup(ctx) {
  ctx.clear(); ctx.baseCoat(); ctx.refill('layered');
  const cx = 0.5 + (ctx.rng() - 0.5) * 0.1, cy = 0.5 + (ctx.rng() - 0.5) * 0.1;
  const ph = ctx.rng() * 6.28;
  yield pourPath(ctx, (u) => [cx + 0.012 * Math.cos(ph + u * 9), cy + 0.012 * Math.sin(ph + u * 9)], { rate: 3.2, width: 2.4 });
  yield wait(0.6);
  yield rock(ctx, 7, 0.8);
  yield wait(4);
}
function* dirtyPuddle(ctx) {
  ctx.clear(); ctx.baseCoat(); ctx.refill('dirty');
  const cx = 0.5 + (ctx.rng() - 0.5) * 0.2, cy = 0.5 + (ctx.rng() - 0.5) * 0.2;
  yield pourPath(ctx, () => [cx, cy], { rate: 1.3 });
  yield rock(ctx, 7, 0.8);
  yield wait(4);
}
function* treeRing(ctx) {
  ctx.clear(); ctx.baseCoat(); ctx.refill('layered', 4);
  const a = ctx.rng() * Math.PI * 2, L = 0.18;
  const x0 = 0.5 - Math.cos(a) * L * 0.5, y0 = 0.5 - Math.sin(a) * L * 0.5;
  yield pourPath(ctx, (u) => {
    const w = Math.sin(u * Math.PI * 2 * 14) * 0.035;
    return [x0 + Math.cos(a) * L * u - Math.sin(a) * w, y0 + Math.sin(a) * L * u + Math.cos(a) * w];
  }, { rate: 0.8 });
  yield rock(ctx, 7, 0.8);
  yield wait(4);
}
function* swirl(ctx) {
  ctx.clear(); ctx.baseCoat(); ctx.refill('split');
  const ph = ctx.rng() * 6.28, dir = ctx.rng() < 0.5 ? 1 : -1;
  yield pourPath(ctx, (u) => {
    const r = 0.03 + 0.3 * u, a = ph + dir * u * Math.PI * 2 * 3.2;
    return [0.5 + r * Math.cos(a), 0.5 + r * Math.sin(a)];
  }, { rate: 1.0 });
  yield rock(ctx, 5, 0.8);
  yield wait(4);
}
function* puddles(ctx) {
  ctx.clear(); ctx.baseCoat();
  const n = 5 + Math.floor(ctx.rng() * 4);
  for (let k = 0; k < n; k++) {
    const x = 0.2 + ctx.rng() * 0.6, y = 0.2 + ctx.rng() * 0.6;
    ctx.refill('dirty', 1.2, 0.35 + ctx.rng() * 0.3);
    yield pourPath(ctx, () => [x, y], { rate: 1.6 });
  }
  yield rock(ctx, 7, 0.8);
  yield wait(4);
}
function* swipe(ctx) {
  ctx.clear(); ctx.refill('split', 1.5, 1.1);
  // ribbons of colour across the middle of the board
  const rows = 7 + Math.floor(ctx.rng() * 4);
  for (let k = 0; k < rows; k++) {
    const y = 0.28 + 0.44 * (k + 0.5) / rows + (ctx.rng() - 0.5) * 0.02;
    const dirn = k % 2 ? 1 : -1;
    yield pourPath(ctx, (u) => [0.5 + dirn * (u - 0.5) * 0.92, y], { rate: 1.8, dur: 0.9, single: true });
  }
  yield rock(ctx, 2.5, 0.5);
  // the swipe: drag a thin coat of the base colour across, with lots of cell agent
  const top = ctx.rng() < 0.5;
  yield ctx.swipeAction(top ? [0.5, 1.02] : [0.5, -0.02], top ? [0.5, 0.18] : [0.5, 0.82], 2.6);
  yield wait(5);
}
function* dutchBloom(ctx) {
  ctx.clear(); ctx.baseCoat(); ctx.refill('layered', 2, 0.8);
  const cx = 0.5, cy = 0.5;
  yield pourPath(ctx, (u) => [cx + 0.03 * Math.cos(u * 20), cy + 0.03 * Math.sin(u * 20)], { rate: 2.2 });
  const petals = 5 + Math.floor(ctx.rng() * 4), ph = ctx.rng() * 6.28;
  for (let k = 0; k < petals; k++) {
    const a = ph + k / petals * Math.PI * 2;
    yield ctx.blowAction([cx + Math.cos(a) * 0.04, cy + Math.sin(a) * 0.04], [cx + Math.cos(a) * 0.42, cy + Math.sin(a) * 0.42], 1.1);
  }
  yield wait(5);
}
function* stringPull(ctx) {
  ctx.clear(); ctx.baseCoat(); ctx.refill('split', 1.2, 1.0);
  const rows = 6;
  for (let k = 0; k < rows; k++) {
    const x = 0.25 + 0.5 * (k + 0.5) / rows;
    yield pourPath(ctx, (u) => [x, 0.2 + 0.6 * u], { rate: 1.5, dur: 0.8, single: true });
  }
  // lay real strings in folds across the stripes and pull each out by one end: the string slides
  // along its own curves, so the paint is dragged into feathers and chevrons
  const n = 2 + Math.floor(ctx.rng() * 2);
  for (let k = 0; k < n; k++) {
    const y0 = 0.3 + 0.4 * (k + 0.5) / n + (ctx.rng() - 0.5) * 0.04;
    const amp = 0.04 + 0.04 * ctx.rng(), folds = 3 + Math.floor(ctx.rng() * 4);
    const left = ctx.rng() < 0.5;                       // which end comes out
    const pts = [];
    for (let i = 0; i <= 240; i++) {
      const t = i / 240;                                // tail -> head
      const xx = left ? 0.86 - 0.72 * t : 0.14 + 0.72 * t;
      pts.push([xx, y0 + amp * Math.sin(t * Math.PI * folds)]);
    }
    yield ctx.stringAction(pts, [left ? -0.95 : 0.95, (ctx.rng() - 0.5) * 0.1], 2.6);
    ctx.liftString();
  }
  yield wait(3);
}
// a layered puddle in the middle, then the turntable flings it into spiralling spokes
function* spinPour(ctx) {
  ctx.clear(); ctx.baseCoat(); ctx.refill('layered', 1.5);
  const ph = ctx.rng() * 6.28;
  yield pourPath(ctx, (u) => [0.5 + 0.01 * Math.cos(ph + u * 12), 0.5 + 0.01 * Math.sin(ph + u * 12)], { rate: 2.0, width: 1.6 });
  yield wait(0.4);
  yield spin(ctx, 4, 1);
  yield wait(3);
}
// a cup swinging on a string over the board: decaying Lissajous loops
function* pendulum(ctx) {
  ctx.clear(); ctx.baseCoat(); ctx.refill('split', 1.5);
  const fx = 5 + Math.floor(ctx.rng() * 3), ratio = 1.25 + ctx.rng() * 0.3, ph = ctx.rng() * 6.28;
  yield pourPath(ctx, (u) => {
    const A = 0.34 * (1 - 0.8 * u);
    return [0.5 + A * Math.sin(Math.PI * 2 * fx * u), 0.5 + A * Math.sin(Math.PI * 2 * fx * ratio * u + ph)];
  }, { rate: 0.6, width: 0.8 });
  yield rock(ctx, 4, 0.5);
  yield wait(3);
}
// the cup is poured into a colander held over the board: many thin streams at once
function* colander(ctx) {
  ctx.clear(); ctx.baseCoat(); ctx.refill('layered', 1.3);
  yield ctx.colanderAction(0.5 + (ctx.rng() - 0.5) * 0.06, 0.5 + (ctx.rng() - 0.5) * 0.06, 0.2, 1.2);
  yield wait(0.5);
  yield rock(ctx, 4, 0.5);
  yield wait(3);
}
// a puddle, then a balloon pressed into it in a few spots and lifted: big round blooms
function* balloonSmash(ctx) {
  ctx.clear(); ctx.baseCoat(); ctx.refill('layered', 1.2, 1.4);
  yield pourPath(ctx, (u) => [0.5 + 0.02 * Math.cos(u * 15), 0.5 + 0.02 * Math.sin(u * 15)], { rate: 2.2, width: 1.5 });
  yield wait(0.4);
  const n = 3 + Math.floor(ctx.rng() * 3), ph = ctx.rng() * 6.28;
  for (let k = 0; k < n; k++) {
    const a = ph + k / n * Math.PI * 2, r = k === 0 ? 0 : 0.07 + 0.04 * ctx.rng();
    yield ctx.balloonAction(0.5 + Math.cos(a) * r, 0.5 + Math.sin(a) * r, 0.8);
  }
  yield wait(4);
}

// ─────────────── pour patterns ───────────────
// Each pattern returns strokes (polylines in board units, 0..1, y up). They are poured in order at an even
// line thickness — the cup's layers change colour along the way — so the paint goes down as lines and
// shapes instead of round puddles. s = size (fraction of the board), rot = rotation (radians).
const TAU = Math.PI * 2;
function curve(n, f) { const out = []; for (let i = 0; i <= n; i++) out.push(f(i / n)); return out; }
// the part of the line y = dir·x - o (dir ±1) inside the square |x|, |y| <= s
function diag(o, s, dir) {
  const x0 = Math.max(-s, o - s), x1 = Math.min(s, o + s);     // |dir·x - o| <= s  <=>  o - s <= x <= o + s (either direction)
  return [[x0, dir * x0 - o * dir], [x1, dir * x1 - o * dir]];
}
function lines(count, f) { const out = []; for (let k = 0; k < count; k++) out.push(f(count === 1 ? 0.5 : k / (count - 1), k)); return out; }
export const PATTERNS = {
  'Stripes':     (s) => lines(7, (t, k) => curve(2, (u) => [(u - 0.5) * s * 2, (t - 0.5) * s * 1.6]).map((p, i, a) => (k % 2 ? a[a.length - 1 - i] : p))),
  'Plaid grid':  (s) => [...lines(5, (t) => curve(2, (u) => [(u - 0.5) * s * 2, (t - 0.5) * s * 1.6])),
                         ...lines(5, (t) => curve(2, (u) => [(t - 0.5) * s * 1.6, (u - 0.5) * s * 2]))],
  'Waves':       (s) => lines(6, (t, k) => curve(120, (u) => [(u - 0.5) * s * 2, (t - 0.5) * s * 1.6 + 0.06 * s * Math.sin(u * TAU * 3 + k * 0.6)])),
  'Chevrons':    (s) => lines(6, (t) => curve(12, (u) => [(u - 0.5) * s * 2, (t - 0.5) * s * 1.6 + 0.08 * s * (2 * Math.abs(((u * 6) % 1) - 0.5) * 2 - 1)])),
  'Diagonals':   (s) => lines(9, (t) => diag((t - 0.5) * s * 3.2, s, 1)),
  'Lattice':     (s) => [...lines(7, (t) => diag((t - 0.5) * s * 3.2, s, 1)), ...lines(7, (t) => diag((t - 0.5) * s * 3.2, s, -1))],
  'Star':        (s) => [curve(5, (u) => { const a = TAU / 4 + u * TAU * 2; return [Math.cos(a) * s, Math.sin(a) * s]; })],
  'Heart':       (s) => [curve(200, (u) => { const t = u * TAU; return [s * 0.056 * 16 * Math.pow(Math.sin(t), 3), s * 0.056 * (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t))]; })],
  'Flower':      (s) => [curve(400, (u) => { const t = u * TAU, r = s * Math.cos(5 * t); return [r * Math.cos(t), r * Math.sin(t)]; })],
  'Spiral':      (s) => [curve(400, (u) => { const r = s * (0.06 + 0.94 * u), a = u * TAU * 4; return [r * Math.cos(a), r * Math.sin(a)]; })],
  'Squares':     (s) => lines(4, (t) => { const r = s * (0.25 + 0.75 * t); return [[-r, -r], [r, -r], [r, r], [-r, r], [-r, -r]]; }),
  'Lissajous':   (s) => [curve(500, (u) => [s * Math.sin(u * TAU * 3 + 0.5), s * Math.sin(u * TAU * 4)])],
  'Ribbons':     (s) => lines(4, (t, k) => curve(160, (u) => [(u - 0.5) * s * 2, (t - 0.5) * s * 1.4 + 0.18 * s * Math.sin(u * TAU * 1.5 + k * 1.7)])),
  'Starburst':   (s) => lines(12, (t, k) => { const a = k / 12 * TAU; return [[0, 0], [Math.cos(a) * s, Math.sin(a) * s]]; }),
};
// place a pattern on the board: centred, sized and rotated
export function patternStrokes(name, size = 0.4, rot = 0) {
  const f = PATTERNS[name];
  if (!f) return [];
  const c = Math.cos(rot), sn = Math.sin(rot);
  const k = (v) => Math.min(0.985, Math.max(0.015, v));
  return f(size).map((st) => st.map(([x, y]) => [k(0.5 + x * c - y * sn), k(0.5 + x * sn + y * c)]));
}
