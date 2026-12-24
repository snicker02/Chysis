# Pour every pattern on a fresh board (no rocking) and save a montage. usage: patterns.py out.png [res] [Name,Name,...]
import sys, json, base64, io
from playwright.sync_api import sync_playwright
from PIL import Image
out = sys.argv[1]; res = int(sys.argv[2]) if len(sys.argv) > 2 else 256
only = sys.argv[3].split(',') if len(sys.argv) > 3 else None
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    pg = b.new_page(viewport={'width': 900, 'height': 700}); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.route('**/kit/*', lambda r: r.abort())   # the plain panel: these tests press its buttons
    pg.add_init_script("localStorage.setItem('chysis.seen','1'); localStorage.setItem('chysis.settings.v1', JSON.stringify({res:%d}));" % res)
    pg.goto('http://localhost:8765/index.html'); pg.wait_for_function('window.chysis')
    names = only or pg.evaluate("Array.from(document.getElementById('patSel').options).map(o => o.value)")
    tiles = []
    for n in names:
        pg.evaluate("(n) => { const c = window.chysis; c.paused = true; c.runPattern(n); c.paused = true; let k = 0; while (c.director.busy && k++ < 120) c.simSeconds(0.25); }", n)
        url = pg.evaluate("""(() => { const img = window.chysis.sim.exportPixels(1, window.chysis.look()); const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; c.getContext('2d').putImageData(new ImageData(img.data, img.width, img.height), 0, 0); return c.toDataURL(); })()""")
        tiles.append(Image.open(io.BytesIO(base64.b64decode(url.split(',')[1]))).convert('RGB'))
        print(n, flush=True)
    w, h = tiles[0].size; cols = 5; rows = (len(tiles) + cols - 1) // cols
    o = Image.new('RGB', (cols * (w + 6), rows * (h + 6)), (40, 40, 40))
    for i, t in enumerate(tiles): o.paste(t, ((i % cols) * (w + 6), (i // cols) * (h + 6)))
    o.save(out); print('errors', errs)
    b.close()
