// Chysis — a real string for the string-pull technique.
//
// The string is laid on the paint as a polyline. When one end is pulled, the string slides along its
// own length (follow-the-leader): the head follows the pull, and every point behind it moves along
// the path the head has already taken. The string therefore keeps its curves while it travels, and
// drags the paint near it along those curves — the feathers and chevrons of a real string pull.
//
// Geometry is in simulation pixels (y up). `track` is the path from the string's tail (oldest) to its
// head (newest point); the string occupies the last `length` of arc length of the track.

export const STRING_VMAX = 0.5;   // must match the shader's STRING_VMAX (px / substep)

export class PourString {
  constructor() { this.clear(); }

  clear() {
    this.track = [];     // [[x, y], ...]
    this.cum = [];       // cumulative arc length along track
    this.length = 0;     // string length
    this.active = false;
  }

  // lay a new string along pts (tail first, head last)
  lay(pts, minStep = 1) {
    this.clear();
    const out = [];
    for (const p of pts) {
      const q = out[out.length - 1];
      if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) >= minStep) out.push([p[0], p[1]]);
    }
    if (out.length < 2) return false;
    this.track = out;
    this.recum();
    this.length = this.cum[this.cum.length - 1];
    this.active = this.length > 2;
    return this.active;
  }

  recum() {
    const t = this.track, c = new Array(t.length);
    c[0] = 0;
    for (let i = 1; i < t.length; i++) c[i] = c[i - 1] + Math.hypot(t[i][0] - t[i - 1][0], t[i][1] - t[i - 1][1]);
    this.cum = c;
  }
  total() { return this.cum.length ? this.cum[this.cum.length - 1] : 0; }

  // point on the track at arc length s
  at(s) {
    const t = this.track, c = this.cum;
    if (s <= 0) return t[0].slice();
    let lo = 0, hi = c.length - 1;
    if (s >= c[hi]) return t[hi].slice();
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (c[m] <= s) lo = m; else hi = m; }
    const f = (s - c[lo]) / Math.max(1e-9, c[hi] - c[lo]);
    return [t[lo][0] + (t[hi][0] - t[lo][0]) * f, t[lo][1] + (t[hi][1] - t[lo][1]) * f];
  }

  // the string as a polyline, tail -> head
  polyline() {
    if (!this.active) return [];
    const s0 = this.total() - this.length;
    const out = [this.at(s0)];
    for (let i = 0; i < this.track.length; i++) if (this.cum[i] > s0) out.push(this.track[i]);
    return out;
  }
  head() { return this.track[this.track.length - 1].slice(); }
  tail() { return this.at(this.total() - this.length); }

  // grab the end nearest p (within maxDist). Grabbing the tail turns the string around.
  grab(p, maxDist) {
    if (!this.active) return false;
    const h = this.head(), t = this.tail();
    const dh = Math.hypot(p[0] - h[0], p[1] - h[1]), dt = Math.hypot(p[0] - t[0], p[1] - t[1]);
    if (Math.min(dh, dt) > maxDist) return false;
    if (dt < dh) {
      const pl = this.polyline().reverse();
      this.track = pl; this.recum(); this.length = this.total();
    }
    return true;
  }

  // move the head toward p; returns the distance pulled
  pullTo(p) {
    if (!this.active) return 0;
    const h = this.head();
    const d = Math.hypot(p[0] - h[0], p[1] - h[1]);
    if (d < 0.25) return 0;
    const steps = Math.max(1, Math.ceil(d / 2));            // keep the track finely sampled
    for (let k = 1; k <= steps; k++) {
      const f = k / steps;
      this.track.push([h[0] + (p[0] - h[0]) * f, h[1] + (p[1] - h[1]) * f]);
    }
    this.recum();
    this.prune();
    return d;
  }

  // drop track that the string has fully left (keep one point before the tail)
  prune() {
    const s0 = this.total() - this.length;
    let i = 0;
    while (i + 1 < this.cum.length && this.cum[i + 1] < s0) i++;
    if (i > 64) { this.track = this.track.slice(i); this.recum(); }
  }
}

// Rasterise the string's velocity into a half-resolution RGBA8 field.
//   field: { w, h, data: Uint8Array(w*h*4), weight: Float32Array(w*h), dirty: [x0,y0,x1,y1] | null }
//   speed: px per substep (along the string, toward the head); R: half-width of influence in sim px.
// Returns true if anything was written or cleared (the texture needs uploading).
export function rasterizeString(field, pts, speed, R) {
  const { w, h, data, weight } = field;
  let changed = false;
  // clear what we wrote last time
  if (field.dirty) {
    const [x0, y0, x1, y1] = field.dirty;
    for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) {
      const k = j * w + i; weight[k] = 0; data[k * 4] = 128; data[k * 4 + 1] = 128; data[k * 4 + 2] = 0;
    }
    field.dirty = null; changed = true;
  }
  if (!pts || pts.length < 2 || speed <= 0) return changed;
  const sp = Math.min(speed, STRING_VMAX) / STRING_VMAX;
  const Rc = R / 2;                                        // in field cells
  let bx0 = w, by0 = h, bx1 = -1, by1 = -1;
  for (let s = 1; s < pts.length; s++) {
    const ax = pts[s - 1][0] / 2, ay = pts[s - 1][1] / 2, bx = pts[s][0] / 2, by = pts[s][1] / 2;
    const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
    if (L2 < 1e-8) continue;
    const L = Math.sqrt(L2), tx = dx / L, ty = dy / L;
    const vr = 128 + Math.round(tx * sp * 127), vg = 128 + Math.round(ty * sp * 127);
    const i0 = Math.max(0, Math.floor(Math.min(ax, bx) - Rc)), i1 = Math.min(w - 1, Math.ceil(Math.max(ax, bx) + Rc));
    const j0 = Math.max(0, Math.floor(Math.min(ay, by) - Rc)), j1 = Math.min(h - 1, Math.ceil(Math.max(ay, by) + Rc));
    for (let j = j0; j <= j1; j++) {
      const cy = j + 0.5;
      for (let i = i0; i <= i1; i++) {
        const cx = i + 0.5;
        let u = ((cx - ax) * dx + (cy - ay) * dy) / L2;
        u = u < 0 ? 0 : u > 1 ? 1 : u;
        const ex = ax + dx * u - cx, ey = ay + dy * u - cy;
        const d = Math.sqrt(ex * ex + ey * ey);
        if (d >= Rc) continue;
        const e = (d - 0.4 * Rc) / (0.6 * Rc);
        const f = e <= 0 ? 1 : 1 - e * e * (3 - 2 * e);
        const k = j * w + i;
        if (f <= weight[k]) continue;
        weight[k] = f;
        data[k * 4] = vr; data[k * 4 + 1] = vg; data[k * 4 + 2] = Math.round(f * 255);
        if (i < bx0) bx0 = i; if (i > bx1) bx1 = i; if (j < by0) by0 = j; if (j > by1) by1 = j;
      }
    }
  }
  if (bx1 >= 0) { field.dirty = [bx0, by0, bx1, by1]; changed = true; }
  return changed;
}

export function makeStringField(w, h) {
  const data = new Uint8Array(w * h * 4);
  for (let i = 0; i < data.length; i += 4) { data[i] = 128; data[i + 1] = 128; }
  return { w, h, data, weight: new Float32Array(w * h), dirty: null };
}
