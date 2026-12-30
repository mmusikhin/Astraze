import * as T from 'three'

// Source photographs and scans are listed in CREDITS.md. Keep one GPU copy per map.
export const asset = (path) => globalThis.ASTRAZE_ASSETS?.[path] ?? path
const maps = new Map()
const loader = new T.TextureLoader()
export async function materials(index, uniforms) {
  const keys = ['metal', 'tiles']
  if (index >= 3) keys.push('paint', 'ground', 'groundNormal', 'grass', 'daisy', 'rosette')
  if (index === 4) keys.push('leaves', 'bark')
  if (index < 3) keys.push('caustic')
  await Promise.all(
    keys.map(async (key) => {
      if (!maps.has(key))
        maps.set(
          key,
          loader
            .loadAsync(asset('./material/' + key + (key === 'caustic' ? '.png' : '.webp')))
            .then((tex) => {
              tex.wrapS = T.RepeatWrapping
              tex.wrapT = T.RepeatWrapping
              tex.anisotropy = key === 'ground' ? 4 : 2
              return tex
            }),
        )
      uniforms[key + 'Map'] = { value: await maps.get(key) }
    }),
  )
}
