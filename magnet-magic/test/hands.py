import sys, time, subprocess, os, math
from playwright.sync_api import sync_playwright
from gpuargs import gpu_args
# Real physics with two hands: a triangle leaning over a square would flop,
# so a hand holds it; the next triangle closes against it and the hand lets go;
# tapping a hand drops its tile; a third loose tile falls when both hands are busy.
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8772', '-d', '.'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(0.8)
fails = 0
def ok(c, m):
    global fails
    print(('PASS ' if c else 'FAIL ') + m)
    if not c: fails += 1
def settle(page, secs=25):
    page.wait_for_timeout(700)
    t = time.time()
    while time.time() - t < secs and not page.evaluate('window.__mm.settled()'): page.wait_for_timeout(200)
    page.wait_for_timeout(300)
def ny(page, i):
    m = page.evaluate(f'window.__mm.matrix({i})')
    return m[9]  # the tile's normal is its local z axis: column 2, y component
with sync_playwright() as p:
    b = p.chromium.launch(args=gpu_args(['--use-angle=swiftshader', '--enable-unsafe-swiftshader']))
    page = b.new_page(viewport={'width': 1024, 'height': 768})
    errs = []
    page.on('console', lambda m: errs.append(m.text[:200]) if m.type == 'error' and 'Failed to load resource' not in m.text else None)
    page.on('pageerror', lambda e: errs.append(str(e)[:200]))
    page.goto('http://localhost:8772/index.html'); page.evaluate('localStorage.clear()'); page.reload(); page.wait_for_timeout(1500)
    ok(page.evaluate('window.__mm.physics(true)'), 'real physics on')

    base = page.evaluate("window.__mm.floor('S', 0, 0)"); settle(page)
    t1 = page.evaluate(f"window.__mm.placeOn('T', {base}, 0, -0.577)"); settle(page)
    ok(t1 == 1 and page.evaluate('window.__mm.pins()') == [1], f'a leaning triangle is held by a hand {page.evaluate("window.__mm.pins()")}')
    ok(abs(ny(page, 1) + 0.577) < 0.05, f'and stays at its angle ({ny(page, 1):.2f})')
    ok(page.locator('.handpin').count() == 1, 'a hand button shows on it')
    t2 = page.evaluate(f"window.__mm.placeOn('T', {base}, 1, -0.577)"); settle(page)
    ok(page.evaluate('window.__mm.pins()') == [], f'the next triangle closes against it and the hand lets go {page.evaluate("window.__mm.pins()")}')
    ok(abs(ny(page, 1) + 0.577) < 0.05 and abs(ny(page, 2) + 0.577) < 0.05, 'both triangles stand, leaning on each other')
    for ei in (2, 3): page.evaluate(f"window.__mm.placeOn('T', {base}, {ei}, -0.577)"); settle(page)
    ok(page.evaluate('window.__mm.count()') == 5 and page.evaluate('window.__mm.closed()'), 'the pyramid closes')
    ok(page.evaluate('window.__mm.pins()') == [], 'no hands left holding anything')
    page.screenshot(path='test/shots/hands-pyramid.png')

    # letting go: tap the hand, gravity takes the tile
    page.evaluate("window.__mm.floor('S', 4, 0)"); settle(page)
    b2 = page.evaluate('window.__mm.count()') - 1
    t = page.evaluate(f"window.__mm.placeOn('T', {b2}, 0, -0.577)"); settle(page)
    ok(page.evaluate('window.__mm.pins()') == [t], 'a second lone triangle is held too')
    hb = page.locator('.handpin').bounding_box()
    page.mouse.click(hb['x'] + hb['width'] / 2, hb['y'] + hb['height'] / 2)
    settle(page, 15)
    ok(page.evaluate('window.__mm.pins()') == [] and page.locator('.handpin').count() == 0, 'a tap on the hand lets go')
    ok(abs(ny(page, page.evaluate('window.__mm.count()') - 1) + 0.577) > 0.2, f'and the triangle falls ({ny(page, page.evaluate("window.__mm.count()") - 1):.2f})')

    # two hands only (two opposite triangles touch tip to tip and hold each other up, so use separate squares)
    def lone(x, z):
        page.evaluate(f"window.__mm.floor('S', {x}, {z})"); settle(page)
        bi = page.evaluate('window.__mm.count()') - 1
        ti = page.evaluate(f"window.__mm.placeOn('T', {bi}, 0, -0.577)"); settle(page, 15)
        return ti
    lone(-4, 0); lone(0, 4)
    ok(len(page.evaluate('window.__mm.pins()')) == 2, 'two lone triangles: both hands busy')
    t = lone(8, 0)
    ok(len(page.evaluate('window.__mm.pins()')) == 2 and abs(ny(page, t) + 0.577) > 0.2, f'a third one falls: no free hand ({ny(page, t):.2f})')

    # an upright wall balances by itself; physics off drops the hands
    page.evaluate("window.__mm.floor('S', 0, -4)"); settle(page)
    b5 = page.evaluate('window.__mm.count()') - 1
    page.evaluate(f"window.__mm.placeOn('S', {b5}, 0, 0)"); settle(page)
    ok(len(page.evaluate('window.__mm.pins()')) == 2 and abs(ny(page, page.evaluate('window.__mm.count()') - 1)) < 0.05, 'an upright wall stands on its own, no hand needed')
    page.evaluate('window.__mm.physics(false)'); page.wait_for_timeout(300)
    ok(page.evaluate('window.__mm.pins()') == [] and page.locator('.handpin').count() == 0, 'easy mode: no hands')
    ok(not errs, 'no errors' + ('' if not errs else ': ' + ' | '.join(errs[:3])))
    b.close()
srv.terminate()
print('\nALL PASSED' if not fails else f'\n{fails} FAILED')
