/* Chysis on snicker-kit, the shared snicker02 desktop controls (loaded from the site root). Each panel section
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
  const ICONS = { pour: 'sparkle', tool: 'brush', cup: 'layers', paint: 'detail', tilt: 'warp', look: 'light', file: 'render' };
  const sections = [...document.querySelectorAll('#panel > .sec')].map((s) => ({
    id: s.dataset.sec, title: s.querySelector(':scope > h2').textContent.trim(), icon: ICONS[s.dataset.sec] || 'dot', el: s
  }));
  const kit = window.SnickerKit.create({
    app: 'Chysis', version: '2.0.1',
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
  setTimeout(() => C.fit(), 60);
}
(function wait(n) { if (window.chysisKit || n > 200) start(); else setTimeout(() => wait(n + 1), 25); })(0);
