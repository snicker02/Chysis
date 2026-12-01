# Torch effect: pour, then hold the torch on the board centre for 2 sim-seconds (or not, as a control);
# count cell pixels (T.a > 0.15) inside the torch circle. usage: torch.py [control]
import sys
from playwright.sync_api import sync_playwright
control = len(sys.argv) > 1 and sys.argv[1] == 'control'
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    pg = b.new_page(viewport={'width': 1000, 'height': 800}); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.add_init_script("localStorage.setItem('chysis.seen','1'); localStorage.setItem('chysis.settings.v1', JSON.stringify({res:256, cellR:9, Mg:6, qDiff:0.12}));")
    pg.goto('http://localhost:8765/index.html'); pg.wait_for_function('window.chysis')
    pg.evaluate("window.chysis.paused = true; window.chysis.runTechnique('Dirty puddle'); window.chysis.paused = true; window.chysis.simSeconds(3); window.chysis.director.stop(); window.chysis.setTool('torch')")
    # aim at the thickest paint (the puddle lands at a random spot)
    tgt = pg.evaluate("""(() => { const s = window.chysis.sim, S = s.readField('S'); let b = 0, bi = 0;
      for (let i = 0; i < S.length; i += 4) if (S[i] > b) { b = S[i]; bi = i / 4; } window.__t = [bi % s.w + 0.5, Math.floor(bi / s.w) + 0.5]; return window.__t; })()""")
    count = """(() => { const s = window.chysis.sim, T = s.readField('T'), S = s.readField('S'); const cx = window.__t[0], cy = window.__t[1], R = 0.03 * 1.6 * s.w;
      let n = 0, tot = 0; for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) { if ((x - cx) ** 2 + (y - cy) ** 2 > R * R) continue;
        const i = (y * s.w + x) * 4; if (S[i] < 0.01) continue; tot++; if (T[i + 3] > 0.15) n++; } return [n, tot]; })()"""
    before = pg.evaluate(count)
    # board centre in client coords
    pt = pg.evaluate("(() => { const c = window.chysis, r = document.getElementById('gl').getBoundingClientRect(); return [r.left + r.width / 2 - (c.view.cx - window.__t[0]) / c.view.scale / c.view.dpr, r.top + r.height / 2 + (c.view.cy - window.__t[1]) / c.view.scale / c.view.dpr]; })()")
    if not control: pg.mouse.move(*pt); pg.mouse.down()
    pg.evaluate("window.chysis.simSeconds(2)")
    if not control: pg.mouse.up()
    after = pg.evaluate(count)
    pg.evaluate("window.chysis.render()")
    pg.screenshot(path='/tmp/torch_%s.png' % ('control' if control else 'torch'))
    print('control' if control else 'torch', 'cell px in circle before', before, 'after', after, errs)
    b.close()
