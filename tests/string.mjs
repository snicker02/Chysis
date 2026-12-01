// Unit tests for the follow-the-leader string and its rasteriser.
import { PourString, rasterizeString, makeStringField, STRING_VMAX } from '../engine/string.js';
let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log('FAIL', m); } else console.log('ok  ', m); };
const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;

// a sinusoid, tail at x=100, head at x=300
const pts = [];
for (let x = 100; x <= 300; x += 1) pts.push([x, 200 + 30 * Math.sin((x - 100) / 200 * Math.PI * 3)]);
const s = new PourString();
ok(s.lay(pts), 'lays');
const L0 = s.length;
ok(L0 > 200, 'length is the arc length (' + L0.toFixed(1) + ')');
ok(!s.lay([[0, 0], [0.5, 0]]) && !s.active, 'too-short string rejected');
s.lay(pts);

// grabbing near the head keeps orientation; far away grabs nothing
ok(!s.grab([500, 500], 10), 'no grab far from the ends');
ok(s.grab([302, 201], 10) && near(s.head()[0], 300), 'grab head keeps orientation');

// pull the head straight right by 120 px in small steps
const tail0 = s.tail();
for (let k = 0; k < 60; k++) s.pullTo([300 + (k + 1) * 2, s.head()[1]]);
ok(near(s.head()[0], 420, 1e-6), 'head follows the pull');
const pl = s.polyline();
let len = 0; for (let i = 1; i < pl.length; i++) len += Math.hypot(pl[i][0] - pl[i - 1][0], pl[i][1] - pl[i - 1][1]);
ok(near(len, L0, 0.5), 'string length conserved (' + len.toFixed(2) + ' vs ' + L0.toFixed(2) + ')');
// follow-the-leader: the tail has moved along the old curve, i.e. it is still ON the original sinusoid
const t = s.tail();
const onCurve = Math.abs(t[1] - (200 + 30 * Math.sin((t[0] - 100) / 200 * Math.PI * 3)));
ok(t[0] > tail0[0] + 20 && onCurve < 0.5, 'tail slid along its own path (x ' + tail0[0].toFixed(1) + ' -> ' + t[0].toFixed(1) + ', off-curve ' + onCurve.toFixed(3) + ')');

// grab the tail: the string turns around
const oldHead = s.head();
ok(s.grab(s.tail(), 5), 'grab tail');
ok(near(s.tail()[0], oldHead[0], 1e-6) && near(s.tail()[1], oldHead[1], 1e-6), 'tail grab reverses the string');
ok(near(s.length, L0, 0.5), 'length still conserved after reversing');

// long pulls prune the track but keep the string
for (let k = 0; k < 400; k++) s.pullTo([s.head()[0] - 2, 100]);
const pl2 = s.polyline(); let len2 = 0; for (let i = 1; i < pl2.length; i++) len2 += Math.hypot(pl2[i][0] - pl2[i - 1][0], pl2[i][1] - pl2[i - 1][1]);
ok(near(len2, L0, 0.5) && s.track.length < 600, 'pruned track, length kept (' + s.track.length + ' pts)');

// rasteriser: a horizontal string pulled right at 0.25 px/substep
const F = makeStringField(64, 64);
const line = [[20, 64], [100, 64]];
ok(rasterizeString(F, line, 0.25, 8), 'rasterises');
const k = 32 * 64 + 30;                       // field cell on the string (sim 61, 65)
const vx = (F.data[k * 4] - 128) / 127 * STRING_VMAX, vy = (F.data[k * 4 + 1] - 128) / 127 * STRING_VMAX;
ok(near(vx, 0.25, 0.005) && near(vy, 0, 0.005) && F.data[k * 4 + 2] === 255, 'velocity along the string, full weight on it (' + vx.toFixed(3) + ', ' + vy.toFixed(3) + ')');
const far = 50 * 64 + 30;
ok(F.data[far * 4 + 2] === 0 && F.data[far * 4] === 128, 'nothing far from the string');
ok(rasterizeString(F, line, 0, 8) && F.data[k * 4 + 2] === 0 && F.data[k * 4] === 128, 'standing still clears the field');
ok(!rasterizeString(F, line, 0, 8), 'no upload needed when already clear');
rasterizeString(F, line, 9, 8);
ok(F.data[k * 4] === 255, 'speed clamps to STRING_VMAX');
process.exit(fails ? 1 : 0);
