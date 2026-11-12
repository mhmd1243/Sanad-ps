"""Builds the Sanad brand SVGs from IBM Plex Sans Arabic Bold + a cross-stitch tatreez star.

The word is converted to outlines (no font needed at runtime). Outputs go to brand/svg/.
Run: python brand/build_brand.py
"""
import math
from pathlib import Path
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.boundsPen import BoundsPen

ROOT = Path(__file__).resolve().parent
OUT = ROOT / 'svg'
OUT.mkdir(exist_ok=True)
NAVY, TEAL, WHITE = '#172d48', '#287c7b', '#ffffff'

font = TTFont(ROOT.parent / 'public/fonts/plex-arabic-700.woff2')
gs = font.getGlyphSet()
hmtx = font['hmtx']
# Contextual forms resolved from the font's GSUB (init/medi/fina): سـ ٮـ ـد (dotless nun; the star is its dot)
GLYPHS = ['uniFEAA', 'uni0640', 'glyph00242', 'uniFEB3']  # visual left-to-right: د ـ ٮ س (one kashida widens the word like the reference)


def word_path():
    """Returns (svg path d, width, (xmin,ymin,xmax,ymax)) in font units with y pointing down, and the nun tooth centre x."""
    parts, x, tooth = [], 0, None
    bp_all = None
    for g in GLYPHS:
        pen = SVGPathPen(gs)
        bp = BoundsPen(gs)
        gs[g].draw(pen)
        gs[g].draw(bp)
        parts.append((x, pen.getCommands()))
        if g == 'glyph00242':
            b = bp.bounds
            tooth = (x + (b[0] + b[2]) / 2, b[3])
        b = bp.bounds
        b = (b[0] + x, b[1], b[2] + x, b[3])
        bp_all = b if bp_all is None else (min(bp_all[0], b[0]), min(bp_all[1], b[1]), max(bp_all[2], b[2]), max(bp_all[3], b[3]))
        x += hmtx[g][0]
    d = ''.join(f'<path transform="translate({px} 0)" d="{cmd}"/>' for px, cmd in parts)
    return d, bp_all, tooth


def stitch(cx, cy, s, color, w=0.36):
    h = s * 0.4
    return (f'<path d="M{cx-h:.2f} {cy-h:.2f}L{cx+h:.2f} {cy+h:.2f}M{cx+h:.2f} {cy-h:.2f}L{cx-h:.2f} {cy+h:.2f}" '
            f'stroke="{color}" stroke-width="{s*w:.2f}" stroke-linecap="round"/>')


def star_cells(R=10, t0=3.0, t1=10.0, wmax=1.3, tip=0.2):
    """8-petal tatreez star on a stitch grid ({(i,j): role}); petals lean in pairs around each axis,
    with a diamond ring of 8 stitches around a single centre stitch, as in the reference artwork."""
    cells = {}
    for i in range(-R - 1, R + 2):
        for j in range(-R - 1, R + 2):
            if i == 0 and j == 0:
                cells[(i, j)] = 'core'
                continue
            if abs(i) + abs(j) == 2:
                cells[(i, j)] = 'ring'
                continue
            if abs(i) + abs(j) < 2:
                continue
            r = math.hypot(i, j)
            ang = math.degrees(math.atan2(j, i)) % 360
            for k in range(8):
                da = (ang - (22.5 + 45 * k) + 180) % 360 - 180
                t = r * math.cos(math.radians(da))
                off = abs(r * math.sin(math.radians(da)))
                if t0 <= t <= t1:
                    u = (t - t0) / (t1 - t0)
                    if off <= wmax * math.sin(math.pi * min(1, u * 1.15)) ** 0.8 + tip:
                        cells[(i, j)] = 'petal'
                        break
    return cells


CELLS = star_cells()


def star(cx, cy, s, petal=TEAL, ring=NAVY, core=TEAL, square=False):
    out = []
    for (i, j), role in CELLS.items():
        c = {'petal': petal, 'ring': ring, 'core': core}[role]
        x, y = cx + i * s, cy + j * s
        if square:
            out.append(f'<rect x="{x-s*.45:.2f}" y="{y-s*.45:.2f}" width="{s*.9:.2f}" height="{s*.9:.2f}" fill="{c}"/>')
        else:
            out.append(stitch(x, y, s, c))
    return ''.join(out)


def mini_diamond(cx, cy, s, color):
    return ''.join(stitch(cx + dx * s, cy + dy * s, s, color) for dx, dy in ((0, -1), (1, 0), (0, 1), (-1, 0)))


def band(width, s, colors=(TEAL, NAVY), row=TEAL, link=TEAL, stars=7):
    """Embroidered band: top/bottom rows of X stitches, `stars` stars alternating colours, diamond links."""
    h = 15 * s
    out = []
    n = int(width // s)
    for k in range(n):
        x = (k + 0.5) * (width / n)
        out.append(stitch(x, s, s * 0.9, row))
        out.append(stitch(x, h - s, s * 0.9, row))
    gap = width / stars
    sc = s * 0.52
    for k in range(stars):
        cx = gap * (k + 0.5)
        out.append(star(cx, h / 2, sc, colors[k % 2], colors[(k + 1) % 2], colors[k % 2]))
        if k < stars - 1:
            out.append(mini_diamond(cx + gap / 2, h / 2, s * 0.7, link))
    return out, h


def merge_stitches(body):
    """Merges all stitch paths that share stroke colour and width into one <path> (keeps files small)."""
    import re
    groups, order = {}, []
    def take(m):
        key = (m.group(2), m.group(3))
        if key not in groups:
            groups[key] = []
            order.append(key)
            groups[key].append(m.group(1))
            return f'@@{len(order)-1}@@'
        groups[key].append(m.group(1))
        return ''
    body = re.sub(r'<path d="([^"]+)" stroke="([^"]+)" stroke-width="([^"]+)" stroke-linecap="round"/>', take, body)
    for k, key in enumerate(order):
        body = body.replace(f'@@{k}@@', f'<path d="{"".join(groups[key])}" stroke="{key[0]}" stroke-width="{key[1]}" stroke-linecap="round" fill="none"/>')
    return body


def svg(w, h, body, title='سند'):
    body = merge_stitches(body)
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w:.0f} {h:.0f}"><title>{title}</title>{body}</svg>'


def wordmark(ink=NAVY, petal=TEAL, ring=NAVY, core=TEAL, with_band=False, band_colors=(TEAL, NAVY), pad=20):
    d, (x0, y0, x1, y1), (tx, ttop) = word_path()
    sc = 0.2  # font units -> svg units
    star_s = (y1 - y0) * sc * 0.5 / 21  # star ~half the word height, 21 stitches wide
    star_r = 10 * star_s
    W = (x1 - x0) * sc + 2 * pad
    top = pad + star_r * 2 + star_s * 1.5
    base = top + y1 * sc  # baseline y
    gx = pad - x0 * sc
    body = f'<g fill="{ink}" transform="translate({gx:.2f} {base:.2f}) scale({sc} {-sc})">{d}</g>'
    scx = gx + tx * sc
    scy = base - ttop * sc - star_r - star_s * 1.5
    body += star(scx, scy, star_s, petal, ring, core)
    H = base - y0 * sc + pad
    if with_band:
        b, bh = band(W - 2 * pad, (W - 2 * pad) / 80, band_colors)
        body += f'<g transform="translate({pad} {H - pad + 14:.2f})">{"".join(b)}</g>'
        H += bh + 14
    return svg(W, H, body), (W, H)


def icon(bg=NAVY, petal=TEAL, ring=WHITE, core=TEAL, rx=0.22, square=False, size=100, side=True):
    s = size / 27
    body = f'<rect width="{size}" height="{size}" rx="{size*rx:.1f}" fill="{bg}"/>' if bg else ''
    body += star(size / 2, size / 2, s, petal, ring, core, square)
    if side and not square:  # side diamonds, as in the reference icon
        for sx in (-1, 1):
            body += ''.join(stitch(size / 2 + sx * 8 * s + dx * s, size / 2 + dy * s, s, ring)
                            for dx, dy in ((0, -2), (1, -1), (2, 0), (1, 1), (0, 2), (-1, 1), (-2, 0), (-1, -1)))
    return svg(size, size, body)


if __name__ == '__main__':
    files = {
        'wordmark.svg': wordmark()[0],
        'wordmark-white.svg': wordmark(WHITE, TEAL, WHITE, TEAL)[0],
        'wordmark-band.svg': wordmark(with_band=True)[0],
        'wordmark-band-white.svg': wordmark(WHITE, TEAL, WHITE, TEAL, True, (TEAL, WHITE))[0],
        'logo.svg': wordmark(pad=2)[0],
        'logo-white.svg': wordmark(WHITE, TEAL, WHITE, TEAL, pad=2)[0],
        'icon.svg': icon(),
        'icon-light.svg': icon(None, TEAL, NAVY, TEAL),
        'favicon.svg': icon(square=True),
        'star.svg': icon(None, TEAL, NAVY, TEAL, side=False),
    }
    b, bh = band(1200, 6)
    files['band.svg'] = svg(1200, bh, ''.join(b))
    b, bh = band(400, 5, stars=5)
    files['band-strip.svg'] = svg(400, bh, ''.join(b))
    for name, content in files.items():
        (OUT / name).write_text(content, encoding='utf-8')
    print('wrote', ', '.join(files))
