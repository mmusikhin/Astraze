import * as T from 'three'
import { random } from './layout.js'

let stock
const tau = Math.PI * 2
const inks = [
  ['#ffd79c', '#e17d68', '#a04a4f', '#4b3847', '#2d273b'],
  ['#f4db99', '#e59c56', '#998666', '#436768', '#193946'],
  ['#f4bdaf', '#bc89ac', '#796480', '#454a68', '#232d49'],
  ['#f5d6d3', '#e88096', '#d25873', '#8e334a', '#381d43'],
]

// One atlas and one draw per bank for all the enamel number plates.
export function numberPlates(banks) {
  const c = document.createElement('canvas')
  c.width = 128 * 7
  c.height = 48 * banks.length
  const q = c.getContext('2d', { willReadFrequently: true })
  q.fillStyle = '#eee4c6'
  q.fillRect(0, 0, c.width, c.height)
  q.font = 'bold 30px Arial'
  q.fillStyle = q.strokeStyle = '#292f34'
  q.textAlign = 'center'
  q.textBaseline = 'middle'
  banks.forEach((_, row) => {
    for (let i = 0; i < 7; i++) {
      q.strokeRect(i * 128 + 4.5, row * 48 + 3.5, 119, 41)
      q.fillText(String(row * 7 + i + 1).padStart(3, '0'), i * 128 + 64, row * 48 + 25)
    }
  })
  const texture = new T.CanvasTexture(c)
  texture.colorSpace = T.SRGBColorSpace
  return texture
}

// Printed graphics, numbered wall tiles and original linocut landscapes.
export function decal(label, style) {
  const c = document.createElement('canvas'),
    q = c.getContext('2d', { willReadFrequently: true })
  const art = style === 'art' || style === 'landscape',
    mural = style === 'mural'
  c.width = art || mural ? 768 : 512
  c.height = art ? 768 : mural ? 480 : 192
  const { width: w, height: h } = c
  const rand = random(2333 + Number(label || 0) || 872)
  const rect = (x, y, a, b, color) => {
    q.fillStyle = color
    q.fillRect(x, y, a, b)
  }
  const disc = (x, y, r, color) => {
    q.beginPath()
    q.arc(x, y, r, 0, tau)
    q.fillStyle = color
    q.fill()
  }
  const word = (v, x, y, sz, width, color, font = 'Arial') => {
    q.textAlign = 'center'
    q.textBaseline = 'middle'
    q.font = 'bold ' + sz + 'px ' + font
    q.fillStyle = color
    q.fillText(v, x, y, width)
  }
  const frame = (color, thick, edge) => {
    q.strokeStyle = color
    q.lineWidth = thick
    q.strokeRect(edge, edge, w - 2 * edge, h - 2 * edge)
  }
  if (art) {
    const id = Number(label),
      palette = inks[id % 4],
      panorama = style === 'landscape'
    rect(0, 0, w, h, '#eee8dc')
    frame('#d3c8b7', 4, 24)
    q.save()
    q.beginPath()
    if (panorama) q.rect(77, 72, 614, 597)
    else {
      const n = [3, 4, 6, 8, 4, 3][id % 6]
      const tilt = id === 4 ? 0 : n === 4 ? 0.125 : 0
      for (let j = 0; j < n; j++) {
        const a = tau * (j / n + tilt)
        q.lineTo(384 + 315 * Math.sin(a), 384 - 315 * Math.cos(a))
      }
    }
    q.clip()
    const sky = q.createLinearGradient(0, 84, 0, 500)
    sky.addColorStop(0, palette[1])
    sky.addColorStop(1, palette[0])
    rect(0, 0, 768, 768, sky)
    const sunX = [234, 397, 517][id % 3]
    if (panorama) {
      disc(sunX, 213, 74, '#fff5ce')
      for (let j = 0; j < 21; j++)
        rect(rand() * 788 - 80, 80 + rand() * 218, 30 + rand() * 142, rand() * 3, '#fff2')
      for (let j = 0; j < 6; j++) {
        const x = 260 + rand() * 280,
          y = 138 + rand() * 130,
          size = 5 + rand() * 11
        q.lineWidth = 2.2
        q.strokeStyle = palette[4]
        q.beginPath()
        q.moveTo(x - size, y)
        q.quadraticCurveTo(x - 3, y, x, y + size * 0.36)
        q.quadraticCurveTo(x + 2, y, x + size, y - 3)
        q.stroke()
      }
    }
    for (let j = 0; j < 4; j++) {
      const phase = rand() * 6.28
      q.beginPath()
      q.moveTo(0, 768)
      let rough = 0
      for (let x = 0; x <= 768; x += 2) {
        rough = rough * 0.93 + rand() * 6 - 3
        const y = 325 + j * 75 + Math.sin(phase + x / 87) * 49 + Math.sin(phase * 0.31 + x / 39) * 13 + rough
        q.lineTo(x, y)
      }
      q.lineTo(768, 768)
      q.fillStyle = palette[j + 1]
      q.fill()
      if (j === 1 && panorama) {
        rect(0, 443, 768, 325, palette[1])
        for (let l = 0; l < 450; l++) {
          const x = rand() * 768,
            y = 444 + rand() * 146
          rect(
            x,
            y,
            rand() * 52,
            0.6 + rand() * 2,
            Math.abs(sunX - x) < 45 + rand() * 31 ? '#fff5ce9e' : palette[3] + '55',
          )
        }
      }
    }
    q.restore()
    if (panorama) {
      word(
        ['I    /    FIRST LIGHT', 'II    /    HIGH SUN', 'III    /    AFTERGLOW'][id],
        384,
        709,
        17,
        491,
        '#695342',
        'Georgia',
      )
      frame('#a58865', 2.2, 54)
    }
  } else if (mural) {
    const tone = ['#226373', '#b56242', '#3d6362', '#285079'][label % 4]
    rect(0, 0, w, h, '#dcdac3')
    disc(515, 198, 124, '#cb7439')
    for (let j = 0; j < 7; j++) {
      q.beginPath()
      q.moveTo(0, 480)
      for (let x = 0; x <= 768; x += 2)
        q.lineTo(x, 205 + j * 42 + Math.sin(0.016 * x + j * 0.52 + label) * 48 + Math.sin(0.036 * x) * 10)
      q.lineTo(w, h)
      q.fillStyle = j % 2 ? '#dedfce' : tone
      q.fill()
    }
    word('0' + (label + 1), 151, 123, 168, 240, tone)
    for (let i = 0; i < 32; i++)
      for (let j = 0; j < 20; j++) {
        rect(i * 24, j * 24, 23, 23, rand() < 0.5 ? '#20262913' : '#fff2')
      }
    frame('#424d48', 5, 2)
  } else {
    const pale = style === 'ivory',
      dark = style === 'blue'
    rect(0, 0, w, h, pale ? '#eee4c6' : dark ? '#1e4045' : '#922f21')
    const ink = pale ? '#292f34' : '#f6edd6'
    frame(ink, 3.8, 11)
    word(label, 256, 102, label.length > 8 ? 57 : label.length > 5 ? 70 : 118, 450, ink)
    if (style !== 'fabric')
      for (const x of [22, 490])
        for (const y of [23, 169]) {
          disc(x, y, 6, '#282521')
          disc(x - 1, y - 1, 4, '#aaa292')
          rect(x - 3, y - 1, 6, 2, '#242622')
        }
  }
  // Printed fibre, fine speckle and mild edge wear survive mip filtering.
  if (!stock) {
    stock = document.createElement('canvas')
    stock.width = stock.height = 128
    const paper = stock.getContext('2d', { willReadFrequently: true })
    const data = paper.createImageData(128, 128)
    const p = data.data,
      dots = random(41624)
    for (let i = 0; i < p.length; i += 4) {
      const v = dots() < 0.57 ? 255 : 0
      p[i] = p[i + 1] = p[i + 2] = v
      p[i + 3] = dots() * 21
    }
    paper.putImageData(data, 0, 0)
  }
  q.globalAlpha = art ? 0.67 : 0.85
  rect(0, 0, w, h, q.createPattern(stock, 'repeat'))
  const map = new T.CanvasTexture(c)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  return map
}
