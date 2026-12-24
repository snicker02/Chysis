/* Chysis on snicker-kit, the shared snicker02 desktop controls (its own copy in kit/, with the Simple / My setup / Full setups). Each panel section
   becomes a kit section (a floating palette on desktop, a tab on phones); the kit turns its sliders, toggles, lists
   and colours into compact fields that drive the original inputs, so main.js keeps working as it is.
   MIT License, Copyright (c) 2026 Brad Stefanov (snicker02) */
const $ = (id) => document.getElementById(id);
// shared by the kit glue files: fit a rendered canvas to the size picked in the kit's Export panel and save it
function skFit(src, w, h, smooth) {
  if (src.width === w && src.height === h) return src;
  let cur = src, cw = src.width, ch = src.height;
  if (smooth !== false) {
    while (cw / 2 >= w && ch / 2 >= h) {
      const t = document.createElement('canvas'); t.width = Math.round(cw / 2); t.height = Math.round(ch / 2);
      const g = t.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(cur, 0, 0, t.width, t.height);
      cur = t; cw = t.width; ch = t.height;
    }
  }
  const out = document.createElement('canvas'); out.width = w; out.height = h;
  const g = out.getContext('2d'); g.imageSmoothingEnabled = smooth !== false; g.imageSmoothingQuality = 'high';
  g.drawImage(cur, 0, 0, w, h);
  return out;
}
function skSave(canvas, o, base) {
  return new Promise((res, rej) => canvas.toBlob((b) => {
    if (!b) { rej(new Error('encode failed')); return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = base + '.' + o.ext;
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); res();
  }, o.mime, o.quality));
}

function start() {
  if (!window.SnickerKit) {
    document.body.insertAdjacentHTML('afterbegin', '<p style="padding:30px;font:15px system-ui;color:#ddd;background:#111;margin:0">The shared controls (snicker-kit.js) did not load from snicker02.github.io.</p>');
    return;
  }
  const C = window.chysisKit;
  // the kit's Export menu covers the PNG size, Shelf and Reset buttons of the old Export section
  const park = document.createElement('div'); park.hidden = true; document.body.append(park);
  park.append($('pngScale').closest('.row'), $('bShelf2').closest('.row'), $('bReset2').closest('.row'));
  const fileSec = document.querySelector('.sec[data-sec="file"]');
  fileSec.querySelector('h2').textContent = 'Video & settings';
  fileSec.append(document.querySelector('#panel > .credit'));
  // what Simple and My setup show: every control keeps its own name, and the buttons and lists get one here
  document.querySelectorAll('#panel input, #panel select').forEach((n) => { if (n.dataset.k || n.id) n.dataset.lv = n.dataset.k || n.id; });
  const G = C.pic, B = G.btn, on = 'On the board', TOOLS = 'Tools', TOP = 'Top bar';
  const row = (...bs) => { const d = document.createElement('div'); d.className = 'row'; for (const [t, fn] of bs) { const b = document.createElement('button'); b.type = 'button'; b.className = 'wide'; b.textContent = t; b.addEventListener('click', fn); d.append(b); } return d; };
  const item = (n, id, label) => { if (n) { n.dataset.item = id; n.dataset.itemLabel = label; } };
  const pr = row(['Pours as pictures…', () => G.pours.open()]), cr = row(['Colors as pictures…', () => G.colors.open()]);
  $('techs').before(pr); $('palList').before(cr);
  item(pr, 'pours.pictures', 'Pours as pictures'); item(cr, 'colors.pictures', 'Colors as pictures');
  item($('techs'), 'pour.techs', 'Techniques'); item($('bSurprise2'), 'pour.surprise', 'Surprise me'); item($('bPattern'), 'pour.pattern', 'Pour the pattern'); item($('bBase2').closest('.row'), 'pour.base', 'Base coat');
  item($('toolNote'), 'tool.note', 'About the tool'); item($('bLift').closest('.row'), 'tool.lift', 'Lift string');
  item($('bPalRand').closest('.row'), 'cup.random', 'Random palette'); item($('irisRow'), 'cup.iris', 'Iris gradients'); item($('palList'), 'cup.list', 'The paints'); item($('bAddColor').closest('.row'), 'cup.add', 'Add a color, from an image'); item($('bRefill2'), 'cup.refill', 'Refill cup');
  item($('tiltPad'), 'tilt.pad', 'Tilt pad'); item($('bLevel').closest('.row'), 'tilt.rock', 'Level, Rock'); item($('bSpin').closest('.row'), 'tilt.spin', 'Turntable');
  item($('bApplyRes').closest('.row'), 'look.apply', 'Apply shape and detail'); item($('bRec2').closest('.row'), 'rec.go', 'Record'); item($('recNote'), 'rec.note', 'About recording'); item($('bSaveSet').closest('.row'), 'set.file', 'Save and load settings');
  document.querySelectorAll('#panel h3.sub2').forEach((n) => { n.dataset.with = 'patSel patSize patWidth patAngle patFresh patRock pour.pattern'; });
  const toolItems = [...document.querySelectorAll('#tools button')].map((b) => ({ id: 'tool.' + b.dataset.tool, label: b.querySelector('span').textContent, group: TOOLS, tip: b.title.replace(/ \(\d\)$/, ''), els: [b] }));
  const levels = {
    simple: ['top.undo', 'top.export', 'bar.pours', 'bar.colors', 'bar.again', 'bar.surprise', 'bar.play', 'bar.view', 'tool.pour', 'tool.swipe', 'tool.blow', 'tool.torch', 'tool.tilt'],
    labels: { export: 'Save' },
    save: async () => {
      const z = C.size(), s = Math.min(4, 3072 / Math.max(z[0], z[1])); kit.toast('Saving…'); await new Promise((r) => setTimeout(r, 40));
      try { const c = C.render(s); await skSave(c, { ext: 'png', mime: 'image/png' }, 'chysis'); kit.toast('Saved ' + c.width + ' × ' + c.height); } catch (e) { kit.toast('Saving did not work: ' + e.message); }
    },
    items: [
      { id: 'bar.pours', label: 'Pours', group: on, tip: 'Every pour as a picture', els: [B.pours] },
      { id: 'bar.colors', label: 'Colors', group: on, tip: 'Palettes as pictures', els: [B.colors] },
      { id: 'bar.again', label: 'Pour again', group: on, tip: 'The same pour, a new result', els: [B.again] },
      { id: 'bar.surprise', label: 'Surprise me', group: on, tip: 'New colors and a new pour', els: [B.surprise] },
      { id: 'bar.play', label: 'Pause', group: on, tip: 'Stop or start the paint', els: [B.play] },
      { id: 'bar.view', label: 'Reset view', group: on, tip: 'Shows once you have moved', els: [B.view] },
      { id: 'cup.gauge', label: 'Cup', group: on, tip: 'What is left in it, and refill', els: [$('cupgauge')] },
      { id: 'hint', label: 'Hint', group: on, tip: 'What the tool does and the keys', els: [$('hint')] },
      { id: 'fit', label: 'Fit button', group: on, tip: 'In the corner', els: [$('bFit')] },
      ...toolItems,
      { id: 'top.play', label: 'Pause', group: TOP, els: [$('bPause')] }, { id: 'top.clear', label: 'Clear', group: TOP, tip: 'Clean board', els: [$('bClear')] },
      { id: 'top.base', label: 'Base coat', group: TOP, els: [$('bBase')] }, { id: 'top.rec', label: 'Record', group: TOP, tip: 'Records the board as video', els: [$('bRec')] }
    ],
    note: false,
    onChange: () => { if (window.__kit) C.shown(); }
  };
  const ICONS = { pour: 'sparkle', tool: 'brush', cup: 'layers', paint: 'detail', tilt: 'warp', look: 'light', file: 'render' };
  const sections = [...document.querySelectorAll('#panel > .sec')].map((s) => ({
    id: s.dataset.sec, title: s.querySelector(':scope > h2').textContent.trim(), icon: ICONS[s.dataset.sec] || 'dot', el: s
  }));
  const kit = window.SnickerKit.create({
    app: 'Chysis', version: '2.1.0', levels,
    viewer: $('view'),
    sections,
    presets: false,
    history: { undo: () => C.undo(), redo: () => {}, state: () => ({ undo: C.canUndo(), redo: false }), keys: false },
    actions: {
      random: () => $('bSurprise').click(),
      reset: () => $('bReset').click(),
      shelf: window.SnickerShelf ? () => $('bShelf').click() : null
    },
    export: {
      formats: ['png', 'jpg', 'webp'], maxSize: 8192,
      source: () => C.size(),
      run: async (o) => {
        const [w, h] = C.size();
        const s = Math.max(1, Math.min(4, Math.ceil(Math.max(o.w / w, o.h / h) - 1e-6)));
        try { await skSave(skFit(C.render(s), o.w, o.h), o, 'chysis'); kit.toast('Saved ' + o.w + ' × ' + o.h); }
        catch (e) { kit.toast('Export failed: ' + e.message); }
      }
    },
    keys: [['1 … 0', 'Pick a tool'], ['Space', 'Pause / resume'], ['Ctrl+Z', 'Undo the last pour or stroke'], ['C', 'Clean board'], ['B', 'Base coat'], ['S', 'Surprise'], ['R', 'Refill the cup'], ['F', 'Fit the board'], ['P', 'Quick PNG (2×)']],
    about: 'Acrylic paint pouring: pick a technique under Pour, or pour, flip, swipe, blow, torch and tilt by hand with the tools on the left of the board. Cells, lacing and metallics come from the paint and the colours in the cup. Created with help from Claude AI.'
  });
  window.__kit = kit;
  kit.addTop($('bPause')); kit.addTop($('bClear')); kit.addTop($('bBase')); kit.addTop($('bRec'));
  kit.syncHistory();
  $('topbar').hidden = true; $('main').hidden = true;
  setTimeout(() => { C.fit(); C.shown(); }, 60);
}
(function wait(n) { if (window.chysisKit || n > 200) start(); else setTimeout(() => wait(n + 1), 25); })(0);
