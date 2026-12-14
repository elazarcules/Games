import sys, time, subprocess
from playwright.sync_api import sync_playwright
from gpuargs import gpu_args
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8766', '-d', '.'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(0.8)
with sync_playwright() as p:
    b = p.chromium.launch(args=gpu_args(['--use-angle=swiftshader', '--enable-unsafe-swiftshader'], visual=True))
    page = b.new_page(viewport={'width': 820, 'height': 1180})
    page.goto('http://localhost:8766/index.html'); page.wait_for_timeout(2600)
    page.screenshot(path='test/shots/6-hint.png')
    def btn(s):
        bb = page.locator(f'.shape[data-shape="{s}"]').bounding_box(); return bb['x'] + bb['width']/2, bb['y'] + bb['height']/2
    sx, sy = btn('S'); c = page.evaluate('window.__mm.at(0,0,0)')
    page.mouse.move(sx, sy); page.mouse.down()
    for i in range(1, 15): page.mouse.move(sx + (c['x']-sx)*i/14, sy + (c['y']-sy)*i/14); page.wait_for_timeout(16)
    page.mouse.up(); page.wait_for_timeout(500)
    # change colour, then hover a triangle over the base's far edge, mid-drag
    page.click('.dot[data-color="orange"]')
    tx, ty = btn('T'); base = page.evaluate('window.__mm.centre(0)')
    tgt = page.evaluate(f'window.__mm.at({base["x"]}, 0.25, {base["z"]-0.35})')
    page.mouse.move(tx, ty); page.mouse.down()
    for i in range(1, 15): page.mouse.move(tx + (tgt['x']-tx)*i/14, ty + (tgt['y']-ty)*i/14); page.wait_for_timeout(16)
    page.wait_for_timeout(300)
    page.screenshot(path='test/shots/7-ghost.png', clip={'x': 160, 'y': 250, 'width': 500, 'height': 500})
    page.mouse.up(); b.close()
srv.terminate()
