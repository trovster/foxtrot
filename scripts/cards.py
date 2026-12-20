"""Typesets the Meet Dash character cards: art/raw/card-<name>.png -> public/assets/img/cards/dash-<name>.webp (1000 x 1400).

    python3 scripts/cards.py

The illustrations leave plain bands at the top (22%) and bottom (14%): the name goes on top in the logo's lettering, the line
below in a lighter weight, so the spelling is exact.
"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter, ImageStat

from logo import font, lettering

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / 'art/raw'
OUT = ROOT / 'public/assets/img/cards'
W, H = 1000, 1400
CARDS = {
    'dash': ('DASH', 'Quick, clever and a bit cheeky.'),
    'run': ('RUN', 'Never stops trotting.'),
    'leap': ('LEAP', 'Fences, streams and sheep.'),
    'burrow': ('BURROW', 'Knows every tunnel in the meadow.'),
}
CREAM = (255, 244, 227)
BROWN = (74, 30, 10)


def shadowed(base, mask, colour, offset=6, blur=10, shade=(60, 20, 5, 110)):
    shadow = Image.new('RGBA', base.size, shade)
    shadow.putalpha(mask.filter(ImageFilter.GaussianBlur(blur)).point(lambda v: v * shade[3] // 255))
    base.alpha_composite(shadow, (0, offset))
    ink = Image.new('RGBA', base.size, colour + (255,))
    ink.putalpha(mask)
    base.alpha_composite(ink)


def card(key):
    name, line = CARDS[key]
    im = Image.open(RAW / f'card-{key}.png').convert('RGBA').resize((W, H), Image.LANCZOS)

    # the name, in the logo's lettering (no ears), across the top band
    title = Image.new('L', (W, H), 0)
    word = lettering(name, width=W * 2, height=round(H * 0.15) * 2, ears=False, track=0.04).resize((W, round(H * 0.15)), Image.LANCZOS)
    box = word.getbbox()
    word = word.crop(box)
    k = min(1, (W * 0.72) / word.width)
    word = word.resize((round(word.width * k), round(word.height * k)), Image.LANCZOS)
    title.paste(word, ((W - word.width) // 2, round(H * 0.11 - word.height / 2)))
    shadowed(im, title, CREAM)

    # the line, centred in the bottom band, dark on light backgrounds and cream on dark ones
    band = im.crop((0, round(H * 0.86), W, H)).convert('L')
    colour = BROWN if ImageStat.Stat(band).mean[0] > 120 else CREAM
    text = Image.new('L', (W, H), 0)
    size = 46
    while font(size, 500).getlength(line) > W * 0.86:
        size -= 2
    d = ImageDraw.Draw(text)
    d.text((W / 2, H * 0.93), line, font=font(size, 500), fill=255, anchor='mm')
    shadowed(im, text, colour, offset=2, blur=4, shade=(60, 20, 5, 60 if colour == BROWN else 140))
    return im.convert('RGB')


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    for key in CARDS:
        out = OUT / f'dash-{key}.webp'
        card(key).save(out, quality=82, method=6)
        print(f'{out.relative_to(ROOT)}  {out.stat().st_size // 1024} KB')


if __name__ == '__main__':
    main()
