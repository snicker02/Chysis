// Chysis — GPU paint-pour simulation (WebGL1).
import { VERT, VEL, STATE, ADV, TOP, BOT, RESAMPLE, COPY, RENDER } from './shaders.js?v=1.1.0';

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

export class Sim {
  constructor(gl) {
    this.gl = gl;
    const fl = pickFloat(gl);
    if (!fl) throw new Error('This device cannot render to floating-point textures (WebGL1 OES_texture_float / half_float), which the paint simulation needs.');
    this.ftype = fl.type;
    this.fname = fl.name;
    const vs = compile(gl, gl.VERTEX_SHADER, VERT);
    this.pVel = new Program(gl, vs, VEL);
    this.pState = new Program(gl, vs, STATE);
    this.pAdv = new Program(gl, vs, ADV);
    this.pTop = new Program(gl, vs, TOP);
    this.pBot = new Program(gl, vs, BOT);
    this.pResample = new Program(gl, vs, RESAMPLE);
    this.pCopy = new Program(gl, vs, COPY);
    this.pRender = new Program(gl, vs, RENDER);
    this.quad = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.w = 0; this.h = 0; this.round = false;
    this.F = null;
    this.undoStack = [];
    this.undoMax = 4;
    this.stepCount = 0;
    this.patchSeed = Math.floor(Math.random() * 1000);
    this.maxRB = gl.getParameter(gl.MAX_RENDERBUFFER_SIZE);
    this.maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    this.p = {
      K: 25, G: 1, tau: 0.0012, Mg: 1.2, tilt: [0, 0],
      cellRate: 0.0008, heatRate: 0.004, cellR: 2.2, cellQ: 1.0, qDecay: 0.9985, qDiff: 0.04,
    };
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
  fields(w, h) { return { S: [this.tex(w, h), this.tex(w, h)], T: [this.tex(w, h), this.tex(w, h)], U: [this.tex(w, h), this.tex(w, h)], V: this.tex(w, h), X: this.tex(w, h) }; }
  freeFields(F) {
    if (!F) return;
    for (const k of ['S', 'T', 'U']) F[k].forEach(o => this.free(o));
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
      for (const k of ['S', 'T', 'U']) this.resampleInto(old[k][0], ow, oh, F[k][0]);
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
    for (const o of [...F.S, ...F.T, ...F.U, F.V, F.X]) {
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
    gl.activeTexture(gl.TEXTURE7);    // a spare unit: don't disturb the passes' bindings
    gl.bindTexture(gl.TEXTURE_2D, this.Str.t);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, this.Str.w, this.Str.h, gl.RGBA, gl.UNSIGNED_BYTE, data);
  }

  // ── undo ──
  snapshot() {
    let snap = this.undoStack.length >= this.undoMax ? this.undoStack.shift() : null;
    if (!snap || snap.S.w !== this.w || snap.S.h !== this.h) {
      if (snap) { this.free(snap.S); this.free(snap.T); this.free(snap.U); }
      snap = { S: this.tex(this.w, this.h), T: this.tex(this.w, this.h), U: this.tex(this.w, this.h) };
    }
    for (const k of ['S', 'T', 'U']) this.copyInto(this.F[k][0], snap[k]);
    this.undoStack.push(snap);
  }
  undo() {
    const snap = this.undoStack.pop();
    if (!snap) return false;
    for (const k of ['S', 'T', 'U']) this.copyInto(snap[k], this.F[k][0]);
    this.free(snap.S); this.free(snap.T); this.free(snap.U);
    return true;
  }
  clearUndo() {
    for (const s of this.undoStack) { this.free(s.S); this.free(s.T); this.free(s.U); }
    this.undoStack = [];
  }
  canUndo() { return this.undoStack.length > 0; }

  // ── one substep ──
  // tool: { x, y, r, strength, dx, dy, type, heat }   sources: up to 4 { x, y, r, peak, rgb:[r,g,b], sil, metal, bury }
  step(tool, sources) {
    const gl = this.gl, F = this.F, p = this.p;
    this.stepCount++;
    const seed = (this.stepCount * 0.61803398875) % 997;
    const grid = Math.max(5, Math.ceil(2 * p.cellR * 2.6 + 2));
    const srcA = new Float32Array(16), srcC = new Float32Array(16), srcM = new Float32Array(16);
    (sources || []).slice(0, 4).forEach((s, i) => {
      srcA.set([s.x, s.y, s.r, s.peak], i * 4);
      srcC.set([s.rgb[0], s.rgb[1], s.rgb[2], s.sil || 0], i * 4);
      srcM.set([s.metal || 0, s.bury == null ? 0.15 : s.bury, s.opacity == null ? 1 : s.opacity, 0], i * 4);
    });
    const t = tool || { type: 0 };
    const gox = Math.random() * grid, goy = Math.random() * grid;
    const setCommon = (prog) => {
      prog.use()
        .i1('uS', 0).i1('uT', 1).i1('uU', 2).i1('uV', 3).i1('uStr', 6)
        .f2('uRes', this.w, this.h).f2('uPx', 1 / this.w, 1 / this.h)
        .f1('uRound', this.round ? 1 : 0)
        .f1('uK', p.K).f1('uG', p.G).f1('uTau', p.tau).f1('uMg', p.Mg)
        .f2('uTilt', p.tilt[0], p.tilt[1])
        .f4('uTool', t.x || 0, t.y || 0, t.r || 1, t.strength || 0)
        .f4('uTool2', t.dx || 0, t.dy || 0, t.type || 0, t.heat || 0)
        .v4('uSrc[0]', srcA).v4('uSrcC[0]', srcC).v4('uSrcM[0]', srcM)
        .f1('uSeed', seed).f1('uCellRate', p.cellRate).f1('uHeatRate', p.heatRate).f1('uCellR', p.cellR).f1('uCellQ', p.cellQ)
        .f1('uCellGrid', grid).f2('uGridOff', gox, goy).f1('uPatchSeed', this.patchSeed)
        .f1('uQDecay', p.qDecay).f1('uQDiff', p.qDiff);
      return prog;
    };
    const bind = (S, T, U, V) => {
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, S.t);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, T.t);
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, U.t);
      gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, V ? V.t : S.t);
    };
    const draw = (dst) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fb);
      gl.viewport(0, 0, dst.w, dst.h);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    const S0 = F.S[0], T0 = F.T[0], U0 = F.U[0];
    gl.activeTexture(gl.TEXTURE6); gl.bindTexture(gl.TEXTURE_2D, this.Str.t);
    // V must not be bound while it is the target
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, null);
    setCommon(this.pVel); bind(S0, T0, U0, null);
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, null);
    draw(F.V);
    setCommon(this.pState); bind(S0, T0, U0, F.V); draw(F.S[1]);
    // colour fields: MacCormack predictor into X, corrector into the back buffer
    const field = (src, w0, w1, prog, dst) => {
      setCommon(this.pAdv).i1('uF', 4).f2('uW', w0, w1);
      bind(S0, T0, U0, F.V);
      gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, src.t);
      gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, null);
      draw(F.X);
      setCommon(prog).i1('uF', 4).i1('uFh', 5).f2('uW', w0, w1);
      bind(S0, T0, U0, F.V);
      gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, src.t);
      gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, F.X.t);
      draw(dst);
    };
    field(T0, 1.5, 2.0, this.pTop, F.T[1]);
    field(U0, 0.55, 0.25, this.pBot, F.U[1]);
    F.S.reverse(); F.T.reverse(); F.U.reverse();
  }

  // ── draw ──
  // view: { scale (sim px per canvas px), cx, cy }   look: { gloss, bump, light, lace, sparkle, wet, board:[r,g,b], bg:[r,g,b] }
  render(target, cw, ch, view, look, exportMode) {
    const gl = this.gl, F = this.F;
    gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.fb : null);
    gl.viewport(0, 0, cw, ch);
    const pr = this.pRender.use()
      .i1('uS', 0).i1('uT', 1).i1('uU', 2)
      .f2('uRes', this.w, this.h).f2('uPx', 1 / this.w, 1 / this.h)
      .f1('uRound', this.round ? 1 : 0)
      .f2('uCanvas', cw, ch)
      .f3('uView', view ? view.scale : 1, view ? view.cx : 0, view ? view.cy : 0)
      .f1('uExport', exportMode ? 1 : 0)
      .f1('uGloss', look.gloss).f1('uBump', look.bump).f1('uLight', look.light)
      .f1('uLace', look.lace).f1('uSparkle', look.sparkle).f1('uWet', look.wet)
      .f3('uBoard', ...look.board).f3('uBg', ...look.bg)
      .f4('uCursor', ...(look.cursor || [0, 0, 0, 0]));
    void pr;
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, F.S[0].t);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, F.T[0].t);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, F.U[0].t);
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

  // read the thickness field (for tests / coverage readout) — returns Float32 h per pixel
  readField(which = 'S') {
    const gl = this.gl, o = this.F[which][0];
    gl.bindFramebuffer(gl.FRAMEBUFFER, o.fb);
    const out = new Float32Array(o.w * o.h * 4);
    try { gl.readPixels(0, 0, o.w, o.h, gl.RGBA, gl.FLOAT, out); } catch (e) { return null; }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return gl.getError() === gl.NO_ERROR ? out : null;
  }
}
