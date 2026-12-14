# Screenshot finished builds from two sides without playing the show.
# usage: python3 tools/preview.py id1 id2 ...  -> /tmp/preview.png
import json, subprocess, sys, pathlib, os
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'test'))
from gpuargs import gpu_args
from PIL import Image
root = pathlib.Path(__file__).resolve().parent.parent
builds = json.loads(subprocess.check_output(['node', str(root / 'tools/preview.mjs'), *sys.argv[1:]], cwd=root))
url = 'file://' + str(root / 'index.html')
shots = []
with sync_playwright() as p:
    b = p.chromium.launch(args=gpu_args(['--use-gl=swiftshader', '--enable-unsafe-swiftshader'], visual=True))
    for rid, tiles in builds.items():
        ctx = b.new_context(viewport={'width': 900, 'height': 700})
        ctx.add_init_script(f"localStorage.setItem('magnet-magic.v1', JSON.stringify({{tiles: {json.dumps(tiles)}, color: 'red', muted: true}}))")
        pg = ctx.new_page(); pg.goto(url); pg.wait_for_timeout(1200)
        row = []
        for k in range(2):
            pg.click('#fit'); pg.wait_for_timeout(700)
            f = '/tmp/pv-' + rid.replace(':', '_') + f'-{k}.png'; pg.screenshot(path=f); row.append(f)
            pg.click('#rotr'); pg.wait_for_timeout(250); pg.click('#rotr'); pg.wait_for_timeout(700)
        shots.append((rid, row)); ctx.close()
    b.close()
w, h = 450, 350
sheet = Image.new('RGB', (w * 2, h * len(shots)), 'white')
for i, (rid, row) in enumerate(shots):
    for k, f in enumerate(row): sheet.paste(Image.open(f).convert('RGB').resize((w, h)), (k * w, i * h))
sheet.save('/tmp/preview.png')
print('ok', [s[0] for s in shots])
