"""Pack the sprite art into WebP atlases + Pixi spritesheet JSON in src/art/sprites/.

    python3 scripts/sprites.py [sheet…]   # the named sheets, or every sheet whose raw art exists

Generated sheets are only roughly gridded, so items are found as blobs in the alpha channel (on a coarse grid,
joined across small gaps), then read in rows, left to right, and named from SHEETS. Animation frames are padded to
one size with the feet on the bottom edge, so they play without jitter. A stream keeps only its water bowl and its
banks' grass or snow, so it sits in the ground's own soil.
"""
import json
import sys
from pathlib import Path
from PIL import Image, ImageChops, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
RAW, OUT = ROOT / 'art/raw', ROOT / 'src/art/sprites'
CELL = 6  # px per cell of the coarse blob grid

# sheet: (rows, names, anchor, animation or None, max width px of each frame after scaling)
SHEETS = {
    'dash-extra': (2, ['dive', 'dive-deep', 'emerge', 'stumble', 'glance', 'sit', 'sit-flick', 'swept'], 'feet', None, 600),
    'dash-duck': (2, [f'duck-{i}' for i in range(6)], 'feet', 'duck', 600),
    'dog-run': (4, [f'run-{i:02}' for i in range(12)], 'feet', 'run', 600),
    'dog-extra': (2, ['skid', 'bark', 'bark-2', 'sit'], 'feet', None, 600),
    'sheep': (2, [f'walk-{i}' for i in range(4)], 'feet', 'walk', 420),
    'props': (3, ['fence-a', 'fence-b', 'wall', 'hay', 'bramble', 'mud', 'puddle', 'tall-grass', 'mound', 'exit', 'gate', 'stream'],
              'feet', None, 640),
    'props-winter': (2, ['fence-a', 'fence-b', 'wall', 'hay', 'bramble', 'stream', 'tall-grass', 'mound'], 'feet', None, 640),
    'tall-wall': (1, ['green', 'winter'], 'feet', None, 340),
    'burrow-mouth': (1, ['green', 'winter'], 'feet', None, 760),
    'pickups': (2, ['apple', 'berries', 'feather', 'dandelion', 'sparkle', 'dust', 'splash', 'paw'], 'centre', None, 200),
    'under-wide': (2, ['badgers', 'dinosaur', 'warren', 'roots'], 'centre', None, 760),
    'under-small': (2, ['mole', 'ammonite', 'chest', 'mushrooms', 'hedgehog', 'acorns', 'horseshoe', 'snail'], 'centre', None, 380),
    'farmstead': (1, ['farmstead'], 'feet', None, 1200),
}


def blobs(im, count, rows):
    """Bounding box of the item in each grid cell, in reading order."""
    a = im.getchannel('A').point(lambda v: 255 if v > 40 else 0)
    gw, gh = (im.width + CELL - 1) // CELL, (im.height + CELL - 1) // CELL
    small = a.resize((gw, gh), Image.Resampling.BOX).point(lambda v: 255 if v > 20 else 0)
    px = small.load()
    seen = [[False] * gw for _ in range(gh)]
    found = []
    for y0 in range(gh):
        for x0 in range(gw):
            if seen[y0][x0] or not px[x0, y0]:
                continue
            stack, cells = [(x0, y0)], 0
            seen[y0][x0] = True
            bx0, by0, bx1, by1 = x0, y0, x0, y0
            while stack:
                x, y = stack.pop()
                cells += 1
                bx0, by0, bx1, by1 = min(bx0, x), min(by0, y), max(bx1, x), max(by1, y)
                for dx in (-2, -1, 0, 1, 2):  # joins pieces up to a cell apart (a leaf, a tail tip, a raised paw)
                    for dy in (-2, -1, 0, 1, 2):
                        nx, ny = x + dx, y + dy
                        if 0 <= nx < gw and 0 <= ny < gh and not seen[ny][nx] and px[nx, ny]:
                            seen[ny][nx] = True
                            stack.append((nx, ny))
            found.append((cells, (bx0 * CELL, by0 * CELL, min(im.width, (bx1 + 1) * CELL), min(im.height, (by1 + 1) * CELL))))
    # Every blob belongs to the grid cell its centre is in; a cell's blobs (a gate and its post, a hole and its
    # scattered soil) make one item.
    cols = count // rows
    cells = [None] * count
    for size, (x0, y0, x1, y1) in found:
        if size < 3:
            continue  # specks
        c = min(cols - 1, int((x0 + x1) / 2 / im.width * cols)) + cols * min(rows - 1, int((y0 + y1) / 2 / im.height * rows))
        b = cells[c]
        cells[c] = (x0, y0, x1, y1) if b is None else (min(b[0], x0), min(b[1], y0), max(b[2], x1), max(b[3], y1))
    if None in cells:
        raise SystemExit(f'empty grid cell {cells.index(None)} of {count}')
    return cells


RIM = (96, 40, 26)  # a stream's bowl: dark soil, cut into the ground strip's


def cut_stream(c):
    """Keep a stream's water (and the rocks in it) in a rounded bowl with a dark rim, and the grass or snow on its banks;
    drop the banks' soil, so the ground's own soil shows either side and the stream sits cut into it."""
    w, h = c.size
    px = c.load()
    bowl = Image.new('L', (w, h))
    bp = bowl.load()
    def wet(p):  # water, or ice (greener than snow's blue shadows)
        return p[3] > 128 and p[2] > p[0] + 25 and p[1] > p[0] + 18

    for y in range(h):
        # each row from its first run of water to its last (a stray pixel is not a run): the rocks standing in the
        # water, and the water's own edge
        runs, x = [], 0
        while x < w:
            if not wet(px[x, y]):
                x += 1
                continue
            s0 = x
            while x < w and wet(px[x, y]):
                x += 1
            if x - s0 >= 4:
                runs.append((s0, x))
        if runs and runs[-1][1] - runs[0][0] > w // 20:
            for x in range(runs[0][0], runs[-1][1]):
                bp[x, y] = 255
    # its sides from the lower half, where nothing but the stream is blue; the rows above are kept within them
    x0, _, x1, _ = bowl.crop((0, h // 2, w, h)).getbbox()
    side = Image.new('L', (w, h))
    side.paste(255, (x0, 0, x1, h))
    bowl = ImageChops.multiply(bowl, side).filter(ImageFilter.MaxFilter(7))
    x0, y0, x1, y1 = bowl.getbbox()
    rounded = Image.new('L', (w, h))  # the painting cut the bottom flat: round it off
    ImageDraw.Draw(rounded).ellipse((x0 - 2, y0 - (y1 - y0) * 1.4, x1 + 2, y1 - 3), fill=255)
    bowl = ImageChops.multiply(bowl, rounded).filter(ImageFilter.GaussianBlur(1))
    banks = Image.new('L', (w, h))  # grass or snow along the top
    gp = banks.load()
    for y in range(int(h * 0.6)):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a > 40 and ((g > r + 12 and g > b + 12) or min(r, g, b) > 195):
                gp[x, y] = 255
    banks = banks.filter(ImageFilter.MaxFilter(5)).filter(ImageFilter.MinFilter(5)).filter(ImageFilter.GaussianBlur(0.8))
    # only the bank's lip: fade out sideways, into the ground's own grass line
    fade = Image.new('L', (w, h))
    fp = fade.load()
    for x in range(w):
        d = max(x0 - x, x - x1, 0)
        v = round(255 * max(0, min(1, (44 - d) / 26)))
        for y in range(h):
            fp[x, y] = v
    banks = ImageChops.multiply(banks, fade)
    keep = ImageChops.lighter(bowl, banks)
    top = c.copy()
    top.putalpha(ImageChops.multiply(c.getchannel('A'), keep))
    pad = 6
    out = Image.new('RGBA', (w + pad * 2, h + pad))
    rim = bowl.filter(ImageFilter.MaxFilter(9)).filter(ImageFilter.GaussianBlur(1.5))
    out.paste(RIM + (255,), (pad, 0), rim)
    out.alpha_composite(top, (pad, 0))
    return out.crop(out.getchannel('A').point(lambda v: 255 if v > 40 else 0).getbbox())


def pack(frames, width=2048, pad=4):
    """Shelf-pack (name, image) pairs; returns the atlas and the positions."""
    x = y = shelf = 0
    pos = {}
    for name, im in frames:
        if x + im.width + pad > width:
            x, y, shelf = 0, y + shelf + pad, 0
        pos[name] = (x, y)
        x += im.width + pad
        shelf = max(shelf, im.height)
    atlas = Image.new('RGBA', (width, y + shelf))
    for name, im in frames:
        atlas.paste(im, pos[name])
    return atlas, pos


def write(sheet, frames, anchors, animations):
    atlas, pos = pack(frames)
    img = OUT / f'{sheet}.webp'
    atlas.save(img, quality=86, method=6)
    data = {
        'frames': {
            f'{sheet}/{n}': {
                'frame': {'x': pos[n][0], 'y': pos[n][1], 'w': im.width, 'h': im.height},
                'rotated': False, 'trimmed': False,
                'spriteSourceSize': {'x': 0, 'y': 0, 'w': im.width, 'h': im.height},
                'sourceSize': {'w': im.width, 'h': im.height},
                'anchor': anchors[n],
            } for n, im in frames
        },
        'animations': animations,
        'meta': {'image': img.name, 'format': 'RGBA8888', 'size': {'w': atlas.width, 'h': atlas.height}, 'scale': 1},
    }
    (OUT / f'{sheet}.json').write_text(json.dumps(data, separators=(',', ':')))
    print(f'{img.relative_to(ROOT)}  {img.stat().st_size // 1024} KB, {len(frames)} frames')


def dash():
    """Dash's run cycle is already a clean 6 x 4 grid of 600 x 280 frames, feet at y 242."""
    sheet = Image.open(ROOT / 'dash/sprites.png').convert('RGBA')
    frames = [(f'run-{i:02}', sheet.crop((i % 6 * 600, i // 6 * 280, i % 6 * 600 + 600, i // 6 * 280 + 280))) for i in range(24)]
    anchors = {n: {'x': 400 / 600, 'y': 242 / 280} for n, _ in frames}
    write('dash', frames, anchors, {'run': [f'dash/{n}' for n, _ in frames]})


def sheet(name):
    rows, names, anchor, anim, maxw = SHEETS[name]
    im = Image.open(RAW / f'{name}.png').convert('RGBA')
    crops = [im.crop(b) for b in blobs(im, len(names), rows)]
    crops = [c.crop(c.getchannel('A').point(lambda v: 255 if v > 40 else 0).getbbox()) for c in crops]
    crops = [cut_stream(c) if n == 'stream' else c for n, c in zip(names, crops)]
    scale = min(1, maxw / max(c.width for c in crops))
    crops = [c.resize((max(1, round(c.width * scale)), max(1, round(c.height * scale))), Image.Resampling.LANCZOS) for c in crops]
    if anim or name.startswith(('dog', 'dash')):
        # One frame size, feet on the bottom edge, the body's centre of mass on one vertical line.
        frames, anchors, centres = [], {}, []
        for c in crops:
            a = c.getchannel('A')
            top = a.crop((0, 0, c.width, max(1, c.height * 6 // 10)))
            hist = [sum(top.crop((x, 0, x + 1, top.height)).tobytes()) for x in range(c.width)]
            centres.append(sum(i * v for i, v in enumerate(hist)) / max(1, sum(hist)))
        # as wide as the longest reach either side of that line, so no nose or tail is cut off
        W = 2 * round(max(max(cx, c.width - cx) for cx, c in zip(centres, crops))) + 8
        H = max(c.height for c in crops) + 4
        for n, c, cx in zip(names, crops, centres):
            f = Image.new('RGBA', (W, H))
            f.paste(c, (round(W / 2 - cx), H - c.height))
            frames.append((n, f))
            anchors[n] = {'x': 0.5, 'y': 1}
    else:
        frames = list(zip(names, crops))
        anchors = {n: {'x': 0.5, 'y': 1 if anchor == 'feet' else 0.5} for n in names}
    animations = {anim: [f'{name}/{n}' for n in names]} if anim else {}
    write(name, frames, anchors, animations)


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    if not sys.argv[1:]:
        dash()
    for name in sys.argv[1:] or SHEETS:
        if (RAW / f'{name}.png').exists():
            sheet(name)


if __name__ == '__main__':
    main()
