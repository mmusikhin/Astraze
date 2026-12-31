import { View } from './render.js'
import { neutralLook, updateLook } from './look.js'
import { Acoustics } from './audio.js'
import { makeWorld } from './world.js'
import { floors, point, route, S } from './layout.js'
import { checkpoint, cross, exitLight, spawn, tick } from './play.js'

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
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
const defaults = {
  schema: 2,
  volume: 0.7,
  sense: 1,
  smoothing: reduced ? 0 : 1,
  motion: reduced ? 0 : 1,
  quality: 'high',
}
const stored = read(configKey)
const prefs = { ...defaults, ...stored }
// 1.6 saved both defaults whenever even an unrelated control changed.
// Only upgrade the old pair. A subsequent choice of 65% must survive a reload.
if (stored && stored.schema == null && stored.smoothing === 0.65 && stored.motion === 1 && !reduced) {
  prefs.smoothing = defaults.smoothing
  write(configKey, prefs)
}
// Honour players who switched off all camera motion before it had two controls.
if (prefs.motion === 0 && stored?.smoothing == null) prefs.smoothing = 0
let save = read(savedKey)
if (!floors[save?.index] || !Number.isFinite(save.x) || !Number.isFinite(save.z)) save = null
let w,
  p,
  view,
  nextFloor,
  previousFloor,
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
let helpTime = 0,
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
  if (p) p.look = neutralLook(p)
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
    el('objective').textContent = w.f.name + '  /  Find the exit.'
  }
  el('headphones').hidden = to !== 'home'
  sound.paused = !playing
  sound.mix()
}
function showSlider(input) {
  const { id, min, max, valueAsNumber: value } = input
  prefs[id] = value
  const text = id === 'sense' ? value.toFixed(2) + '×' : Math.round(value * 100) + '%'
  document.querySelector('output[for="' + id + '"]').value = text
  input.setAttribute('aria-valuetext', text)
  input.style.setProperty('--fill', ((value - min) / (max - min)) * 100 + '%')
}
function showSettings() {
  for (const input of document.querySelectorAll('#options input')) {
    input.value = Number.isFinite(prefs[input.id]) ? prefs[input.id] : defaults[input.id]
    showSlider(input)
  }
  if (!['low', 'high', 'auto'].includes(prefs.quality)) prefs.quality = defaults.quality
  el('quality').value = prefs.quality
  sound.volume = prefs.volume
  sound.mix()
}
el('options').oninput = ({ target }) => {
  if (target.id === 'quality') {
    prefs.quality = target.value
    resize()
  } else {
    showSlider(target)
    if (target.id === 'volume') {
      sound.volume = prefs.volume
      sound.mix()
    }
  }
  write(configKey, prefs)
}
el('defaults').onclick = () => {
  Object.assign(prefs, defaults)
  showSettings()
  resize()
  write(configKey, prefs)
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
  for (const n of [nextFloor, previousFloor])
    if (n) {
      n.view.scale = view.scale * 0.72
      n.view.resize(true)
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
      { ...p, x: 19.92, z: 40.55, y: 1.55, yaw: 0.406, pitch: -0.065, roll: 0 },
      worldTime,
      1 / 60,
      true,
    )
  } else view.draw(p, worldTime, 1 / 60, false, adjacent())
}
async function load(index, snapshot = null) {
  loading = true
  retire(nextFloor)
  retire(previousFloor)
  nextFloor = previousFloor = null
  const world = makeWorld(index)
  await view.load(world)
  w = world
  p = spawn(w, snapshot)
  worldTime = 0
  saveAt = 0
  helpTime = 0
  sound.inside = false
  sound.level = index
  sound.mix()
  // Keep the loading fade up when resuming directly on a threshold.
  if (snapshot && w.index < 5 && p.z < w.bottom + 0.4) {
    stageFloor()
    await nextFloor.promise
  } else if (snapshot && w.entry && w.entry.z - p.z < 1.6) {
    stageFloor(true)
    await previousFloor.promise
  }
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
  if (resume && (resume.index !== 0 || resume.z < w.bottom + 0.4)) {
    el('fade').style.opacity = 1
    await load(resume.index, resume)
    el('fade').style.opacity = 0
  } else {
    p = spawn(w, resume)
    worldTime = 0
    helpTime = 0
  }
  if (mode !== 'play') return
  if (w.entry) stageFloor(true)
  chapter()
  remember()
}
function resume() {
  sound.start()
  setMode('play')
  capture()
  lastTime = 0
}
// Only adjacent floors own live graphics resources.
function retire(n) {
  if (n) n.promise.then(() => n.view.dispose())
}
function adjacent() {
  if (!w.entry) return nextFloor
  if (p.z > w.entry.z - 6) return previousFloor
  if (p.z < w.bottom + 6) return nextFloor
  return Math.cos(p.yaw) < 0 ? previousFloor : nextFloor
}
function stageFloor(back = false) {
  const index = w.index + (back ? -1 : 1)
  if (!floors[index] || (back ? previousFloor : nextFloor)) return
  const world = makeWorld(index)
  const staged = { w: world, p: spawn(world), view: new View(canvas, view.renderer), ready: false }
  if (back) previousFloor = staged
  else nextFloor = staged
  staged.view.scale = view.scale * 0.72
  staged.view.resize(true)
  staged.promise = staged.view
    .load(world, true)
    .then(() => {
      staged.ready = true
    })
    .catch((e) => {
      if (nextFloor === staged || previousFloor === staged) error(e)
    })
}
async function climb(back = false) {
  if (mode !== 'play') return
  chapterTime = noticeTime = controlTime = helpTime = 0
  if (!back && w.index === 5) {
    // Show the last fully exposed frame before the white end card.
    view.draw(p, worldTime, 0, false)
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
  stageFloor(back)
  const n = back ? previousFloor : nextFloor
  if (!n.ready) {
    p.z = back ? w.entry.z - 0.04 : w.landing + 0.04
    view.draw(p, worldTime, 1 / 60, false)
    return
  }
  remember()
  const old = { w, p, view, ready: true, promise: Promise.resolve() }
  const { dx, dz, bob, sway, roll, nod, inertia, step, yaw, pitch, distance, elapsed } = p
  Object.assign(n.p, {
    ...cross(w, n.w, p),
    dx,
    dz,
    bob,
    sway,
    roll,
    nod,
    inertia,
    sprintLens: p.sprintLens,
    look: p.look,
    step,
    yaw,
    pitch,
    distance,
    elapsed,
  })
  w = n.w
  p = n.p
  view = n.view
  retire(back ? nextFloor : previousFloor)
  nextFloor = back ? old : null
  previousFloor = back ? null : old
  view.scale = old.view.scale
  view.resize()
  view.preview.setSize(1, 1)
  old.view.scale = view.scale * 0.72
  old.view.resize(true)
  sound.level = w.index
  sound.mix()
  chapter()
  remember()
  renderScene()
}
function hint() {
  const id = '' + Math.round(p.x / S) + Math.round(p.z / S)
  if (!w.rooms[id]) return w.index === 5 && p.z < w.bottom ? 'Follow the light.' : 'Climb the stairs.'
  const path = route(w.rooms, id, w.f.end)
  const [x, z] = path.length === 1 ? [w.ex, w.bottom] : point(path[1])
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
  return direction + '  /  ' + (w.index === 5 ? 'Exit' : 'Stairs')
}
document.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.altKey || e.metaKey) return
  if (e.code === 'Escape') {
    if (mode === 'options') closeSettings()
    else if (mode === 'confirm') setMode('home')
    else pause()
    return
  }
  if (mode !== 'play' || loading) return
  if (e.code === 'Tab') e.preventDefault()
  keys.add(e.code)
  if (e.repeat) return
  if (e.code === 'KeyH') helpTime = helpTime > 0 ? 0 : 6
})
document.addEventListener('keyup', (e) => keys.delete(e.code))
el('enter').onclick = () => start().catch(error)
el('new').onclick = () => setMode('confirm')
el('restart').onclick = () => start(true).catch(error)
el('cancel').onclick = () => setMode('home')
el('resume').onclick = resume
el('guide').onclick = () => {
  el('objective').textContent = hint() + ' Press H while walking for a direction.'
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
function closeSettings() {
  setMode(returnTo)
  document.querySelector('#' + returnTo + ' .settings').focus({ preventScroll: true })
}
for (const button of document.querySelectorAll('.settings'))
  button.onclick = (event) => {
    returnTo = mode
    setMode('options')
    el('options').scrollTop = 0
    if (!event.detail) el('volume').focus({ preventScroll: true })
  }
el('back').onclick = closeSettings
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
    view.splash(
      p.x + p.dx * 0.18 + Math.cos(p.yaw) * foot,
      p.z + p.dz * 0.18 - Math.sin(p.yaw) * foot,
      p.dx,
      p.dz,
      Math.sign(foot),
    )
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
  if (w.entry && !previousFloor && (p.z > 20 || chapterTime < 2)) stageFloor(true)
  // Avoid two concurrent batches of uploads after restoring a mid-game save.
  if (
    w.index < 5 &&
    !nextFloor &&
    ((chapterTime < 2.8 && (!previousFloor || previousFloor.ready)) || p.z < w.bottom + 6)
  )
    stageFloor()
  adapt(elapsed)
  const count = Math.ceil(dt * 90)
  let crossing
  for (let j = 0; j < count && !crossing; j++) crossing = tick(w, p, keys, dt / count, prefs.motion, footfall)
  updateLook(p, dt, prefs.smoothing)
  if (crossing) {
    climb(crossing === 'back').catch(error)
    return
  }
  if (w.index === 5) {
    const inside = p.z < w.bottom - 0.24
    if (sound.inside !== inside) {
      sound.inside = inside
      sound.mix()
    }
    if (exitLight(w, p) > 0.1) helpTime = noticeTime = 0
  }
  if (clock > saveAt) {
    remember()
    saveAt = clock + 4
  }
  controlTime -= dt
  chapterTime -= dt
  noticeTime -= dt
  helpTime -= dt
  if (helpTime > 0) notify(hint(), 0.08)
  el('controls').classList.toggle('show', controlTime > 0)
  el('chapter').classList.toggle('show', chapterTime > 0)
  el('notice').classList.toggle('show', noticeTime > 0)
  view.draw(p, worldTime, dt, false, adjacent())
}
async function init() {
  view = new View(canvas)
  showSettings()
  resize()
  await home()
  if (import.meta.env.DEV && new URLSearchParams(location.search).has('qa')) {
    window.inspection = () => ({ w, p, view, mode, locked, worldTime, sound, loading })
  }
  requestAnimationFrame(frame)
}
init().catch(error)
