# Check PNG + MP4 + WebM exports and their file names; run with theme variants for console errors.
import sys, json
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    ctx = b.new_context(viewport={'width': 1280, 'height': 800}, accept_downloads=True)
    pg = ctx.new_page()
    errs = []
    pg.on('pageerror', lambda e: errs.append('PAGEERROR: ' + str(e)))
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' and 'Failed to load resource' not in m.text else None)
    pg.route('**/kit/*', lambda r: r.abort())   # the plain panel: these tests press its buttons
    pg.add_init_script("localStorage.setItem('chysis.seen','1'); localStorage.setItem('chysis.settings.v1', JSON.stringify({res:256}));")
    pg.goto('http://localhost:8765/index.html'); pg.wait_for_function('window.chysis')
    pg.evaluate("window.chysis.runTechnique('Dirty puddle')"); pg.wait_for_timeout(2000)
    with pg.expect_download() as d: pg.click('#bPng')
    dl = d.value; dl.save_as('/tmp/exp.png'); print('png:', dl.suggested_filename)
    for fmt in ['mp4', 'webm']:
        pg.select_option('#recFmt', fmt); pg.wait_for_timeout(200)
        print(fmt, 'note:', pg.inner_text('#recNote'))
        pg.click('#bRec'); pg.wait_for_timeout(2500)
        with pg.expect_download(timeout=30000) as d: pg.click('#bRec')
        dl = d.value; path = f'/tmp/exp.{fmt}'; dl.save_as(path); print(fmt + ':', dl.suggested_filename)
    print('theme picker:', pg.evaluate("!!document.querySelector('[data-snicker-theme] *')"))
    print('errors:', errs)
    b.close()
