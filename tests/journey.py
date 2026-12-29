from playwright.sync_api import sync_playwright
from pathlib import Path

Path('.work').mkdir(exist_ok=True)
with sync_playwright() as pw:
 b=pw.chromium.launch(headless=True,channel='chromium',args=['--enable-webgl','--ignore-gpu-blocklist'])
 page=b.new_page(viewport={'width':1080,'height':660})
 page.set_default_timeout(10000)
 errors=[]
 page.on('console',lambda msg: errors.append(msg.text[:2400]) if msg.type in ['error','warning'] else None)
 page.on('pageerror',lambda err: errors.append(str(err)))
 page.add_init_script('''let orig=requestAnimationFrame.bind(window),n=0;
 window.requestAnimationFrame=cb=>orig(t=>{if(typeof cb==='function'&&cb.name==='frame'){n+=100;return cb(n)}return cb(t)})''')
 page.goto('http://127.0.0.1:5173/?qa')
 page.wait_for_function('!!window.inspection')
 page.click('#enter')
 page.wait_for_function('inspection().locked')
 page.evaluate("""async()=>{
  const {point,route}=await import('/src/layout.js')
  window.actions=async (kind,id)=>{
    let {p,w}=inspection()
    const frame=()=>new Promise(r=>requestAnimationFrame(r))
    const key=(code,down)=>document.dispatchEvent(new KeyboardEvent(down?'keydown':'keyup',{code}))
    const turn=(x,z)=>{
      const yaw=Math.atan2(p.x-x,p.z-z)
      document.dispatchEvent(new MouseEvent('mousemove',{movementX:Math.round((p.yaw-yaw)/.0021)}))
    }
    const walk=async (x,z)=>{
      key('KeyW',true)
      for(let j=0;j<90;j++){
        if(Math.hypot(p.x-x,p.z-z)<.18||inspection().mode!=='play'||inspection().w!==w)break
        turn(x,z);await frame()
      }
      key('KeyW',false)
      if(Math.hypot(p.x-x,p.z-z)>.6&&inspection().mode==='play'&&inspection().w===w)throw Error('Stuck '+[w.index,p.x,p.z,x,z,p.yaw])
    }
    if(kind==='go'){
      key('ShiftLeft',true)
      const current=''+Math.round(p.x/6.4)+Math.round(p.z/6.4)
      for(let room of route(w.rooms,current,id))await walk(...point(room))
      key('ShiftLeft',false)
    }
    if(kind==='aim'){
      let g=w.goals[id], [x,z]=point(g.id)
      await walk(x+(g.x-x)*.42,z+(g.z-z)*.42)
      turn(g.x,g.z)
    }
    if(kind==='stairs')await walk(w.ex,w.index===5?w.bottom-.78:w.top+1.23)
    if(kind==='return')await walk(w.entry.x,w.entry.z+.82)
    if(kind==='approach')await walk(w.entry.x,w.entry.z-2.1)
    if(kind==='out')await walk(w.ex,w.top-1)
    for(let i=0;i<5;i++)await frame()
    return [w.index,p.distance,p.elapsed,inspection().mode,p.done]
  }
 }""")
 def cmd(k,s=None):
  return page.evaluate('([a,b])=>actions(a,b)',[k,s])
 try:
  for i in range(6):
   page.wait_for_function('i=>inspection().w.index===i&&inspection().mode==="play"',arg=i)
   goals,end=page.evaluate('()=>[inspection().w.f.goals,inspection().w.f.end]')
   print('floor',i,goals,'locked',page.evaluate('inspection().locked'),flush=True)
   if i>0:
    page.screenshot(path='.work/start'+str(i)+'.png')
    cmd('approach')
    page.evaluate('()=>document.dispatchEvent(new MouseEvent("mousemove",{movementX:Math.round((inspection().p.yaw-Math.PI)/.0021)}))')
    page.wait_for_timeout(120)
    page.screenshot(path='.work/reverse'+str(i)+'.png')
    cmd('return')
    page.wait_for_function('i=>inspection().w.index===i-1',arg=i)
    assert page.evaluate('inspection().p.done.every(Boolean) && inspection().p.open>.99')
    cmd('stairs')
    cmd('out')
    page.wait_for_function('i=>inspection().w.index===i',arg=i)
    print('round trip ok',i,flush=True)
   for j,cell in enumerate(goals):
    cmd('go',cell);cmd('aim',j)
    if j==0:page.screenshot(path='.work/action'+str(i)+'.png')
    for loop in range(4):
     if page.evaluate('(i)=>inspection().p.done[i]',j):break
     assert page.locator('#prompt').text_content()
     page.keyboard.press('e')
     page.wait_for_timeout(120)
    assert page.evaluate('(i)=>inspection().p.done[i]',j)
   print(cmd('go',end),flush=True)
   page.evaluate('()=>document.dispatchEvent(new MouseEvent("mousemove",{movementX:Math.round(inspection().p.yaw/.0021)}))')
   page.wait_for_timeout(135)
   page.screenshot(path='.work/stair'+str(i)+'.png')
   cmd('stairs')
   page.screenshot(path='.work/landing'+str(i)+'.png')
   print(cmd('out'),flush=True)
  page.wait_for_function('inspection().mode==="end"')
  page.wait_for_timeout(1900)
  page.screenshot(path='.work/finish.png')
  print(page.evaluate('[document.getElementById("end").innerText,document.pointerLockElement,localStorage.getItem("astraze.run.1")]'))
  assert page.locator('#end h2').inner_text() == 'You found the exit.'
  assert page.evaluate('document.pointerLockElement === null')
  page.click('#again')
  page.wait_for_function('document.getElementById("enter").textContent === "Begin"')
  assert not errors, errors
 except Exception as e:
  print('JOURNEY FAILED',str(e));page.screenshot(path='.work/fail.png')
  print(page.evaluate('()=>{const {p,w,mode}=inspection();return [p,mode,w.index]}'))
  raise
 finally:
  print('Browser errors',errors)
  b.close()
