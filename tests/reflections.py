"""Check moving water pixels in the development build with a real WebGL context."""
from playwright.sync_api import sync_playwright


with sync_playwright() as pw:
    browser = pw.chromium.launch(headless=True, channel='chromium', args=['--ignore-gpu-blocklist'])
    page = browser.new_page(viewport={'width': 1060, 'height': 650})
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda m: errors.append(m.text[:600]) if m.type == 'error' else None)
    page.goto('http://127.0.0.1:5173/?qa')
    page.wait_for_function('!!window.inspection')
    page.click('#enter')
    page.wait_for_function('inspection().locked')
    page.keyboard.press('Escape')
    page.wait_for_function('inspection().mode === "pause"')
    result = page.evaluate("""async () => {
      const {tick, spawn} = await import('/src/play.js')
      const {w, view} = inspection()
      const pipe = view.scene.getObjectByName('Return pipe')
      if (!view.cam.layers.test(pipe.layers) || view.refCam.layers.test(pipe.layers))
        throw Error('A submerged fixture should only be visible in the main view')
      pipe.geometry.computeBoundingBox()
      const clearance = w.f.water - pipe.geometry.boundingBox.max.y
      const gl = view.renderer.getContext()
      const width = gl.drawingBufferWidth, height = gl.drawingBufferHeight
      const pixels = new Uint8Array(width * height * 4)
      function brightPixels(p, t, lo, hi) {
        view.draw(p, t, 1/30, false)
        const rows = Math.floor(height * (hi-lo))
        gl.readPixels(0, Math.floor(height*lo), width, rows, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
        let count = 0
        for (let k=0; k<rows*width*4; k+=4) {
          if (pixels[k]>155 && pixels[k+1]>169 && pixels[k+2]>165) count++
        }
        return count
      }
      // A dark or missing sky would also give zero leaks. Check a real shaft first.
      const shaft = brightPixels({...spawn(w), yaw:-.48, pitch:.99}, 2, 0, 1)
      const runs = []
      const keys = new Set(['KeyW','ShiftLeft'])
      // Through the cistern atrium and the western corner, looking just below
      // the horizon. Both wall bases are well outside the lit arcade.
      for (const [x,z,yaw] of [[18.25,18,-1.57],[.12,26,3.02]]) {
        const p = Object.assign(spawn(w), {x,z,yaw,pitch:-.235})
        const visible = []
        for (let j=0; j<53; j++) {
          tick(w,p,keys,1/30,1)
          visible.push(brightPixels(p, 12+j/30, .33, .64))
        }
        runs.push({distance:Math.hypot(p.x-x,p.z-z), peak:Math.max(...visible),
                   flashes:visible.filter(n=>n>1).length})
      }
      return {shaft, runs, clearance, glError:gl.getError()}
    }""")
    print(result)
    assert not errors, errors
    assert result['glError'] == 0
    assert result['clearance'] > 0.20
    assert result['shaft'] > 5000
    for run in result['runs']:
        assert run['distance'] > 3.8, run
        assert run['flashes'] == 0, run
    browser.close()
