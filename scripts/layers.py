"""Turn the raw painted layers in art/raw/ into the shipped WebP strips in src/art/layers/.

    python3 scripts/layers.py            # every raw layer that is newer than its WebP
    python3 scripts/layers.py --all      # all of them

- Depth strips (far, mid, near, ground) and the tunnel are made seamless: the right end is cross-faded into the left
  (premultiplied, so silhouettes keep clean edges), and the game tiles them. A new biome or season cross-fades in time.
- Ground strips are shifted so the grass line sits exactly where the game's surface is (GRASS of the band height).
- Skies are only compressed.
"""
import sys
from pathlib import Path
from PIL import Image, ImageChops, ImageMath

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


def build(src):
    name = src.stem
    im = Image.open(src).convert('RGBA')
    if name.startswith('sky-'):
        im = im.convert('RGB')
    else:
        im = clean_alpha(im)
        if name.endswith('-ground'):
            im = align_ground(im)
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
