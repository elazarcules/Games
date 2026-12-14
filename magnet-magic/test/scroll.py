# The build picker must scroll with a finger on phones and tablets,
# and a swipe must not start a show.
from playwright.sync_api import sync_playwright
from gpuargs import gpu_args
import pathlib, sys

URL = 'file://' + str(pathlib.Path(__file__).resolve().parent.parent / 'index.html')
fails = 0

def ok(cond, msg):
    global fails
    print(('PASS ' if cond else 'FAIL ') + msg)
    if not cond: fails += 1

def swipe(pg, cdp, x, y0, y1, steps=12):
    cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': x, 'y': y0}]})
    for i in range(1, steps + 1):
        cdp.send('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': [{'x': x, 'y': y0 + (y1 - y0) * i / steps}]})
        pg.wait_for_timeout(16)
    cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
    pg.wait_for_timeout(500)

with sync_playwright() as p:
    b = p.chromium.launch(args=gpu_args(['--use-gl=swiftshader', '--enable-unsafe-swiftshader']))
    for name, vp in [('phone', (390, 844)), ('phone landscape', (844, 390)), ('tablet', (820, 1180))]:
        ctx = b.new_context(viewport={'width': vp[0], 'height': vp[1]}, has_touch=True, is_mobile=True)
        pg = ctx.new_page()
        cdp = ctx.new_cdp_session(pg)
        pg.goto(URL); pg.wait_for_timeout(1500)
        pg.click('#magic'); pg.wait_for_timeout(1500)
        box = pg.locator('#cards').bounding_box()
        ok(box['y'] + box['height'] <= vp[1] + 1, f'{name}: list fits on screen')
        swipe(pg, cdp, box['x'] + box['width'] * 0.3, box['y'] + box['height'] * 0.85, box['y'] + box['height'] * 0.2)
        st = pg.evaluate("(() => { const c = document.getElementById('cards'); return [c.scrollTop, c.scrollHeight - c.clientHeight]; })()")
        ok(st[0] > 0 or st[1] <= 0, f'{name}: finger swipe scrolls the list ({st[0]}/{st[1]})')
        for _ in range(60):  # keep swiping to the end of a long list
            if pg.evaluate("(() => { const c = document.getElementById('cards'); return c.scrollTop >= c.scrollHeight - c.clientHeight - 1; })()"): break
            swipe(pg, cdp, box['x'] + box['width'] * 0.3, box['y'] + box['height'] * 0.9, box['y'] + box['height'] * 0.05, 6)
        last = pg.evaluate("document.getElementById('cards').lastElementChild.getBoundingClientRect().bottom")
        ok(last <= vp[1], f'{name}: last build reachable')
        ok(pg.evaluate('window.__mm.showPhase()') == 'none', f'{name}: swipe did not start a show')
        ctx.close()
    b.close()

print('\nALL PASSED' if not fails else f'\n{fails} FAILED')
sys.exit(1 if fails else 0)
