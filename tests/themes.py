# Load the app under every UI theme at the three test viewports; report console errors.
from playwright.sync_api import sync_playwright
themes = ['default', 'dark', 'grey', 'midnight', 'light', 'sepia', 'contrast']
views = [(1440, 900, False), (390, 844, True), (844, 390, True)]
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    bad = 0
    for (w, h, touch) in views:
        for th in themes:
            ctx = b.new_context(viewport={'width': w, 'height': h}, has_touch=touch, is_mobile=touch)
            pg = ctx.new_page(); errs = []
            pg.on('pageerror', lambda e: errs.append(str(e)))
            pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' and 'Failed to load resource' not in m.text else None)
            pg.route('**/kit/*', lambda r: r.abort())   # the plain panel: these tests press its buttons
            pg.add_init_script(f"localStorage.setItem('chysis.seen','1'); localStorage.setItem('snicker02.theme','{th}'); localStorage.setItem('chysis.settings.v1', JSON.stringify({{res:384}}));")
            pg.goto('http://localhost:8765/index.html'); pg.wait_for_function('window.chysis'); pg.wait_for_timeout(700)
            tabbed = pg.evaluate("document.body.classList.contains('tabbed')")
            tabs = pg.evaluate("document.querySelectorAll('#tabbar button').length")
            if errs: bad += 1
            print(f'{w}x{h} {th:9s} tabbed={tabbed} tabs={tabs} errors={errs}')
            ctx.close()
    b.close()
    raise SystemExit(1 if bad else 0)
