// Chysis — GLSL ES 1.00 sources (WebGL1).
//
// Fields (all RGBA, float or half-float render targets, NEAREST; bilinear is done by hand):
//   S  state     r = paint thickness h   g = silicone (cell agent; above 1 = fresh silicone just dropped on)   b = q, active surfactant   a = air bubbles
//   T  top       rgb = surface paint as optical density, -ln(reflectance)   a = cell id (lacing)
//   U  under     rgb = optical density of the paint lower in the film (what a cell reveals)   a = its density
//   K  material  r = density of the surface paint   g = metallic   b = iridescent   a = glaze (transparency)
//   V  vel       rg = gravity/tilt/spin/tool part of the mean velocity   ba = Marangoni part   (px / substep)
//   Str string   rg = string velocity (RGBA8, 0.5 = 0, ±STRING_VMAX), b = closeness; half res, CPU-rasterised
//
// Colour: paint is stored as optical density per channel (linear light, OD = -ln R). Mixing OD linearly is
// subtractive (Beer–Lambert) mixing, so every blend in the model — advection, pours, cells — mixes like
// pigment rather than light: blue and yellow make green, complements make browns, red and white make pink,
// a touch of black greys white gently. A transparent glaze adds its density to what is beneath (a multiply).
//
// Flow: thin-film lubrication with a Bingham yield (paint levels then stops), conservative upwind flux
// for h, MacCormack advection for colour. The surface moves faster than the film's mean (Poiseuille 1.5x,
// Marangoni 2x), the lower film slower, so layers shear. Tilt, a turntable (spin) and tools are body forces.
//
// Cells: where silicone-loaded paint sits on a different colour — and above all where heavy paint sits on
// lighter paint — surfactant spots nucleate; the surface-tension gradient pushes the top outward and the
// lower paint rises through as a cell, while the heavy paint sinks into its place. Heavy-over-light also
// slowly swaps layers everywhere (sinking). Air bubbles stirred into the paint rise and pop; late pops
// leave small craters, the torch pops them cleanly.

export const VERT = `
attribute vec2 aPos;
void main(){ gl_Position = vec4(aPos, 0.0, 1.0); }
`;

const COMMON = `
precision highp float;
uniform sampler2D uS, uT, uU, uV, uK;
uniform sampler2D uStr; // string velocity field (tool type 5)
uniform vec2 uRes, uPx;
uniform float uRound;
uniform float uK_, uG, uTau, uMg;
uniform vec2 uTilt;
uniform vec2 uSpin;    // turntable: outward strength at the rim, swirl
uniform vec4 uTool;    // pos.xy (px), radius (px), strength
uniform vec4 uTool2;   // dir.xy (px/substep), type (0 none 1 blow 2 stir 3 swipe 4 torch 5 string 6 knife 7 press), heat
uniform vec4 uSrc[4];  // pos.xy, radius, peak thickness per substep
uniform vec4 uSrcC[4]; // optical density rgb, silicone
uniform vec4 uSrcM[4]; // metallic, bury, opacity, 0
uniform vec4 uSrcN[4]; // density, iridescent, glaze, bubbles
uniform vec3 uBoardOD; // the bare board, for glazes poured straight onto it
uniform float uSeed, uCellRate, uCellR, uCellQ, uCellGrid, uHeatRate;
uniform vec2 uGridOff;
uniform float uPatchSeed;
uniform float uQDecay, uQDiff;
uniform float uSink, uPop, uCrater;
uniform vec4 uSil;      // silicone tool: pos.xy (px), radius (px), amount added this substep
uniform float uSilSpawn, uSilFade;   // nucleation from fresh silicone; how fast fresh silicone spreads into the paint

const float UMAX = 0.24;
const float STRING_VMAX = 0.5;
const vec2 EX = vec2(1.0, 0.0);
const vec2 EY = vec2(0.0, 1.0);

float inB(vec2 p){
  if (p.x < 0.0 || p.y < 0.0 || p.x > uRes.x || p.y > uRes.y) return 0.0;
  if (uRound > 0.5) { vec2 d = p - 0.5 * uRes; if (dot(d, d) > 0.25 * uRes.x * uRes.x) return 0.0; }
  return 1.0;
}
vec4 tx(sampler2D t, vec2 p){ return texture2D(t, p * uPx); }
vec4 bl(sampler2D t, vec2 p){
  p = clamp(p, vec2(0.5), uRes - 0.5);
  vec2 q = p - 0.5; vec2 i = floor(q); vec2 f = q - i;
  vec2 uv = (i + 0.5) * uPx;
  vec4 a = texture2D(t, uv), b = texture2D(t, uv + vec2(uPx.x, 0.0));
  vec4 c = texture2D(t, uv + vec2(0.0, uPx.y)), d = texture2D(t, uv + uPx);
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
// bilinear that ignores dry texels (their contents are meaningless) — keeps fronts from picking up junk
vec4 blw(sampler2D t, vec2 p){
  p = clamp(p, vec2(0.5), uRes - 0.5);
  vec2 q = p - 0.5; vec2 i = floor(q); vec2 f = q - i;
  vec2 uv = (i + 0.5) * uPx;
  vec2 o1 = vec2(uPx.x, 0.0), o2 = vec2(0.0, uPx.y);
  vec4 w = vec4((1.0 - f.x) * (1.0 - f.y), f.x * (1.0 - f.y), (1.0 - f.x) * f.y, f.x * f.y);
  vec4 wet = vec4(step(1e-4, texture2D(uS, uv).r), step(1e-4, texture2D(uS, uv + o1).r),
                  step(1e-4, texture2D(uS, uv + o2).r), step(1e-4, texture2D(uS, uv + uPx).r));
  vec4 ww = w * (wet + 1e-5);
  float sw = ww.x + ww.y + ww.z + ww.w;
  return (texture2D(t, uv) * ww.x + texture2D(t, uv + o1) * ww.y + texture2D(t, uv + o2) * ww.z + texture2D(t, uv + uPx) * ww.w) / sw;
}
float hash13(vec3 p3){ p3 = fract(p3 * 0.1031); p3 += dot(p3, p3.zyx + 31.32); return fract((p3.x + p3.y) * p3.z); }
vec3 hash33(vec3 p3){
  p3 = fract(p3 * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yxz + 33.33);
  return fract((p3.xxy + p3.yxx) * p3.zyx);
}
// optical density -> linear reflectance
vec3 od2r(vec3 k){ return exp(-max(k, 0.0)); }

// smooth value noise (patches of cell-prone paint)
float vnoise(vec2 x){
  vec2 i = floor(x), f = x - i; f = f * f * (3.0 - 2.0 * f);
  float a = hash13(vec3(i, uPatchSeed)), b = hash13(vec3(i + vec2(1.0, 0.0), uPatchSeed));
  float c = hash13(vec3(i + vec2(0.0, 1.0), uPatchSeed)), d = hash13(vec3(i + 1.0, uPatchSeed));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

float heatAt(vec2 p){
  if (abs(uTool2.z - 4.0) > 0.5) return 0.0;
  return uTool2.w * (1.0 - smoothstep(0.0, uTool.z, length(p - uTool.xy)));
}
// a flat blade dragged along (swipe, knife)
vec2 blade(vec2 d, float R){
  vec2 dir = uTool2.xy; float sp = length(dir);
  if (sp < 1e-5) return vec2(0.0);
  vec2 n = dir / sp; vec2 pp = vec2(-n.y, n.x);
  float a = dot(d, n), b = dot(d, pp);
  float f = (1.0 - smoothstep(0.7 * R, R, abs(b))) * (1.0 - smoothstep(0.0, 0.5 * R, abs(a)));
  return dir * f * uTool.w;
}
vec2 toolVel(vec2 p){
  float type = uTool2.z;
  if (type > 6.5) {               // press (balloon): pushes the paint out from under it in every direction
    vec2 d = p - uTool.xy; float r = length(d); float R = max(uTool.z, 1.0);
    float f = (1.0 - smoothstep(0.35 * R, R, r)) * smoothstep(0.0, 0.15 * R, r);
    return d / max(r, 1e-3) * f * uTool.w;
  }
  if (type > 5.5) return blade(p - uTool.xy, max(uTool.z, 1.0));     // knife
  if (type > 4.5) {               // string: each bit of string drags the paint along its own length
    vec4 w = texture2D(uStr, p * uPx);
    vec2 v = (w.rg - 128.0 / 255.0) * (255.0 / 127.0) * STRING_VMAX;
    return v * w.b * uTool.w;
  }
  if (type < 0.5 || type > 3.5) return vec2(0.0);
  vec2 d = p - uTool.xy; float r = length(d); float R = max(uTool.z, 1.0);
  if (type < 1.5) {               // blow: radial push away from the nozzle + some of the drag
    float f = (1.0 - smoothstep(0.0, R, r)) * smoothstep(0.0, 0.12 * R, r);
    vec2 rad = d / max(r, 1e-3);
    float sp = length(uTool2.xy);
    vec2 fw = sp > 1e-4 ? uTool2.xy / sp : rad;      // moving nozzle: air mostly pushes ahead
    float ahead = sp > 1e-4 ? 0.85 : 0.0;
    return (fw * ahead + rad * (1.0 - 0.9 * ahead)) * f * uTool.w;
  } else if (type < 2.5) {        // stir / stick: drag the paint along
    float f = exp(-3.0 * r * r / (R * R));
    return uTool2.xy * f * uTool.w;
  }
  return blade(d, R);             // swipe
}

// velocity across the face between pixel centres pA -> pB (axis ax): x = gravity/tilt/spin/tool, y = Marangoni
vec2 face(vec2 pA, vec2 pB, vec2 ax){
  float mA = inB(pA), mB = inB(pB);
  vec4 sA = tx(uS, pA), sB = tx(uS, pB);
  float hA = mA * sA.r, hB = mB * sB.r;
  float hf = 0.5 * (hA + hB);
  if (hf < 1e-5) return vec2(0.0);
  float qA = mA * sA.b, qB = mB * sB.b;
  vec2 pm = 0.5 * (pA + pB);
  // turntable: centrifugal push grows with radius; the swirl term bends it into spiral arms. The push
  // varies around the circle (fixed per pour), so the spreading front breaks into spokes as it does on a
  // real spinner instead of growing as a perfect disc.
  vec2 rel = (pm - 0.5 * uRes) / (0.5 * max(uRes.x, uRes.y));
  vec2 fspin = vec2(0.0);
  if (uSpin.x > 0.0) {
    float rr = length(rel);
    float ang = atan(rel.y, rel.x);
    float spokes = vnoise(vec2((ang + 3.14159) * 3.5, rr * 2.0)) * 0.6 + vnoise(vec2((ang + 3.14159) * 9.0, rr * 4.0 + 7.0)) * 0.4;
    fspin = uSpin.x * rel * (0.25 + 1.5 * spokes * spokes) + uSpin.y * rr * vec2(-rel.y, rel.x);
  }
  float fg = -uG * (hB - hA), ft = dot(uTilt + fspin, ax);
  float f = fg + ft;
  float y = uTau / max(hf, 1e-3);
  float sc = abs(f) > 1e-9 ? max(abs(f) - y, 0.0) / abs(f) : 0.0;   // Bingham yield: thin paint stops
  float m = uK_ * hf * hf * (1.0 + 2.0 * heatAt(pm));
  float mg = min(m, 0.11 / (uG * max(hf, 1e-4)));                    // explicit-diffusion stability (upwind h can be 2x hf)
  float tv = dot(toolVel(pm), ax) * smoothstep(0.0, 0.02, hf);
  float g = (mg * fg + m * ft) * sc;
  // Marangoni: surfactant flows down its own gradient (and the surface carries it at 2x), so this is a
  // nonlinear diffusion of q with coefficient ~ 2 * M * q. Keep it inside the explicit limit, or the
  // cells feed back on themselves and the film turns to noise.
  float qm = max(0.5 * (qA + qB), max(qA, qB) * 0.5);
  float M = min(uMg * min(hf, 0.4), 0.08 / max(qm, 0.05));
  float mar = clamp(-M * (qB - qA), -0.1, 0.1);
  // blow and swipe drag the surface (shear): they ride with the Marangoni part, which the top layer
  // feels 2x and the lower film barely; stick, string, knife and press move the whole film
  float t = uTool2.z;
  if (abs(t - 2.0) < 0.5 || t > 4.5) g += tv; else mar += tv;
  return vec2(g, mar);
}
float tot(vec2 v){ return clamp(v.x + 0.3 * v.y, -UMAX, UMAX); }   // h flux: Marangoni moves the surface far more than the film

float srcW(vec4 s, vec2 p, out float d){
  d = 0.0;
  if (s.w <= 0.0) return 0.0;
  float r = length(p - s.xy) / max(s.z, 0.5);
  d = s.w * (1.0 - smoothstep(0.6, 1.0, r));
  return d / (d + 0.004);
}

// how strongly the surface paint wants to sink here: heavy on top of lighter paint
float inversion(float dTop, float dUnder){ return smoothstep(0.02, 0.25, dTop - dUnder); }

// cell nucleation, identical in every pass (same seed -> same cells).
// Cells open where silicone-loaded paint has a different colour beneath it, far more where heavy paint
// sits on lighter paint (the lighter paint rises through). They come up in patches with heavy-tailed sizes.
// Late-popping air bubbles nucleate small craters the same way.
void spawn(vec2 p, out float core, out float cid, out float qs){
  core = 0.0; cid = 0.0; qs = 0.0;
  if (uCellRate <= 0.0 && uCrater <= 0.0 && uSilSpawn <= 0.0 && uTool2.z != 4.0) return;
  vec2 pg = p + uGridOff;
  vec2 g = floor(pg / uCellGrid);
  vec3 r = hash33(vec3(g, uSeed));
  vec3 r2 = hash33(vec3(g + 71.7, uSeed + 17.31));
  float size = r.y * r.y * r.y;                               // heavy tail
  float rad = uCellR * (0.4 + 2.2 * size);
  float m = max(0.0, 0.5 * uCellGrid - rad - 0.5);
  vec2 c = (g + 0.5) * uCellGrid + (r2.xy * 2.0 - 1.0) * m - uGridOff;
  if (inB(c) < 0.5) return;
  vec4 sc = tx(uS, c);
  vec4 tc = tx(uT, c), uc = tx(uU, c);
  float contrast = length(sqrt(od2r(tc.rgb)) - sqrt(od2r(uc.rgb)));
  float inv = inversion(tx(uK, c).r, uc.a);
  float patch = vnoise(c / (uRes.x * 0.11));
  float heat = heatAt(c);
  float pCell = uCellRate * smoothstep(0.08, 0.6, sc.g) * smoothstep(0.05, 0.3, sc.r)
                          * smoothstep(0.06, 0.35, contrast) * smoothstep(0.3, 0.8, patch) * 2.5 * (0.35 + 1.3 * inv)
              // heat brings up cells on its own (lower layers rise, surface tension drops)
              + uHeatRate * heat * (0.3 + sc.g) * smoothstep(0.03, 0.2, sc.r) * (0.25 + 0.75 * smoothstep(0.03, 0.25, contrast));
  // fresh silicone (dripped or sprayed on) pops cells right where it lands, patches or not
  pCell += uSilSpawn * smoothstep(1.0, 1.35, sc.g) * smoothstep(0.03, 0.2, sc.r) * (0.4 + 0.6 * smoothstep(0.03, 0.25, contrast));
  float pCrater = uCrater * sc.a * smoothstep(0.03, 0.2, sc.r) * (1.0 - min(1.0, 2.0 * heat));
  float crater = 0.0;
  if (r.x >= pCell) {
    if (r.x >= pCell + pCrater) return;
    crater = 1.0;
    rad = uCellR * (0.3 + 0.25 * r.y);
  }
  float dd = length(p - c);
  core = 1.0 - smoothstep(rad * 0.6, rad, dd);
  cid = 0.2 + 0.8 * r.z;
  qs = crater > 0.5 ? uCellQ * 0.45 : uCellQ * (0.55 + 0.25 * r2.z + 0.6 * size) * (1.0 + 0.35 * heat);
}

// gradual sinking of heavy surface paint into lighter paint below (fraction swapped this substep)
float sinkRate(vec2 p){
  return uSink * inversion(tx(uK, p).r, tx(uU, p).a) * smoothstep(0.03, 0.2, tx(uS, p).r);
}
`;

export const VEL = COMMON + `
void main(){
  vec2 p = gl_FragCoord.xy;
  vec2 R = face(p, p + EX, EX), L = face(p - EX, p, EX);
  vec2 Up = face(p, p + EY, EY), D = face(p - EY, p, EY);
  vec2 vg = 0.5 * vec2(R.x + L.x, Up.x + D.x);
  vec2 vm = 0.5 * vec2(R.y + L.y, Up.y + D.y);
  vec2 t = vg + vm;
  float s = 1.0;
  float mx = max(abs(t.x), abs(t.y));
  if (mx > UMAX) s = UMAX / mx;
  gl_FragColor = vec4(vg * s, vm * s) * inB(p);
}
`;

export const STATE = COMMON + `
void main(){
  vec2 p = gl_FragCoord.xy;
  float mk = inB(p);
  if (mk < 0.5) { gl_FragColor = vec4(0.0); return; }
  float h  = tx(uS, p).r;
  float hR = inB(p + EX) * tx(uS, p + EX).r, hL = inB(p - EX) * tx(uS, p - EX).r;
  float hU = inB(p + EY) * tx(uS, p + EY).r, hD = inB(p - EY) * tx(uS, p - EY).r;
  float uR = tot(face(p, p + EX, EX)), uL = tot(face(p - EX, p, EX));
  float uU = tot(face(p, p + EY, EY)), uD = tot(face(p - EY, p, EY));
  float fR = uR > 0.0 ? uR * h : uR * hR;
  float fL = uL > 0.0 ? uL * hL : uL * h;
  float fU = uU > 0.0 ? uU * h : uU * hU;
  float fD = uD > 0.0 ? uD * hD : uD * h;
  float hn = max(0.0, h + fL - fR + fD - fU);

  vec4 v0 = tx(uV, p);
  vec2 vmean = v0.xy + v0.zw;
  vec4 v1 = bl(uV, p - 0.5 * vmean);
  vec4 sa = bl(uS, p - (v1.xy + v1.zw));
  float sil = sa.g, bub = sa.a;
  // surfactant rides the surface: advect, dilute where the surface stretches, diffuse, decay
  vec2 vs0 = v0.xy * 1.5 + v0.zw * 2.0;
  vec4 v2 = bl(uV, p - 0.5 * vs0);
  float q = bl(uS, p - (v2.xy * 1.5 + v2.zw * 2.0)).b;
  vec4 vR = tx(uV, p + EX), vL = tx(uV, p - EX), vU = tx(uV, p + EY), vD = tx(uV, p - EY);
  float div = 0.5 * ((vR.x * 1.5 + vR.z * 2.0) - (vL.x * 1.5 + vL.z * 2.0) + (vU.y * 1.5 + vU.w * 2.0) - (vD.y * 1.5 + vD.w * 2.0));
  float qc = tx(uS, p).b;
  float lap = inB(p + EX) * tx(uS, p + EX).b + inB(p - EX) * tx(uS, p - EX).b + inB(p + EY) * tx(uS, p + EY).b + inB(p - EY) * tx(uS, p - EY).b - 4.0 * qc;
  q = clamp((q * clamp(1.0 - 0.5 * div, 0.8, 1.2) + uQDiff * lap) * uQDecay, 0.0, 1.5);
  // fresh silicone spreads into the paint (relaxes back to ordinary cell agent); the tool adds more
  if (sil > 1.0) sil = 1.0 + (sil - 1.0) * uSilFade;
  if (uSil.w > 0.0) {
    float fs = 1.0 - smoothstep(0.4 * uSil.z, uSil.z, length(p - uSil.xy));
    sil = min(1.6, sil + uSil.w * fs);
    if (uSil.w > 0.2) q = min(1.5, q + 0.5 * min(uSil.w, 1.0) * fs * smoothstep(0.03, 0.15, hn));   // a drop lowers the surface tension where it lands (a mist is too fine to)
  }
  // air bubbles rise and pop: faster in thin paint, very fast under the torch
  bub *= clamp(1.0 - uPop * (0.4 + 1.6 * (1.0 - smoothstep(0.05, 0.5, hn))) - 0.06 * heatAt(p), 0.0, 1.0);

  for (int i = 0; i < 4; i++) {
    float d; float w = srcW(uSrc[i], p, d);
    if (d > 0.0) {
      hn += d;
      sil = mix(sil, uSrcC[i].a, w);
      bub = mix(bub, uSrcN[i].w, w);
      q *= 1.0 - w;
    }
  }
  float core, cid, qs; spawn(p, core, cid, qs);
  if (core > 0.0) { q = min(1.5, max(q, qs * core)); bub *= 1.0 - core; }
  gl_FragColor = vec4(hn, sil, q, clamp(bub, 0.0, 1.0));
}
`;

// MacCormack advection for the colour fields (keeps pour boundaries crisp).
// Pass A (predictor):  F^ = F(x - v)             (midpoint departure, bilinear)
// Pass B (corrector):  F' = F^ + (F - F^(x + v)) / 2, clamped to the departure neighbourhood of F
// uW: velocity weights  v = V.xy * uW.x + V.zw * uW.y   (surface 1.5 / 2, lower film 0.55 / 0.25)
export const ADV = COMMON + `
uniform sampler2D uF;
uniform vec2 uW;
vec2 vel(vec4 v){ return v.xy * uW.x + v.zw * uW.y; }
void main(){
  vec2 p = gl_FragCoord.xy;
  vec2 v0 = vel(tx(uV, p));
  vec2 v1 = vel(bl(uV, p - 0.5 * v0));
  gl_FragColor = blw(uF, p - v1);
}
`;

const MCC = `
uniform sampler2D uF, uFh;
uniform vec2 uW;
vec2 vel(vec4 v){ return v.xy * uW.x + v.zw * uW.y; }
vec4 maccormack(vec2 p){
  vec2 v0 = vel(tx(uV, p));
  vec2 v1 = vel(bl(uV, p - 0.5 * v0));
  vec2 dep = clamp(p - v1, vec2(0.5), uRes - 0.5);
  vec4 fh = tx(uFh, p);
  // dry texels hold no colour: skip the correction there, and keep them out of the limiter
  if (tx(uS, p).r < 1e-4) return fh;
  vec4 back = blw(uFh, p + v1);
  vec4 r = fh + 0.5 * (tx(uF, p) - back);
  vec2 q = dep - 0.5; vec2 i = floor(q);
  vec2 uv = (i + 0.5) * uPx;
  vec2 o1 = vec2(uPx.x, 0.0), o2 = vec2(0.0, uPx.y);
  vec4 lo = vec4(1e9), hi = vec4(-1e9);
  vec4 a = texture2D(uF, uv), b = texture2D(uF, uv + o1), c = texture2D(uF, uv + o2), d = texture2D(uF, uv + uPx);
  if (texture2D(uS, uv).r >= 1e-4) { lo = min(lo, a); hi = max(hi, a); }
  if (texture2D(uS, uv + o1).r >= 1e-4) { lo = min(lo, b); hi = max(hi, b); }
  if (texture2D(uS, uv + o2).r >= 1e-4) { lo = min(lo, c); hi = max(hi, c); }
  if (texture2D(uS, uv + uPx).r >= 1e-4) { lo = min(lo, d); hi = max(hi, d); }
  if (hi.x < lo.x) return fh;
  return clamp(r, lo, hi);
}
`;

export const TOP = COMMON + MCC + `
void main(){
  vec2 p = gl_FragCoord.xy;
  vec4 t = maccormack(p);
  vec4 uo = tx(uU, p);
  // heavy surface paint slowly sinks: the lighter paint below takes its place
  t.rgb = mix(t.rgb, uo.rgb, sinkRate(p));
  for (int i = 0; i < 4; i++) {
    float d; float w = srcW(uSrc[i], p, d);
    if (d > 0.0) {
      // a thin coat (opacity < 1) lets the buried colour show through
      vec3 target = mix(uo.rgb, uSrcC[i].rgb, uSrcM[i].z);
      t.rgb = mix(t.rgb, target, w); t.a *= 1.0 - w;
    }
  }
  float core, cid, qs; spawn(p, core, cid, qs);
  if (core > 0.0) {
    t.rgb = mix(t.rgb, uo.rgb, core * 0.9);       // the lower paint rises through
    if (core > 0.5) t.a = cid;
  }
  gl_FragColor = t * inB(p);
}
`;

export const BOT = COMMON + MCC + `
void main(){
  vec2 p = gl_FragCoord.xy;
  vec4 u = maccormack(p);
  float hOld = tx(uS, p).r;
  vec3 tOld = tx(uT, p).rgb;
  float dTop = tx(uK, p).r;
  // sinking: the heavy surface paint takes the lower paint's place
  float sr = sinkRate(p);
  u.rgb = mix(u.rgb, tOld, sr); u.a = mix(u.a, dTop, sr);
  for (int i = 0; i < 4; i++) {
    float d; float w = srcW(uSrc[i], p, d);
    if (d > 0.0) {
      if (hOld < 0.01) {
        // onto bare board: a glaze has nothing but the board beneath it
        u.rgb = mix(u.rgb, mix(uSrcC[i].rgb, uBoardOD, uSrcN[i].z), w);
        u.a = mix(u.a, uSrcN[i].x, w);
      } else {
        // bury the old top under fresh paint (but not paint of the same colour as the stream)
        float k = w * uSrcM[i].y * clamp(length(sqrt(od2r(tOld)) - sqrt(od2r(uSrcC[i].rgb))) * 4.0, 0.0, 1.0);
        u.rgb = mix(u.rgb, tOld, k);
        u.a = mix(u.a, dTop, k);
      }
    }
  }
  // a cell: lighter paint rose to the top, so the heavier top paint is now underneath
  float core, cid, qs; spawn(p, core, cid, qs);
  if (core > 0.0) { u.rgb = mix(u.rgb, tOld, core * 0.9); u.a = mix(u.a, dTop, core * 0.9); }
  gl_FragColor = u * inB(p);
}
`;

// surface material: density, metallic, iridescent, glaze — rides with the surface
export const MAT = COMMON + `
void main(){
  vec2 p = gl_FragCoord.xy;
  vec4 v0 = tx(uV, p);
  vec2 vs = v0.xy * 1.5 + v0.zw * 2.0;
  vec4 v1 = bl(uV, p - 0.5 * vs);
  vec4 k = blw(uK, p - (v1.xy * 1.5 + v1.zw * 2.0));
  float dUnder = tx(uU, p).a;
  k.r = mix(k.r, dUnder, sinkRate(p));
  for (int i = 0; i < 4; i++) {
    float d; float w = srcW(uSrc[i], p, d);
    if (d > 0.0) k = mix(k, vec4(uSrcN[i].x, uSrcM[i].x, uSrcN[i].y, uSrcN[i].z), w);
  }
  float core, cid, qs; spawn(p, core, cid, qs);
  if (core > 0.0) { float c = core * 0.9; k.r = mix(k.r, dUnder, c); k.gba *= 1.0 - c; }
  gl_FragColor = k * inB(p);
}
`;

// resample a field into a new resolution (bilinear in uv space)
export const RESAMPLE = `
precision highp float;
uniform sampler2D uSrcT;
uniform vec2 uSrcRes, uDstRes;
void main(){
  vec2 uv = gl_FragCoord.xy / uDstRes;
  vec2 q = uv * uSrcRes - 0.5; vec2 i = floor(q); vec2 f = q - i;
  vec2 px = 1.0 / uSrcRes;
  vec2 a0 = (i + 0.5) * px;
  vec4 a = texture2D(uSrcT, a0), b = texture2D(uSrcT, a0 + vec2(px.x, 0.0));
  vec4 c = texture2D(uSrcT, a0 + vec2(0.0, px.y)), d = texture2D(uSrcT, a0 + px);
  gl_FragColor = mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
`;

export const COPY = `
precision highp float;
uniform sampler2D uSrcT;
uniform vec2 uDstRes;
void main(){ gl_FragColor = texture2D(uSrcT, gl_FragCoord.xy / uDstRes); }
`;

export const RENDER = `
precision highp float;
uniform sampler2D uS, uT, uU, uK;
uniform vec2 uRes, uPx;
uniform float uRound;
uniform vec2 uCanvas;
uniform vec3 uView;        // sim px per canvas px, centre.xy (sim px)
uniform float uExport;     // 1: board fills the target, transparent outside a round board
uniform float uGloss, uBump, uLight, uLace, uSparkle, uWet;
uniform vec3 uBoard, uBg;  // sRGB
uniform vec4 uCursor;      // tool ring: centre.xy (sim px), radius (sim px), alpha

vec4 bl(sampler2D t, vec2 p){
  p = clamp(p, vec2(0.5), uRes - 0.5);
  vec2 q = p - 0.5; vec2 i = floor(q); vec2 f = q - i;
  vec2 uv = (i + 0.5) * uPx;
  vec4 a = texture2D(t, uv), b = texture2D(t, uv + vec2(uPx.x, 0.0));
  vec4 c = texture2D(t, uv + vec2(0.0, uPx.y)), d = texture2D(t, uv + uPx);
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
// bilinear over wet texels only
vec4 blT(sampler2D t, vec2 p){
  p = clamp(p, vec2(0.5), uRes - 0.5);
  vec2 q = p - 0.5; vec2 i = floor(q); vec2 f = q - i;
  vec2 uv = (i + 0.5) * uPx;
  vec2 o1 = vec2(uPx.x, 0.0), o2 = vec2(0.0, uPx.y);
  vec4 w = vec4((1.0 - f.x) * (1.0 - f.y), f.x * (1.0 - f.y), (1.0 - f.x) * f.y, f.x * f.y);
  vec4 wet = vec4(step(1e-4, texture2D(uS, uv).r), step(1e-4, texture2D(uS, uv + o1).r),
                  step(1e-4, texture2D(uS, uv + o2).r), step(1e-4, texture2D(uS, uv + uPx).r));
  vec4 ww = w * (wet + 1e-5);
  float sw = ww.x + ww.y + ww.z + ww.w;
  return (texture2D(t, uv) * ww.x + texture2D(t, uv + o1) * ww.y + texture2D(t, uv + o2) * ww.z + texture2D(t, uv + uPx) * ww.w) / sw;
}
float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec3 od2r(vec3 k){ return exp(-max(k, 0.0)); }
vec3 toLin(vec3 c){ return pow(max(c, 0.0), vec3(2.2)); }
// signed distance (sim px) from the board edge, negative inside
float boardSD(vec2 p){
  if (uRound > 0.5) return length(p - 0.5 * uRes) - 0.5 * uRes.x;
  vec2 d = abs(p - 0.5 * uRes) - 0.5 * uRes;
  return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
}
float hgt(vec2 p){ float h = bl(uS, p).r; return log(1.0 + 7.0 * h) / 7.0; }
// displayed reflectance of the paint at p: the surface, plus the paint below seen through a glaze (densities add)
vec3 paintAt(vec2 p){
  vec3 kt = blT(uT, p).rgb, ku = blT(uU, p).rgb;
  float glaze = clamp(blT(uK, p).a, 0.0, 1.0);
  return od2r(kt + glaze * ku);
}
float luma(vec3 c){ return dot(c, vec3(0.2126, 0.7152, 0.0722)); }

void main(){
  vec2 fc = gl_FragCoord.xy;
  vec2 sp; float pxs;
  if (uExport > 0.5) { pxs = uRes.x / uCanvas.x; sp = fc * pxs; }
  else { pxs = uView.x; sp = (fc - 0.5 * uCanvas) * pxs + uView.yz; }

  float sd = boardSD(sp);
  float mask = clamp(0.5 - sd / pxs, 0.0, 1.0);

  vec3 L = normalize(vec3(cos(uLight), sin(uLight), 1.25));
  // table + soft drop shadow
  vec2 so = sp + L.xy * uRes.x * 0.012;
  float sdS = boardSD(so);
  float shadow = 1.0 - 0.55 * exp(-max(sdS, 0.0) / (uRes.x * 0.025));
  vec3 bg = toLin(uBg) * shadow;

  vec3 col = bg;
  vec3 boardC = bg;
  if (mask > 0.0) {
    vec2 spc = clamp(sp, vec2(0.5), uRes - 0.5);
    vec4 s = bl(uS, spc);
    float h = s.r;
    float e = max(1.0, pxs);
    // relief from a slightly wide stencil: smooth levelled paint, cell dimples, no hairline ridges
    float e2 = e * 2.5;
    float gx = 0.5 * ((hgt(spc + vec2(e, 0.0)) - hgt(spc - vec2(e, 0.0))) / (2.0 * e) + (hgt(spc + vec2(e2, 0.0)) - hgt(spc - vec2(e2, 0.0))) / (2.0 * e2));
    float gy = 0.5 * ((hgt(spc + vec2(0.0, e)) - hgt(spc - vec2(0.0, e))) / (2.0 * e) + (hgt(spc + vec2(0.0, e2)) - hgt(spc - vec2(0.0, e2))) / (2.0 * e2));
    vec3 n = normalize(vec3(-gx * uBump * 60.0, -gy * uBump * 60.0, 1.0));

    float cx = (bl(uT, spc + vec2(e, 0.0)).a - bl(uT, spc - vec2(e, 0.0)).a) / (2.0 * e);
    float cy = (bl(uT, spc + vec2(0.0, e)).a - bl(uT, spc - vec2(0.0, e)).a) / (2.0 * e);
    float rim = smoothstep(0.05, 0.3, length(vec2(cx, cy)) * max(1.0, pxs * 0.7));
    // colour edges (in a roughly perceptual space): lacing needs one, and they steer the metallic flakes
    vec3 px1 = sqrt(paintAt(spc + vec2(e, 0.0))), px0 = sqrt(paintAt(spc - vec2(e, 0.0)));
    vec3 py1 = sqrt(paintAt(spc + vec2(0.0, e))), py0 = sqrt(paintAt(spc - vec2(0.0, e)));
    float edge = max(length(px1 - px0), length(py1 - py0));
    rim *= smoothstep(0.03, 0.18, edge);

    vec3 paint = paintAt(spc);
    vec4 mat = blT(uK, spc);
    float metal = clamp(mat.g, 0.0, 1.0), irid = clamp(mat.b, 0.0, 1.0);
    paint *= 1.0 - uLace * rim * 0.72;

    float diff = 0.84 + 0.22 * dot(n, L);
    vec3 H = normalize(L + vec3(0.0, 0.0, 1.0));
    float ndh = max(dot(n, H), 0.0);
    float gloss = uGloss * uWet;
    float spec = pow(ndh, mix(10.0, 180.0, gloss)) * gloss * 1.1;
    float sheen = pow(ndh, 5.0) * 0.008 * gloss;     // lighting is in linear light: keep broad terms small or darks wash out

    // metallic flakes lie along the flow: the flow leaves colour streaks, so the streak direction
    // (along the colour isolines) is the flake direction. Kajiya–Kay sheen along it, flakes stretched along it.
    vec2 cg = vec2(luma(px1) - luma(px0), luma(py1) - luma(py0));
    float cgl = length(cg);
    vec2 fdir = cgl > 1e-5 ? vec2(-cg.y, cg.x) / cgl : vec2(1.0, 0.0);
    float aligned = smoothstep(0.01, 0.08, cgl);
    float th = dot(H.xy, fdir);
    float aniso = pow(sqrt(max(0.0, 1.0 - th * th)), 60.0) * aligned;
    vec2 fq = vec2(dot(spc, fdir), dot(spc, vec2(-fdir.y, fdir.x)));
    vec2 fcell = mix(floor(spc * 2.3), floor(fq * vec2(0.8, 3.2)), aligned);
    float fl = hash12(fcell);
    float flick = hash12(fcell + floor(uLight * 3.0));
    float sparkle = step(1.0 - 0.06 * (metal + irid) * uSparkle, fl) * (0.4 + 0.6 * flick);

    // iridescent / interference paint: thin-film colour that shifts with the light and the surface angle
    // the viewing angle changes across the board (seen from a finite distance), and every ripple tilts it
    vec2 relB = (spc - 0.5 * uRes) / max(uRes.x, uRes.y);
    float phase = 0.35 * uLight + 1.4 * length(relB - 0.35 * L.xy) + 5.0 * dot(n.xy, vec2(0.8, 0.6)) + 1.8 * h;
    vec3 iridC = 0.5 + 0.5 * cos(6.2831 * (phase + vec3(0.0, 0.33, 0.67)));
    iridC *= iridC;   // to linear light

    vec3 specCol = mix(vec3(1.0), paint * 1.7 + 0.06, metal);
    specCol = mix(specCol, iridC * 1.5, irid);
    // metallic: darker diffuse, bright tinted highlights; iridescent: a coloured glow over the base
    vec3 base = paint * mix(1.0, 0.55 + 0.75 * pow(ndh, 3.0), metal * 0.8);
    base = mix(base, base * 0.5 + iridC * (0.3 + 0.5 * pow(ndh, 2.0)) * (0.35 + 0.65 * luma(paint)), irid * 0.85);
    vec3 wetPaint = base * diff + specCol * (spec + sheen)
                  + (metal + irid) * aniso * 0.35 * mix(paint * 1.6 + 0.05, iridC, irid)
                  + sparkle * mix(paint + 0.3, iridC, irid) * 0.9;

    // air bubbles: little glassy domes, visible when zoomed in
    float bub = s.a;
    if (bub > 0.002) {
      vec2 bc = floor(spc / 1.6);
      vec3 hb = vec3(hash12(bc), hash12(bc + 7.1), hash12(bc + 3.3));
      if (hb.x < bub * 0.35) {
        vec2 lp = (fract(spc / 1.6) - 0.5) * 1.6 - (hb.yz - 0.5) * 0.5;
        float br = 0.25 + 0.35 * hb.y;
        float dist = length(lp) / br;
        float vis = 1.0 - smoothstep(0.35, 0.8, pxs);   // only when zoomed in past 1:1
        float ring = (1.0 - smoothstep(0.8, 1.0, dist)) * smoothstep(0.5, 0.9, dist);
        float hl = 1.0 - smoothstep(0.0, 0.35, length(lp / br + L.xy * 0.4));
        wetPaint = mix(wetPaint, wetPaint * 0.7, ring * vis * 0.8) + hl * vis * 0.25 * gloss;
      }
    }

    float alpha = smoothstep(0.0015, 0.03, h);
    float weave = 0.5 + 0.5 * sin(spc.x * 2.1) * sin(spc.y * 2.1);
    float grain = hash12(floor(spc * 1.7));
    vec3 boardCol = toLin(uBoard) * (0.955 + 0.03 * weave + 0.02 * grain);
    vec3 c = mix(boardCol, wetPaint, alpha);
    boardC = c;
    col = mix(bg, c, mask);
  }
  float a = 1.0;
  if (uExport > 0.5) { a = mask; col = boardC; }
  col = pow(clamp(col, 0.0, 1.0), vec3(1.0 / 2.2));
  if (uExport < 0.5 && uCursor.w > 0.0) {
    float dr = abs(length(sp - uCursor.xy) - uCursor.z) / pxs;
    col = mix(col, vec3(0.0), uCursor.w * 0.55 * (1.0 - smoothstep(1.0, 2.4, dr)));
    col = mix(col, vec3(1.0), uCursor.w * 0.9 * (1.0 - smoothstep(0.3, 1.1, dr)));
  }
  gl_FragColor = vec4(col, a);
}
`;
