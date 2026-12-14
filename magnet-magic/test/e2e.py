import json, sys, time, subprocess, os
from playwright.sync_api import sync_playwright
from gpuargs import gpu_args

PORT = 8765
srv = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT), '-d', '.'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(0.8)
URL = f'http://localhost:{PORT}/index.html'
out = 'test/shots'; os.makedirs(out, exist_ok=True)
fails = 0
def ok(c, m):
    global fails
    print(('PASS ' if c else 'FAIL ') + m)
    if not c: fails += 1

def drag(page, x0, y0, x1, y1, steps=14):
    page.mouse.move(x0, y0); page.mouse.down()
    for i in range(1, steps + 1):
        page.mouse.move(x0 + (x1 - x0) * i / steps, y0 + (y1 - y0) * i / steps)
        page.wait_for_timeout(16)
    page.wait_for_timeout(60)
    page.mouse.up(); page.wait_for_timeout(420)

def hold_drag(page, x0, y0, x1, y1, steps=14, hold=450):
    # a placed tile comes loose after the finger rests on it for a moment
    page.mouse.move(x0, y0); page.mouse.down(); page.wait_for_timeout(hold)
    for i in range(1, steps + 1):
        page.mouse.move(x0 + (x1 - x0) * i / steps, y0 + (y1 - y0) * i / steps)
        page.wait_for_timeout(16)
    page.wait_for_timeout(60)
    page.mouse.up(); page.wait_for_timeout(420)

def tray_btn(page, shape):
    b = page.locator(f'.shape[data-shape="{shape}"]').bounding_box()
    return b['x'] + b['width'] / 2, b['y'] + b['height'] / 2

def at(page, x, y, z):
    return page.evaluate(f'window.__mm.at({x},{y},{z})')

def layout_check(page, label):
    r = page.evaluate('''() => {
      const vw = innerWidth, vh = innerHeight;
      // the brand tabs scroll sideways: a tab scrolled out of its row is reachable, not lost
      const groups = document.getElementById('groups').getBoundingClientRect();
      const clipped = (e) => { if (!e.classList.contains('sgrp')) return false; const b = e.getBoundingClientRect(); return b.left < groups.left - 1 || b.right > groups.right + 1 || b.top < groups.top - 1 || b.bottom > groups.bottom + 1; };
      const els = [...document.querySelectorAll('button:not([hidden])')].filter(e => e.offsetParent !== null && e.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && !clipped(e));
      const boxes = els.map(e => { const b = e.getBoundingClientRect(); return {id: e.id || e.dataset.shape || e.dataset.color || e.dataset.group, x: b.left, y: b.top, w: b.width, h: b.height}; });
      const off = boxes.filter(b => b.x < -1 || b.y < -1 || b.x + b.w > vw + 1 || b.y + b.h > vh + 1).map(b => b.id);
      let overlap = [];
      for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i], c = boxes[j];
        if (a.x < c.x + c.w - 1 && c.x < a.x + a.w - 1 && a.y < c.y + c.h - 1 && c.y < a.y + a.h - 1) overlap.push(a.id + '/' + c.id);
      }
      const shapes = boxes.filter(b => 'STRILHC'.includes(b.id) && b.id.length === 1);
      const minShape = Math.min(...shapes.map(b => Math.min(b.w, b.h)));
      const tray = document.getElementById('tray');
      const st = window.__mm.stage();
      const g = document.getElementById('groups');
      const tabsInside = g.getBoundingClientRect().left >= -1 && g.getBoundingClientRect().right <= vw + 1;
      return {off, overlap, minShape, tabsInside, trayScroll: tray.scrollWidth > tray.clientWidth + 1 || tray.scrollHeight > tray.clientHeight + 1, stage: st};
    }''')
    ok(not r['off'] and not r['overlap'], f'{label}: no button off-screen or overlapping {r["off"] or ""}{r["overlap"] or ""}')
    ok(r['tabsInside'], f'{label}: the brand tab row stays on screen (it scrolls sideways)')
    ok(r['minShape'] >= 63.5, f'{label}: shape buttons >= 64px (min {r["minShape"]:.0f})')
    print(f'      stage {r["stage"]["sw"]:.0f}x{r["stage"]["sh"]:.0f}, tray scrolls: {r["trayScroll"]}')
    return r

with sync_playwright() as p:
    b = p.chromium.launch(args=gpu_args(['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']))
    ctx = b.new_context(viewport={'width': 820, 'height': 1180}, device_scale_factor=1)
    page = ctx.new_page()
    errs = []
    page.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
    page.on('pageerror', lambda e: errs.append(str(e)))
    page.goto(URL); page.wait_for_timeout(1500)
    ok(page.evaluate('typeof window.__mm') == 'object', 'app booted')
    layout_check(page, 'iPad portrait')

    # ---- cube
    sx, sy = tray_btn(page, 'S')
    c = at(page, 0, 0, 0)
    drag(page, sx, sy, c['x'], c['y'])
    ok(page.evaluate('window.__mm.count()') == 1, 'floor square placed')
    base = page.evaluate('window.__mm.centre(0)')
    bx, bz = base['x'], base['z']
    for (dx, dz) in [(0.5, 0), (-0.5, 0), (0, 0.5), (0, -0.5)]:
        t = at(page, bx + dx, 0.5, bz + dz)
        drag(page, sx, sy, t['x'], t['y'])
    ok(page.evaluate('window.__mm.count()') == 5, f'four walls placed (count={page.evaluate("window.__mm.count()")})')
    t = at(page, bx, 1.0, bz)
    drag(page, sx, sy, t['x'], t['y'])
    ok(page.evaluate('window.__mm.count()') == 6, 'lid placed')
    ok(page.evaluate('window.__mm.closed()'), 'cube is closed: every edge bonded')
    page.wait_for_timeout(500)
    page.screenshot(path=f'{out}/1-cube-ipad-portrait.png')

    # ---- rotate the device: state survives
    page.set_viewport_size({'width': 1180, 'height': 820}); page.wait_for_timeout(900)
    ok(page.evaluate('window.__mm.count()') == 6 and page.evaluate('window.__mm.closed()'), 'rotation to landscape keeps the cube')
    layout_check(page, 'iPad landscape')
    page.screenshot(path=f'{out}/2-cube-ipad-landscape.png')

    # ---- scatter (hold)
    sb = page.locator('#scatter').bounding_box()
    page.mouse.move(sb['x'] + sb['width'] / 2, sb['y'] + sb['height'] / 2); page.mouse.down(); page.wait_for_timeout(900); page.mouse.up(); page.wait_for_timeout(1300)
    ok(page.evaluate('window.__mm.count()') == 0, 'hold-to-scatter clears the table')

    # ---- undo brings it back
    page.click('#undo'); page.wait_for_timeout(400)
    ok(page.evaluate('window.__mm.count()') == 6, 'undo restores the cube')
    page.mouse.move(sb['x'] + sb['width'] / 2, sb['y'] + sb['height'] / 2); page.mouse.down(); page.wait_for_timeout(900); page.mouse.up(); page.wait_for_timeout(1300)

    # ---- pyramid
    tx, ty = tray_btn(page, 'T')
    sx, sy = tray_btn(page, 'S')
    c = at(page, 0, 0, 0)
    drag(page, sx, sy, c['x'], c['y'])
    base = page.evaluate('window.__mm.centre(0)')
    bx, bz = base['x'], base['z']
    apex = (bx, 0.7071, bz)
    for (dx, dz) in [(0.5, 0), (-0.5, 0), (0, 0.5), (0, -0.5)]:
        em = (bx + dx, 0, bz + dz)
        tgt = [em[i] + (apex[i] - em[i]) / 3 for i in range(3)]
        t = at(page, *tgt)
        drag(page, tx, ty, t['x'], t['y'])
    ok(page.evaluate('window.__mm.count()') == 5, f'four pyramid faces placed (count={page.evaluate("window.__mm.count()")})')
    ok(page.evaluate('window.__mm.closed()'), 'pyramid is closed')
    page.wait_for_timeout(600)
    page.screenshot(path=f'{out}/3-pyramid-ipad-landscape.png')

    # ---- drag a tile back to the tray removes it
    t = page.evaluate('window.__mm.screen(window.__mm.world.tiles[4].center)')
    trb = page.locator('#tray').bounding_box()
    drag(page, t['x'], t['y'], trb['x'] + trb['width'] / 2, trb['y'] + trb['height'] / 2)
    ok(page.evaluate('window.__mm.count()') == 5, 'a quick drag across a tile turns the view, it does not tear the tile off')
    page.wait_for_timeout(700)
    t = page.evaluate('window.__mm.screen(window.__mm.world.tiles[4].center)')
    hold_drag(page, t['x'], t['y'], trb['x'] + trb['width'] / 2, trb['y'] + trb['height'] / 2)
    ok(page.evaluate('window.__mm.count()') == 4, 'holding a tile, then dragging it onto the tray, puts it away')

    # ---- other sizes
    for (w, h, label) in [(375, 667, 'small phone portrait'), (667, 375, 'small phone landscape'), (430, 932, 'large phone portrait'), (932, 430, 'large phone landscape'), (1440, 900, 'desktop'), (320, 568, 'tiny phone')]:
        page.set_viewport_size({'width': w, 'height': h}); page.wait_for_timeout(700)
        layout_check(page, label)
        ok(page.evaluate('window.__mm.count()') == 4, f'{label}: build kept')
        page.screenshot(path=f'{out}/4-{label.replace(" ", "-")}.png')

    # ---- reload keeps the build (local storage)
    page.reload(); page.wait_for_timeout(1200)
    ok(page.evaluate('window.__mm.count()') == 4, 'reload restores the saved build')

    # ---- dark theme
    page.set_viewport_size({'width': 820, 'height': 1180})
    page.evaluate("document.documentElement.dataset.theme='dark'"); page.wait_for_timeout(600)
    page.screenshot(path=f'{out}/5-dark-ipad.png')

    errs = [e for e in errs if 'Failed to load resource' not in e]
    ok(not errs, 'no console errors' + ('' if not errs else ': ' + ' | '.join(errs[:5])))
    b.close()
srv.terminate()
print('\nALL PASSED' if not fails else f'\n{fails} FAILED')
