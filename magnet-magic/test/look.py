import sys, time, subprocess, os
from playwright.sync_api import sync_playwright
from gpuargs import gpu_args
# Views, backgrounds and spotlights: every lens draws the build, the panel works, no errors.
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8769', '-d', '.'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(0.8)
out = 'test/shots'; os.makedirs(out, exist_ok=True)
fails = 0
def ok(c, m):
    global fails
    print(('PASS ' if c else 'FAIL ') + m)
    if not c: fails += 1
def wait_phase(page, want, secs=40):
    t = time.time()
    while time.time() - t < secs:
        if page.evaluate('window.__mm.showPhase()') == want: return True
        page.wait_for_timeout(150)
    return False

build = sys.argv[1] if len(sys.argv) > 1 else 'castle'
with sync_playwright() as p:
    b = p.chromium.launch(args=gpu_args(['--use-angle=swiftshader', '--enable-unsafe-swiftshader']))
    page = b.new_page(viewport={'width': 1180, 'height': 820})
    errs = []
    page.on('console', lambda m: errs.append(m.text) if m.type == 'error' and 'Failed to load resource' not in m.text else None)
    page.on('pageerror', lambda e: errs.append(str(e)))
    page.goto('http://localhost:8769/index.html'); page.evaluate('localStorage.clear()'); page.reload(); page.wait_for_timeout(1200)
    page.evaluate(f"window.__mm.startShow('{build}')")
    ok(wait_phase(page, 'done'), f'{build} built')
    page.wait_for_timeout(500); page.click('#keep'); page.wait_for_timeout(1500)
    n = page.evaluate('window.__mm.count()')

    # the panel opens from the view button and every pill is on screen
    page.click('#view'); page.wait_for_timeout(300)
    ok(page.is_visible('#vpanel'), 'view panel opens')
    r = page.evaluate("(() => { const P = document.getElementById('vpanel').getBoundingClientRect(); return [...document.querySelectorAll('#vpanel .vp')].map(b => { const r = b.getBoundingClientRect(); return r.left >= Math.max(0, P.left) && r.top >= Math.max(0, P.top) && r.right <= Math.min(innerWidth, P.right) && r.bottom <= Math.min(innerHeight, P.bottom) && r.height >= 40; }); })()")
    ok(len(r) == 13 and all(r), f'13 pills on screen, at least 40px tall ({sum(r)}/{len(r)})')
    page.screenshot(path=f'{out}/look-panel.png')

    def inside():
        # every corner of every tile lands on the screen
        return page.evaluate("""(() => { const w = window.__mm.world; let bad = 0; for (const t of w.tiles) for (const v of t.verts) { const s = window.__mm.screen(v); if (s.x < 0 || s.y < 0 || s.x > innerWidth || s.y > innerHeight) bad++; } return bad; })()""")

    for mode in ['iso', '3d', 'top', 'front', 'side']:
        page.click(f'#vpanel .vp[data-k="view"][data-v="{mode}"]'); page.wait_for_timeout(1400)
        v = page.evaluate('window.__mm.view()')
        ok(v['mode'] == mode and v['persp'] == (mode == '3d'), f'{mode}: lens set ({v["mode"]}, perspective {v["persp"]})')
        ok(inside() == 0, f'{mode}: the whole build is on screen')
        page.screenshot(path=f'{out}/look-{mode}.png')

    # front view: a tile dropped on the floor still lands on the floor
    page.click('#vpanel .vp[data-k="view"][data-v="front"]'); page.wait_for_timeout(1200)
    page.click('#view'); page.wait_for_timeout(200)
    bb = page.locator('.shape[data-shape="S"]').bounding_box(); c = page.evaluate('window.__mm.at(5,0,0)')
    page.mouse.move(bb['x'] + 30, bb['y'] + 30); page.mouse.down()
    for i in range(1, 14): page.mouse.move(bb['x'] + 30 + (c['x'] - bb['x'] - 30) * i / 13, bb['y'] + 30 + (c['y'] - bb['y'] - 30) * i / 13); page.wait_for_timeout(16)
    page.mouse.up(); page.wait_for_timeout(700)
    ok(page.evaluate('window.__mm.count()') == n + 1, 'front view: a tile dropped beside the build is added')

    # 3D: dragging the empty table tilts the view
    page.evaluate("window.__mm.view('3d')"); page.wait_for_timeout(500)
    p0 = page.evaluate('window.__mm.view().pitch')
    page.mouse.move(80, 300); page.mouse.down(); page.mouse.move(120, 420, steps=8); page.mouse.up(); page.wait_for_timeout(500)
    p1 = page.evaluate('window.__mm.view().pitch')
    ok(p1 > p0 + 0.2, f'3D: dragging down tilts the view ({p0:.2f} -> {p1:.2f})')
    page.evaluate("window.__mm.view('iso')"); page.wait_for_timeout(400)

    # backgrounds and lights
    page.click('#view'); page.wait_for_timeout(200)
    for bg in ['white', 'blueprint', 'table']:
        page.click(f'#vpanel .vp[data-k="bg"][data-v="{bg}"]'); page.wait_for_timeout(500)
        ok(page.evaluate('document.documentElement.dataset.bg') == bg, f'background {bg}')
        page.screenshot(path=f'{out}/look-bg-{bg}.png')
    for k in [1, 2, 3, 4, 0]:
        page.click(f'#vpanel .vp[data-k="lights"][data-v="{k}"]'); page.wait_for_timeout(600)
        ok(page.evaluate('window.__mm.look().spots') == k, f'{k} spotlights')
        page.screenshot(path=f'{out}/look-lights-{k}.png')

    # remembered after a reload
    page.click('#vpanel .vp[data-k="view"][data-v="3d"]'); page.click('#vpanel .vp[data-k="bg"][data-v="blueprint"]'); page.click('#vpanel .vp[data-k="lights"][data-v="2"]'); page.wait_for_timeout(400)
    page.reload(); page.wait_for_timeout(1500)
    v = page.evaluate('window.__mm.view()'); l = page.evaluate('window.__mm.look()')
    ok(v['mode'] == '3d' and l['bg'] == 'blueprint' and l['spots'] == 2, f'choices kept after reload ({v["mode"]}, {l["bg"]}, {l["spots"]})')
    page.screenshot(path=f'{out}/look-reload.png')
    # tapping the table closes the panel
    page.click('#view'); page.wait_for_timeout(200); page.mouse.click(60, 200); page.wait_for_timeout(200)
    ok(not page.is_visible('#vpanel'), 'tapping the table closes the panel')
    # tiny phone and small landscape: the whole panel fits, nothing to scroll
    for vw, vh in [(320, 568), (667, 375)]:
        page.set_viewport_size({'width': vw, 'height': vh}); page.wait_for_timeout(500)
        if not page.is_visible('#vpanel'): page.click('#view'); page.wait_for_timeout(300)
        r = page.evaluate("(() => { const P = document.getElementById('vpanel'); const R = P.getBoundingClientRect(); return { fits: P.scrollHeight <= P.clientHeight + 1, inside: R.top >= 0 && R.left >= 0 && R.right <= innerWidth && R.bottom <= innerHeight }; })()")
        ok(r['fits'] and r['inside'], f'{vw}x{vh}: the view panel fits on screen {r}')
        page.screenshot(path=f'{out}/look-panel-{vw}.png')
    ok(not errs, 'no console errors' + ('' if not errs else ': ' + ' | '.join(errs[:4])))
    b.close()
srv.terminate()
print('\nALL PASSED' if not fails else f'\n{fails} FAILED')
