# Headless check: load Chysis, run a technique, screenshot. usage: shot.py out.png [w h] [technique] [seconds] [res] [touch]
import sys, json, time
from playwright.sync_api import sync_playwright
out = sys.argv[1]; W = int(sys.argv[2]) if len(sys.argv) > 2 else 1440; H = int(sys.argv[3]) if len(sys.argv) > 3 else 900
tech = sys.argv[4] if len(sys.argv) > 4 else 'Flip cup'; secs = float(sys.argv[5]) if len(sys.argv) > 5 else 20
res = int(sys.argv[6]) if len(sys.argv) > 6 else 512; touch = len(sys.argv) > 7 and sys.argv[7] == 'touch'
theme = sys.argv[8] if len(sys.argv) > 8 else 'default'
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    ctx = b.new_context(viewport={'width': W, 'height': H}, has_touch=touch, is_mobile=touch, device_scale_factor=1)
    pg = ctx.new_page()
    errs = []
    pg.on('console', lambda m: errs.append(m.type + ': ' + m.text) if m.type in ('error', 'warning') else None)
    pg.on('pageerror', lambda e: errs.append('PAGEERROR: ' + str(e)))
    pg.add_init_script(f"localStorage.setItem('chysis.seen','1'); localStorage.setItem('Chysis.kit', '{{\"level\":\"full\"}}'); localStorage.setItem('snicker02.theme','{theme}'); localStorage.setItem('chysis.settings.v1', JSON.stringify({{res:{res}}}));")
    pg.goto('http://localhost:8765/index.html')
    pg.wait_for_function('window.chysis', timeout=20000)
    if tech != 'none':
        pg.evaluate(f"window.chysis.runTechnique({json.dumps(tech)})")
    t0 = time.time()
    # run until the director has consumed enough sim time
    pg.wait_for_timeout(int(secs * 1000))
    import os
    if os.environ.get('JS'): pg.evaluate(os.environ['JS']); pg.wait_for_timeout(600)
    info = pg.evaluate("({stat: document.getElementById('stat').textContent, busy: window.chysis.director.name, step: window.chysis.sim.stepCount})")
    pg.screenshot(path=out)
    print(json.dumps(info)); print('\n'.join(errs[:20]))
    b.close()
