// Chysis — GPU paint-pour simulation (WebGL1).
import { VERT, VEL, STATE, ADV, TOP, BOT, MAT, RESAMPLE, COPY, RENDER } from './shaders.js?v=2.0.2';

// sRGB colour -> optical density per channel (linear light, OD = -ln R). Mixing OD linearly mixes like
// pigment (subtractive), not like light.
export function rgb2od(rgb) {
  return rgb.map((c) => {
    const lin = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    return -Math.log(Math.min(0.9995, Math.max(0.004, lin)));
  });
}
// optical density -> sRGB (for tests and readouts)
export function od2rgb(od) {
  return od.map((k) => {
    const R = Math.exp(-Math.max(0, k));
    return R <= 0.0031308 ? R * 12.92 : 1.055 * Math.pow(R, 1 / 2.4) - 0.055;
  });
}

function compile(gl, type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(s);
    gl.deleteShader(s);
    throw new Error('Shader compile failed: ' + log);
  }
  return s;
}

class Program {
  constructor(gl, vs, fs) {
    this.gl = gl;
    const p = gl.createProgram();
    gl.attachShader(p, vs);
    gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs));
    gl.bindAttribLocation(p, 0, 'aPos');
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('Program link failed: ' + gl.getProgramInfoLog(p));
    this.p = p;
    this.loc = new Map();
  }
  use() { this.gl.useProgram(this.p); return this; }
  u(name) {
    if (!this.loc.has(name)) this.loc.set(name, this.gl.getUniformLocation(this.p, name));
    return this.loc.get(name);
  }
  f1(n, v) { const l = this.u(n); if (l) this.gl.uniform1f(l, v); return this; }
  f2(n, a, b) { const l = this.u(n); if (l) this.gl.uniform2f(l, a, b); return this; }
  f3(n, a, b, c) { const l = this.u(n); if (l) this.gl.uniform3f(l, a, b, c); return this; }
  f4(n, a, b, c, d) { const l = this.u(n); if (l) this.gl.uniform4f(l, a, b, c, d); return this; }
  v4(n, arr) { const l = this.u(n); if (l) this.gl.uniform4fv(l, arr); return this; }
  i1(n, v) { const l = this.u(n); if (l) this.gl.uniform1i(l, v); return this; }
}

function pickFloat(gl) {
  const tryType = (type) => {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 4, 4, 0, gl.RGBA, type, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(fb); gl.deleteTexture(t);
    return ok;
  };
  if (gl.getExtension('OES_texture_float')) {
    gl.getExtension('WEBGL_color_buffer_float');
    if (tryType(gl.FLOAT)) return { type: gl.FLOAT, name: 'float32' };
  }
  const hf = gl.getExtension('OES_texture_half_float');
  if (hf) {
    gl.getExtension('EXT_color_buffer_half_float');
    if (tryType(hf.HALF_FLOAT_OES)) return { type: hf.HALF_FLOAT_OES, name: 'float16' };
  }
  return null;
}

// texture units used by the passes
const U_S = 0, U_T = 1, U_U = 2, U_V = 3, U_F = 4, U_FH = 5, U_STR = 6, U_K = 7;
const FIELDS = ['S', 'T', 'U', 'K'];     // the painting (V and X are scratch)

// Float32 -> IEEE half bits, for uploading a stashed field into a HALF_FLOAT_OES texture
const _f32 = new Float32Array(1), _u32 = new Uint32Array(_f32.buffer);
function toHalf(src) {
  const out = new Uint16Array(src.length);
  for (let i = 0; i < src.length; i++) {
    _f32[0] = src[i];
    const x = _u32[0], sign = (x >>> 16) & 0x8000, e = (x >>> 23) & 0xff, m = x & 0x7fffff;
    let h;
    if (e === 0xff) h = sign | 0x7c00 | (m ? 0x200 : 0);
    else {
      const ne = e - 127 + 15;
      if (ne >= 0x1f) h = sign | 0x7c00;
      else if (ne <= 0) h = ne < -10 ? sign : sign | ((m | 0x800000) >> (14 - ne));
      else h = sign | (ne << 10) | (m >> 13);
    }
    out[i] = h;
  }
  return out;
}

export class Sim {
  constructor(gl) {
    this.gl = gl;
    const fl = pickFloat(gl);
    if (!fl) throw new Error('This device cannot render to floating-point textures (WebGL1 OES_texture_float / half_float), which the paint simulation needs.');
    this.ftype = fl.type;
    this.fname = fl.name;
    this._initGL();
    this.w = 0; this.h = 0; this.round = false;
    this.F = null;
    this.Str = null;
    this.undoStack = [];
    this.undoMax = 4;
    this.stepCount = 0;
    this.patchSeed = Math.floor(Math.random() * 1000);
    this.maxRB = gl.getParameter(gl.MAX_RENDERBUFFER_SIZE);
    this.maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    this.p = {
      K: 25, G: 1, tau: 0.0012, Mg: 1.2, tilt: [0, 0], spin: [0, 0],
      cellRate: 0.0008, heatRate: 0.004, cellR: 2.2, cellQ: 1.0, qDecay: 0.9985, qDiff: 0.04,
      sink: 0, pop: 0.002, crater: 0, boardOD: [0, 0, 0], silSpawn: 0, silFade: 0.997,
    };
  }

  _initGL() {
    const gl = this.gl;
    pickFloat(gl);   // re-enable the float extensions (a restored context starts without them)
    const vs = compile(gl, gl.VERTEX_SHADER, VERT);
    this.pVel = new Program(gl, vs, VEL);
    this.pState = new Program(gl, vs, STATE);
    this.pAdv = new Program(gl, vs, ADV);
    this.pTop = new Program(gl, vs, TOP);
    this.pBot = new Program(gl, vs, BOT);
    this.pMat = new Program(gl, vs, MAT);
    this.pResample = new Program(gl, vs, RESAMPLE);
    this.pCopy = new Program(gl, vs, COPY);
    this.pRender = new Program(gl, vs, RENDER);
    this.quad = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  }

  // ── GPU context loss ──
  // The painting lives only in GPU textures, so it is copied to the CPU whenever the page is hidden
  // (phones drop the context while an app is in the background). After a restore every GL object is
  // rebuilt and the copy, if there is one, is put back. Returns true when the painting came back.
  stash() {
    this._stash = null;
    if (!this.F || this.gl.isContextLost()) return false;
    const data = {};
    for (const k of FIELDS) { const d = this.readField(k); if (!d) return false; data[k] = d; }
    this._stash = { w: this.w, h: this.h, round: this.round, data };
    return true;
  }
  dropStash() { this._stash = null; }
  restoreContext() {
    const st = this._stash, w = st ? st.w : this.w, h = st ? st.h : this.h, round = st ? st.round : this.round;
    this._initGL();
    this.F = null; this.Str = null; this.undoStack = []; this.w = 0; this.h = 0;
    this.setup(w, h, round, false);
    let back = false;
    if (st && st.w === this.w && st.h === this.h) {
      const gl = this.gl, half = this.ftype !== gl.FLOAT;
      for (const k of FIELDS) {
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, this.F[k][0].t);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, this.w, this.h, 0, gl.RGBA, this.ftype, half ? toHalf(st.data[k]) : st.data[k]);
      }
      back = gl.getError() === gl.NO_ERROR;
    }
    this._stash = null;
    return back;
  }

  tex(w, h) {
    const gl = this.gl;
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, this.ftype, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { t, fb, w, h };
  }
  free(o) { if (!o) return; this.gl.deleteTexture(o.t); this.gl.deleteFramebuffer(o.fb); }
  fields(w, h) {
    const F = { V: this.tex(w, h), X: this.tex(w, h) };
    for (const k of FIELDS) F[k] = [this.tex(w, h), this.tex(w, h)];
    return F;
  }
  freeFields(F) {
    if (!F) return;
    for (const k of FIELDS) F[k].forEach(o => this.free(o));
    this.free(F.V); this.free(F.X);
  }

  // (re)allocate. keep: resample the current painting into the new size (same board shape only)
  setup(w, h, round, keep) {
    const old = this.F, ow = this.w, oh = this.h;
    if (!w || !h) { this.clearUndo(); this.freeFields(old); this.F = null; this.w = 0; this.h = 0; this.freeStringField(); return; }
    const F = this.fields(w, h);
    this.F = F; this.w = w; this.h = h; this.round = !!round;
    this.makeStringField();
    this.clearUndo();
    if (keep && old) {
      for (const k of FIELDS) this.resampleInto(old[k][0], ow, oh, F[k][0]);
    } else {
      this.clear();
    }
    this.freeFields(old);
  }
  resampleInto(src, sw, sh, dst) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fb);
    gl.viewport(0, 0, dst.w, dst.h);
    this.pResample.use().i1('uSrcT', 0).f2('uSrcRes', sw, sh).f2('uDstRes', dst.w, dst.h);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, src.t);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  copyInto(src, dst) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fb);
    gl.viewport(0, 0, dst.w, dst.h);
    this.pCopy.use().i1('uSrcT', 0).f2('uDstRes', dst.w, dst.h);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, src.t);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  clear() {
    const gl = this.gl, F = this.F;
    this.patchSeed = Math.floor(Math.random() * 1000);   // new pour, new cell-prone patches
    const all = [F.V, F.X];
    for (const k of FIELDS) all.push(...F[k]);
    for (const o of all) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, o.fb);
      gl.viewport(0, 0, o.w, o.h);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  // ── string field: half-res RGBA8, written on the CPU (rg = velocity, b = closeness) ──
  makeStringField() {
    const gl = this.gl;
    this.freeStringField();
    const sw = Math.ceil(this.w / 2), sh = Math.ceil(this.h / 2);
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + U_STR);
    gl.bindTexture(gl.TEXTURE_2D, t);
    const data = new Uint8Array(sw * sh * 4);
    for (let i = 0; i < data.length; i += 4) { data[i] = 128; data[i + 1] = 128; }
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, sw, sh, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.Str = { t, w: sw, h: sh };
  }
  freeStringField() { if (this.Str) { this.gl.deleteTexture(this.Str.t); this.Str = null; } }
  uploadStringField(data) {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + U_STR);    // the string's own unit: doesn't disturb the other bindings
    gl.bindTexture(gl.TEXTURE_2D, this.Str.t);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, this.Str.w, this.Str.h, gl.RGBA, gl.UNSIGNED_BYTE, data);
  }

  // ── undo ──
  snapshot() {
    let snap = this.undoStack.length >= this.undoMax ? this.undoStack.shift() : null;
    if (!snap || snap.S.w !== this.w || snap.S.h !== this.h) {
      if (snap) for (const k of FIELDS) this.free(snap[k]);
      snap = {};
      for (const k of FIELDS) snap[k] = this.tex(this.w, this.h);
    }
    for (const k of FIELDS) this.copyInto(this.F[k][0], snap[k]);
    this.undoStack.push(snap);
  }
  undo() {
    const snap = this.undoStack.pop();
    if (!snap) return false;
    for (const k of FIELDS) { this.copyInto(snap[k], this.F[k][0]); this.free(snap[k]); }
    return true;
  }
  clearUndo() {
    for (const s of this.undoStack) for (const k of FIELDS) this.free(s[k]);
    this.undoStack = [];
  }
  canUndo() { return this.undoStack.length > 0; }

  // ── one substep ──
  // tool: { x, y, r, strength, dx, dy, type, heat, sil: [x, y, r, amount] (silicone, optional) }
  // sources: up to 4 { x, y, r, peak, rgb:[r,g,b] (sRGB 0..1), sil, metal, bury, opacity, dens, irid, glaze, bubbles }
  step(tool, sources) {
    const gl = this.gl, F = this.F, p = this.p;
    this.stepCount++;
    const seed = (this.stepCount * 0.61803398875) % 997;
    const grid = Math.max(5, Math.ceil(2 * p.cellR * 2.6 + 2));
    const srcA = new Float32Array(16), srcC = new Float32Array(16), srcM = new Float32Array(16), srcN = new Float32Array(16);
    (sources || []).slice(0, 4).forEach((s, i) => {
      const od = s.od || rgb2od(s.rgb);
      srcA.set([s.x, s.y, s.r, s.peak], i * 4);
      srcC.set([od[0], od[1], od[2], s.sil || 0], i * 4);
      srcM.set([s.metal || 0, s.bury == null ? 0.15 : s.bury, s.opacity == null ? 1 : s.opacity, 0], i * 4);
      srcN.set([s.dens == null ? 0.5 : s.dens, s.irid || 0, s.glaze || 0, s.bubbles || 0], i * 4);
    });
    const t = tool || { type: 0 };
    const gox = Math.random() * grid, goy = Math.random() * grid;
    const setCommon = (prog) => {
      prog.use()
        .i1('uS', U_S).i1('uT', U_T).i1('uU', U_U).i1('uV', U_V).i1('uK', U_K).i1('uStr', U_STR)
        .f2('uRes', this.w, this.h).f2('uPx', 1 / this.w, 1 / this.h)
        .f1('uRound', this.round ? 1 : 0)
        .f1('uK_', p.K).f1('uG', p.G).f1('uTau', p.tau).f1('uMg', p.Mg)
        .f2('uTilt', p.tilt[0], p.tilt[1]).f2('uSpin', p.spin[0], p.spin[1])
        .f4('uTool', t.x || 0, t.y || 0, t.r || 1, t.strength || 0)
        .f4('uTool2', t.dx || 0, t.dy || 0, t.type || 0, t.heat || 0)
        .v4('uSrc[0]', srcA).v4('uSrcC[0]', srcC).v4('uSrcM[0]', srcM).v4('uSrcN[0]', srcN)
        .f3('uBoardOD', p.boardOD[0], p.boardOD[1], p.boardOD[2])
        .f1('uSeed', seed).f1('uCellRate', p.cellRate).f1('uHeatRate', p.heatRate).f1('uCellR', p.cellR).f1('uCellQ', p.cellQ)
        .f1('uCellGrid', grid).f2('uGridOff', gox, goy).f1('uPatchSeed', this.patchSeed)
        .f1('uQDecay', p.qDecay).f1('uQDiff', p.qDiff)
        .f1('uSink', p.sink).f1('uPop', p.pop).f1('uCrater', p.crater)
        .f4('uSil', ...(t.sil || [0, 0, 0, 0])).f1('uSilSpawn', p.silSpawn).f1('uSilFade', p.silFade);
      return prog;
    };
    const bindUnit = (u, o) => { gl.activeTexture(gl.TEXTURE0 + u); gl.bindTexture(gl.TEXTURE_2D, o ? o.t : null); };
    const bindAll = (V) => {
      bindUnit(U_S, F.S[0]); bindUnit(U_T, F.T[0]); bindUnit(U_U, F.U[0]); bindUnit(U_K, F.K[0]);
      bindUnit(U_V, V); bindUnit(U_F, null); bindUnit(U_FH, null);
      gl.activeTexture(gl.TEXTURE0 + U_STR); gl.bindTexture(gl.TEXTURE_2D, this.Str.t);
    };
    const draw = (dst) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fb);
      gl.viewport(0, 0, dst.w, dst.h);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    // velocity (V must not be bound while it is the target)
    setCommon(this.pVel); bindAll(null); draw(F.V);
    setCommon(this.pState); bindAll(F.V); draw(F.S[1]);
    // colour fields: MacCormack predictor into X, corrector into the back buffer
    const field = (src, w0, w1, prog, dst) => {
      setCommon(this.pAdv).i1('uF', U_F).f2('uW', w0, w1);
      bindAll(F.V); bindUnit(U_F, src);
      draw(F.X);
      setCommon(prog).i1('uF', U_F).i1('uFh', U_FH).f2('uW', w0, w1);
      bindAll(F.V); bindUnit(U_F, src); bindUnit(U_FH, F.X);
      draw(dst);
    };
    field(F.T[0], 1.5, 2.0, this.pTop, F.T[1]);
    field(F.U[0], 0.55, 0.25, this.pBot, F.U[1]);
    setCommon(this.pMat); bindAll(F.V); draw(F.K[1]);
    for (const k of FIELDS) F[k].reverse();
  }

  // ── draw ──
  // view: { scale (sim px per canvas px), cx, cy }   look: { gloss, bump, light, lace, sparkle, wet, board:[r,g,b], bg:[r,g,b], cursor }
  render(target, cw, ch, view, look, exportMode) {
    const gl = this.gl, F = this.F;
    gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.fb : null);
    gl.viewport(0, 0, cw, ch);
    this.pRender.use()
      .i1('uS', 0).i1('uT', 1).i1('uU', 2).i1('uK', 3)
      .f2('uRes', this.w, this.h).f2('uPx', 1 / this.w, 1 / this.h)
      .f1('uRound', this.round ? 1 : 0)
      .f2('uCanvas', cw, ch)
      .f3('uView', view ? view.scale : 1, view ? view.cx : 0, view ? view.cy : 0)
      .f1('uExport', exportMode ? 1 : 0)
      .f1('uGloss', look.gloss).f1('uBump', look.bump).f1('uLight', look.light)
      .f1('uLace', look.lace).f1('uSparkle', look.sparkle).f1('uWet', look.wet)
      .f3('uBoard', ...look.board).f3('uBg', ...look.bg)
      .f4('uCursor', ...(look.cursor || [0, 0, 0, 0]));
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, F.S[0].t);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, F.T[0].t);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, F.U[0].t);
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, F.K[0].t);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  // board-only image at scale x sim resolution -> { width, height, data (RGBA, top row first) }
  exportPixels(scale, look) {
    const gl = this.gl;
    let W = Math.round(this.w * scale), H = Math.round(this.h * scale);
    const lim = Math.min(this.maxRB, this.maxTex, 8192);
    const k = Math.min(1, lim / Math.max(W, H));
    W = Math.floor(W * k); H = Math.floor(H * k);
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    this.render({ fb }, W, H, null, look, true);
    const raw = new Uint8Array(W * H * 4);
    gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, raw);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(fb); gl.deleteTexture(t);
    const data = new Uint8ClampedArray(W * H * 4);
    const row = W * 4;
    for (let y = 0; y < H; y++) data.set(raw.subarray((H - 1 - y) * row, (H - y) * row), y * row);
    return { width: W, height: H, data };
  }

  // read a field (for tests / readouts) — Float32 RGBA per pixel, or null if float readback is unsupported
  readField(which = 'S') {
    const gl = this.gl, o = this.F[which][0];
    gl.bindFramebuffer(gl.FRAMEBUFFER, o.fb);
    const out = new Float32Array(o.w * o.h * 4);
    try { gl.readPixels(0, 0, o.w, o.h, gl.RGBA, gl.FLOAT, out); } catch (e) { return null; }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return gl.getError() === gl.NO_ERROR ? out : null;
  }
}
