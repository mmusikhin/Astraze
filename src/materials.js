import * as T from 'three'

// Source photographs and scans are listed in CREDITS.md. Keep one GPU copy per map.
export const asset = (path) => globalThis.ASTRAZE_ASSETS?.[path] ?? path
const maps = new Map()
const loader = new T.TextureLoader()
export async function materials(index, uniforms) {
  const keys = ['park', 'metal', 'paint', 'tiles']
  if (index >= 3) keys.push('ground', 'grass', 'daisy')
  if (index >= 4) keys.push('leaves', 'bark')
  await Promise.all(
    keys.map(async (key) => {
      if (!maps.has(key))
        maps.set(
          key,
          loader.loadAsync(asset('./material/' + key + '.webp')).then((tex) => {
            tex.wrapS = T.RepeatWrapping
            if (key !== 'park') tex.wrapT = T.RepeatWrapping
            tex.anisotropy = key === 'ground' ? 4 : 2
            return tex
          }),
        )
      uniforms[key + 'Map'] = { value: await maps.get(key) }
    }),
  )
}
