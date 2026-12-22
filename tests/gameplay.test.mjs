import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { createServer } from 'vite'

const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' })
const load = (p) => server.ssrLoadModule(p)
const { Run, LIVES } = await load('/src/game/Run.ts')
const { Dash, STEP, NO_INPUT, COYOTE } = await load('/src/game/Dash.ts')
const { Chase, GAP_START, GAP_MAX, DOG_PACE } = await load('/src/game/Chase.ts')
const { Course } = await load('/src/game/Course.ts')
const { PATTERNS } = await load('/src/game/Patterns.ts')
const { World, baseSpeed, MAX_SPEED } = await load('/src/game/World.ts')
after(() => server.close())

/** Copy a Run with its prototypes, so the bot can branch from any moment. */
function clone(o) {
  if (o === null || typeof o !== 'object') return o
  if (Array.isArray(o)) return o.map(clone)
  const c = Object.create(Object.getPrototypeOf(o))
  for (const k of Object.keys(o)) c[k] = k === 'opts' ? o[k] : clone(o[k])
  return c
}

/** Bot choices at a moment on the ground: wait 50 ms, jump holding for a while, or duck. */
const CHOICES = [{ wait: 6 }, ...[0.08, 0.12, 0.16, 0.22, 0.3, 0.5].map((hold) => ({ hold })), { duck: 0.3 }]

/** Play one choice: step until Dash is on the ground again (or the run ends). */
function play(r, c) {
  const steps = c.wait ?? 0
  if (c.wait) for (let i = 0; i < steps && !r.over; i++) r.step(NO_INPUT)
  else if (c.duck) for (let i = 0; i < c.duck / STEP && !r.over; i++) r.step({ press: false, held: false, duck: true })
  else {
    const hold = Math.round((c.hold ?? 0.08) / STEP)
    for (let i = 0; !r.over && i < 600; i++) {
      r.step({ press: i === 0, held: i < hold })
      if (i > 3 && r.dash.grounded) break
    }
  }
  while (!r.over && !r.dash.grounded) r.step(NO_INPUT)
}

const clean = (r) => !r.over && !r.course.hazards.some((h) => h.hit)
const goalOf = (r) => Math.max(...r.course.hazards.map((h) => h.x + h.w), ...r.course.items.map((i) => i.x), ...r.course.tunnels.map((t) => t.x1)) + 2

/** Breadth-first search for a clean run through a scripted course; returns the choices, or null. */
function solve(script, speed, setup) {
  const r0 = new Run({ seed: 3, script, speed })
  setup?.(r0)
  const goal = goalOf(r0)
  const queue = [{ r: r0, plan: [] }]
  const seen = new Set()
  while (queue.length) {
    const { r, plan } = queue.shift()
    if (r.dash.x > goal) return plan
    const d = r.dash
    const key = `${Math.round(d.x * 20)}|${d.lane}|${d.y.toFixed(1)}|${d.slip > 0}|${d.feather}|${d.invincible > 0}|${d.ducking}`
    if (seen.has(key)) continue
    seen.add(key)
    for (const c of CHOICES) {
      const n = clone(r)
      play(n, c)
      if (clean(n)) queue.push({ r: n, plan: [...plan, c] })
    }
  }
  return null
}

function replay(script, speed, plan, setup) {
  const r = new Run({ seed: 3, script, speed })
  setup?.(r)
  for (const c of plan) play(r, c)
  return r
}

/** A lone fox on flat ground: press, hold for some steps, then let go; returns apex and times. */
function jump(holdSteps) {
  const d = new Dash()
  const floor = () => 0
  let t = 0, apexT = 0
  for (let i = 0; i < 400; i++) {
    const ev = d.move(STEP, { press: i === 0, held: i < holdSteps }, floor)
    t += STEP
    if (d.vy > 0) apexT = t
    if (ev === 'land') return { apex: d.apex, up: apexT, down: t - apexT }
  }
  throw new Error('never landed')
}

test('a tap clears a fence, a hold goes much higher, and the fall is quicker than the rise', () => {
  const tap = jump(1), hold = jump(200)
  assert(tap.apex > 0.8 && tap.apex < 1.0, `tap apex ${tap.apex}`)
  assert(Math.abs(hold.apex - 1.6) < 0.05, `hold apex ${hold.apex}`)
  assert(hold.down < hold.up, `down ${hold.down} vs up ${hold.up}`)
})

test('coyote time allows a jump just after running off an edge, but not long after', () => {
  for (const [late, jumps] of [[4, true], [Math.ceil(COYOTE / STEP) + 4, false]]) {
    const d = new Dash()
    let jumped = false
    for (let i = 0; i < 30; i++) jumped ||= d.move(STEP, { press: i === late, held: true }, () => null) === 'jump'
    assert.equal(jumped, jumps, `press ${late} steps after the edge`)
  }
})

test('a press just before landing jumps on landing', () => {
  const d = new Dash()
  d.grounded = false
  d.y = 0.3
  d.vy = -2
  let jumps = 0
  for (let i = 0; i < 60; i++) if (d.move(STEP, { press: i === 2, held: false }, () => 0) === 'jump') jumps++
  assert.equal(jumps, 1)
})

test('a full jump covers about 6 m at the start and about 12 m at top speed', () => {
  for (const [speed, lo, hi] of [[8, 5, 6.2], [MAX_SPEED, 10, 12.4]]) {
    const r = new Run({ script: [], speed })
    for (let i = 0; i < 12; i++) r.step(NO_INPUT)
    const x0 = r.dash.x
    let i = 0
    do r.step({ press: i === 0, held: true })
    while (++i < 400 && !r.dash.grounded)
    assert(r.dash.x - x0 > lo && r.dash.x - x0 < hi, `${speed} m/s: ${r.dash.x - x0} m`)
  }
})

test('every pattern uses only its legend, with the rows no longer than the ground', () => {
  for (const p of PATTERNS) {
    assert.match(p.ground, /^[.FW~MBHSPTOoG]+$/, p.name)
    assert.match(p.air, /^[ .aAbfdt]*$/, p.name)
    assert(p.air.length <= p.ground.length, `${p.name} air row`)
    assert(!p.tunnel || (p.tunnel.length <= p.ground.length && /^[ =]*a[ =]*$/.test(p.tunnel)), `${p.name} tunnel row: one apple`)
    assert.equal(p.ground.includes('O'), p.ground.includes('o'), `${p.name} burrow without exit`)
  }
})

test('every pattern can be run clean at the slowest and fastest speed it appears at', () => {
  for (const p of PATTERNS)
    for (const speed of [baseSpeed(p.from), MAX_SPEED]) assert(solve([p], speed), `${p.name} at ${speed.toFixed(1)} m/s`)
})

test('a farm gate starts a chase and a stone wall ends it', () => {
  const script = [PATTERNS.find((p) => p.name === 'farm'), PATTERNS.find((p) => p.name === 'stone wall')]
  const plan = solve(script, 9)
  assert(plan, 'solvable')
  const r = replay(script, 9, plan)
  const types = r.events.map((e) => e.type)
  assert(types.indexOf('chase') >= 0 && types.indexOf('escape') > types.indexOf('chase'), types.join(' '))
  assert.equal(r.chase.state, 'stopped')
  assert.equal(r.chase.how, 'wall')
})

test('Dash dives into a burrow on his own, loses the dog and comes out at the exit', () => {
  const script = [PATTERNS.find((p) => p.name === 'escape burrow')]
  const r = new Run({ seed: 3, script, speed: 9 })
  r.chase.start()
  const burrow = r.course.hazards.find((h) => h.kind === 'burrow')
  while (r.dash.lane === 'surface' && r.dash.x < burrow.x + burrow.w) r.step(NO_INPUT)
  assert.equal(r.dash.lane, 'tunnel')
  assert.equal(r.chase.state, 'stopped')
  assert.equal(r.chase.how, 'burrow')
  let slowest = Infinity
  while (r.dash.x < burrow.to + 1 && !r.over) {
    r.step(NO_INPUT)
    slowest = Math.min(slowest, r.speed)
  }
  assert.equal(r.dash.lane, 'surface')
  assert(r.events.some((e) => e.type === 'emerge'))
  assert(slowest < 9 * 0.6, `the scroll slows coming up (slowest ${slowest.toFixed(1)} m/s)`)
})

test('the dog closes in on a stumble, falls back on clean running, and catches at zero', () => {
  const c = new Chase()
  c.start()
  assert.equal(c.gap, GAP_START)
  const base = 10
  for (let t = 0; t < 0.6; t += STEP) c.step(STEP, base * 0.5, base) // a fence stagger
  const lost = (DOG_PACE - 0.5) * base * 0.6
  assert(Math.abs(GAP_START - c.gap - lost) < 0.1, `lost ${GAP_START - c.gap}, expected ${lost}`)
  for (let t = 0; t < 60; t += STEP) c.step(STEP, base, base)
  assert.equal(c.gap, GAP_MAX)
  c.gap = 2
  c.push(3)
  assert.equal(c.gap, 5)
  let caught = false
  for (let t = 0; t < 10 && !caught; t += STEP) caught = c.step(STEP, base * 0.3, base)
  assert(caught)
})

test('a run is caught when it keeps stumbling in a chase', () => {
  const r = new Run({ seed: 2, script: [], speed: 10 })
  r.chase.start()
  for (let i = 0; i < 120 * 20 && !r.over; i++) {
    r.dash.stagger = 1
    r.dash.staggerMult = 0.5
    r.step(NO_INPUT)
  }
  assert.equal(r.over, 'caught')
})

test('running into a stream, however narrow and fast, sweeps Dash away', () => {
  const narrow = { name: 'narrow', biomes: ['meadow'], from: 0, weight: 0, air: '', ground: '....~.....' }
  for (const [pattern, speed] of [[PATTERNS.find((p) => p.name === 'brook'), 8], [narrow, 8], [narrow, MAX_SPEED]]) {
    const r = new Run({ seed: 1, script: [pattern], speed })
    for (let i = 0; i < 120 * 10 && !r.over; i++) r.step(NO_INPUT)
    assert.equal(r.over, 'swept', `${pattern.name} at ${speed} m/s`)
  }
})

test('five knocks eat all the apples and end the run; an apple eaten gives one back', () => {
  const fences = { name: 'fences', biomes: ['meadow'], from: 0, weight: 0, air: '', ground: '....F.....F.....F.....F.....F.....F..' }
  const r = new Run({ seed: 1, script: [fences], speed: 9 })
  assert.equal(r.lives, LIVES)
  while (!r.over && r.lives > 1) r.step(NO_INPUT)
  assert.equal(r.over, null)
  r.take({ kind: 'apple', x: r.dash.x })
  assert.equal(r.lives, 2)
  for (let i = 0; i < 120 * 30 && !r.over; i++) r.step(NO_INPUT)
  assert.equal(r.over, 'hungry')
  assert.equal(r.lives, 0)
  const full = new Run({ seed: 1, script: [] })
  full.take({ kind: 'apple', x: 0 })
  assert.equal(full.lives, LIVES, 'never more than five')
})

test('a tall wall must be ducked under: running or jumping into it is a knock, and he cannot stand up beneath it', () => {
  const script = [{ name: 'tall', biomes: ['meadow'], from: 0, weight: 0, air: '', ground: '......T.........' }]
  /** Run past the wall, with `input(metres to the wall)` each step. */
  const past = (input) => {
    const r = new Run({ seed: 1, script, speed: 9 })
    const wall = r.course.hazards.find((h) => h.kind === 'tallwall')
    while (r.dash.x < wall.x + wall.w + 2) r.step(input(wall.x - r.dash.x, r))
    return { r, hit: wall.hit }
  }
  assert(past(() => NO_INPUT).hit, 'running')
  for (const at of [3, 2, 1]) assert(past((m) => ({ press: m < at && m > at - 0.1, held: true })).hit, `jumping ${at} m before it`)
  const ducked = past((m) => ({ press: false, held: false, duck: m < 1.5 && m > 0 }))
  assert(!ducked.hit, 'ducking')
  assert.equal(ducked.r.streak, 1)
  // let go, and pressing jump, right under the stones: he stays down until he is out
  const pinned = past((m, r) => ({ press: m < 0 && r.dash.low, held: true, duck: m < 0.6 && m > 0.5 }))
  assert(!pinned.hit, 'pinned')
})

test('ducking in mid-air drops Dash straight down', () => {
  const time = (duck) => {
    const d = new Dash()
    let i = 0
    do d.move(STEP, { press: i === 0, held: true, duck: duck && i > 10 }, () => 0)
    while (++i < 400 && !d.grounded)
    return i * STEP
  }
  assert(time(true) < 0.2 && time(false) > 0.6, `${time(true)} s against ${time(false)} s`)
})

test('distance gives the biome, season and time of day', () => {
  const w = new World(1)
  assert.equal(w.biome(10), 'meadow')
  assert.equal(w.biome(260), 'farmland')
  assert.equal(w.biome(990), 'riverside')
  assert.equal(w.season(10), 'spring')
  assert.equal(w.season(1500), 'summer')
  assert.equal(w.season(3200), 'winter')
  assert.equal(w.season(4100), 'spring')
  assert.equal(w.sky(10).a, 'day')
  assert.equal(w.darkness(10), 0)
  assert.equal(w.darkness(850), 1)
  assert.equal(w.weather(50), 'clear')
  assert.equal(new World(1, { season: 'winter' }).season(10), 'winter')
})

test('the same seed lays out the same course', () => {
  const lay = (seed) => {
    const c = new Course(new World(seed), 0)
    c.ensure(3000)
    return JSON.stringify([c.hazards, c.items, c.tunnels])
  }
  assert.equal(lay(7), lay(7))
  assert.notEqual(lay(7), lay(8))
})

test('small finds may lie in a scatter, all different, and nothing underground sits in a tunnel', () => {
  const c = new Course(new World(3), 0)
  c.ensure(5000)
  const v = c.vignettes
  const near = v.slice(1).map((a, i) => [v[i], a]).filter(([a, b]) => b.x - a.x < 7)
  assert(near.length > 0, 'no scatter of finds in 5 km')
  for (const [a, b] of near) assert.notEqual(a.kind, b.kind, `two ${a.kind} side by side at ${a.x}`)
  for (const a of v) assert(!c.tunnels.some((t) => a.x > t.x0 - 4 && a.x < t.x1 + 4), `${a.kind} at ${a.x} in a tunnel`)
})

test('the first farm comes at 300 m, then one every 1200-1500 m', () => {
  const c = new Course(new World(5), 0)
  c.ensure(7000)
  const gates = c.hazards.filter((h) => h.kind === 'gate').map((h) => h.x)
  assert(gates.length >= 4, `${gates.length} farms in 7 km`)
  assert(gates[0] >= 300 && gates[0] < 360, `first farm at ${gates[0]}`)
  for (let i = 1; i < gates.length; i++) {
    const gap = gates[i] - gates[i - 1]
    assert(gap >= 1200 && gap < 1560, `farm ${i} ${gap.toFixed(0)} m after the last`)
  }
})

test('winter freezes streams and a farm gate schedules a chase ender', () => {
  const c = new Course(new World(4, { season: 'winter', biome: 'farmland' }), 300)
  c.ensure(2000)
  assert(!c.hazards.some((h) => h.kind === 'stream'))
  const gate = c.hazards.find((h) => h.kind === 'gate')
  assert(gate, 'farmland has a farm')
  assert(c.hazards.some((h) => h.stopper && h.x > gate.x + 290 && h.x < gate.x + 560), 'a stopper 300-500 m after the gate')
})

test('clean clears build the combo; a stumble resets it; a near miss pays extra', () => {
  const fences = PATTERNS.find((p) => p.name === 'two fences')
  const script = [fences, fences, fences]
  const plan = solve(script, 9)
  const r = replay(script, 9, plan)
  assert.equal(r.streak, 6)
  assert.equal(r.multiplier, 3)
  assert.equal(r.bonus, 1 + 1 + 2 + 2 + 2 + 3 + r.apples * 10)

  const near = replay([fences], 9, solve([fences], 9), (run) => {
    run.chase.start()
    run.chase.gap = 1
  })
  assert(near.events.some((e) => e.type === 'near'))
})
