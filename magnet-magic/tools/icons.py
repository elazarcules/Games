import cairocffi as cairo, math, sys
def hexrgb(h): h=h.lstrip('#'); return tuple(int(h[i:i+2],16)/255 for i in (0,2,4))
def icon(size, path, pad_frac):
    s = cairo.ImageSurface(cairo.FORMAT_ARGB32, size, size); c = cairo.Context(s)
    r = size*0.22 if pad_frac==0 else 0
    # background
    g = cairo.RadialGradient(size*.5, size*.4, size*.05, size*.5, size*.5, size*.75)
    g.add_color_stop_rgb(0, *hexrgb('#fffaf1')); g.add_color_stop_rgb(1, *hexrgb('#f2dcb8'))
    if r:
        c.new_sub_path(); c.arc(size-r, r, r, -math.pi/2, 0); c.arc(size-r, size-r, r, 0, math.pi/2); c.arc(r, size-r, r, math.pi/2, math.pi); c.arc(r, r, r, math.pi, 3*math.pi/2); c.close_path()
    else:
        c.rectangle(0,0,size,size)
    c.set_source(g); c.fill()
    k = size*(1-2*pad_frac)/100; ox = oy = size*pad_frac
    def poly(pts, col):
        c.move_to(ox+pts[0][0]*k, oy+pts[0][1]*k)
        for x,y in pts[1:]: c.line_to(ox+x*k, oy+y*k)
        c.close_path()
        rr,gg,bb = hexrgb(col)
        c.set_source_rgba(rr,gg,bb,.55); c.fill_preserve()
        c.set_source_rgba(rr,gg,bb,1); c.set_line_width(5.5*k); c.set_line_join(cairo.LINE_JOIN_ROUND); c.stroke()
    # a little magnet-tile house: blue square wall, orange triangle roof, green door square
    poly([(22,48),(78,48),(78,84),(22,84)], '#2f8bff')
    poly([(16,48),(50,16),(84,48)], '#ff9a1f')
    poly([(42,62),(58,62),(58,84),(42,84)], '#36c95a')
    s.write_to_png(path)
icon(180,'icon-180.png',0.08)
icon(192,'icon-192.png',0.08)
icon(512,'icon-512.png',0.08)
icon(512,'icon-maskable-512.png',0.18)
