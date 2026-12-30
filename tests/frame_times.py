"""Short High preset movement sample, using real time and an isolated browser profile.

Measures animation callbacks, not GPU completion times. Compare runs at the same
display refresh rate, viewport and power setting. No pass threshold is implied.
"""
from playwright.sync_api import sync_playwright

with sync_playwright() as pw:
    browser = pw.chromium.launch(headless=True, channel='chromium', args=['--ignore-gpu-blocklist'])
    page = browser.new_page(viewport={'width': 1366, 'height': 768})
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('console', lambda msg: errors.append(msg.text[:600]) if msg.type == 'error' else None)
    page.goto('http://127.0.0.1:5173/?qa')
    page.wait_for_function('!!window.inspection')
    print(page.evaluate("""() => {
      const gl=inspection().view.renderer.getContext()
      const debug=gl.getExtension('WEBGL_debug_renderer_info')
      return gl.getParameter(debug?.UNMASKED_RENDERER_WEBGL || gl.RENDERER)
    }"""))
    for level in range(6):
        if level:
            page.click('#quit')
            page.wait_for_function('inspection().mode==="home" && !inspection().loading')
            page.evaluate("""async index => {
              const {floors,point}=await import('/src/layout.js')
              const f=floors[index], [x,z]=point(f.start)
              localStorage.setItem('astraze.run.1', JSON.stringify({
                index,x,z:z+1.6,yaw:0,pitch:-.054,done:f.goals.map(()=>false),
                turns:[1,3,2],distance:0,elapsed:0
              }))
            }""", level)
            page.reload()
            page.wait_for_function('!!window.inspection')
        page.click('#enter')
        page.wait_for_function('i=>inspection().mode==="play" && inspection().w.index===i', arg=level)
        page.wait_for_timeout(1550)
        page.keyboard.down('w')
        report = page.evaluate("""async () => {
          const samples=[], start=inspection().p.z
          const frame=()=>new Promise(resolve=>requestAnimationFrame(resolve))
          const t0=await frame()
          let last=t0, stopped=false
          do {
            const t=await frame()
            samples.push(t-last)
            last=t
            if (!stopped && start-inspection().p.z>3.55) {
              document.dispatchEvent(new KeyboardEvent('keyup',{code:'KeyW'}))
              stopped=true
            }
            const ms=t-t0
            const dx=ms<830 || ms>2500 ? -1 : 1
            document.dispatchEvent(new MouseEvent('mousemove',{movementX:dx}))
          } while(last-t0<3250)
          const {view,w,p,mode}=inspection()
          if(start-p.z<1 || mode!=='play')throw Error('Movement interrupted')
          const stats=view.renderer.info.render
          samples.sort((a,b)=>a-b)
          const ms=q=>Number(samples[Math.floor(q*samples.length)].toFixed(1))
          return {floor:w.f.name, fps:Math.round(1000*samples.length/(last-t0)),
            p50:ms(.5),p95:ms(.95),p99:ms(.99),scale:view.scale,
            calls:stats.calls,triangles:stats.triangles}
        }""")
        print(report, flush=True)
        page.keyboard.up('w')
        page.keyboard.press('Escape')
        page.wait_for_selector('#pause')
    browser.close()
    assert not errors, errors[:2]
