"""Check native settings controls, save migration and the live first-person camera."""
from playwright.sync_api import sync_playwright


def values():
    return page.locator('#options output').all_text_contents()


def enter_settings():
    page.wait_for_function('!!window.inspection')
    page.locator('#home .settings').press('Enter')
    assert page.evaluate('document.activeElement.id') == 'volume'


def turn():
    # Inject two events in the same frame through the real pointer-lock handler.
    return page.evaluate("""async () => {
      const {p, view} = inspection(), initial = p.yaw
      for (let i=0; i<2; i++)
        document.dispatchEvent(new MouseEvent('mousemove', {movementX:32, movementY:-7}))
      const raw = p.yaw - initial
      await new Promise(resolve => requestAnimationFrame(resolve))
      const {cam,refCam} = view
      const sample = () => [cam.rotation.y-p.yaw, p.pitch-cam.rotation.x]
      const result = {raw, tail:sample()[0], bank:cam.rotation.z, samples:[sample()],
                      mirrored:cam.rotation.y===refCam.rotation.y && cam.rotation.z===-refCam.rotation.z}
      while(p.look.pan.remaining && result.samples.length < 120) {
        await new Promise(resolve => requestAnimationFrame(resolve))
        result.samples.push(sample())
      }
      return result
    }""")


with sync_playwright() as pw:
    browser = pw.chromium.launch(headless=True, channel='chromium', args=['--ignore-gpu-blocklist'])
    page = browser.new_page(viewport={'width': 1366, 'height': 768}, reduced_motion='no-preference')
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda m: errors.append(m.text[:600]) if m.type == 'error' else None)
    page.goto('http://127.0.0.1:5173/?qa')
    enter_settings()
    default = ['70%', '1.00×', '100%', '100%']
    assert values() == default, values()
    for control, key in [('volume','Home'), ('sense','ArrowRight'), ('smoothing','ArrowLeft'), ('motion','Home')]:
        page.locator('#' + control).press(key)
    changed = ['0%', '1.05×', '95%', '0%']
    assert values() == changed, values()
    assert page.locator('#options input').evaluate_all(
        'inputs => inputs.map(input => input.getAttribute("aria-valuetext"))') == changed
    page.select_option('#quality','auto')
    assert 'High (100%)' in page.inner_text('#quality')
    page.reload()
    enter_settings()
    assert values() == changed and page.input_value('#quality') == 'auto'
    for width,height in [(1920,1080),(1366,768),(1280,720),(800,600),(640,480),(640,360),(390,760),(320,540)]:
        page.set_viewport_size({'width':width, 'height':height})
        assert page.evaluate("""() => {
          const s = document.querySelector('#options')
          return s.scrollWidth <= s.clientWidth && s.scrollHeight <= s.clientHeight
            && [...s.querySelectorAll('label,output,select,button')].every(e=>{
              const rect=e.getBoundingClientRect()
              return rect.left >= 0 && rect.right <= innerWidth && rect.top >= 0 && rect.bottom <= innerHeight
            })
        }"""), (width, height)
    page.set_viewport_size({'width':1080, 'height':660})
    page.click('#defaults')
    assert values() == default and page.input_value('#quality') == 'high'
    page.keyboard.press('Escape')
    assert page.evaluate("document.activeElement.matches('#home .settings')")
    page.click('#enter')
    page.wait_for_function('inspection().locked')
    smooth = turn()
    print('Look with default settings', smooth)
    assert abs(smooth['raw'] + 64*.0021) < 1e-8
    assert 0 < smooth['tail'] <= .01001 and -.0105 < smooth['bank'] < 0 and smooth['mirrored']
    assert len(smooth['samples']) >= 3
    for axis in zip(*smooth['samples']):
        assert axis[-1] == 0 and all(a >= b >= 0 for a,b in zip(axis,axis[1:])), axis
    page.wait_for_function('inspection().view.cam.rotation.y === inspection().p.yaw && !inspection().p.look.bank')
    page.keyboard.press('Escape')
    page.click('#pause .settings')
    page.locator('#smoothing').press('Home')
    page.click('#back')
    page.click('#resume')
    page.wait_for_function('inspection().locked')
    direct = turn()
    print('Look at zero', direct)
    assert abs(direct['raw'] - smooth['raw']) < 1e-8 and direct['tail'] == direct['bank'] == 0
    assert direct['samples'] == [[0, 0]]
    page.keyboard.press('Escape')
    page.wait_for_function("inspection().mode === 'pause'")
    page.evaluate("localStorage.setItem('astraze.preferences', JSON.stringify({motion:1,smoothing:.65,volume:.42}))")
    page.reload()
    enter_settings()
    assert values() == ['42%', '1.00\u00d7', '100%', '100%']
    for _ in range(7):
        page.locator('#smoothing').press('ArrowLeft')
    page.reload()
    enter_settings()
    assert values()[2:] == ['65%', '100%']
    page.evaluate("localStorage.setItem('astraze.preferences', JSON.stringify({motion:0,volume:.45,sense:1.2}))")
    page.reload()
    enter_settings()
    assert values() == ['45%', '1.20×', '0%', '0%']
    page.evaluate("localStorage.removeItem('astraze.preferences')")
    page.emulate_media(reduced_motion='reduce')
    page.reload()
    enter_settings()
    assert values()[2:] == ['0%', '0%']
    assert not errors, errors
    print('Passed keyboard, persistence, layout, pause, direct input, legacy and reduced motion checks')
    browser.close()
