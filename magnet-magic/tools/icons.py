import cairocffi as cairo, math
# App icons for Magnet Heroes (גיבורי המגנטים): the hero shield with a
# horseshoe magnet and a lightning bolt, on a calm light card.
def hexrgb(h): h = h.lstrip('#'); return tuple(int(h[i:i+2], 16) / 255 for i in (0, 2, 4))

def rounded(c, x, y, w, h, r):
    c.new_sub_path()
    c.arc(x + w - r, y + r, r, -math.pi / 2, 0); c.arc(x + w - r, y + h - r, r, 0, math.pi / 2)
    c.arc(x + r, y + h - r, r, math.pi / 2, math.pi); c.arc(x + r, y + r, r, math.pi, 3 * math.pi / 2)
    c.close_path()

def icon(size, path, pad_frac, corner=True):
    s = cairo.ImageSurface(cairo.FORMAT_ARGB32, size, size); c = cairo.Context(s)
    g = cairo.LinearGradient(0, 0, 0, size)
    g.add_color_stop_rgb(0, *hexrgb('#f7f9ff')); g.add_color_stop_rgb(1, *hexrgb('#dfe7fb'))
    if corner: rounded(c, 0, 0, size, size, size * 0.22)
    else: c.rectangle(0, 0, size, size)
    c.set_source(g); c.fill()
    # the emblem is drawn in a 48-unit box, centred
    k = size * (1 - 2 * pad_frac) / 48; ox = oy = size * pad_frac
    P = lambda x, y: (ox + x * k, oy + y * k)
    # soft shadow, then the shield
    for dy, a in ((1.6, .18), (0.8, .12)):
        c.save(); c.translate(0, dy * k)
        shield(c, P); c.set_source_rgba(.11, .25, .84, a); c.fill(); c.restore()
    shield(c, P)
    sg = cairo.LinearGradient(*P(0, 3), *P(0, 45))
    sg.add_color_stop_rgb(0, *hexrgb('#3b7bff')); sg.add_color_stop_rgb(1, *hexrgb('#1d3fd6'))
    c.set_source(sg); c.fill()
    # a lighter right half, like light from the side
    c.move_to(*P(24, 3)); c.line_to(*P(41.5, 9.2)); c.line_to(*P(41.5, 21.8))
    c.curve_to(*P(41.5, 32.8), *P(34.2, 41), *P(24, 45)); c.close_path()
    c.set_source_rgba(1, 1, 1, .12); c.fill()
    # the horseshoe magnet with red poles
    c.set_line_width(5.4 * k); c.set_line_cap(cairo.LINE_CAP_BUTT)
    c.move_to(*P(15.5, 13)); c.line_to(*P(15.5, 22.5))
    cx, cy = P(24, 22.5); c.arc_negative(cx, cy, 8.5 * k, math.pi, 0); c.line_to(*P(32.5, 13))
    c.set_source_rgb(1, 1, 1); c.stroke()
    c.set_source_rgb(*hexrgb('#ff3b4e'))
    for x in (15.5, 32.5): c.move_to(*P(x, 12.4)); c.line_to(*P(x, 16.8)); c.stroke()
    # the lightning bolt
    pts = [(25.6, 15.4), (20.2, 24), (24.1, 24), (22.2, 31.8), (29, 21.4), (25, 21.4), (27.3, 15.4)]
    c.move_to(*P(*pts[0]))
    for p in pts[1:]: c.line_to(*P(*p))
    c.close_path(); c.set_source_rgb(*hexrgb('#ffc400')); c.fill()
    s.write_to_png(path)

def shield(c, P):
    c.move_to(*P(24, 3)); c.line_to(*P(41.5, 9.2)); c.line_to(*P(41.5, 21.8))
    c.curve_to(*P(41.5, 32.8), *P(34.2, 41), *P(24, 45))
    c.curve_to(*P(13.8, 41), *P(6.5, 32.8), *P(6.5, 21.8))
    c.line_to(*P(6.5, 9.2)); c.close_path()

icon(180, 'icon-180.png', 0.12)
icon(192, 'icon-192.png', 0.12)
icon(512, 'icon-512.png', 0.12)
icon(512, 'icon-maskable-512.png', 0.2, corner=False)
