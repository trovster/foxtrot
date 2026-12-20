"""Turn the raw painted layers in art/raw/ into the shipped WebP strips in src/art/layers/.

    python3 scripts/layers.py            # every raw layer that is newer than its WebP
    python3 scripts/layers.py --all      # all of them

- Depth strips (far, mid, near, ground) get a feathered left edge: the game overlaps each copy on the one before,
  so neighbouring images (even from another biome or season) cross-fade instead of meeting at a hard seam.
- Ground strips are shifted so the grass line sits exactly where the game's surface is (GRASS of the band height).
- The tunnel is made seamless for tiling. Skies are only compressed.
"""
import sys
from pathlib import Path
from PIL import Image, ImageChops

ROOT = Path(__file__).resolve().parent.parent
RAW, OUT = ROOT / 'art/raw', ROOT / 'src/art/layers'
FEATHER = 0.06   # share of the width cross-faded into the previous copy
GRASS = 40 / 440  # grass line within the ground band (design units 640-1080, surface at 680)
QUALITY = 80


def clean_alpha(im):
    """The generator paints interiors at alpha ~250 and leaves faint haze: snap both."""
    r, g, b, a = im.split()
    return Image.merge('RGBA', (r, g, b, a.point(lambda v: 0 if v < 10 else 255 if v > 240 else v)))


def feather(im):
    n = round(im.width * FEATHER)
    ramp = Image.linear_gradient('L').rotate(90).resize((n, im.height))  # 0 at the left edge -> 255
    ramp = ramp.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
    a = im.getchannel('A')
    a.paste(ImageChops.multiply(a.crop((0, 0, n, im.height)), ramp), (0, 0))
    im.putalpha(a)
    return im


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
    """Cross-fade the right end into the left so the strip tiles."""
    n = round(im.width * 0.1)
    w = im.width - n
    out = im.crop((0, 0, w, im.height))
    ramp = Image.linear_gradient('L').rotate(90).resize((n, im.height)).transpose(Image.Transpose.FLIP_LEFT_RIGHT)
    out.paste(Image.composite(im.crop((0, 0, n, im.height)), im.crop((w, 0, im.width, im.height)), ramp), (0, 0))
    return out


def build(src):
    name = src.stem
    im = Image.open(src).convert('RGBA')
    if name.startswith('sky-'):
        im = im.convert('RGB')
    elif name == 'tunnel':
        im = seamless(clean_alpha(im))
    else:
        im = clean_alpha(im)
        if name.endswith('-ground'):
            im = align_ground(im)
        im = feather(im)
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
