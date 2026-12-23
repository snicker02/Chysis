# Functional checks: pour by mouse drag, undo, round board + transparent export corners, keyboard tools, every tool stroke.
from playwright.sync_api import sync_playwright
import json
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    pg = b.new_page(viewport={'width': 1280, 'height': 800})
    errs = []
    pg.on('pageerror', lambda e: errs.append('PAGEERROR: ' + str(e)))
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' and 'Failed to load resource' not in m.text else None)
    pg.route('**/kit/*', lambda r: r.abort())   # the plain panel: these tests press its buttons
    pg.add_init_script("localStorage.setItem('chysis.seen','1'); localStorage.setItem('chysis.settings.v1', JSON.stringify({res:256}));")
    pg.goto('http://localhost:8765/index.html'); pg.wait_for_function('window.chysis')
    vol = "(() => { const f = window.chysis.sim.readField('S'); let s = 0; for (let i = 0; i < f.length; i += 4) s += f[i]; return +(s / (f.length/4)).toFixed(5); })()"
    print('vol0', pg.evaluate(vol))
    box = pg.locator('#gl').bounding_box(); cx, cy = box['x'] + box['width'] * 0.45, box['y'] + box['height'] / 2
    pg.mouse.move(cx, cy); pg.mouse.down()
    for k in range(20): pg.mouse.move(cx + k * 4, cy + k * 2); pg.wait_for_timeout(60)
    pg.mouse.up(); pg.wait_for_timeout(300)
    v1 = pg.evaluate(vol); print('after pour drag', v1, 'undo enabled', pg.evaluate("!document.getElementById('bUndo').disabled"))
    for key, tool in zip('234567890', ['flip', 'swipe', 'blow', 'torch', 'stir', 'string', 'tilt', 'knife', 'silicone']):
        pg.keyboard.press(key)
        assert pg.evaluate("window.chysis.P.tool") == tool, tool
        pg.mouse.move(cx, cy); pg.mouse.down()
        for k in range(8): pg.mouse.move(cx + k * 6, cy - k * 3); pg.wait_for_timeout(50)
        pg.mouse.up(); pg.wait_for_timeout(200)
        print('tool', tool, 'vol', pg.evaluate(vol))
    pg.keyboard.press('1')
    pg.click('#bUndo'); pg.wait_for_timeout(200); print('after undo', pg.evaluate(vol))
    pg.select_option('#shape', 'round'); pg.click('#bApplyRes'); pg.wait_for_timeout(300)
    pg.evaluate("window.chysis.runTechnique('Dirty puddle'); window.chysis.paused = true; window.chysis.simSeconds(3)")
    corners = pg.evaluate("(() => { const im = window.chysis.sim.exportPixels(1, window.chysis.look()); const a = (x, y) => im.data[(y * im.width + x) * 4 + 3]; return [im.width, im.height, a(0,0), a(im.width>>1, im.height>>1)]; })()")
    print('round export w,h, corner alpha, centre alpha', corners)
    pg.select_option('#shape', '16:9'); pg.select_option('#res', '384'); pg.click('#bApplyRes'); pg.wait_for_timeout(300)
    print('16:9 sim', pg.evaluate("[window.chysis.sim.w, window.chysis.sim.h, window.chysis.sim.round]"))
    pg.select_option('#res', '512'); pg.click('#bApplyRes'); pg.wait_for_timeout(300)
    print('shape change clears, detail change keeps (empty board stays empty), vol', pg.evaluate(vol))
    pg.evaluate("window.chysis.paused = false"); pg.click('#bSurprise'); pg.wait_for_timeout(1500)
    print('surprise running:', pg.evaluate("window.chysis.director.name"))
    print('errors:', errs)
    b.close()
