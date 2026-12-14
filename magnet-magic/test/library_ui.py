# The library: filters, size builder, inventory, settings and the step-by-step guide.
import time, sys, pathlib
from playwright.sync_api import sync_playwright
from gpuargs import gpu_args
URL = 'file://' + str(pathlib.Path(__file__).resolve().parent.parent / 'index.html')
out = str(pathlib.Path(__file__).resolve().parent / 'shots')
fails = 0
def ok(c, m):
    global fails
    print(('PASS ' if c else 'FAIL ') + m)
    if not c: fails += 1
def wait_phase(page, want, secs=30):
    t = time.time()
    while time.time() - t < secs:
        if page.evaluate('window.__mm.showPhase()') == want: return True
        page.wait_for_timeout(150)
    return False
with sync_playwright() as p:
    b = p.chromium.launch(args=gpu_args(['--use-gl=swiftshader', '--enable-unsafe-swiftshader']))
    for name, vp in [('tablet', (820, 1180)), ('phone', (390, 844))]:
        ctx = b.new_context(viewport={'width': vp[0], 'height': vp[1]}, has_touch=name == 'phone')
        page = ctx.new_page(); errs = []
        page.on('pageerror', lambda e: errs.append(str(e)))
        page.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
        page.goto(URL); page.evaluate('localStorage.clear()'); page.reload(); page.wait_for_timeout(1200)
        page.click('#magic'); page.wait_for_timeout(800)
        total = page.evaluate("document.querySelectorAll('.card[data-id]:not([data-id=surprise])').length")
        lib = len(page.evaluate('window.__mm.library()'))
        ok(total == lib, f'{name}: library lists every build ({total}/{lib})')
        page.click('.chip[data-size="xl"]'); page.wait_for_timeout(300)
        counts = page.evaluate("[...document.querySelectorAll('.card .cstars small')].map(s => parseInt(s.textContent))")
        ok(len(counts) > 0 and all(c > 120 for c in counts), f'{name}: giant filter shows only 120+ tile builds ({len(counts)}, smallest {min(counts) if counts else 0})')
        page.click('.chip[data-fam="tower"]'); page.wait_for_timeout(300)
        page.screenshot(path=f'{out}/lib-{name}-giant-towers.png')
        page.click('.chip[data-size="all"]'); page.wait_for_timeout(200)
        # size builder: a 40-floor tower
        page.click('.card.gen'); page.wait_for_selector('#pbody .gctrl')
        page.fill('#pbody input[data-p="h"]', '40'); page.dispatch_event('#pbody input[data-p="h"]', 'input'); page.wait_for_timeout(700)
        facts = page.inner_text('.dfacts')
        n40 = int(facts.split()[0]) if facts.split()[0].isdigit() else 0
        ok(n40 > 150 and 'מטר' in facts, f'{name}: size builder counts a 40-floor tower ({facts.strip()})')
        page.wait_for_timeout(600); page.screenshot(path=f'{out}/lib-{name}-builder.png')
        page.click('#pclose'); page.wait_for_timeout(200)
        # inventory: add a Magna-Tiles 32 box, filter to what fits
        page.click('#invbtn'); page.wait_for_selector('.ilist')
        page.click('.chip[data-preset="mt32"]'); page.wait_for_timeout(300)
        inv = page.evaluate('window.__mm.inv()')
        ok(inv['enabled'] and inv['shapes'].get('S') == 14 and inv['shapes'].get('L') == 2, f'{name}: Magna-Tiles 32 preset adds 14 squares and 2 big squares')
        page.screenshot(path=f'{out}/lib-{name}-inventory.png')
        page.click('#icol'); page.wait_for_timeout(200)
        ok(page.evaluate('window.__mm.inv().colorsRequired'), f'{name}: colours-required switch')
        page.click('#icol'); page.wait_for_timeout(200)
        page.click('#pclose'); page.wait_for_timeout(200)
        page.click('.chip[data-fam="all"]'); page.click('#ffit'); page.wait_for_timeout(400)
        fit = page.evaluate("[...document.querySelectorAll('.card[data-id] .badge')].map(b => b.className.includes('yes'))")
        ok(len(fit) > 0 and all(fit), f'{name}: "only what I have" shows {len(fit)} builds, all buildable')
        page.screenshot(path=f'{out}/lib-{name}-fits.png')
        page.click('#ffit'); page.wait_for_timeout(200)
        # step-by-step: a small house
        page.click('.chip[data-fam="house"]'); page.wait_for_timeout(300)
        page.click('.card[data-id="house:2-1-1"]'); page.wait_for_selector('#dguide')
        page.screenshot(path=f'{out}/lib-{name}-detail.png')
        page.click('#dguide'); page.wait_for_timeout(1500)
        g = page.evaluate('window.__mm.guide()')
        ok(g and g['step'] == 0 and g['steps'] > 3, f'{name}: guide starts at step 1 of {g and g["steps"]}')
        page.click('#gnext'); page.wait_for_timeout(300); page.click('#gnext'); page.wait_for_timeout(300); page.click('#gprev'); page.wait_for_timeout(300)
        g2 = page.evaluate('window.__mm.guide()')
        ok(g2['step'] == 1, f'{name}: next, next, back lands on step 2')
        page.screenshot(path=f'{out}/lib-{name}-guide.png')
        for _ in range(g2['steps']): 
            if not page.evaluate('window.__mm.guide()'): break
            page.click('#gnext'); page.wait_for_timeout(120)
        ok(wait_phase(page, 'done', 20), f'{name}: finishing the guide plays the victory dance')
        want = page.evaluate("window.__mm.recipeSize('house:2-1-1')")
        ok(page.evaluate('window.__mm.count()') == want, f'{name}: the whole house is on the table ({want} tiles)')
        page.click('#exit'); page.wait_for_timeout(2400)
        # settings: physics switch persists
        page.click('#magic'); page.wait_for_timeout(300); page.click('#setbtn'); page.wait_for_selector('#sphys')
        page.click('#sphys'); page.wait_for_timeout(200)
        ok(page.evaluate("JSON.parse(localStorage.getItem('magnet-magic.settings')).physics") is True, f'{name}: real physics switch is saved')
        page.click('#sphys'); page.wait_for_timeout(200)
        ok(not errs, f'{name}: no console errors {errs[:3]}')
        ctx.close()
    b.close()
print('\nALL PASSED' if not fails else f'\n{fails} FAILED')
sys.exit(1 if fails else 0)
