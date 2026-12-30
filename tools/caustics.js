// Deposit sunlight transmitted by a periodic height field on the basin floor.
// A single compact irradiance texture is advected in two directions at runtime.
import { PNG } from 'pngjs'
import { writeFileSync } from 'node:fs'
import { random } from '../src/layout.js'

const size = 512,
  rays = size * 5,
  seed = random(46427)
const energy = new Float32Array(size * size)
const waves = Array.from({ length: 23 }, (_, j) => {
  const phi = j * 2.4,
    f = 2.5 + 13 * seed(),
    k = seed() * 6.28
  const x = Math.round(f * Math.cos(phi)),
    y = Math.round(f * Math.sin(phi))
  const gain = ((0.3 + seed()) * size) / (f * f * 15)
  return [x, y, k, x * gain, y * gain]
})
const phase = Float32Array.from({ length: rays }, (_, i) => Math.cos((i * 2 * Math.PI) / rays))
for (let y = 0; y < rays; y++) {
  for (let x = 0; x < rays; x++) {
    let a = x / 5 + size,
      b = y / 5 + size
    for (const [u, v, p, g, h] of waves) {
      const w = phase[Math.floor(u * x + v * y + rays * (40 + p)) % rays]
      a += g * w
      b += h * w
    }
    const i = Math.floor(a),
      j = Math.floor(b),
      tx = a - i,
      ty = b - j
    for (let r = 0; r < 2; r++) {
      const cell = ((j + r) % size) * size
      energy[cell + (i % size)] += (1 - tx) * (r ? ty : 1 - ty)
      energy[cell + ((i + 1) % size)] += tx * (r ? ty : 1 - ty)
    }
  }
}
const data = Buffer.from(energy.map((e) => Math.min(255, 255 * (1 - Math.exp(-e / 54)))))
writeFileSync(
  'public/material/caustic.png',
  PNG.sync.write(
    { width: size, height: size, data },
    { colorType: 0, inputColorType: 0, inputHasAlpha: false },
  ),
)
