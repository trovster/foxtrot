"""App icons and the social card.

    python3 scripts/icons.py      (after scripts/logo.py)

Icons: Dash's head (art/raw/icon.png) full bleed on the dusk teal; the operating system rounds the corners.
Social card: public/assets/img/og-image.jpg, 1200 x 630: a painted meadow, Dash mid-leap in the middle and the logo.
"""
from pathlib import Path
from PIL import Image, ImageFilter

from logo import paint

ROOT = Path(__file__).resolve().parent.parent
UI = ROOT / 'public/assets/ui'
IMG = ROOT / 'public/assets/img'
TEAL = (0x1E, 0x4A, 0x4A)


def icons():
    head = Image.open(ROOT / 'art/raw/icon.png').convert('RGBA')
    head = head.crop(head.getbbox())
    big = Image.new('RGBA', (1024, 1024), TEAL + (255,))
    k = 860 / max(head.size)
    head = head.resize((round(head.width * k), round(head.height * k)), Image.LANCZOS)
    big.alpha_composite(head, ((1024 - head.width) // 2, (1024 - head.height) // 2 + 30))
    for name, size in [('favicon-32', 32), ('apple-touch-icon', 180), ('icon-192', 192), ('icon-512', 512)]:
        big.convert('RGB').resize((size, size), Image.LANCZOS).save(UI / f'{name}.png', optimize=True)


def og():
    W, H = 1200, 630
    card = paint('sky-day', 'spring').crop((160, 0, 1760, 840)).resize((W, H), Image.LANCZOS)
    grass = round(680 * H / 840)
    # Dash mid-leap: the most stretched run frame from the original sheet, feet a little above the grass
    fox = Image.open(ROOT / 'dash/sprites.png').convert('RGBA').crop((0, 0, 600, 280))
    box = fox.getchannel('A').point(lambda v: 255 if v > 40 else 0).getbbox()
    fox = fox.crop(box)  # centred on the fox himself, nose to tail tip, not on his frame
    fk = 0.7
    fox = fox.resize((round(fox.width * fk), round(fox.height * fk)), Image.LANCZOS)
    card.alpha_composite(fox, ((W - fox.width) // 2, grass - 36 - round((242 - box[1]) * fk)))
    # the lettering in solid cream with a soft teal shadow, so it reads over the scene
    mask = Image.open(UI / 'logo-mask.png').getchannel('A')
    lw = 860
    mask = mask.resize((lw, lw * mask.height // mask.width), Image.LANCZOS)
    at = ((W - lw) // 2, 30)
    shadow = Image.new('RGBA', mask.size, (14, 40, 40, 255))
    shadow.putalpha(mask.filter(ImageFilter.GaussianBlur(9)).point(lambda v: v * 150 // 255))
    card.alpha_composite(shadow, (at[0], at[1] + 6))
    ink = Image.new('RGBA', mask.size, (255, 244, 227, 255))
    ink.putalpha(mask)
    card.alpha_composite(ink, at)
    out = IMG / 'og-image.jpg'
    for q in (86, 80, 74, 68):
        card.convert('RGB').save(out, quality=q, optimize=True, progressive=True)
        if out.stat().st_size < 250_000:
            break
    print(f'{out.relative_to(ROOT)}  {out.stat().st_size // 1024} KB')


if __name__ == '__main__':
    UI.mkdir(parents=True, exist_ok=True)
    IMG.mkdir(parents=True, exist_ok=True)
    icons()
    og()
