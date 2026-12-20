"""The FOXTROT lettering: Unbounded Black (OFL, scripts/fonts) with fox ears on the first O.

    python3 scripts/logo.py

Writes public/assets/ui/logo-mask.png (white letters on transparent: the title screen's live mask, scenery seen through the
letters) and public/assets/ui/logo.webp (the letters filled with a painted dusk meadow, with a slim cream outline).
"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent
FONT = ROOT / 'scripts/fonts/Unbounded.ttf'
LAYERS = ROOT / 'src/art/layers'
OUT = ROOT / 'public/assets/ui'
W, H = 2400, 600
CREAM = (255, 244, 227, 255)
K = 2  # supersampling


def font(size, weight=900):
    f = ImageFont.truetype(str(FONT), size)
    f.set_variation_by_axes([weight])
    return f


def lettering(text='FOXTROT', width=W * K, height=H * K, ears=True, track=0.02, size=None):
    """White letters on transparent, centred and fitted (or at a given font size); fox ears on the first O."""
    fixed = size is not None
    size = size or height
    while True:
        f = font(size)
        widths = [f.getlength(c) for c in text]
        total = sum(widths) + track * size * (len(text) - 1)
        top = f.getbbox('O')[1]
        tall = f.getbbox('O')[3] - top
        if fixed or (total <= width * 0.94 and tall <= height * (0.66 if ears else 0.9)):
            break
        size -= 4
    im = Image.new('L', (width, height), 0)
    d = ImageDraw.Draw(im)
    x = (width - total) / 2
    y = (height - tall) / 2 - top + (tall * 0.12 if ears else 0)
    for c, w in zip(text, widths):
        d.text((x, y), c, font=f, fill=255)
        if ears and c == 'O':
            ears = False
            l, t, r, _ = f.getbbox('O')
            l, r, t = x + l, x + r, y + t
            ow = r - l
            for side in (-1, 1):
                # a pointed ear leaning out over each shoulder of the O
                cx = (l + r) / 2 + side * ow * 0.28
                base = ow * 0.36
                d.polygon([
                    (cx - base / 2, t + ow * 0.12),
                    (cx + base / 2, t + ow * 0.12),
                    (cx + side * ow * 0.16, t - ow * 0.36),
                ], fill=255)
        x += w + track * size
    return im


def paint(sky='sky-dawn', season='summer'):
    """A 1920 x 1080 painted meadow from the game's own layers (no near foliage), surface at y 680 as in the game."""
    canvas = Image.new('RGBA', (1920, 1080))
    canvas.alpha_composite(Image.open(LAYERS / f'{sky}.webp').convert('RGBA').resize((1920, 820), Image.LANCZOS), (0, 0))
    for depth, y, h in [('far', 200, 500), ('mid', 80, 620), ('ground', 640, 440)]:
        im = Image.open(LAYERS / f'meadow-{season}-{depth}.webp').convert('RGBA')
        im = im.resize((round(im.width * h / im.height), h), Image.LANCZOS)
        for x in range(-im.width // 3, 1920, im.width):
            canvas.alpha_composite(im, (x, y)) if x >= 0 else canvas.alpha_composite(im.crop((-x, 0, im.width, h)), (0, y))
    return canvas


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    big = lettering()
    mask = big.resize((W, H), Image.LANCZOS)
    white = Image.new('RGBA', (W, H), (255, 255, 255, 255))
    white.putalpha(mask)
    white.save(OUT / 'logo-mask.png', optimize=True)

    outline = big.filter(ImageFilter.MaxFilter(19)).resize((W, H), Image.LANCZOS)
    logo = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    rim = Image.new('RGBA', (W, H), CREAM)
    rim.putalpha(outline)
    logo.alpha_composite(rim)
    fill = paint().crop((0, 150, 1920, 630)).resize((W, H), Image.LANCZOS)
    fill.putalpha(mask)
    logo.alpha_composite(fill)
    logo.save(OUT / 'logo.webp', quality=90, method=6)
    print(f"{OUT / 'logo.webp'}  {(OUT / 'logo.webp').stat().st_size // 1024} KB")


if __name__ == '__main__':
    main()
