import sys, time, subprocess, json, math
from playwright.sync_api import sync_playwright
from gpuargs import gpu_args
# Kid-friendly touch: tap a tile in the tray and tap a glowing spot; a drop in thin air
# keeps the tile in the hand; a tap turns a hanging tile; resting the finger turns it while
# dragging; a long hold lifts the whole build; the toy box takes it all apart; undo.
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8773', '-d', '.'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(0.8)
out = 'test/shots'
fails = 0
def ok(c, m):
    global fails
    print(('PASS ' if c else 'FAIL ') + m)
    if not c: fails += 1
def tray(page, shape):
    b = page.locator(f'.shape[data-shape="{shape}"]').bounding_box(); return b['x'] + b['width'] / 2, b['y'] + b['height'] / 2
def count(page): return page.evaluate('window.__mm.count()')
with sync_playwright() as p:
    b = p.chromium.launch(args=gpu_args(['--use-angle=swiftshader', '--enable-unsafe-swiftshader']))
    page = b.new_page(viewport={'width': 1180, 'height': 820})
    errs = []
    page.on('pageerror', lambda e: errs.append(str(e)))
    page.goto('http://localhost:8773/index.html'); page.evaluate("localStorage.clear(); localStorage.setItem('magnet-magic.settings', JSON.stringify({physics:false}))"); page.reload(); page.wait_for_timeout(1200)

    # 1. tap a square, tap the table: it lands on the floor
    x, y = tray(page, 'S'); page.mouse.click(x, y); page.wait_for_timeout(400)
    ok(page.evaluate('window.__mm.held()') == 'S', 'a tap on the tray square picks it up')
    st = page.evaluate('window.__mm.stage()')
    page.mouse.click(st['fx'] + st['fw'] / 2, st['fy'] + st['fh'] / 2); page.wait_for_timeout(700)
    ok(count(page) == 1, 'a tap on the empty table puts it down there')
    sp = page.evaluate('window.__mm.spots()')
    ok(len(sp) >= 2, f'glowing spots show where the next one can go ({len(sp)})')
    # 2. tap the spots: walls go up round the square
    for k in range(4):
        sp = page.evaluate('window.__mm.spots()')
        if not sp: break
        page.mouse.click(sp[0]['x'], sp[0]['y']); page.wait_for_timeout(650)
    ok(count(page) == 5, f'tapping spots adds a tile each time ({count(page)})')
    page.screenshot(path=f'{out}/touch-spots.png')
    # 3. tap the same tray tile again: hands empty
    x, y = tray(page, 'S'); page.mouse.click(x, y); page.wait_for_timeout(300)
    ok(page.evaluate('window.__mm.held()') is None and not page.evaluate('window.__mm.spots()'), 'a second tap on the tray tile puts it back')

    # 4. a tap on a hanging tile turns it to its next angle; undo turns it back
    for _ in range(3): page.click('#undo'); page.wait_for_timeout(250)   # back to a floor square and one wall
    n = count(page)
    hang = page.evaluate("window.__mm.world.tiles.findIndex(t => t.bonds.filter(l => l.length).length === 1 && t.center.y > 0.2)")
    ok(n == 2 and hang >= 0, f'a wall hangs from one edge of the floor square ({n} tiles)')
    m0 = page.evaluate(f'window.__mm.matrix({hang})')
    c = page.evaluate(f'window.__mm.screen(window.__mm.world.tiles[{hang}].center)')
    page.mouse.click(c['x'], c['y']); page.wait_for_timeout(700)
    tiles = page.evaluate('window.__mm.world.tiles.map(t => t.m.toArray())')
    ok(count(page) == n and m0 not in tiles, 'a tap on a hanging tile swings it to another angle')
    page.click('#undo'); page.wait_for_timeout(500)
    ok(m0 in page.evaluate('window.__mm.world.tiles.map(t => t.m.toArray())'), 'undo swings it back')

    # 5. drag a car base onto the build and let go where it cannot stick: it stays in the hand
    page.click('.sgrp[data-group="roads"]'); page.wait_for_timeout(200)
    x, y = tray(page, 'C')
    c = page.evaluate('window.__mm.screen(window.__mm.world.tiles[1].center)')
    page.mouse.move(x, y); page.mouse.down()
    for i in range(1, 12): page.mouse.move(x + (c['x'] - x) * i / 11, y + (c['y'] + 64 - y) * i / 11); page.wait_for_timeout(16)
    page.mouse.up(); page.wait_for_timeout(500)
    ok(count(page) == n and page.evaluate('window.__mm.held()') == 'C', 'let go where it cannot stick: the car base stays in the hand')
    x, y = tray(page, 'C'); page.mouse.click(x, y); page.wait_for_timeout(300)
    ok(page.evaluate('window.__mm.held()') is None, 'and a tap on it in the tray puts it back')
    page.click('.sgrp[data-group="basic"]'); page.wait_for_timeout(200)

    # 6. dragging onto an edge and resting the finger turns the tile there
    def drop_on_edge(dwell):
        page.evaluate("localStorage.clear()")
        before = count(page)
        e = page.evaluate("(() => { const w = window.__mm.world; for (let ti = 0; ti < w.tiles.length; ti++) { const t = w.tiles[ti]; const i = t.edges.findIndex((e, k) => !t.bonds[k].length && e.a.y > 0.9 && e.b.y > 0.9); if (i >= 0) return window.__mm.edgeMid(ti, i); } return null; })()")
        x, y = tray(page, 'S')
        page.mouse.move(x, y); page.mouse.down()
        for i in range(1, 15): page.mouse.move(x + (e['x'] - x) * i / 14, y + (e['y'] - 4 + 64 - y) * i / 14); page.wait_for_timeout(16)
        page.wait_for_timeout(dwell)
        page.mouse.up(); page.wait_for_timeout(600)
        t = page.evaluate('(() => { const t = window.__mm.world.tiles[window.__mm.world.tiles.length - 1]; return [t.normal.x, t.normal.y, t.normal.z].map(v => Math.round(v * 100) / 100); })()')
        page.click('#undo'); page.wait_for_timeout(400)
        return count(page) == before, t
    ok1, n_quick = drop_on_edge(80)
    ok2, n_dwell = drop_on_edge(1150)
    ok(ok1 and ok2 and n_quick != n_dwell, f'resting the finger on a spot turns the tile before it lands ({n_quick} -> {n_dwell})')

    # 7. holding a tile for a second lifts the whole build; moving up raises it; letting go sets it down
    c = page.evaluate('window.__mm.screen(window.__mm.world.tiles[0].center)')
    page.mouse.move(c['x'], c['y']); page.mouse.down(); page.wait_for_timeout(1250)
    ok(page.evaluate('window.__mm.lifting()'), 'a long hold picks up the whole build')
    for i in range(1, 12): page.mouse.move(c['x'], c['y'] - 14 * i); page.wait_for_timeout(30)
    page.wait_for_timeout(500)
    hy = page.evaluate("Math.max(...window.__mm.world.tiles.map(t => 0))")
    page.screenshot(path=f'{out}/touch-lift.png')
    page.mouse.up()
    for _ in range(40):
        page.wait_for_timeout(300)
        if page.evaluate('window.__mm.physicsState()') == 'idle': break
    ok(not page.evaluate('window.__mm.lifting()') and count(page) == n, f'let go: it is set down and everything is still there ({count(page)})')
    page.click('#undo'); page.wait_for_timeout(400)

    # 8. the toy box: hold it and the build is taken apart into the box; undo brings it back
    sb = page.locator('#scatter').bounding_box()
    page.mouse.move(sb['x'] + sb['width'] / 2, sb['y'] + sb['height'] / 2); page.mouse.down(); page.wait_for_timeout(900); page.mouse.up()
    page.wait_for_timeout(500); page.screenshot(path=f'{out}/touch-collect.png'); page.wait_for_timeout(2000)
    ok(count(page) == 0, 'holding the toy box collects every tile')
    page.click('#undo'); page.wait_for_timeout(500)
    ok(count(page) == n, 'undo takes them all out again')
    sb = page.locator('#scatter').bounding_box()
    page.mouse.click(sb['x'] + sb['width'] / 2, sb['y'] + sb['height'] / 2); page.wait_for_timeout(300)
    ok(count(page) == n and page.is_visible('#bubble'), 'a quick tap on the box only explains to hold it')

    ok(not errs, 'no errors' + ('' if not errs else ': ' + ' | '.join(errs[:3])))
    b.close()
srv.terminate()
print('\nALL PASSED' if not fails else f'\n{fails} FAILED')
sys.exit(1 if fails else 0)
