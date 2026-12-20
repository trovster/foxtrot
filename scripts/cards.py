"""Typesets the Meet Dash character cards: art/raw/card-<name>.png -> public/assets/img/cards/dash-<name>.webp (1000 x 1400).

    python3 scripts/logo.py && python3 scripts/cards.py

The illustrations leave plain bands at the top (22%) and bottom (14%): the name goes on top in the logo's lettering, every
card at the same size (the longest name fits), so the spelling is exact; the FOXTROT logo sits in the bottom band.
"""
from pathlib import Path
from PIL import Image, ImageFilter

from logo import font, lettering

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / 'art/raw'
OUT = ROOT / 'public/assets/img/cards'
LOGO = ROOT / 'public/assets/ui/logo.webp'
W, H = 1000, 1400
NAMES = {'dash': 'DASH', 'run': 'RUN', 'leap': 'LEAP', 'burrow': 'BURROW'}
CREAM = (255, 244, 227)
TRACK = 0.04


def shadowed(base, mask, colour, offset=6, blur=10, shade=(60, 20, 5, 110)):
    shadow = Image.new('RGBA', base.size, shade)
    shadow.putalpha(mask.filter(ImageFilter.GaussianBlur(blur)).point(lambda v: v * shade[3] // 255))
    base.alpha_composite(shadow, (0, offset))
    ink = Image.new('RGBA', base.size, colour + (255,))
    ink.putalpha(mask)
    base.alpha_composite(ink)


def heading_size():
    """The font size (at 2x) at which the longest name fills 72% of the card's width."""
    longest = max(NAMES.values(), key=len)
    size = 400
    while True:
        f = font(size)
        if sum(f.getlength(c) for c in longest) + TRACK * size * (len(longest) - 1) <= W * 2 * 0.72:
            return size
        size -= 2


def card(key, size):
    im = Image.open(RAW / f'card-{key}.png').convert('RGBA').resize((W, H), Image.LANCZOS)

    # the name, in the logo's lettering (no ears), across the top band
    title = Image.new('L', (W, H), 0)
    word = lettering(NAMES[key], width=W * 2, height=round(H * 0.15) * 2, ears=False, track=TRACK, size=size)
    word = word.resize((W, round(H * 0.15)), Image.LANCZOS)
    title.paste(word, (0, round(H * 0.11 - word.height / 2)))
    shadowed(im, title, CREAM)

    # the logo, centred in the bottom band
    logo = Image.open(LOGO).convert('RGBA')
    lw = round(W * 0.46)
    logo = logo.resize((lw, round(logo.height * lw / logo.width)), Image.LANCZOS)
    at = ((W - lw) // 2, round(H * 0.93 - logo.height / 2))
    shade = Image.new('RGBA', (W, H), (60, 20, 5, 0))
    alpha = Image.new('L', (W, H), 0)
    alpha.paste(logo.getchannel('A'), at)
    shade.putalpha(alpha.filter(ImageFilter.GaussianBlur(6)).point(lambda v: v * 90 // 255))
    im.alpha_composite(shade, (0, 4))
    im.alpha_composite(logo, at)
    return im.convert('RGB')


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    size = heading_size()
    for key in NAMES:
        out = OUT / f'dash-{key}.webp'
        card(key, size).save(out, quality=82, method=6)
        print(f'{out.relative_to(ROOT)}  {out.stat().st_size // 1024} KB')


if __name__ == '__main__':
    main()
