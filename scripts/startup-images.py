"""Run python3 scripts/startup-images.py with Pillow to rebuild the iOS launch
images and print their index.html links. Keep sizing in sync with #splash.
"""
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'public/assets/startup'
BG = (0x1E, 0x4A, 0x4A)
# (CSS width, CSS height, pixel ratio)
DEVICES = [
    (440, 956, 3), (402, 874, 3), (430, 932, 3), (393, 852, 3), (428, 926, 3), (390, 844, 3),
    (375, 812, 3), (414, 896, 3), (414, 896, 2), (375, 667, 2), (414, 736, 3),
    (820, 1180, 2), (834, 1194, 2), (834, 1112, 2), (768, 1024, 2), (1024, 1366, 2),
]
logo = Image.open(ROOT / 'public/assets/ui/logo.webp').convert('RGBA')
OUT.mkdir(parents=True, exist_ok=True)
for w, h, r in DEVICES:
    for orient, (cw, ch) in (('portrait', (w, h)), ('landscape', (h, w))):
        pw, ph = cw * r, ch * r
        lw = round(min(cw * 0.8, 440, ch * 1.2) * r)  # CSS width: min(80vw, 440px, 120vh)
        lh = round(lw * logo.height / logo.width)
        resized = logo.resize((lw, lh), Image.Resampling.LANCZOS)
        # Quantise only the artwork. Reserve the transparent corner's colour for the backdrop.
        tile = Image.new('RGB', resized.size, BG)
        tile.paste(resized, mask=resized)
        tile = tile.quantize(128, dither=Image.Dither.NONE)
        bg = tile.getpixel((0, 0))
        palette = tile.getpalette()
        palette[3 * bg:3 * bg + 3] = BG
        img = Image.new('P', (pw, ph), bg)
        img.putpalette(palette)
        img.paste(tile, ((pw - lw) // 2, (ph - lh) // 2))
        name = f'{pw}x{ph}.png'
        img.save(OUT / name, optimize=True)
        print(
            f'    <link rel="apple-touch-startup-image" href="%BASE_URL%assets/startup/{name}" '
            f'media="(device-width: {w}px) and (device-height: {h}px) and (-webkit-device-pixel-ratio: {r}) and (orientation: {orient})" />'
        )
