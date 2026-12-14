# App icons and the in-app logo for Magnet Heroes (גיבורי המגנטים), cut from
# the artwork in tools/logo-source.jpg: a rounded white card with a ring of
# magnetic tiles, on a white page. The card is lifted off the page, its corners
# filled (iOS wants an opaque icon) or left clear, and scaled to every size.
from PIL import Image, ImageDraw, ImageFilter
import os
here = os.path.dirname(os.path.abspath(__file__)); root = os.path.dirname(here)
src = Image.open(os.path.join(here, 'logo-source.jpg')).convert('RGB')
# the card, measured on the 2048px artwork: a square from (295, 304), 1462px, corner radius about 276px
X0, Y0, S, R = 295, 304, 1462, 276
card = src.crop((X0, Y0, X0 + S, Y0 + S))
def rounded_mask(size, r, ss=4):
    m = Image.new('L', (size * ss, size * ss), 0)
    ImageDraw.Draw(m).rounded_rectangle((0, 0, size * ss - 1, size * ss - 1), radius=r * ss, fill=255)
    return m.resize((size, size), Image.LANCZOS)
mask = rounded_mask(S, R - 4)  # a hair inside the card's own edge
# an opaque version: each corner outside the curve takes the card's colour near it
def patch(x, y, n=24):
    p = card.crop((x - n, y - n, x + n, y + n)).resize((1, 1), Image.BOX)
    return p.getpixel((0, 0))
k = int(R * 0.7)
cols = {(0, 0): patch(k, k), (1, 0): patch(S - k, k), (0, 1): patch(k, S - k), (1, 1): patch(S - k, S - k)}
full = Image.new('RGB', (S, S))
for (qx, qy), c in cols.items(): full.paste(c, (qx * S // 2, qy * S // 2, (qx + 1) * S // 2 + qx, (qy + 1) * S // 2 + qy))
full = full.filter(ImageFilter.GaussianBlur(S // 6))
full.paste(card, (0, 0), mask)
clear = card.convert('RGBA'); clear.putalpha(mask)
def save(im, size, name):
    im.resize((size, size), Image.LANCZOS).save(os.path.join(root, name))
save(full, 180, 'icon-180.png')            # apple-touch-icon: opaque, iOS rounds it
save(clear, 192, 'icon-192.png')           # favicon and install dialogs: the card's own rounded shape
save(clear, 512, 'icon-512.png')
# maskable: the ring must sit inside the middle 80% circle, so the card shrinks a little on its own colour
bg = Image.new('RGB', (S, S), tuple((a + b) // 2 for a, b in zip(cols[(0, 0)], cols[(1, 1)])))
small = full.resize((int(S * 0.9), int(S * 0.9)), Image.LANCZOS)
bg.paste(small, ((S - small.width) // 2, (S - small.height) // 2), rounded_mask(small.width, int(R * 0.9)))
save(bg, 512, 'icon-maskable-512.png')
# the logo in the app's title bar (inlined by build.mjs)
clear.resize((112, 112), Image.LANCZOS).save(os.path.join(root, 'src', 'logo.webp'), 'WEBP', quality=88, method=6)
print('icons and logo written')
