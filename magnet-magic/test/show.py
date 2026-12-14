import sys, time, subprocess, os
from playwright.sync_api import sync_playwright
from gpuargs import gpu_args
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8767', '-d', '.'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(0.8)
out = 'test/shots'; os.makedirs(out, exist_ok=True)
fails = 0
def ok(c, m):
    global fails
    print(('PASS ' if c else 'FAIL ') + m)
    if not c: fails += 1
def wait_phase(page, want, secs=20):
    t = time.time()
    while time.time() - t < secs:
        if page.evaluate('window.__mm.showPhase()') == want: return True
        page.wait_for_timeout(150)
    return False
def card(page, id):
    page.click(f'.card[data-id="{id}"]')
    if id != 'surprise':
        page.wait_for_selector('#dwatch', timeout=5000); page.click('#dwatch')

with sync_playwright() as p:
    b = p.chromium.launch(args=gpu_args(['--use-angle=swiftshader', '--enable-unsafe-swiftshader']))
    page = b.new_page(viewport={'width': 820, 'height': 1180})
    errs = []
    page.on('console', lambda m: errs.append(m.text) if m.type == 'error' and 'Failed to load resource' not in m.text else None)
    page.on('pageerror', lambda e: errs.append(str(e)))
    page.goto('http://localhost:8767/index.html'); page.evaluate('localStorage.clear()'); page.reload(); page.wait_for_timeout(1200)
    # the child's own build: one floor square
    bb = page.locator('.shape[data-shape="S"]').bounding_box(); c = page.evaluate('window.__mm.at(0,0,0)')
    page.mouse.move(bb['x'] + 30, bb['y'] + 30); page.mouse.down()
    for i in range(1, 12): page.mouse.move(bb['x'] + 30 + (c['x'] - bb['x'] - 30) * i / 11, bb['y'] + 30 + (c['y'] - bb['y'] - 30) * i / 11); page.wait_for_timeout(16)
    page.mouse.up(); page.wait_for_timeout(500)
    ok(page.evaluate('window.__mm.count()') == 1, "child's build: 1 tile")

    page.click('#magic'); page.wait_for_timeout(3000)
    ok(page.is_visible('#msheet'), 'picker opens')
    n = page.evaluate("[...document.querySelectorAll('.card img')].slice(0, 6).filter(i => i.src.startsWith('data:image')).length")
    ok(n == 6, f'first thumbnails rendered ({n}/6)')
    page.screenshot(path=f'{out}/8-picker.png')

    card(page, 'racer'); page.wait_for_timeout(2600)
    ok(page.evaluate('window.__mm.showPhase()') == 'build', 'race car show is building')
    page.screenshot(path=f'{out}/9-show-building.png')
    ok(wait_phase(page, 'done'), 'race car show finishes')
    ok(page.evaluate('window.__mm.count()') == 9, 'race car: 9 tiles')
    ok(page.is_visible('#again') and page.is_visible('#keep') and page.is_visible('#exit'), 'end buttons shown')
    page.wait_for_timeout(600); page.screenshot(path=f'{out}/10-show-done.png')

    page.click('#keep'); page.wait_for_timeout(700)
    ok(page.evaluate('window.__mm.showPhase()') == 'none' and page.is_visible('#tray'), 'keep: back to free play')
    ok(page.evaluate('window.__mm.count()') == 9, 'keep: the car stays on the table')
    page.click('#undo'); page.wait_for_timeout(500)
    ok(page.evaluate('window.__mm.count()') == 1, "undo brings back the child's own build")

    page.click('#magic'); page.wait_for_timeout(400); card(page, 'rocket')
    ok(wait_phase(page, 'finale', 25), 'rocket reaches its finale')
    page.wait_for_timeout(700); page.screenshot(path=f'{out}/11-rocket-launch.png')
    ok(wait_phase(page, 'done', 10), 'rocket lands and finishes')
    page.click('#again'); page.wait_for_timeout(2400)
    ok(page.evaluate('window.__mm.showPhase()') == 'build', 'again: the rocket rebuilds')
    page.click('#exit'); page.wait_for_timeout(2600)
    ok(page.evaluate('window.__mm.showPhase()') == 'none' and page.evaluate('window.__mm.count()') == 1, "exit mid-show restores the child's build")

    # rotate the device in the middle of a show
    page.click('#magic'); page.wait_for_timeout(400); card(page, 'castle'); page.wait_for_timeout(3000)
    page.set_viewport_size({'width': 1180, 'height': 820})
    ok(wait_phase(page, 'done', 25), 'castle finishes after a mid-show rotation')
    ok(page.evaluate('window.__mm.count()') == 25, 'castle: 25 tiles')
    page.wait_for_timeout(500); page.screenshot(path=f'{out}/12-castle-landscape.png')
    page.click('#exit'); page.wait_for_timeout(2600)

    # surprise
    page.click('#magic'); page.wait_for_timeout(400); card(page, 'surprise'); page.wait_for_timeout(2400)
    ok(page.evaluate('window.__mm.showPhase()') == 'build', 'surprise starts a show')
    page.click('#exit'); page.wait_for_timeout(2600)

    # every build plays to the end with all its tiles
    page.set_viewport_size({'width': 1180, 'height': 820})
    shots = {'rocket': 'finale', 'plane': 'finale', 'train': 'finale', 'robot': 'done', 'firetruck': 'done', 'launchpad': 'done'}
    # SHOWS=web runs only the photo builds, SHOWS=recipes only the hand-made ones (the full loop takes ~15 minutes)
    which = os.environ.get('SHOWS', 'all')
    ids = (page.evaluate('window.__mm.recipes()') if which in ('all', 'recipes') else []) + (page.evaluate('window.__mm.web()') if which in ('all', 'web') else [])
    for rid in ids:
        page.evaluate(f"window.__mm.startShow('{rid}')"); page.wait_for_timeout(300)
        want = page.evaluate(f"window.__mm.recipeSize('{rid}')")
        if rid in shots and shots[rid] == 'finale':
            wait_phase(page, 'finale', 40); page.wait_for_timeout(900 if rid != 'rocket' else 600)
            page.screenshot(path=f'{out}/show-{rid}-finale.png')
        done = wait_phase(page, 'done', 40)
        ok(done and page.evaluate('window.__mm.count()') == want, f'{rid}: show completes with {want} tiles')
        page.wait_for_timeout(700); page.screenshot(path=f'{out}/show-{rid}.png')
        page.click('#exit'); page.wait_for_timeout(2300)

    # phone: end buttons on screen
    page.set_viewport_size({'width': 375, 'height': 667})
    page.click('#magic'); page.wait_for_timeout(600)
    page.screenshot(path=f'{out}/13-picker-phone.png')
    card(page, 'bus'); ok(wait_phase(page, 'done', 25), 'phone: bus show finishes')
    page.wait_for_timeout(500)
    r = page.evaluate("['again','keep','exit'].map(id => { const b = document.getElementById(id).getBoundingClientRect(); return b.left >= 0 && b.top >= 0 && b.right <= innerWidth && b.bottom <= innerHeight && b.width >= 64; })")
    ok(all(r), f'phone: end buttons on screen and >= 64px {r}')
    page.wait_for_timeout(400); page.screenshot(path=f'{out}/14-phone-done.png')
    ok(not errs, 'no console errors' + ('' if not errs else ': ' + ' | '.join(errs[:4])))
    b.close()
srv.terminate()
print('\nALL PASSED' if not fails else f'\n{fails} FAILED')
