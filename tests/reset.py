# Reset all: change settings + paint, reset, verify defaults, empty board, no errors.
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    for vw in [(1440, 900, False), (390, 844, True)]:
        pg = b.new_page(viewport={'width': vw[0], 'height': vw[1]}, has_touch=vw[2]); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' and 'Failed to load resource' not in m.text else None)
        pg.route('**/kit/*', lambda r: r.abort())   # the plain panel: these tests press its buttons
        pg.add_init_script("localStorage.setItem('chysis.seen','1'); if (!sessionStorage.getItem('x')) { sessionStorage.setItem('x','1'); localStorage.setItem('chysis.settings.v1', JSON.stringify({res:384, K:120, Mg:4, shape:'round', palName:'Galaxy'})); }")
        pg.goto('http://localhost:8765/index.html'); pg.wait_for_function('window.chysis')
        pg.evaluate("window.chysis.runTechnique('Swirl')"); pg.wait_for_timeout(1500)
        before = pg.evaluate("[window.chysis.P.K, window.chysis.sim.round, window.chysis.sim.stepCount > 0]")
        pg.click('#bReset'); pg.wait_for_timeout(800)
        after = pg.evaluate("""(() => { const c = window.chysis, f = c.sim.readField('S'); let v = 0; for (let i = 0; i < f.length; i += 4) v += f[i];
          return { K: c.P.K, Mg: c.P.Mg, shape: c.P.shape, res: c.P.res, pal: c.P.palName, round: c.sim.round, size: [c.sim.w, c.sim.h], vol: v, busy: c.director.name,
                   slider: document.querySelector('[data-k=K]').value, undo: document.getElementById('bUndo').disabled, stored: JSON.parse(localStorage.getItem('chysis.settings.v1') || '{}').K }; })()""")
        pg.wait_for_timeout(1000); pg.click('#bSurprise'); pg.wait_for_timeout(1500)
        print(vw[:2], 'before', before, '\n  after', after, '\n  surprise after reset:', pg.evaluate("window.chysis.director.name"), 'errors:', errs)
        pg.close()
    b.close()
