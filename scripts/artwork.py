"""The artwork gallery behind Meet Dash: the landscape paintings with the FOXTROT logo, and Dash's sprite sheets.

    python3 scripts/logo.py && python3 scripts/artwork.py

landscapes/<painting>.png -> public/assets/img/artwork/<name>.webp: each painting at full size with the logo in cream (as
on the cards, a little bigger): in a top corner clear of the painting's tree, or down in the soil.
dash/sprites.png, art/ref/dash-12.png, dash/run.gif -> public/assets/img/dash/: Dash's run-cycle sheets and animation.
run.mp4 -> public/assets/video/dash.mp4: the prototype video, copied as it is.
These are only fetched online, from Meet Dash: vite.config.ts leaves them out of the offline cache.
"""
import shutil
from pathlib import Path
from PIL import Image

from cards import CREAM, LOGO, shadowed

ROOT = Path(__file__).resolve().parent.parent
ART = ROOT / 'public/assets/img/artwork'
DASH = ROOT / 'public/assets/img/dash'
VIDEO = ROOT / 'public/assets/video'
# painting -> (name, side for the logo, its centre's height as a share of the painting's, or None for the top margin)
PAINTINGS = {
    'Fox Dash and the Orchard Leap-1.png': ('dash', 'left', 0.84),  # the middle of the soil band, clear of the badgers' den
    "Dash's Apple Leap Over the Woodland Brook-2.png": ('leap', 'right', None),
    'Dash in the Hollow Way-3.png': ('underground', 'left', None),
}
LOGO_WIDTH = 0.40  # of the painting's width
MARGIN = 0.035     # of the painting's width, from the top and the side


def painting(src, side, middle):
    im = Image.open(src).convert('RGBA')
    w = im.width
    logo = Image.open(LOGO).getchannel('A')
    logo = logo.crop(logo.getbbox())
    lw = round(w * LOGO_WIDTH)
    logo = logo.resize((lw, round(logo.height * lw / logo.width)), Image.LANCZOS)
    m = round(w * MARGIN)
    mark = Image.new('L', im.size, 0)
    y = m if middle is None else round(im.height * middle - logo.height / 2)
    mark.paste(logo, (m if side == 'left' else w - m - lw, y))
    shadowed(im, mark, CREAM, offset=5, blur=9)
    return im.convert('RGB')


def save(im, out, **opts):
    im.save(out, **opts)
    print(f'{out.relative_to(ROOT)}  {out.stat().st_size // 1024} KB')


def main():
    ART.mkdir(parents=True, exist_ok=True)
    DASH.mkdir(parents=True, exist_ok=True)
    for src, (name, side, middle) in PAINTINGS.items():
        save(painting(ROOT / 'landscapes' / src, side, middle), ART / f'{name}.webp', quality=86, method=6)
    save(Image.open(ROOT / 'dash/sprites.png').convert('RGBA'), DASH / 'sprites.webp', quality=90, method=6)
    save(Image.open(ROOT / 'art/ref/dash-12.png').convert('RGBA'), DASH / 'sprites-12.webp', quality=90, method=6)
    shutil.copyfile(ROOT / 'dash/run.gif', DASH / 'run.gif')
    print(f'{(DASH / "run.gif").relative_to(ROOT)}  {(DASH / "run.gif").stat().st_size // 1024} KB')
    VIDEO.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(ROOT / 'run.mp4', VIDEO / 'dash.mp4')
    print(f'{(VIDEO / "dash.mp4").relative_to(ROOT)}  {(VIDEO / "dash.mp4").stat().st_size // 1024} KB')


if __name__ == '__main__':
    main()
