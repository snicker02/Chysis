# dump S.r (h), S.b (cell id), T.a (q), S.g (silicone) as grey images after running a technique
import sys, json
from playwright.sync_api import sync_playwright
from PIL import Image
import numpy as np
pre, tech, res, secs = sys.argv[1], sys.argv[2], int(sys.argv[3]), float(sys.argv[4])
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    pg = b.new_page(viewport={'width': 900, 'height': 700})
    pg.route('**/kit/*', lambda r: r.abort())   # the plain panel: these tests press its buttons
    pg.add_init_script("localStorage.setItem('chysis.seen','1'); localStorage.setItem('chysis.settings.v1', JSON.stringify({res:%d}));" % res)
    pg.goto('http://localhost:8765/index.html'); pg.wait_for_function('window.chysis')
    pg.evaluate("window.chysis.paused = true; window.chysis.runTechnique(%s); window.chysis.paused = true; window.chysis.simSeconds(%f)" % (json.dumps(tech), secs))
    d = pg.evaluate("(() => { const s = window.chysis.sim; return { w: s.w, h: s.h, S: Array.from(s.readField('S')), T: Array.from(s.readField('T')) }; })()")
    w, h = d['w'], d['h']
    S = np.array(d['S'], dtype=np.float32).reshape(h, w, 4)[::-1]; T = np.array(d['T'], dtype=np.float32).reshape(h, w, 4)[::-1]
    def save(a, name, mx=None):
        mx = mx or max(1e-6, float(a.max())); Image.fromarray((np.clip(a / mx, 0, 1) * 255).astype(np.uint8)).save(f'{pre}_{name}.png'); print(name, float(a.min()), float(a.max()))
    save(np.sqrt(S[..., 0]), 'h'); save(T[..., 3], 'c', 1.0); save(S[..., 2], 'q'); save(S[..., 1], 'sil', 1.0)
    b.close()
