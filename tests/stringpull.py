# Draw a folded string with the mouse across stripes of paint, grab an end, pull it out; measure how far
# the colour field changed near the string's path vs far from it, and screenshot before/after.
import json, math, base64
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    pg = b.new_page(viewport={'width': 1100, 'height': 860}); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' and 'Failed to load resource' not in m.text else None)
    pg.route('**/kit/*', lambda r: r.abort())   # the plain panel: these tests press its buttons
    pg.add_init_script("localStorage.setItem('chysis.seen','1'); localStorage.setItem('chysis.settings.v1', JSON.stringify({res:384, cellRate:0}));")
    pg.goto('http://localhost:8765/index.html'); pg.wait_for_function('window.chysis')
    # stripes of paint (the String pull technique's pours only), then stop the director before its strings
    pg.evaluate("""(() => { const c = window.chysis; c.paused = true; c.runTechnique('String pull'); c.paused = true;
      c.simSeconds(6.5); c.director.stop(); c.str.clear(); })()""")
    toClient = """([x, y]) => { const c = window.chysis, r = document.getElementById('gl').getBoundingClientRect(), V = c.view;
      return [r.left + ((x - V.cx) / V.scale + V.cw / 2) / V.dpr, r.top + (V.ch - ((y - V.cy) / V.scale + V.ch / 2)) / V.dpr]; }"""
    W = pg.evaluate("window.chysis.sim.w"); H = pg.evaluate("window.chysis.sim.h")
    snapT = "(() => Array.from(window.chysis.sim.readField('T')))()"
    pg.evaluate("window.chysis.setTool('string')")
    # lay a folded string across the stripes (tail on the right, head on the left)
    path = [[W * (0.85 - 0.7 * t), H * (0.5 + 0.08 * math.sin(t * math.pi * 5))] for t in [i / 120 for i in range(121)]]
    pts = [pg.evaluate(toClient, q) for q in path]
    pg.mouse.move(*pts[0]); pg.mouse.down()
    for q in pts[1:]: pg.mouse.move(*q); pg.evaluate("window.chysis.simulate(1)")
    pg.mouse.up(); pg.evaluate("window.chysis.simulate(1)")
    laid = pg.evaluate("[window.chysis.str.active, Math.round(window.chysis.str.length)]")
    pg.evaluate("window.chysis.render()"); pg.screenshot(path='/tmp/sp_laid.png')
    T0 = pg.evaluate(snapT)
    # grab the head (left end) and pull it further left in many small moves, one sim frame per move
    head = pg.evaluate("window.chysis.str.head()")
    hc = pg.evaluate(toClient, head)
    pg.mouse.move(*hc); pg.mouse.down()
    steps = 90
    for k in range(1, steps + 1):
        q = [head[0] - W * 0.75 * k / steps, head[1]]
        pg.mouse.move(*pg.evaluate(toClient, q)); pg.evaluate("window.chysis.simulate(12)")
    pg.mouse.up()
    pulled = pg.evaluate("[window.chysis.str.active, Math.round(window.chysis.str.head()[0]), Math.round(window.chysis.str.tail()[0])]")
    T1 = pg.evaluate(snapT)
    # change near the original string path vs far from it
    near, far = [0, 0], [0, 0]
    for y in range(0, H, 2):
        for x in range(0, W, 2):
            i = (y * W + x) * 4
            d = math.sqrt(sum((T1[i + c] - T0[i + c]) ** 2 for c in range(3)))
            dist = min(math.hypot(x - q[0], y - q[1]) for q in path[::4])
            if dist < 0.02 * W: near[0] += d; near[1] += 1
            elif dist > 0.12 * W: far[0] += d; far[1] += 1
    pg.evaluate("window.chysis.render()"); pg.screenshot(path='/tmp/sp_pulled.png')
    print('laid', laid, 'after pull [active, head x, tail x]', pulled)
    print('mean colour change near the string %.4f, far from it %.4f' % (near[0] / max(1, near[1]), far[0] / max(1, far[1])))
    print('errors', errs)
    b.close()
