import { Assets, Spritesheet, type SpritesheetData, type Texture } from 'pixi.js'

// Everything under src/art is found at build time, so a missing file is a missing key, not a 404, and every URL is hashed.
const layerUrls = import.meta.glob<string>('../art/layers/*.webp', { eager: true, import: 'default' })
const sheetUrls = import.meta.glob<string>('../art/sprites/*.webp', { eager: true, import: 'default' })
const sheetData = import.meta.glob<SpritesheetData>('../art/sprites/*.json', { eager: true, import: 'default' })

const base = (p: string) => p.slice(p.lastIndexOf('/') + 1).replace(/\.\w+$/, '')
/** Painted layer name (meadow-spring-far, sky-dusk, tunnel) → URL. */
export const LAYERS: Record<string, string> = Object.fromEntries(Object.entries(layerUrls).map(([p, u]) => [base(p), u]))

/** 'props/fence-a' → texture. */
export const frames: Record<string, Texture> = {}
/** A sprite sheet frame as inline CSS `h` px tall, for the DOM (the HUD's apples, the how-to-play icons). */
export function css(name: string, h: number) {
  for (const [p, data] of Object.entries(sheetData)) {
    const f = data.frames[name]?.frame
    if (!f) continue
    const k = h / f.h
    const { w: sw, h: sh } = data.meta.size!
    return `width:${f.w * k}px;height:${h}px;background:url(${sheetUrls[p.replace(/json$/, 'webp')]}) ${-f.x * k}px ${-f.y * k}px / ${sw * k}px ${sh * k}px no-repeat`
  }
  return ''
}
/** 'dash/run' → textures. */
export const anims: Record<string, Texture[]> = {}

/** Loads every sprite sheet and the named layers; progress 0..1. */
export async function load(layers: string[], progress: (p: number) => void) {
  const urls = [...Object.values(sheetUrls), ...layers.map((n) => LAYERS[n]).filter(Boolean)]
  await Assets.load(urls, progress)
  for (const [p, data] of Object.entries(sheetData)) {
    const sheet = new Spritesheet({ texture: Assets.get<Texture>(sheetUrls[p.replace(/json$/, 'webp')]), data })
    await sheet.parse()
    Object.assign(frames, sheet.textures)
    for (const [k, v] of Object.entries(sheet.animations)) anims[`${base(p)}/${k}`] = v
  }
}

const loading = new Set<string>()
const failed = new Set<string>()
/** A loaded layer's texture; otherwise starts loading it and returns undefined. */
export function layer(name: string): Texture | undefined {
  const url = LAYERS[name]
  if (!url) return
  if (Assets.cache.has(url)) return Assets.get<Texture>(url)
  if (!loading.has(url) && !failed.has(url)) {
    loading.add(url)
    Assets.load(url)
      .catch(() => failed.add(url)) // offline before it was cached: keep the fallback
      .finally(() => loading.delete(url))
  }
}

/** Frees a layer no longer on screen or coming up (a long run passes 64 of them). */
export function unloadLayer(name: string) {
  const url = LAYERS[name]
  if (url && Assets.cache.has(url)) void Assets.unload(url)
}

export const isLoaded = (name: string) => !!LAYERS[name] && Assets.cache.has(LAYERS[name])
