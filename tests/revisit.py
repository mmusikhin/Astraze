"""Regression test for return travel, saves, still-camera lighting and water."""
from pathlib import Path
from playwright.sync_api import sync_playwright

Path('.work').mkdir(exist_ok=True)
with sync_playwright() as pw:
    browser = pw.chromium.launch(headless=True, channel='chromium', args=['--ignore-gpu-blocklist'])
    page = browser.new_page(viewport={'width': 1120, 'height': 700})
    errors = []
    page.on('console', lambda m: errors.append(m.text[:400]) if m.type in ('error','warning') else None)
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto('http://127.0.0.1:5173/?qa')
    page.wait_for_function('!!window.inspection')
    page.evaluate("""() => {
      // A 1.1 save with no history must still give access to solved lower floors.
      localStorage.setItem('astraze.run.1', JSON.stringify({
        index:1,x:6.4,z:39.6,yaw:0,pitch:.1,done:[true],turns:[1,3,2],distance:222,elapsed:114
      }))
    }""")
    def resume_at(level):
        page.reload()
        page.wait_for_function('!!window.inspection')
        page.click('#enter')
        page.wait_for_function('i=>inspection().w.index===i&&inspection().mode==="play"&&!inspection().loading',arg=level)
    def walk_until(key,condition):
        page.keyboard.down(key)
        page.wait_for_function(condition)
        page.keyboard.up(key)

    resume_at(1)
    page.evaluate("""() => {
      const {p}=inspection()
      p.pitch=.36
      window.pos=[p.x,p.z]
    }""")
    result=page.evaluate("""async()=>{
      const values=[], {view,p}=inspection()
      const lamp=view.u.fault.value.find(v=>Math.abs(v.x-6.4)<.1&&v.z>38)
      const now=performance.now()
      while(performance.now()-now<13500) {
        await new Promise(resolve=>requestAnimationFrame(resolve))
        values.push(lamp.y)
        if(Math.max(...values)>.9&&Math.min(...values)<.01)break
      }
      return [Math.max(...values),Math.min(...values),p.x===pos[0]&&p.z===pos[1]]
    }""")
    assert result[0]>.9 and result[1]<.01 and result[2],result
    print('Stationary lamp cycle', result, flush=True)
    page.evaluate('inspection().p.pitch=-.22')
    walk_until('s','inspection().w.index===0')
    page.wait_for_function('inspection().p.z>inspection().w.landing+.04')
    assert page.evaluate('inspection().p.done.every(Boolean)&&inspection().p.open>.99')
    page.keyboard.press('Escape')
    page.wait_for_selector('#pause')
    state=page.evaluate('JSON.parse(localStorage.getItem("astraze.run.1"))')
    assert state['index']==0 and state['floors']['1']['done']==[True],state
    resume_at(0)
    page.wait_for_function('inspection().view.u.passage.value.w===1')
    page.screenshot(path='.work/restored.png')
    walk_until('w','inspection().w.index===1')
    assert page.evaluate('inspection().p.done[0]&&inspection().p.open>.99')
    page.evaluate('inspection().p.pitch=-1.24')
    walk_until('w','inspection().view.cursor>=2')
    page.screenshot(path='.work/wake.png')
    assert page.evaluate('inspection().view.u.water.value>.35')
    assert not errors,errors[:3]
    print('Saved a descent, resumed upstairs with the key, verified wet steps.',flush=True)
    page.keyboard.press('Escape')
    page.wait_for_selector('#pause')
    # The pause screen persists the live run on pagehide. Leave it before seeding the roof.
    page.click('#quit')
    page.wait_for_selector('#home')
    page.evaluate("""() => {
      localStorage.setItem('astraze.run.1', JSON.stringify({
        index:5,x:25.6,z:-1.6,yaw:0,pitch:-.05,done:[],turns:[1,3,2],distance:1200,elapsed:680
      }))
    }""")
    resume_at(5)
    walk_until('w', 'inspection().view.u.dazzle.value>.24')
    assert page.evaluate('inspection().sound.inside && inspection().view.u.dazzle.value<.4')
    walk_until('s', 'inspection().p.z>inspection().w.bottom+.1')
    assert page.evaluate('!inspection().sound.inside && inspection().view.u.dazzle.value===0')
    page.keyboard.down('Shift')
    walk_until('w', 'inspection().view.u.dazzle.value>.97')
    page.keyboard.up('Shift')
    assert page.evaluate('inspection().mode==="play"')
    walk_until('w', 'inspection().mode==="end"')
    assert page.evaluate('inspection().view.u.dazzle.value===1')
    assert not errors,errors[:3]
    print('Retreated from the light and walked back in to the white ending.',flush=True)
    browser.close()
