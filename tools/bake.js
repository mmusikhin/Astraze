import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
import { PNG } from 'pngjs'
import { makeWorld, pack } from '../src/world.js'
import { floors } from '../src/layout.js'
const win = process.platform === 'win32'
const work = '.work',
  exe = work + '/irradiance' + (win ? '.exe' : '')
fs.mkdirSync(work, { recursive: true })
fs.mkdirSync('public/light', { recursive: true })
if (!fs.existsSync(exe) || fs.statSync(exe).mtimeMs < fs.statSync('tools/irradiance.cpp').mtimeMs) {
  if (win) {
    const locate = process.env['ProgramFiles(x86)'] + '\\Microsoft Visual Studio\\Installer\\vswhere.exe'
    const vs = execFileSync(
      locate,
      [
        '-latest',
        '-products',
        '*',
        '-requires',
        'Microsoft.VisualStudio.Component.VC.Tools.x86.x64',
        '-property',
        'installationPath',
      ],
      { encoding: 'utf8' },
    ).trim()
    fs.writeFileSync(
      work + '/compile.cmd',
      '@call "' +
        vs +
        '\\VC\\Auxiliary\\Build\\vcvars64.bat"\r\ncl /nologo /std:c++17 /EHsc /O2 /fp:fast /openmp /Fo.work\\irradiance.obj /Fe.work\\irradiance.exe tools\\irradiance.cpp\r\n',
    )
    execFileSync('cmd.exe', ['/c', '.work\\compile.cmd'], { stdio: 'inherit' })
  } else
    execFileSync('g++', ['-std=c++17', '-O3', '-ffast-math', '-fopenmp', 'tools/irradiance.cpp', '-o', exe], {
      stdio: 'inherit',
    })
}
const indices = process.argv.slice(2).map(Number)
if (indices.some((i) => !Number.isInteger(i) || !floors[i])) throw Error('Invalid floor')
for (const index of indices.length ? indices : floors.map((_, i) => i)) {
  const { faces, lights, sky, sun, axis, f } = makeWorld(index)
  const [width, height] = pack(faces)
  console.log(f.name, width, height, faces.length, 'patches')
  const data = [width, height, faces.length, lights.length, ...sky, ...axis, ...sun]
  for (const q of faces) {
    const reflectance =
      q.m === 4
        ? [0.18, 0.27, 0.078]
        : q.m === 1
          ? [0.2, 0.41, 0.42]
          : q.m === 0
            ? [0.58, 0.65, 0.63]
            : [0.68, 0.64, 0.56]
    data.push(...q.p.flat(), ...q.n, ...reflectance, q.x, q.y, q.w, q.h, ...(q.openings ?? [-1, -1, -1, -1]))
  }
  for (const l of lights) data.push(...l.c, ...l.u, ...l.v, ...l.n, ...l.color)
  const input = work + '/patch' + index + '.bin',
    output = work + '/light' + index + '.rgb'
  fs.writeFileSync(input, new Float32Array(data))
  execFileSync(exe, [input, output, process.env.SAMPLES || '96'], {
    stdio: 'inherit',
    env: { ...process.env, OMP_NUM_THREADS: '10' },
  })
  const raw = fs.readFileSync(output)
  const offset = width * height * 3
  const probeWidth = 7 * 96,
    probeHeight = 7 * 48
  if (raw.length !== offset + probeWidth * probeHeight * 3) throw Error('Incomplete bake')
  function image(name, w, h, data) {
    const png = PNG.sync.write(
      { width: w, height: h, data },
      { colorType: 2, inputColorType: 2, inputHasAlpha: false },
    )
    fs.writeFileSync('public/light/' + name + '.png', png)
  }
  image(index, width, height, raw.subarray(0, offset))
  image('probe' + index, probeWidth, probeHeight, raw.subarray(offset))
  fs.unlinkSync(input)
  fs.unlinkSync(output)
}
