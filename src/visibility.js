import { S, directions } from './layout.js'

// Each batch retains its immutable index ranges. Rebuild only the short list
// of indices for visible rooms when the set changes. No per-room draw calls.
export function roomIndex(ranges, original) {
  const active = new original.constructor(original)
  let previous
  function select(visible) {
    if (previous && visible.size === previous.size) {
      let same = true
      for (const id of visible)
        if (!previous.has(id)) {
          same = false
          break
        }
      if (same) return null
    }
    previous = new Set(visible)
    let count = 0
    for (const { id, start, end } of ranges) {
      if (id && !visible.has(id)) continue
      active.set(original.subarray(start, end), count)
      count += end - start
    }
    return count
  }
  return { active, select }
}

// Clip the horizontal viewing interval at each opening. This is intentionally
// conservative. A reflection uses the same horizontal rays as the main camera.
export function visibleRooms(w, eye) {
  const visible = new Set()
  const at = '' + Math.round(eye.x / S) + Math.round(eye.z / S)
  const start = w.rooms[at] ? at : eye.z > w.entry?.z - 0.001 ? w.f.start : w.f.end
  const path = new Set()
  function visit(id, lo, hi) {
    visible.add(id)
    path.add(id)
    const room = w.rooms[id]
    room.links.forEach((neighbor, d) => {
      if (!neighbor || path.has(neighbor)) return
      const [dx, dz] = directions[d],
        x = room.x + (dx * S) / 2 - eye.x,
        z = room.z + (dz * S) / 2 - eye.z
      const depth = x * dx + z * dz
      // The room on the other side of a threshold must stay resident as it passes the eye.
      if (depth < -0.28) return
      if (depth < 0.28) {
        visit(neighbor, lo, hi)
        return
      }
      const span = room.widths[d] * 0.5 + 0.32
      const center = Math.atan2(dz, dx),
        lateral = z * dx - x * dz
      const mid = (lo + hi) * 0.5
      const axis = mid + Math.atan2(Math.sin(center - mid), Math.cos(center - mid))
      const a = axis + Math.atan2(lateral - span, depth),
        b = axis + Math.atan2(lateral + span, depth)
      if (b >= lo && a <= hi) visit(neighbor, Math.max(a, lo), Math.min(b, hi))
    })
    path.delete(id)
  }
  visit(start, -2 * Math.PI, 2 * Math.PI)
  return visible
}
