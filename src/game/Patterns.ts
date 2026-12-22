import type { Biome } from './World'

/**
 * Hand-authored stretches of course, one character per metre at the base speed. Open ground ('.') stretches with
 * speed so the reaction time stays the same; hazards keep their size.
 *
 * Air row:    a apple (low, caught running)   A apple (high, needs a jump)   b blackberries   f feather   d dandelion
 *             t tall grass over this metre (hides what's under it)
 * Ground row: . open   F fence   W dry-stone wall   ~ stream   M mud   B bramble   H hay bale   S sheep   P puddle (rain only)
 *             T tall wall (duck under it)   O burrow hole   o tunnel exit   G farm gate (a sheepdog chases from here)
 * Tunnel row (burrow patterns only, from O to o): = tunnel   a apple, just the one (a clear run: nothing to trip on down there)
 *
 * `end` patterns stop a chase: the dog won't cross their wall or stream, and loses Dash down their burrow.
 */
export interface Pattern {
  name: string
  biomes: Biome[] | 'all'
  /** Distance in metres from which it may appear. */
  from: number
  weight: number
  air: string
  ground: string
  tunnel?: string
  end?: boolean
}

const ALL = 'all' as const

export const PATTERNS: Pattern[] = [
  // Everywhere
  { name: 'fence', biomes: ALL, from: 0, weight: 4,
    air: '',
    ground: '....F.....' },
  { name: 'fence apple', biomes: ALL, from: 0, weight: 3,
    air: '    A     ',
    ground: '....F.....' },
  { name: 'two fences', biomes: ALL, from: 120, weight: 2,
    air: '          a  ',
    ground: '....F.....F..' },
  { name: 'brook', biomes: ['meadow', 'woodland', 'riverside'], from: 0, weight: 3,
    air: '    A     ',
    ground: '....~~....' },
  { name: 'tall wall', biomes: ALL, from: 100, weight: 2.5,
    air: '',
    ground: '.....T......' },
  { name: 'duck then jump', biomes: ALL, from: 500, weight: 1.2,
    air: '',
    ground: '.....T.......F.....' },
  { name: 'jump then duck', biomes: ALL, from: 700, weight: 1.2,
    air: '',
    ground: '....F.......T......' },
  { name: 'burrow', biomes: ALL, from: 150, weight: 1.4,
    air: '',
    ground: '..O.....F.....~~~.....B.....o.......',
    tunnel: '  =============a=============       ' },

  // Meadow: brambles, tall grass, dandelions, feathers
  { name: 'bramble', biomes: ['meadow', 'woodland'], from: 0, weight: 3,
    air: '',
    ground: '....B.....' },
  { name: 'bramble pair', biomes: ['meadow', 'woodland'], from: 60, weight: 2,
    air: '     A       ',
    ground: '....B..B.....' },
  { name: 'tall grass bramble', biomes: ['meadow'], from: 80, weight: 2,
    air: '...tttttt.....',
    ground: '.......B......' },
  { name: 'tall grass fence', biomes: ['meadow', 'farmland'], from: 200, weight: 1.5,
    air: '..ttttttt.....',
    ground: '......F.......' },
  { name: 'dandelion run', biomes: ['meadow'], from: 100, weight: 1,
    air: '..d......a........',
    ground: '........F...B.....' },
  { name: 'feather stretch', biomes: ['meadow', 'riverside'], from: 150, weight: 1,
    air: '.f...........A........',
    ground: '.......B.....~~...B....' },

  // Farmland: hay, sheep, mud, the farm
  { name: 'hay bale', biomes: ['farmland'], from: 0, weight: 3,
    air: '     A     ',
    ground: '....HH.....' },
  { name: 'hay over mud', biomes: ['farmland'], from: 0, weight: 2,
    air: '        A     ',
    ground: '....HH..MMM....' },
  { name: 'sheep', biomes: ['farmland'], from: 0, weight: 3,
    air: '',
    ground: '......S.....' },
  { name: 'flock', biomes: ['farmland'], from: 150, weight: 2,
    air: '',
    ground: '.....S......S.....' },
  { name: 'mud', biomes: ['farmland', 'riverside'], from: 0, weight: 3,
    air: '     a     ',
    ground: '....MMM....' },
  { name: 'fence and mud', biomes: ['farmland'], from: 60, weight: 2,
    air: '',
    ground: '...F.....MM...' },
  // never picked at random: Course puts one at FARM_FIRST, then one every FARM_GAP metres
  { name: 'farm', biomes: ALL, from: 0, weight: 0,
    air: '',
    ground: '..G...........F.....' },

  // Woodland edge: brambles, blackberries
  { name: 'blackberry thicket', biomes: ['woodland'], from: 0, weight: 2,
    air: '..b...............',
    ground: '......B..B..B.....' },
  { name: 'thicket', biomes: ['woodland'], from: 60, weight: 2,
    air: '',
    ground: '....BB......' },
  { name: 'bramble brook', biomes: ['woodland'], from: 100, weight: 2,
    air: '',
    ground: '...B......~~..' },

  // Riverside: streams, puddles, mud
  { name: 'wide stream', biomes: ['riverside'], from: 250, weight: 3,
    air: '     A      ',
    ground: '....~~~.....' },
  { name: 'stepping streams', biomes: ['riverside'], from: 250, weight: 2,
    air: '',
    ground: '....~~.....~~...' },
  { name: 'puddles', biomes: ['riverside', 'meadow', 'farmland'], from: 0, weight: 2,
    air: '',
    ground: '....PP.....~~..' },
  { name: 'muddy bank', biomes: ['riverside'], from: 100, weight: 2,
    air: '',
    ground: '...MM......~~..' },

  // Chase enders
  { name: 'stone wall', biomes: ALL, from: 0, weight: 1, end: true,
    air: '',
    ground: '......W.......' },
  { name: 'millstream', biomes: ALL, from: 0, weight: 1, end: true,
    air: '       A        ',
    ground: '......~~~.......' },
  { name: 'escape burrow', biomes: ALL, from: 0, weight: 1, end: true,
    air: '',
    ground: '..O..........~~~....o..',
    tunnel: '  =========a========   ' },
]
