import { View } from './render.js'
import { Acoustics } from './audio.js'
import { makeWorld } from './world.js'
import { floors, point, route, S } from './layout.js'
import { act, checkpoint, clear, spawn, target, tick } from './play.js'

const el = (id) => document.getElementById(id)
const canvas = el('world'),
  sound = new Acoustics(),
  keys = new Set()
const savedKey = 'astraze.run.1',
  configKey = 'astraze.preferences'
const read = (k) => {
  try {
    return JSON.parse(localStorage.getItem(k))
  } catch {
    return null
  }
}
const write = (k, v) => {
  try {
    localStorage.setItem(k, JSON.stringify(v))
  } catch {
    /* Storage is optional. */
  }
}
const prefs = {
  volume: 0.7,
  sense: 1,
  motion: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1,
  quality: 'high',
  ...read(configKey),
}
let save = read(savedKey)
if (!floors[save?.index] || save.done?.length !== floors[save.index]?.goals.length) save = null
let w,
  p,
  view,
  nextFloor,
  mode = 'home',
  returnTo = 'home',
  loading = true,
  locked = false,
  freeLook = false
let lastTime = 0,
  clock = 0,
  worldTime = 0,
  chapterTime = 0,
  noticeTime = 0,
  controlTime = 0,
  saveAt = 0
let nextCue = 0,
  helpTime = 0,
  qualityTime = 0,
  frames = 0,
  slowFrames = 0
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
function error(e) {
  console.error(e)
  el('error').hidden = false
  el('error').textContent = 'The game could not load. Enable WebGL 2 and reload the page.'
}
function remember() {
  if (!w || !p || loading || !['play', 'pause'].includes(mode)) return
  save = checkpoint(w, p)
  write(savedKey, save)
}
function setMode(to) {
  keys.clear()
  if (mode === 'play' && to === 'pause') remember()
  mode = to
  const playing = to === 'play' || to === 'climb'
  document.body.classList.toggle('playing', playing)
  for (const id of ['home', 'options', 'pause', 'confirm', 'end']) el(id).hidden = id !== to
  if (!playing && document.pointerLockElement) document.exitPointerLock()
  if (to === 'home') {
    el('enter').textContent = loading ? 'Loading' : save ? 'Continue' : 'Begin'
    el('enter').disabled = loading
    el('new').hidden = !save || loading
  }
  if (to === 'pause') {
    el('guide').textContent = 'Show hint'
    el('objective').textContent =
      w.f.name + '  /  ' + (w.index !== 5 && clear(w, p) ? 'Find the open stairs.' : w.f.task)
  }
  el('headphones').hidden = to !== 'home'
  sound.paused = !playing
  sound.mix()
}
function sensitivities() {
  for (const id of ['volume', 'motion', 'sense', 'quality']) {
    el(id).value = prefs[id]
    el(id).oninput = () => {
      prefs[id] = id === 'quality' ? el(id).value : Number(el(id).value)
      write(configKey, prefs)
      sound.volume = prefs.volume
      sound.mix()
      if (id === 'quality') resize()
    }
  }
  sound.volume = prefs.volume
}
function autoLabel() {
  const s = view.scale
  const tier = s >= 0.95 ? 'High' : s >= 0.77 ? 'Balanced' : 'Performance'
  el('quality').querySelector('[value="auto"]').textContent =
    prefs.quality === 'auto' ? 'Auto · ' + tier + ' (' + Math.round(s * 100) + '%)' : 'Auto'
}
function resize() {
  if (!view) return
  view.scale = prefs.quality === 'low' ? 0.65 : 1
  view.resize()
  if (nextFloor) {
    nextFloor.view.scale = view.scale * 0.79
    nextFloor.view.resize(true)
  }
  autoLabel()
  qualityTime = 0
  slowFrames = 0
  frames = 0
  if (!loading && w) renderScene()
}
function adapt(dt) {
  if (prefs.quality !== 'auto') return
  qualityTime += dt
  frames++
  if (dt > 0.021) slowFrames++
  if (qualityTime < 2.8) return
  let next = view.scale
  if (slowFrames > frames * 0.28 && view.scale > 0.63) next = Math.max(0.62, view.scale - 0.13)
  else if (slowFrames < frames * 0.022 && frames / qualityTime > 56 && view.scale < 1)
    next = Math.min(1, view.scale + 0.05)
  if (next !== view.scale) {
    view.scale = next
    view.resize()
    autoLabel()
  }
  qualityTime = 0
  frames = slowFrames = 0
}
function notify(text, seconds = 4) {
  el('notice').textContent = text
  noticeTime = seconds
}
function chapter() {
  chapterTime = 4.5
  el('chapter').textContent = w.f.name
  notify(w.f.task, 7)
  controlTime = w.index === 0 ? 10 : 0
}
function pause() {
  if (mode === 'play') {
    freeLook = false
    setMode('pause')
  }
}
function fallback() {
  if (mode !== 'play' || locked) return
  freeLook = true
  notify('Mouse capture unavailable. Drag to look or use the arrow keys.', 6)
}
function capture() {
  freeLook = false
  if (document.pointerLockElement === canvas) return
  try {
    if (!canvas.requestPointerLock) return fallback()
    canvas.requestPointerLock()?.catch(fallback)
  } catch {
    fallback()
  }
}
document.addEventListener('pointerlockchange', () => {
  const was = locked
  locked = document.pointerLockElement === canvas
  if (was && !locked && mode === 'play') pause()
})
document.addEventListener('pointerlockerror', fallback)
document.addEventListener('mousemove', (e) => {
  if (mode !== 'play' || (!locked && !(freeLook && e.buttons === 1))) return
  p.yaw -= e.movementX * 0.0021 * prefs.sense
  p.pitch = Math.max(-1.47, Math.min(1.47, p.pitch - e.movementY * 0.0021 * prefs.sense))
})
canvas.addEventListener('click', () => {
  if (mode === 'play' && !locked) capture()
})
window.addEventListener('blur', pause)
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    pause()
    sound.ctx?.suspend()
  } else {
    lastTime = 0
    sound.ctx?.resume()
  }
})
window.addEventListener('pagehide', remember)
window.addEventListener('resize', resize)
canvas.addEventListener('webglcontextlost', (e) => {
  e.preventDefault()
  pause()
})
canvas.addEventListener('webglcontextrestored', () => location.reload())

function renderScene() {
  if (mode === 'home' || mode === 'confirm' || (mode === 'options' && returnTo === 'home')) {
    view.draw(
      { ...p, x: 18.66, z: 37.96, y: 1.55, yaw: 0.225, pitch: -0.065, roll: 0 },
      worldTime,
      1 / 60,
      true,
    )
  } else view.draw(p, worldTime, 1 / 60, false, nextFloor)
}
async function load(index, snapshot = null) {
  loading = true
  const staged = nextFloor
  nextFloor = null
  if (staged) staged.promise.finally(() => staged.view.dispose())
  const world = makeWorld(index)
  await view.load(world)
  w = world
  p = spawn(w, snapshot)
  worldTime = 0
  nextCue = 2
  saveAt = 0
  helpTime = 0
  sound.level = index
  sound.mix()
  renderScene()
  loading = false
  lastTime = 0
}
async function home() {
  loading = true
  setMode('home')
  el('fade').style.opacity = 0
  await load(0)
  if (mode === 'home') setMode('home')
}
async function start(fresh = false) {
  if (loading) return
  sound.start()
  const resume = fresh ? null : save
  setMode('play')
  capture()
  if (resume && resume.index !== 0) {
    el('fade').style.opacity = 1
    await load(resume.index, resume)
    el('fade').style.opacity = 0
  } else {
    p = spawn(w, resume)
    worldTime = 0
    helpTime = 0
  }
  if (mode !== 'play') return
  chapter()
  remember()
  if (resume && clear(w, p) && w.index !== 5) notify('Find the open stairs.')
}
function resume() {
  sound.start()
  setMode('play')
  capture()
  lastTime = 0
}
// Prepare the next room during exploration. The five interior thresholds
// preserve the live camera, held keys, gait and velocity across the coordinate change.
function stageFloor() {
  if (nextFloor || w.index === 5) return
  const world = makeWorld(w.index + 1)
  const staged = (nextFloor = {
    w: world,
    p: spawn(world),
    view: new View(canvas, view.renderer),
    ready: false,
  })
  staged.view.scale = view.scale * 0.79
  staged.view.resize(true)
  staged.promise = staged.view
    .load(world, true)
    .then(() => {
      staged.ready = true
    })
    .catch((e) => {
      if (nextFloor === staged) error(e)
    })
}
async function climb() {
  if (mode !== 'play') return
  chapterTime = noticeTime = controlTime = helpTime = 0
  el('prompt').textContent = ''
  if (w.index === 5) {
    setMode('climb')
    el('fade').style.transitionDuration = '.7s'
    el('fade').style.opacity = 1
    await sleep(1150)
    save = null
    write(savedKey, null)
    setMode('end')
    el('fade').style.opacity = 0
    return
  }
  stageFloor()
  if (!nextFloor.ready) {
    p.z = w.landing + 0.04
    view.draw(p, worldTime, 1 / 60, false)
    return
  }
  const old = view,
    n = nextFloor
  const { dx, dz, bob, sway, roll, nod, inertia, step, yaw, pitch, distance, elapsed } = p
  Object.assign(n.p, {
    x: n.p.x + p.x - w.ex,
    z: n.p.z + 1.15 + p.z - w.landing,
    y: p.y - w.base - 2.56,
    dx,
    dz,
    bob,
    sway,
    roll,
    nod,
    inertia,
    step,
    yaw,
    pitch,
    distance,
    elapsed,
  })
  w = n.w
  p = n.p
  view = n.view
  nextFloor = null
  view.scale = old.scale
  view.resize()
  view.preview.setSize(1, 1)
  old.dispose()
  sound.level = w.index
  sound.mix()
  nextCue = worldTime + 2
  chapter()
  remember()
  renderScene()
}
function interact() {
  const item = target(w, p)
  if (!item) return
  const text = act(w, p, item.i)
  sound.action(w.index, item.i, p.done[item.i], clear(w, p))
  helpTime = 0
  notify(text)
  remember()
}
function hint() {
  const id = '' + Math.round(p.x / S) + Math.round(p.z / S)
  if (!w.rooms[id]) return 'Climb the stairs.'
  const targets = w.goals.filter((a) => !p.done[a.i])
  const aim = targets[0]?.id || w.f.end
  const path = route(w.rooms, id, aim)
  const [x, z] =
    path.length === 1 ? (targets.length ? [targets[0].x, targets[0].z] : [w.ex, w.bottom]) : point(path[1])
  const angle = Math.atan2(x - p.x, p.z - z) + p.yaw
  const n = ((Math.round((angle * 4) / Math.PI) % 8) + 8) % 8
  const direction = [
    'Straight ahead',
    'Ahead to your right',
    'To your right',
    'Behind you on the right',
    'Behind you',
    'Behind you on the left',
    'To your left',
    'Ahead to your left',
  ][n]
  return (
    direction +
    '  /  ' +
    (targets.length
      ? ['Valve', 'Brass key', 'Bell', 'Breaker', 'Landscape'][w.index]
      : w.index === 5
        ? 'Exit'
        : 'Stairs')
  )
}
document.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.altKey || e.metaKey) return
  if (e.code === 'Escape') {
    if (mode === 'options') setMode(returnTo)
    else if (mode === 'confirm') setMode('home')
    else pause()
    return
  }
  if (mode !== 'play' || loading) return
  if (e.code === 'Tab') e.preventDefault()
  keys.add(e.code)
  if (e.repeat) return
  if (e.code === 'KeyE') interact()
  if (e.code === 'KeyH') helpTime = helpTime > 0 ? 0 : 6
})
document.addEventListener('keyup', (e) => keys.delete(e.code))
el('enter').onclick = () => start().catch(error)
el('new').onclick = () => setMode('confirm')
el('restart').onclick = () => start(true).catch(error)
el('cancel').onclick = () => setMode('home')
el('resume').onclick = resume
el('guide').onclick = () => {
  el('objective').textContent = w.f.hint + ' Press H while walking for a direction.'
  el('guide').textContent = 'Hint shown'
}
el('quit').onclick = el('again').onclick = () => home().catch(error)
el('full').onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
  } catch {
    el('full').hidden = true
  }
}
if (!document.fullscreenEnabled) el('full').hidden = true
for (const button of document.querySelectorAll('.settings'))
  button.onclick = () => {
    returnTo = mode
    setMode('options')
  }
el('back').onclick = () => setMode(returnTo)
for (const button of document.querySelectorAll('button')) {
  button.addEventListener('pointerenter', () => sound.tone(637, 0.014, 0.078))
  button.addEventListener('click', () => {
    button.blur()
    sound.tone(528, 0.021, 0.12)
  })
}

function footfall(type) {
  sound.step(type)
  if (type === 'pool') {
    const foot = Math.floor(p.step) % 2 ? 0.135 : -0.135
    view.splash(p.x + p.dx * 0.18 + Math.cos(p.yaw) * foot, p.z + p.dz * 0.18 - Math.sin(p.yaw) * foot, 1.14)
  }
}
function frame(now) {
  requestAnimationFrame(frame)
  if (loading || document.hidden) {
    lastTime = 0
    return
  }
  const elapsed = lastTime ? (now - lastTime) / 1000 : 1 / 60
  if (mode !== 'play' && mode !== 'climb' && elapsed < 1 / 31 && lastTime) return
  lastTime = now
  const dt = Math.max(0.0001, Math.min(0.1, elapsed))
  clock += dt
  if (mode === 'end') return
  if (mode !== 'play') {
    if (mode === 'home' || mode === 'confirm' || (mode === 'options' && returnTo === 'home')) {
      worldTime += dt
      if (!nextFloor && !save?.index && worldTime > 0.5) stageFloor()
      renderScene()
    }
    return
  }
  worldTime += dt
  if (w.index < 5 && !nextFloor && (chapterTime < 2.8 || clear(w, p))) stageFloor()
  adapt(elapsed)
  const count = Math.ceil(dt * 90)
  for (let j = 0; j < count; j++) {
    if (tick(w, p, keys, dt / count, prefs.motion, footfall) === 'exit') {
      climb().catch(error)
      return
    }
  }
  if (clock > saveAt) {
    remember()
    saveAt = clock + 4
  }
  if (worldTime > nextCue) {
    nextCue = worldTime + 3.4
    for (const g of w.goals) {
      if (!p.done[g.i] && Math.hypot(p.x - g.x, p.z - g.z) < 9) {
        sound.cue(p, g)
        break
      }
    }
  }
  controlTime -= dt
  chapterTime -= dt
  noticeTime -= dt
  helpTime -= dt
  if (helpTime > 0) notify(hint(), 0.08)
  el('controls').classList.toggle('show', controlTime > 0)
  el('chapter').classList.toggle('show', chapterTime > 0)
  el('notice').classList.toggle('show', noticeTime > 0)
  const prompt = target(w, p)?.text || ''
  if (el('prompt').textContent !== prompt) el('prompt').textContent = prompt
  view.draw(p, worldTime, dt, false, nextFloor)
}
async function init() {
  view = new View(canvas)
  sensitivities()
  resize()
  await home()
  if (import.meta.env.DEV && new URLSearchParams(location.search).has('qa')) {
    window.inspection = () => ({ w, p, view, mode, locked, worldTime, sound, loading })
  }
  requestAnimationFrame(frame)
}
init().catch(error)
