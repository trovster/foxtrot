import './style.css'
import { Sound } from './audio/Sound'
import { BIOMES, SEASONS, TIMES, WEATHERS } from './game/World'
import { UI } from './ui/UI'
import { Stage } from './view/Stage'

// iOS home-screen apps under the translucent status bar can lay out one status bar short of the screen, leaving a strip at the
// bottom, and report it inconsistently. A full-screen app is the size of the screen, so when the window is full width, size the
// game from the screen (--app-h) instead of the viewport, as page content: iOS doesn't paint position: fixed in that strip.
if ((navigator as Navigator & { standalone?: boolean }).standalone) {
  const root = document.documentElement
  root.classList.add('standalone')
  const fit = () => {
    const short = Math.min(screen.width, screen.height), long = Math.max(screen.width, screen.height), w = root.clientWidth
    root.style.setProperty('--app-h', w === short ? `${long}px` : w === long ? `${short}px` : '100%')
  }
  new ResizeObserver(fit).observe(root)
  addEventListener('load', fit)
}
// iPad Safari ignores user-scalable=no: stop a pinch zooming the page
for (const type of ['gesturestart', 'gesturechange']) document.addEventListener(type, (e) => e.preventDefault())

// Dev shortcuts: ?seed= ?at=<metres> ?biome= ?season= ?time= ?weather= ?god
const params = new URLSearchParams(location.search)
const pick = <T extends string>(key: string, list: readonly T[]) => {
  const v = params.get(key) as T | null
  return v && list.includes(v) ? v : undefined
}
const stage = new Stage()
stage.opts = {
  ...(params.has('seed') && { seed: Number(params.get('seed')) }),
  ...(params.has('at') && { at: Number(params.get('at')) }),
  overrides: { biome: pick('biome', BIOMES), season: pick('season', SEASONS), time: pick('time', TIMES), weather: pick('weather', WEATHERS) },
  god: params.has('god'),
}

const fill = document.getElementById('splash-fill')
try {
  await stage.init(document.querySelector<HTMLElement>('#app')!, (p) => fill?.style.setProperty('width', `${4 + p * 96}%`))
} catch (e) {
  document.getElementById('splash')!.insertAdjacentHTML(
    'beforeend',
    '<p style="position:absolute;inset:auto 0 12%;margin:0;text-align:center;color:#fff4e3;font:600 18px system-ui">Foxtrot needs WebGL, which this browser has turned off.</p>',
  )
  throw e
}

// Sound starts on the first tap or key: browsers only let audio start from a gesture, and for touch that is the end of a
// tap, not its start. Later gestures resume it if the system suspended it.
let sound: Sound | null = null
const ui = new UI(stage, () => sound)
const wake = () => {
  if (sound) return sound.resume()
  sound = new Sound()
  sound.setMuted(ui.isMuted)
}
for (const type of ['pointerup', 'keydown', 'click']) addEventListener(type, wake, { capture: true })

// Loading screen (inline in index.html): fade it out once the first frames are up.
const splash = document.getElementById('splash')
requestAnimationFrame(() =>
  requestAnimationFrame(() => {
    fill?.style.setProperty('width', '100%')
    setTimeout(() => {
      splash?.style.setProperty('opacity', '0')
      setTimeout(() => splash?.remove(), 350)
    }, 250)
  }),
)

// Dev only: lets test scripts inspect and steer the game.
if (import.meta.env.DEV) Object.assign(window, { game: stage })

// Offline: sw.js (emitted by the build) precaches the whole game. Needs https or localhost.
if (import.meta.env.PROD && 'serviceWorker' in navigator) navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`)
