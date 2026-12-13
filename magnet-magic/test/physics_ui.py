# Real physics in the app: a sturdy cube stays exactly put, a tall lone wall falls,
# the earthquake button shakes things, and the easy mode never collapses.
import json, subprocess, sys, pathlib
from playwright.sync_api import sync_playwright
root = pathlib.Path(__file__).resolve().parent.parent
URL = 'file://' + str(root / 'index.html')
out = str(root / 'test' / 'shots')
fails = 0
def ok(c, m):
    global fails
    print(('PASS ' if c else 'FAIL ') + m)
    if not c: fails += 1
js = """
import { World, floorCandidate, edgeCandidates } from '../src/geom.js';
import { Vector3 } from 'three';
const mk = (wallH, lid) => {
  const w = new World();
  const b = w.add('S', 'blue', floorCandidate(w, 'S', new Vector3(0, 0, 0)).m);
  const up = (t, i) => w.add('S', 'red', edgeCandidates(w, 'S', t, i).find(c => Math.abs(c.normal.y) < 0.05 && c.centre.y > t.center.y + 0.3).m);
  const top = (t) => t.edges.findIndex((e, k) => !t.bonds[k].length && Math.abs(e.a.y - e.b.y) < 0.01 && e.a.y > t.center.y + 0.3);
  if (lid) { for (let i = 0; i < 4; i++) up(b, i); const wl = w.tiles[1]; w.add('S', 'green', edgeCandidates(w, 'S', wl, top(wl)).sort((a, c) => c.closures - a.closures)[0].m); }
  else { let t = up(b, 0); for (let k = 1; k < wallH; k++) t = up(t, top(t)); }
  return w.serialize();
};
console.log(JSON.stringify({ cube: mk(0, true), wall: mk(8, false), wall3: mk(3, false) }));
"""
(root / 'tools' / '_phys.mjs').write_text(js)
data = json.loads(subprocess.check_output(['node', str(root / 'tools' / '_phys.mjs')], cwd=root))
(root / 'tools' / '_phys.mjs').unlink()
def heights(page): return page.evaluate("window.__mm.world.tiles.map(t => +t.center.y.toFixed(2))")
with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-gl=swiftshader', '--enable-unsafe-swiftshader'])
    for physics in [True, False]:
        for name in ['cube', 'wall']:
            ctx = b.new_context(viewport={'width': 900, 'height': 760})
            ctx.add_init_script(f"localStorage.setItem('magnet-magic.v1', JSON.stringify({{tiles: {json.dumps(data[name])}, color: 'red', muted: true}})); localStorage.setItem('magnet-magic.settings', JSON.stringify({{physics: {str(physics).lower()}}}))")
            page = ctx.new_page(); errs = []
            page.on('pageerror', lambda e: errs.append(str(e)))
            page.goto(URL); page.wait_for_timeout(500)
            before = heights(page)
            page.evaluate("window.__mm.physicsCheck && window.__mm.physicsCheck()")
            states = []
            for _ in range(40):  # until the check (and any fall) is over
                page.wait_for_timeout(500)
                st = page.evaluate('window.__mm.physicsState()'); states.append(st)
                if st == 'idle' and len(states) > 2: break
            after = heights(page)
            print('   states', ''.join(x[0] for x in states))
            moved = max(abs(a - c) for a, c in zip(before, after)) if len(before) == len(after) else 99
            mode = 'real' if physics else 'easy'
            if name == 'cube': ok(moved < 0.001, f'{mode}: the cube stays exactly as built (moved {moved})')
            else:
                if physics: ok(moved > 1, f'{mode}: an 8-high lone wall falls over (top moved {moved:.2f})')
                else: ok(moved < 0.001, f'{mode}: nothing collapses in easy mode')
            ok(page.is_visible('#quake') == physics, f'{mode}: earthquake button {"shown" if physics else "hidden"}')
            if physics and name == 'cube':
                page.click('#quake'); page.wait_for_timeout(900)
                page.screenshot(path=f'{out}/physics-quake.png')
                page.wait_for_timeout(6000)
                ok(page.evaluate('window.__mm.count()') == 6, 'real: the cube rides out the earthquake in one piece')
            if physics and name == 'wall': page.screenshot(path=f'{out}/physics-fallen.png')
            ok(not errs, f'{mode}/{name}: no errors {errs[:2]}')
            ctx.close()
    # a flick on the top of a 3-high wall pokes it over; undo stands it back up
    ctx = b.new_context(viewport={'width': 900, 'height': 760})
    ctx.add_init_script(f"localStorage.setItem('magnet-magic.v1', JSON.stringify({{tiles: {json.dumps(data['wall3'])}, color: 'red', muted: true}})); localStorage.setItem('magnet-magic.settings', JSON.stringify({{physics: true}}))")
    page = ctx.new_page(); errs = []
    page.on('pageerror', lambda e: errs.append(str(e)))
    page.goto(URL); page.wait_for_timeout(800)
    before = heights(page)
    top = max(range(len(before)), key=lambda i: before[i])
    c = page.evaluate(f"(() => {{ const t = window.__mm.world.tiles[{top}]; return window.__mm.screen(t.center.clone().lerp(t.edges.reduce((a, e) => e.mid.y > a.mid.y ? e : a).mid, 0.6)); }})()")
    page.mouse.move(c['x'], c['y']); page.mouse.down()  # a quick flick across the top tile
    for i in range(1, 5): page.mouse.move(c['x'] - 14 * i, c['y'] - 4 * i); page.wait_for_timeout(12)
    page.mouse.up(); page.wait_for_timeout(300)
    ok(page.evaluate('window.__mm.physicsState()') == 'live', 'real: a flick on the wall pokes it (live)')
    for _ in range(30):
        page.wait_for_timeout(400)
        if page.evaluate('window.__mm.physicsState()') == 'idle': break
    after = heights(page)
    ok(len(after) == len(before) and max(abs(a - c) for a, c in zip(before, after)) > 0.8, f'real: the poked wall falls ({before} -> {after})')
    page.screenshot(path=f'{out}/physics-poke.png')
    page.click('#undo'); page.wait_for_timeout(600)
    ok(heights(page) == before, 'real: undo stands the wall back up')
    ok(not errs, f'poke: no errors {errs[:2]}')
    ctx.close()
    b.close()
print('\nALL PASSED' if not fails else f'\n{fails} FAILED')
sys.exit(1 if fails else 0)
