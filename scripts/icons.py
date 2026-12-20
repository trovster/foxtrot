"""App icons and the social card.

    python3 scripts/icons.py      (after scripts/logo.py)

Icons: Dash's head (art/raw/icon.png) full bleed on the dusk teal; the operating system rounds the corners.
Social card: public/assets/img/og-image.jpg, 1200 x 630: a painted meadow, Dash seated on the left (cut out of the
DASH card) and the logo to his right, standing on the grass.
"""
from collections import deque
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


def fox_mask(im, seed):
    """Dash on the DASH card, by colour: his saturated orange, cream fur and maroon points, the part joined to `seed`,
    holes filled; the sunset around him is lighter orange, yellow or peach."""
    w, h = im.size
    px = im.load()
    def fox(p):
        r, g, b = p
        return (r >= 205 and g <= 128 and b <= 45) or (r >= 245 and g >= 218 and b >= 195) or (r < 160 and g < 70)
    m = bytearray(1 if fox(px[x, y]) else 0 for y in range(h) for x in range(w))
    # close small gaps (antialiased seams between his colours) before joining
    raw = Image.frombytes('L', (w, h), bytes(v * 255 for v in m)).filter(ImageFilter.MaxFilter(3)).filter(ImageFilter.MinFilter(3))
    m = raw.tobytes()
    keep = bytearray(w * h)
    sx, sy = seed
    q = deque([(sx, sy)]); keep[sy * w + sx] = 1
    while q:
        x, y = q.popleft()
        for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
            i = ny * w + nx
            if 0 <= nx < w and 0 <= ny < h and m[i] and not keep[i]:
                keep[i] = 1; q.append((nx, ny))
    # fill holes: whatever the outside can't reach
    out = bytearray(w * h)
    q = deque()
    for x in range(w):
        for y in (0, h - 1):
            if not keep[y * w + x]: out[y * w + x] = 1; q.append((x, y))
    for y in range(h):
        for x in (0, w - 1):
            if not keep[y * w + x]: out[y * w + x] = 1; q.append((x, y))
    while q:
        x, y = q.popleft()
        for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
            i = ny * w + nx
            if 0 <= nx < w and 0 <= ny < h and not keep[i] and not out[i]:
                out[i] = 1; q.append((nx, ny))
    mask = Image.frombytes('L', (w, h), bytes(0 if v else 255 for v in out))
    return mask.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.8))


def og():
    W, H = 1200, 630
    card = paint('sky-day', 'spring').crop((160, 0, 1760, 840)).resize((W, H), Image.LANCZOS)
    grass = round(680 * H / 840)
    # Dash as he sits on the DASH card, cut out of the painting, on the left of the meadow
    card_art = Image.open(ROOT / 'art/raw/card-dash.png').convert('RGB')
    mask = fox_mask(card_art, (int(card_art.width * 0.6), int(card_art.height * 0.62)))
    fox = card_art.convert('RGBA')
    fox.putalpha(mask)
    fox = fox.crop(mask.getbbox())
    fh = 330
    fox = fox.resize((round(fox.width * fh / fox.height), fh), Image.LANCZOS)
    fx = 90
    card.alpha_composite(fox, (fx, grass - 14 - fh))
    # the lettering in solid cream with a soft teal shadow, so it reads over the scene: to Dash's right, standing on the
    # grass as he sits on it; padded, so the shadow's blur fades out instead of stopping at the letters' box
    mask = Image.open(UI / 'logo-mask.png').getchannel('A')
    mask = mask.crop(mask.getbbox())
    left = fx + fox.width + 60
    lw = W - 70 - left
    mask = mask.resize((lw, lw * mask.height // mask.width), Image.LANCZOS)
    pad = 40
    padded = Image.new('L', (mask.width + pad * 2, mask.height + pad * 2))
    padded.paste(mask, (pad, pad))
    mask = padded
    at = (left - pad, grass - 14 - (mask.height - pad))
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
