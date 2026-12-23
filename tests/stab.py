# Instability probe: per-substep physics of a given resolution, measured on a small board.
# usage: stab.py technique res secs json-overrides
import sys, json
from playwright.sync_api import sync_playwright
tech, res, secs = sys.argv[1], int(sys.argv[2]), float(sys.argv[3]); ov = json.loads(sys.argv[4]) if len(sys.argv) > 4 else {}
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    pg = b.new_page(viewport={'width': 900, 'height': 700})
    s = dict(res=res); s.update(ov)
    pg.route('**/kit/*', lambda r: r.abort())   # the plain panel: these tests press its buttons
    pg.add_init_script("localStorage.setItem('chysis.seen','1'); localStorage.setItem('chysis.settings.v1', JSON.stringify(%s));" % json.dumps(s))
    pg.goto('http://localhost:8765/index.html'); pg.wait_for_function('window.chysis')
    pg.evaluate("window.chysis.paused = true; window.chysis.runTechnique(%s); window.chysis.paused = true" % json.dumps(tech))
    probe = """(() => { const s = window.chysis.sim, f = s.readField('S'), w = s.w, h = s.h; let cb = 0, n = 0, hm = 0, qm = 0, nan = 0;
      for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = (y * w + x) * 4; const v = f[i];
        if (!isFinite(v)) { nan++; continue; } hm = Math.max(hm, v); qm = Math.max(qm, f[i + 2]);
        if (v > 0.01) { const a = (f[i - 4] + f[i + 4] + f[i - 4 * w] + f[i + 4 * w]) / 4; cb += Math.abs(v - a) / v; n++; } }
      return { rough: +(cb / Math.max(1, n)).toFixed(4), hmax: +hm.toFixed(3), qmax: +qm.toFixed(3), nan, step: s.stepCount }; })()"""
    t = 0
    while t < secs:
        pg.evaluate("window.chysis.simSeconds(1)"); t += 1
        print(t, pg.evaluate(probe), flush=True)
    url = pg.evaluate("""(() => { const img = window.chysis.sim.exportPixels(1, window.chysis.look()); const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; c.getContext('2d').putImageData(new ImageData(img.data, img.width, img.height), 0, 0); return c.toDataURL(); })()""")
    import base64; open('/tmp/stab.png', 'wb').write(base64.b64decode(url.split(',')[1]))
    b.close()
