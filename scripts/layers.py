"""Turn the raw painted layers in art/raw/ into the shipped WebP strips in src/art/layers/.

    python3 scripts/layers.py            # every raw layer that is newer than its WebP
    python3 scripts/layers.py --all      # all of them

- Depth strips (far, mid, near, ground) and the tunnel are made seamless: the right end is cross-faded into the left
  (premultiplied, so silhouettes keep clean edges), and the game tiles them. A new biome or season cross-fades in time.
- Ground strips lose their painted roots (the game draws its own) and are shifted so the grass line sits exactly where
  the game's surface is (GRASS of the band height).
- Skies are only compressed.
"""
import sys
from pathlib import Path
from PIL import Image, ImageChops, ImageFilter, ImageMath

ROOT = Path(__file__).resolve().parent.parent
RAW, OUT = ROOT / 'art/raw', ROOT / 'src/art/layers'
SEAM = 0.12      # share of the width cross-faded to make a strip tile
GRASS = 40 / 440  # grass line within the ground band (design units 640-1080, surface at 680)
QUALITY = 80


def clean_alpha(im):
    """The generator paints interiors at alpha ~250 and leaves faint haze: snap both."""
    r, g, b, a = im.split()
    return Image.merge('RGBA', (r, g, b, a.point(lambda v: 0 if v < 10 else 255 if v > 240 else v)))


def grass_line(im):
    """Median over the columns of the first mostly-opaque row."""
    a = im.getchannel('A')
    w, h = im.size
    tops = []
    for x in range(0, w, 8):
        col = a.crop((x, 0, x + 1, h)).tobytes()
        tops.append(next((y for y, v in enumerate(col) if v > 200), h))
    tops.sort()
    return tops[len(tops) // 2]


def align_ground(im):
    g, h = grass_line(im), im.height
    if g > GRASS * h:
        c = round((g - GRASS * h) / (1 - GRASS))
        return im.crop((0, c, im.width, h))
    p = round((GRASS * h - g) / (1 - GRASS))
    out = Image.new('RGBA', (im.width, h + p))
    out.paste(im, (0, p))
    return out


def deroot(im):
    """Paint out the roots hanging from the grass line: the game draws its own, every one different, so the strip's two
    don't repeat across the screen. Root pixels are thin, bright orange strokes below the grass (bright against an
    opening of the soil, which drops anything thinner than k); each row's run of them is filled from the soil either side,
    since the bands of soil run sideways."""
    w, h = im.size
    g = grass_line(im)
    half = im.convert('RGB').resize((w // 2, h // 2), Image.Resampling.BOX)
    k = 15  # px at half size: wider than a root
    soil = half.filter(ImageFilter.MinFilter(k)).filter(ImageFilter.MaxFilter(k))
    hw, hh = half.size
    a, b = half.load(), soil.load()
    top, bottom = g // 2 + 3, min(hh, g // 2 + hh * 45 // 100)
    cand = set()
    for y in range(top, bottom):
        for x in range(hw):
            r, gg, bb = a[x, y]
            sr, sg, sb = b[x, y]
            if r - sr > 9 and gg - sg > 5 and r - bb > 80:
                cand.add((x, y))
    # pieces of one root (a tip the thresholds broke off) join across a pixel's gap; a root hangs from the grass line,
    # is thin (little of its box filled) and reaches down a way; rocks and pebbles are none of those
    grow = {(x + dx, y + dy) for (x, y) in cand for dx in (-1, 0, 1) for dy in (-1, 0, 1)}
    keep = set()
    seen = set()
    for p0 in grow:
        if p0 in seen:
            continue
        comp, stack = [p0], [p0]
        seen.add(p0)
        while stack:
            x, y = stack.pop()
            for dx in (-1, 0, 1):
                for dy in (-1, 0, 1):
                    p = (x + dx, y + dy)
                    if p in grow and p not in seen:
                        seen.add(p)
                        comp.append(p)
                        stack.append(p)
        xs = [p[0] for p in comp]; ys = [p[1] for p in comp]
        bw, bh = max(xs) - min(xs) + 1, max(ys) - min(ys) + 1
        if bh >= 12 and min(ys) < top + 30 and len(comp) / (bw * bh) < 0.4:
            keep.update(p for p in comp if p in cand)
    mask = Image.new('L', (hw, hh))
    mp = mask.load()
    for p in keep:
        mp[p] = 255
    mask = mask.filter(ImageFilter.MaxFilter(5)).resize((w, h), Image.Resampling.BILINEAR).point(lambda v: 255 if v > 40 else 0)
    # fill each masked run of a row from the soil either side of it: the bands of soil run sideways
    out = im.copy()
    src, m, o = im.load(), mask.load(), out.load()
    for y in range(h):
        x = 0
        while x < w:
            if not m[x, y]:
                x += 1
                continue
            x0 = x
            while x < w and m[x, y]:
                x += 1
            l, r = src[max(0, x0 - 2), y], src[min(w - 1, x + 1), y]
            n = x - x0 + 1
            for i in range(x0, x):
                t = (i - x0 + 1) / n
                o[i, y] = tuple(round(l[c] + (r[c] - l[c]) * t) for c in range(3)) + (src[i, y][3],)
    soft = mask.filter(ImageFilter.GaussianBlur(1.2))
    return Image.composite(out, im, soft)


def seamless(im):
    """Cross-fade the right end into the left so the strip tiles (the result is SEAM narrower). Blends premultiplied colour,
    so a silhouette fading out doesn't drag in the dark colour of transparent pixels."""
    n = round(im.width * SEAM)
    w = im.width - n
    h = im.height
    ramp = Image.linear_gradient('L').rotate(90).resize((n, h))  # 0 at the left -> 255
    ramp = ramp.point(lambda v: round(255 * (v / 255) ** 2 * (3 - 2 * v / 255)))  # smoothstep
    a, b = im.crop((0, 0, n, h)), im.crop((w, 0, im.width, h))  # a fades in over b
    alpha = Image.composite(a.getchannel('A'), b.getchannel('A'), ramp)
    bands = []
    for i in range(3):
        pa = ImageChops.multiply(a.getchannel(i), a.getchannel('A'))
        pb = ImageChops.multiply(b.getchannel(i), b.getchannel('A'))
        p = Image.composite(pa, pb, ramp)
        bands.append(ImageMath.lambda_eval(lambda e: e['convert'](e['min'](e['p'] * 255 / e['max'](e['q'], 1), 255), 'L'), p=p, q=alpha))
    out = im.crop((0, 0, w, h))
    out.paste(Image.merge('RGBA', (*bands, alpha)), (0, 0))
    return out


# The tunnel painting's passage, as fractions of its height: from just under the roof to below the floor, so the floor
# (73% down the painting) lands 84% down the game's burrow shape, where Dash runs.
TUNNEL_CROP = (0.245, 0.83)


def build(src):
    name = src.stem
    im = Image.open(src).convert('RGBA')
    if name.startswith('sky-'):
        im = im.convert('RGB')
    else:
        im = clean_alpha(im)
        if name.endswith('-ground'):
            im = align_ground(deroot(im))
        if name == 'tunnel':
            top, bottom = TUNNEL_CROP
            im = im.crop((0, round(im.height * top), im.width, round(im.height * bottom)))
        im = seamless(im)
    out = OUT / f'{name}.webp'
    im.save(out, quality=QUALITY, method=6)
    return out


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    every = '--all' in sys.argv
    names = [a for a in sys.argv[1:] if not a.startswith('--')]
    for src in sorted(RAW.glob('*.png')):
        stem = src.stem
        if not (stem.startswith('sky-') or stem == 'tunnel' or stem.rsplit('-', 1)[-1] in ('far', 'mid', 'near', 'ground')):
            continue
        if names and stem not in names:
            continue
        out = OUT / f'{stem}.webp'
        if every or names or not out.exists() or out.stat().st_mtime < src.stat().st_mtime:
            o = build(src)
            print(f'{o.relative_to(ROOT)}  {o.stat().st_size // 1024} KB')


if __name__ == '__main__':
    main()
