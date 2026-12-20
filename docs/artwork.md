# Foxtrot artwork

**Foxtrot** uses the tagline **Meet Dash. Run wild.** The theme colour is `#1e4a4a`, a deep dusk teal that makes Dash's orange pop.

Raw generated PNGs live in `art/raw/`, which is gitignored and so outside `public/` and never precached. The scripts in `scripts/` turn them into the shipped WebP files under `public/assets/`.

## Style (every prompt starts from this)

Original flat cel-shaded storybook illustration, matching `landscapes/*.png` and Dash's sprite sheet (`dash/sprites.png`):

- Clean simple shapes. Two-tone shading: one light tone and one shadow tone per surface.
- Soft gradients only in skies and distance haze. Crisp edges, with no outlines on scenery.
- Warm light, and saturated but harmonious colour.
- Relaxing and atmospheric, with a minimalist composition and lots of calm space.
- No text, letters, logos, watermarks, people, or copied assets from other games.

## Painted layers

Each depth is a band image: very wide, about 2.35:1, the widest the generator gives. The game scales it to the band's height and lays copies end to end, cross-fading where they overlap. **Edges:** keep the outer 8% on each side free of distinct objects, with only a continuous ground, hill or foliage mass at the same height at both edges, so neighbouring images (even from another biome or season) join cleanly. Transparent means a real alpha channel, not white or a checkerboard.

| Depth | Band (design units, height 1080, surface at 680) | Content |
|---|---|---|
| `sky-<time>` | 0–700, opaque | Sky gradient, soft clouds, sun or moon. No ground and no hills |
| `<biome>-<season>-far` | 200–700 | Distant rolling hills and far forest silhouettes, hazy and low contrast. Skyline 25–45% from the top, transparent above; solid hills down to the bottom edge |
| `<biome>-<season>-mid` | 80–700 | Mid-distance tree line, hedgerows and fields. Tree tops 10–40% from the top, transparent above; solid field across the lower third to the bottom edge |
| `<biome>-<season>-near` | 0–720 | Foreground on transparent: one large tree (trunk from the bottom edge, canopy to the top edge) around 35–55% across, plus low bushes, ferns, flowers and grass clumps along the bottom edge |
| `<biome>-<season>-ground` | 640–1080 | Cross-section ground: a perfectly level bright grass edge across the top, blade tips 8–12% from the top and transparent above; then rich layered brown soil with stones, pebbles and fine roots, opaque to the bottom edge. No holes, animals, fossils or tunnels |
| `tunnel` | 780–1040 | Horizontally tileable underground tunnel interior: teal-shadowed cave, packed earth floor along the bottom, dangling roots, glowing motes |

**Biomes:**

- **meadow:** open rolling meadow, wildflowers, scattered oaks.
- **farmland:** patchwork fields, hedgerows, wheat, distant dry-stone walls.
- **woodland:** a dense forest edge with birches, ferns and pines.
- **riverside:** a river valley with willows, reeds and glimpses of water.

**Seasons:**

- **spring:** blossom, fresh greens, daisies.
- **summer:** lush deep greens, golden fields, poppies.
- **autumn:** orange and red foliage, fallen leaves.
- **winter:** snow cover, bare trees, frost, and snow on the soil's grass edge.

**Skies:**

- **dawn:** peach and pink, low sun on the left.
- **day:** clear blue with a warm haze low down, sun upper right.
- **dusk:** purple and orange, sun on the horizon.
- **night:** deep indigo, stars, a crescent moon, soft dark clouds.

## Sprites

Grids on a transparent background, with one item centred in each cell and nothing crossing a cell edge. `scripts/sprites.py` slices the grids, trims each frame, aligns the feet, and packs the frames into a uniform sheet.

- **Dash:** the existing `dash/sprites.png`, a 6 × 4 grid of 600 × 280 run frames.
- **dash-extra** (4 × 2): dive, dive deep, emerge, stumble, glance back, sit, sit with tail flick, swept away.
- **dog-run** (3 × 4): a black-and-white sheepdog redrawn over 12 of Dash's run frames, so the poses and grid match.
- **dog-extra** (2 × 2): skid, bark, bark 2, sit.
- **sheep** (2 × 2): a walk cycle.
- **props** (4 × 3): fence A, fence B, dry-stone wall, round hay bale, bramble bush, mud patch, puddle, tall grass clump, burrow mound and hole, exit hole, farm gate, stream water.
- **props-winter** (4 × 2): snowy versions of fence A, fence B, wall, hay bale and bramble, plus frozen stream, frosted tall grass, snowy burrow mound.
- **pickups** (4 × 2): apple, blackberries, feather, dandelion clock, sparkle, dust puff, splash, pawprint.
- **under-wide** (2 × 2): sleeping badger family, dinosaur skeleton, rabbit warren with rabbits, spreading root system.
- **under-small** (4 × 2): mole, ammonite, treasure chest with coins, mushrooms, sleeping hedgehog, acorn cache, old horseshoe, snail.
- **farmstead** (one image): a farmhouse and barn with a gate, for the mid layer.
