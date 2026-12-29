// Coordinates name rooms. Adjacent pairs along a line open a passage between them.
// North is -Z. All floors have a stairwell or door facing north on the outer edge.
export const S = 6.4
export const floors = [
  {
    name: 'The Cistern',
    water: 0.54,
    height: 5.6,
    start: '36',
    end: '50',
    paths:
      '36-33-13-11-31-30-10-11 13-15-05-04-14 25-26-16-15 33-53-51-31 50-60-63-53 53-55-45-44-34 55-65-66-46 22-32-33 41-42 02-03-13',
    goals: ['05', '60'],
    task: 'Close both red valves.',
    hint: 'Follow the copper pipes. The stairwell is in the northeast.',
    special: {
      36: 'arcade',
      35: 'arcade',
      34: 'arcade',
      33: 'atrium',
      32: 'niche',
      13: 'well',
      51: 'well',
      55: 'well',
      31: 'atrium',
      53: 'atrium',
    },
  },
  {
    name: 'Lane Eight',
    water: 0.38,
    height: 4.65,
    start: '16',
    end: '10',
    paths:
      '16-13-33-35-55-56-66-63-53-51-31-30-60-61 13-11-01-00-10 11-21-22-32-31 05-15-25-24-34 53-43-42 04-02-12 44-45-46-36 12-22 52-62 50-51',
    goals: ['66'],
    task: 'Follow the key marks to the red life ring. Take the brass key with E.',
    hint: 'Look for a red ring in the southeast. The locked stairs are in the northwest.',
    special: {
      16: 'lane',
      15: 'lane',
      14: 'lane',
      13: 'lane',
      33: 'atrium',
      35: 'atrium',
      55: 'well',
      63: 'well',
      31: 'atrium',
      11: 'well',
      '01': 'lane',
    },
  },
  {
    name: 'The Drainage Hall',
    water: 0.19,
    height: 6.25,
    start: '56',
    end: '30',
    paths:
      '56-54-34-32-52-51-61-60-40-41-21-23-03-01-11-10-30 34-14-16-36-35 15-05-04-14 24-23 54-64-66 64-63-53-43 50-51 26-25 31-32 12-13',
    goals: ['01', '16', '60'],
    task: 'Start all three pumps to drain the baths and release the stair gate.',
    hint: 'Start the pumps in the northwest, southwest and northeast. The stairs are north.',
    special: {
      56: 'atrium',
      54: 'atrium',
      34: 'well',
      32: 'well',
      23: 'well',
      14: 'well',
      51: 'atrium',
      21: 'atrium',
      41: 'atrium',
    },
  },
  {
    name: 'The Changing Rooms',
    water: 0,
    height: 3.55,
    start: '06',
    end: '60',
    paths:
      '06-04-24-21-01-03-13-12 21-31-30-50-52-62-64-44-46-26-24 53-33-35-15-16 51-61-60 12-22 40-41 64-66-56 34-44 55-54 33-32-42',
    goals: ['02', '66'],
    task: 'Restore power to the stairwell at both breaker boxes.',
    hint: 'Look for amber pilot lights in the west changing room and the southeast annex. Stairs are in the northeast.',
    special: {
      '06': 'lobby',
      '04': 'lobby',
      24: 'lobby',
      31: 'lobby',
      51: 'lobby',
      44: 'lobby',
      35: 'lobby',
    },
  },
  {
    name: 'The Solar Gallery',
    water: 0,
    height: 6.4,
    start: '36',
    end: '00',
    paths:
      '36-33-13-15-05-06-26-24-44-45-65-62-42-40-20-22-02-00 11-12 42-32-33 01-11 40-60-61-51 54-52 35-45 56-55 04-03-13 30-31',
    goals: ['06', '60', '03'],
    task: 'Turn the three gold frames until the landscapes are upright.',
    hint: 'Find the gold frames in the southwest, northeast and west. Climb the stairs in the northwest.',
    special: {
      36: 'court',
      34: 'court',
      13: 'court',
      45: 'court',
      42: 'court',
      20: 'court',
      '01': 'court',
      65: 'court',
    },
  },
  {
    name: 'False Exits',
    water: 0,
    height: 3.25,
    start: '06',
    end: '40',
    paths:
      '06-04-24-22-02-00-30-31-51-55-35-33-43-42 14-16-36-35 55-65-66-46 05-15 62-60-40 23-33 52-62 13-03-02 44-45 11-10 63-64-54 21-22 26-25',
    goals: [],
    task: 'Find the door beyond the flowers.',
    hint: 'Ignore the red signs. Approach the last door from the northeast.',
    special: {
      '06': 'court',
      24: 'court',
      '02': 'court',
      30: 'court',
      51: 'court',
      35: 'court',
      55: 'court',
      60: 'court',
    },
  },
]
export function point(id) {
  return [Number(id[0]) * S, Number(id[1]) * S]
}
export const directions = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
]
export function roomsFor(f) {
  const rooms = {}
  function room(x, z) {
    const id = '' + x + z
    return (rooms[id] ??= { id, x: x * S, z: z * S, links: [], kind: f.special[id] || '' })
  }
  for (const path of f.paths.split(' ')) {
    const [start, ...rest] = path.split('-')
    let [x, z] = [...start].map(Number)
    for (const to of rest) {
      const [a, b] = [...to].map(Number)
      if (x !== a && z !== b) throw Error('Diagonal to ' + to)
      const dx = Math.sign(a - x),
        dz = Math.sign(b - z)
      while (x !== a || z !== b) {
        const d = directions.findIndex(([i, j]) => dx === i && dz === j)
        const r = room(x, z),
          n = room((x += dx), (z += dz))
        r.links[d] = n.id
        n.links[(d + 2) % 4] = r.id
      }
    }
  }
  return rooms
}
export function random(seed) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
}
export function route(rooms, start, goal) {
  const todo = [[start]],
    seen = new Set([start])
  for (const path of todo) {
    const id = path.at(-1)
    if (id === goal) return path
    for (const n of rooms[id].links)
      if (n && !seen.has(n)) {
        seen.add(n)
        todo.push([...path, n])
      }
  }
  throw Error('No route to ' + goal)
}
