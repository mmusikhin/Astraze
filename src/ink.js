import * as T from 'three'
import { random } from './layout.js'

// Uneven overlapping marker strokes. Transparent gaps let the tile and grout show through.
export function scribble(type, seed, right) {
  const c = document.createElement('canvas'),
    q = c.getContext('2d', { willReadFrequently: true }),
    rng = random(seed * 773 + 22)
  c.width = 640
  c.height = 512
  const tau = Math.PI * 2
  const ink = type === 'arrow' ? '#240b07' : type === 'scratch' && seed % 3 ? '#3b1009' : '#060f12'
  q.lineCap = 'round'
  q.lineJoin = 'round'
  q.strokeStyle = q.fillStyle = ink
  q.translate(320, 256)
  q.rotate((rng() - 0.5) * 0.177)
  q.translate(-320, -256)
  function pen(points, thickness = 7, repeats = 3) {
    for (let i = 0; i < repeats; i++) {
      q.lineWidth = (0.32 + rng() * 0.68) * thickness
      q.globalAlpha = 0.38 + rng() * 0.42
      q.beginPath()
      for (const [x, y] of points) q.lineTo(x + (rng() - 0.5) * thickness, y + (rng() - 0.5) * thickness)
      q.stroke()
    }
  }
  function drip(x, y, h) {
    pen(
      [
        [x, y],
        [x + 2, y + h * 0.32],
        [x, y + h],
        [x + 1, y + h - 5],
      ],
      2.2,
    )
    q.beginPath()
    q.ellipse(x, y + h, 1.9, 4, 0, 0, 6.29)
    q.fill()
  }
  if (type === 'iris') {
    // A small faded ballpoint sketch, looking sideways. Only found in the locker rooms.
    const oval = (cx, cy, rx, ry) =>
      Array.from({ length: 42 }, (_, i) => [
        cx + rx * Math.cos((tau * i) / 41),
        cy + ry * Math.sin((tau * i) / 41),
      ])
    pen(
      [
        [64, 242],
        [168, 151],
        [287, 126],
        [410, 161],
        [548, 289],
        [475, 278],
        [379, 312],
        [254, 321],
        [143, 283],
        [64, 242],
      ],
      6,
    )
    pen(
      [
        [99, 171],
        [170, 119],
        [268, 91],
        [394, 122],
        [524, 221],
      ],
      3,
    )
    pen(oval(229, 219, 83, 90), 7)
    for (let i = 0; i < 36; i++) {
      const t = (i * tau) / 36,
        r = 68 + rng() * 16
      pen(
        [
          [229 + 35 * Math.cos(t), 219 + 35 * Math.sin(t)],
          [229 + r * Math.cos(t), 219 + r * Math.sin(t)],
        ],
        2,
        1,
      )
    }
    for (let i = 0; i < 10; i++) pen(oval(218, 212, 37 - i * 3, 40 - i * 3), 5, 2)
    for (let i = 0; i < 6; i++)
      pen(
        [
          [126 + 41 * i, 302 + 7 * i],
          [110 + 40 * i, 329 + 7 * i],
        ],
        3,
      )
  } else if (type === 'maze') {
    const pts = [
      [90, 298],
      [93, 123],
      [470, 96],
      [510, 394],
      [188, 418],
      [185, 186],
      [393, 166],
      [407, 323],
      [255, 334],
      [249, 249],
      [332, 235],
      [330, 273],
    ]
    pen(
      pts.map(([x, y]) => [x + 12 * rng(), y + 8 * rng()]),
      6,
    )
    pen(
      [
        [60, 395],
        [268, 378],
        [300, 361],
        [299, 290],
      ],
      3,
    )
    pen(
      [
        [285, 314],
        [297, 287],
        [318, 306],
      ],
      4,
    )
  } else if (type === 'depth') {
    for (let i = 0; i < 3; i++) {
      const w = i === 1 ? 122 : 86
      pen(
        Array.from({ length: 48 }, (_, k) => [68 + k * 10, 320 + i * 31 + 12 * Math.sin(k * 0.24 + 2 * i)]),
        4,
      )
      pen(
        [
          [225 + i * 68, 302],
          [225 + i * 68, 302 - w],
        ],
        6,
      )
    }
    pen(
      [
        [218, 205],
        [222, 126],
        [306, 81],
        [357, 109],
        [375, 190],
        [336, 268],
      ],
      6,
    )
    pen(
      [
        [283, 103],
        [270, 54],
        [313, 38],
        [322, 93],
      ],
      5,
    )
  } else if (type === 'pipes') {
    pen(
      [
        [92, 127],
        [255, 118],
        [262, 351],
        [476, 318],
        [480, 118],
      ],
      8,
    )
    pen(
      [
        [86, 154],
        [230, 144],
        [238, 380],
        [505, 339],
        [510, 121],
      ],
      4,
    )
    for (const x of [154, 466]) {
      const y = x === 154 ? 130 : 302
      pen(
        [
          [x - 36, y - 48],
          [x + 36, y + 42],
          [x + 42, y - 39],
          [x - 36, y + 45],
          [x - 36, y - 48],
        ],
        6,
      )
    }
    drip(236, 374, 47)
  } else if (type === 'lanes') {
    for (let j = 0; j < 2; j++)
      pen(
        Array.from({ length: 29 }, (_, i) => [
          310 + 62 * Math.sin((tau * i) / 28),
          185 + j * 121 + 64 * Math.cos((tau * i) / 28),
        ]),
        9,
      )
    pen(
      [
        [125, 345],
        [230, 153],
        [418, 161],
        [482, 365],
      ],
      4,
    )
    pen(
      [
        [87, 371],
        [542, 347],
      ],
      6,
    )
  } else if (type === 'eye') {
    const a = [],
      b = []
    for (let i = 0; i <= 26; i++) {
      const u = i / 26,
        x = 82 + u * 438,
        v = Math.sin(u * Math.PI)
      a.push([x, 250 - 121 * v - 21 * u + rng() * 5])
      b.push([x, 245 + 65 * v - 19 * u + rng() * 6])
      if (i % 2 === 1) {
        const [x, y] = a.at(-1)
        pen(
          [
            [x, y],
            [x + (u - 0.57) * 103, y - 25 - rng() * 53],
          ],
          3,
          2,
        )
      }
    }
    pen(a, 12, 5)
    pen(b, 5)
    pen(
      a.map(([x, y]) => [x + 14, y - 19]),
      3,
      2,
    )
    pen(
      b.map(([x, y]) => [x, y + 21]),
      3,
      1,
    )
    for (let j = 0; j < 90; j++) {
      const x = rng() - 0.5,
        r = Math.sqrt(1 - 4 * x * x)
      pen(
        [
          [300 + 147 * x, 156 - 13 * r],
          [287 + x * 122, 225],
          [291 + x * 66, 273 + 74 * r],
        ],
        6,
        2,
      )
    }
    drip(294, 321, 117)
    drip(313, 285, 87)
    drip(101, 245, 31)
    drip(438, 272, 74)
    pen(
      [
        [460, 351],
        [508, 327],
        [555, 350],
        [512, 376],
        [460, 351],
      ],
      4,
    )
    pen(
      [
        [506, 343],
        [514, 358],
      ],
      10,
    )
  } else if (type === 'up') {
    for (const stroke of [
      [
        [227, 113],
        [162, 108],
        [151, 213],
        [211, 201],
      ],
      [
        [145, 156],
        [205, 150],
      ],
      [
        [237, 96],
        [308, 197],
      ],
      [
        [308, 101],
        [227, 208],
      ],
      [
        [343, 96],
        [336, 193],
      ],
      [
        [366, 95],
        [476, 88],
      ],
      [
        [420, 80],
        [404, 199],
      ],
      [
        [244, 248],
        [250, 331],
        [278, 353],
        [308, 336],
        [328, 233],
      ],
      [
        [351, 334],
        [356, 224],
        [407, 220],
        [429, 242],
        [412, 271],
        [354, 279],
      ],
      [
        [266, 391],
        [264, 412],
      ],
      [
        [316, 380],
        [315, 403],
      ],
      [
        [235, 424],
        [273, 453],
        [305, 444],
        [339, 410],
      ],
      [
        [474, 313],
        [519, 202],
        [538, 112],
      ],
      [
        [478, 176],
        [539, 106],
        [562, 203],
      ],
    ])
      pen(stroke, 8)
    drip(152, 209, 71)
    drip(317, 401, 23)
  } else if (type === 'wake') {
    // A warning left at the old high-water mark.
    const strokes = [
      [
        [93, 91],
        [90, 218],
        [136, 199],
        [161, 159],
        [150, 109],
        [94, 93],
      ],
      [
        [257, 88],
        [192, 87],
        [185, 212],
        [251, 198],
      ],
      [
        [180, 146],
        [230, 144],
      ],
      [
        [338, 69],
        [284, 80],
        [277, 197],
        [335, 194],
      ],
      [
        [273, 136],
        [321, 136],
      ],
      [
        [372, 201],
        [379, 70],
        [420, 68],
        [448, 93],
        [425, 132],
        [374, 142],
      ],
      [
        [503, 54],
        [496, 145],
      ],
      [
        [497, 172],
        [498, 179],
      ],
    ]
    for (const s of strokes) pen(s, 9)
    for (let j = 0; j < 3; j++) {
      const points = []
      for (let i = 0; i < 46; i++)
        points.push([65 + i * 11, 281 + 13 * Math.cos(i * 0.52) - 1.21 * i + 34 * j])
      pen(points, j ? 4 : 9)
    }
    drip(191, 215, 41)
    drip(416, 334, 113)
  } else if (type === 'stair') {
    pen(
      [
        [85, 371],
        [183, 368],
        [178, 306],
        [256, 308],
        [265, 236],
        [334, 242],
        [333, 188],
        [422, 195],
        [427, 126],
        [513, 123],
      ],
      9,
    )
    pen(
      [
        [146, 245],
        [227, 142],
        [344, 74],
        [258, 85],
        [345, 74],
        [313, 156],
      ],
      7,
    )
    for (let i = 0; i < 5; i++)
      pen(
        [
          [281 + i * 41, 331 - i * 14],
          [275 + i * 41, 357 - i * 14],
        ],
        5,
      )
    drip(178, 361, 61)
  } else if (type === 'sun') {
    const circle = []
    for (let j = 0; j < 34; j++) {
      const a = (j * tau) / 32
      circle.push([300 + 85 * Math.cos(a), 217 + 80 * Math.sin(a)])
      if (j % 2 === 0)
        pen(
          [
            [300 + 113 * Math.cos(a), 217 + 108 * Math.sin(a)],
            [300 + (172 + rng() * 54) * Math.cos(a), 217 + 176 * Math.sin(a)],
          ],
          6,
        )
    }
    pen(circle, 7)
    pen(
      [
        [254, 203],
        [255, 224],
      ],
      8,
    )
    pen(
      [
        [337, 201],
        [339, 217],
      ],
      8,
    )
    pen(
      [
        [267, 249],
        [293, 266],
        [315, 251],
        [322, 244],
      ],
      6,
    )
    drip(295, 299, 113)
  } else if (type === 'arrow') {
    // Hand lettering remains readable in both directions.
    pen(
      [
        [236, 107],
        [151, 118],
        [159, 236],
        [233, 222],
      ],
      14,
      4,
    )
    pen(
      [
        [160, 175],
        [214, 164],
      ],
      12,
      4,
    )
    pen(
      [
        [260, 106],
        [341, 227],
      ],
      13,
      4,
    )
    pen(
      [
        [332, 96],
        [261, 234],
      ],
      15,
      4,
    )
    pen(
      [
        [368, 99],
        [377, 220],
      ],
      14,
      4,
    )
    pen(
      [
        [404, 102],
        [517, 84],
      ],
      15,
      4,
    )
    pen(
      [
        [462, 97],
        [471, 218],
      ],
      13,
      4,
    )
    const x = right ? 1 : -1
    pen(
      [
        [320 - x * 225, 355],
        [320 - x * 130, 340],
        [319, 332],
        [320 + x * 217, 306],
      ],
      16,
      5,
    )
    pen(
      [
        [320 + x * 99, 258],
        [320 + x * 171, 285],
        [320 + x * 224, 307],
        [320 + x * 105, 408],
      ],
      17,
      4,
    )
    drip(160, 226, 57)
    drip(376, 213, 30)
    drip(320 + x * 202, 326, 44)
  } else {
    for (let i = 0; i < 2 + (seed % 2); i++) {
      const x = 77 + i * 164
      for (let j = 0; j < 4; j++)
        pen(
          [
            [x + j * 32, 136 + rng() * 34],
            [x + j * 32 - 13, 269 + rng() * 29],
          ],
          6,
        )
      pen(
        [
          [x - 25, 244],
          [x + 138, 175],
        ],
        9,
      )
    }
    if (seed % 2)
      pen(
        [
          [144, 347],
          [217, 363],
          [356, 343],
          [487, 351],
        ],
        3,
      )
    else
      pen(
        [
          [445, 321],
          [449, 367],
          [421, 391],
          [443, 403],
          [476, 405],
          [489, 362],
        ],
        4,
      )
  }
  // One CPU pass instead of thousands of separate GPU commands for the abrasion.
  const pixels = q.getImageData(0, 0, c.width, c.height)
  for (let i = 3; i < pixels.data.length; i += 4)
    if (pixels.data[i] && rng() < 0.28) pixels.data[i] *= 0.29 + rng() * 0.65
  q.putImageData(pixels, 0, 0)
  const m = new T.CanvasTexture(c)
  m.colorSpace = T.SRGBColorSpace
  m.anisotropy = 4
  return m
}
