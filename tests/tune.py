# Headless physics check: run a technique in sim time (paused rAF), export board snapshots.
# usage: tune.py prefix technique res total_secs snap_every [json-overrides]
import sys, json, base64, time
from playwright.sync_api import sync_playwright
pre, tech, res, total, every = sys.argv[1], sys.argv[2], int(sys.argv[3]), float(sys.argv[4]), float(sys.argv[5])
ov = json.loads(sys.argv[6]) if len(sys.argv) > 6 else {}
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    pg = b.new_page(viewport={'width': 900, 'height': 700})
    errs = []
    pg.on('pageerror', lambda e: errs.append('PAGEERROR: ' + str(e)))
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' and 'Failed to load resource' not in m.text else None)
    s = dict(res=res); s.update(ov)
    pg.route('**/kit/*', lambda r: r.abort())   # the plain panel: these tests press its buttons
    pg.add_init_script("localStorage.setItem('chysis.seen','1'); localStorage.setItem('chysis.settings.v1', JSON.stringify(%s));" % json.dumps(s))
    pg.goto('http://localhost:8765/index.html')
    pg.wait_for_function('window.chysis')
    pg.evaluate("window.chysis.paused = true")
    if tech != 'none': pg.evaluate("window.chysis.runTechnique(%s); window.chysis.paused = true" % json.dumps(tech))
    t = 0; k = 0; t0 = time.time()
    while t < total - 1e-6:
        pg.evaluate("window.chysis.simSeconds(%f)" % every)
        t += every; k += 1
        url = pg.evaluate("""(() => { const img = window.chysis.sim.exportPixels(1, window.chysis.look());
          const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
          c.getContext('2d').putImageData(new ImageData(img.data, img.width, img.height), 0, 0); return c.toDataURL('image/png'); })()""")
        open(f'{pre}_{k:02d}.png', 'wb').write(base64.b64decode(url.split(',')[1]))
        st = pg.evaluate("""(() => { const f = window.chysis.sim.readField('S'); if (!f) return null; let m = 0, s = 0, c = 0, q = 0;
           for (let i = 0; i < f.length; i += 4) { m = Math.max(m, f[i]); s += f[i]; if (f[i] > 0.003) c++; }
           for (let i = 2; i < f.length; i += 4) q = Math.max(q, f[i]);
           return { hmax: +m.toFixed(3), vol: +(s / (f.length / 4)).toFixed(4), cover: +(c / (f.length / 4)).toFixed(3), qmax: +q.toFixed(3), busy: window.chysis.director.name }; })()""")
        print(f't={t:.1f}s', st, f'({time.time()-t0:.0f}s wall)', flush=True)
    print('\n'.join(errs[:10]))
    b.close()
