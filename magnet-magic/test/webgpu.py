import sys, time, subprocess, os, io, base64
from playwright.sync_api import sync_playwright
from gpuargs import gpu_args
from PIL import Image
# The WebGPU path itself: the renderer really runs on WebGPU, draws the scene,
# its lights and views, star sparkles, and reads thumbnails back the right way up.
# (Timing is generous: SwiftShader's software Vulkan is several times slower than a GPU.)
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8771', '-d', '.'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(0.8)
out = 'test/shots'; os.makedirs(out, exist_ok=True)
fails = 0
want = os.environ.get('GPU', 'webgpu')
def ok(c, m):
    global fails
    print(('PASS ' if c else 'FAIL ') + m)
    if not c: fails += 1
def wait_phase(page, phase, secs=90):
    t = time.time()
    while time.time() - t < secs:
        if page.evaluate('window.__mm.showPhase()') == phase: return True
        page.wait_for_timeout(250)
    return False
def drawn(page, path):
    # the share of the screen the 3D canvas changes: shot with it, then without it
    a = page.screenshot(path=path)
    page.evaluate("document.getElementById('scene').style.visibility = 'hidden'")
    b_ = page.screenshot()
    page.evaluate("document.getElementById('scene').style.visibility = ''")
    A = Image.open(io.BytesIO(a)).convert('RGB').resize((256, 192)); B = Image.open(io.BytesIO(b_)).convert('RGB').resize((256, 192))
    pa = A.get_flattened_data() if hasattr(A, 'get_flattened_data') else A.getdata()
    pb = B.get_flattened_data() if hasattr(B, 'get_flattened_data') else B.getdata()
    return sum(1 for p, q in zip(pa, pb) if abs(p[0] - q[0]) + abs(p[1] - q[1]) + abs(p[2] - q[2]) > 60) / (256 * 192)
def centroid_y(img, test):
    ys = [y for y in range(img.height) for x in range(0, img.width, 2) if test(*img.getpixel((x, y)))]
    return (sum(ys) / len(ys) / img.height, len(ys)) if ys else (None, 0)

with sync_playwright() as p:
    b = p.chromium.launch(args=gpu_args(['--use-angle=swiftshader', '--enable-unsafe-swiftshader'], visual=True))
    page = b.new_page(viewport={'width': 1024, 'height': 768}, reduced_motion='reduce')
    errs = []
    bad = ('THREE', 'WebGPU', 'WGSL', 'GPU', 'Device', 'shader')
    page.on('console', lambda m: errs.append(m.text[:200]) if (m.type == 'error' or (m.type == 'warning' and any(k in m.text for k in bad) and 'running under WebGL2' not in m.text and 'No available adapters' not in m.text and 'GPU stall' not in m.text)) and 'Failed to load resource' not in m.text else None)
    page.on('pageerror', lambda e: errs.append(str(e)[:200]))
    page.goto('http://localhost:8771/index.html'); page.evaluate('localStorage.clear()'); page.reload(); page.wait_for_timeout(3000)
    be = page.evaluate('window.__mm.backend()')
    ok(be == ('webgl2' if want == 'webgl' else 'webgpu'), f'renderer backend is {be}')

    empty = drawn(page, f'{out}/gpu-empty.png')
    print(f'     (the empty table: {empty:.3f} of the screen)')
    # a castle: drawn, with its shadow, and fireworks at the end
    page.evaluate("window.__mm.startShow('castle')")
    ok(wait_phase(page, 'finale', 90), 'castle show reaches its finale')
    page.wait_for_timeout(900); page.screenshot(path=f'{out}/gpu-finale.png')
    ok(wait_phase(page, 'done', 60), 'castle show finishes')
    page.click('#keep'); page.wait_for_timeout(2500)
    c = drawn(page, f'{out}/gpu-castle.png')
    ok(c > empty + 0.04, f'the castle is drawn ({c:.3f} of the screen)')

    # every lens and 0 to 4 spotlights draw (the shadow maps compile on WebGPU)
    for mode in ['iso', '3d', 'top', 'front', 'side']:
        page.evaluate(f"window.__mm.view('{mode}')"); page.wait_for_timeout(1800)
        c = drawn(page, f'{out}/gpu-view-{mode}.png')
        ok(c > 0.03, f'{mode} view draws ({c:.3f})')
    page.evaluate("window.__mm.view('iso')")
    for bg, n in [('table', 1), ('white', 2), ('blueprint', 3), ('table', 4), ('table', 0)]:
        r = page.evaluate(f"window.__mm.look('{bg}', {n})"); page.wait_for_timeout(2200)
        c = drawn(page, f'{out}/gpu-light-{bg}-{n}.png')
        ok(r['spots'] == n and c > 0.05, f'{bg} with {n} spotlights draws ({c:.3f})')

    # thumbnails: rendered into a target, read back, upright (red roof above the sea-coloured walls)
    url = page.evaluate("window.__mm.thumb('tower:hex-8-pyr-sea', 256)")
    ok(url.startswith('data:image/png'), 'a thumbnail comes back as a PNG')
    img = Image.open(io.BytesIO(base64.b64decode(url.split(',', 1)[1]))).convert('RGBA')
    img.save(f'{out}/gpu-thumb.png')
    roof, nr = centroid_y(img, lambda r, g, b, a: a > 128 and r > 180 and g < 120 and b < 120)
    walls, nw = centroid_y(img, lambda r, g, b, a: a > 128 and b > 120 and r < 120)
    ok(nr > 50 and nw > 50 and roof < walls, f'thumbnail is upright (roof at {roof and round(roof, 2)}, walls at {walls and round(walls, 2)})')
    corner = img.getpixel((2, 2))
    ok(corner[3] == 0, f'thumbnail background is see-through {corner}')
    page.click('#magic'); page.wait_for_timeout(500)
    t = time.time(); n = 0
    while time.time() - t < 40:
        n = page.evaluate("[...document.querySelectorAll('#cards img[data-thumb]')].filter(i => i.src.startsWith('data:image/png')).length")
        if n >= 8: break
        page.wait_for_timeout(500)
    ok(n >= 8, f'library cards get their thumbnails ({n})')
    page.screenshot(path=f'{out}/gpu-library.png')

    ok(not errs, 'no renderer errors' + ('' if not errs else ': ' + ' | '.join(dict.fromkeys(errs))))
    b.close()
srv.terminate()
print('\nALL PASSED' if not fails else f'\n{fails} FAILED')
