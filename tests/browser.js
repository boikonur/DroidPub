import { chromium } from 'playwright-core'
import {testStudio} from './studio-browser.js'
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname,resolve,sep } from 'node:path'
import assert from 'node:assert/strict'

// Mount at the same subpath as Pages. Never open a real Bluetooth chooser.
const root=resolve('app')
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.ico':'image/x-icon'}
const server=createServer(async(req,res)=>{
  try {
    const url=new URL(req.url,'http://localhost')
    const file=resolve(root,decodeURIComponent(url.pathname.slice('/DroidPub/'.length))||'index.html')
    const mime=types[extname(file)]
    if(!url.pathname.startsWith('/DroidPub/')||!file.startsWith(root+sep)||!mime)throw Error('Invalid path')
    const data=await readFile(file)
    res.writeHead(200,{'Content-Type':mime})
    res.end(data)
  } catch {res.writeHead(404);res.end()}
})
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
let browser
try {
  // GPU-less runners need a software WebGL context for the dome drag test.
  browser=await chromium.launch({
    channel:process.env.CHROME_CHANNEL||'chrome',headless:true,
    args:process.env.CI ? ['--enable-unsafe-swiftshader','--disable-accelerated-2d-canvas'] : []
  })
  for(const viewport of [{width:1366,height:850},{width:390,height:844}]){
    await testStudio(browser,'http://127.0.0.1:'+server.address().port+'/DroidPub/',viewport)
    const page=await browser.newPage({viewport})
    page.setDefaultTimeout(7500)
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    page.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url())})
    // Deterministic cancellation exercises the actual chooser integration without a radio.
    await page.addInitScript(()=>Object.defineProperty(navigator,'bluetooth',{value:{
      async requestDevice(options){
        if(!options.filters.some(f=>f.namePrefix==='Q5-')||options.optionalServices.length!==5)
          throw Error('Unexpected Bluetooth configuration')
        if(this.tried){
          const characteristic=Object.assign(new EventTarget(),{
            properties:{notify:true,write:true},async startNotifications(){
              window.ddWrites=0
              window.ddNotify=bytes=>{
                this.value=new DataView(Uint8Array.from(bytes).buffer)
                this.dispatchEvent(new Event('characteristicvaluechanged'))
              }
            },async writeValue(bytes){window.ddWrites++;window.lastDepotWrite=Array.from(bytes)}
          })
          const gatt={
            async connect(){return this},disconnect(){},
            async getPrimaryService(){return {async getCharacteristic(){return characteristic}}}
          }
          return Object.assign(new EventTarget(),{name:'DD-TEST',id:'mock-depot',gatt,
            async watchAdvertisements(){
              const manufacturerData=new Map([[0x0183,new DataView(Uint8Array.from([3,4,68,129,138,3]).buffer)]])
              this.dispatchEvent(Object.assign(new Event('advertisementreceived'),{manufacturerData}))
            }
          })
        }
        await new Promise(resolve=>window.cancelChooser=resolve)
        this.tried=true
        throw new DOMException('Canceled','NotFoundError')
      }
    }}))
    await page.goto('http://127.0.0.1:'+server.address().port+'/DroidPub/')
    assert.equal(await page.title(),'Droid Pub')
    assert.equal((await page.locator('.brand').textContent()).trim(),'Droid Pub')
    const mark=page.locator('.brand img')
    assert.equal(await mark.getAttribute('src'),'DroidPub-mark.png')
    assert.ok(await mark.evaluate(img=>img.naturalWidth>0 && getComputedStyle(img).boxShadow==='none'))
    assert.equal(await page.locator('#driveHint,#shortcuts,.foot,#help,#fwOpen').count(),0)
    assert.equal(await page.locator('#connect + #status').innerText(),'Offline')
    assert.equal(await page.locator('.padkeys').isVisible(),viewport.width>960)
    await page.click('#settings')
    await page.click('#settingsHelp')
    assert.ok(await page.locator('#connectionHelp').isHidden())
    assert.match(await page.locator('#content').innerText(),/Keyboard shortcuts/i)
    assert.equal(await page.locator('#content > :first-child').innerText(),'Connect and aim')
    assert.ok(await page.locator('#modal').evaluate(d=>d.scrollWidth<=d.clientWidth+1))
    await page.click('#close')
    assert.equal(await page.locator('html').evaluate(el=>getComputedStyle(el).colorScheme),'dark')
    const checkMenuOrder=async()=>{
      const targets=await page.locator('#targets').boundingBox()
      const modes=await page.locator('#modes').boundingBox()
      assert.ok(targets.y+targets.height<=modes.y,'Droid selector must appear above modes')
    }
    await checkMenuOrder()
    const stanceIcons=await page.locator('#stances img').evaluateAll(async images=>{
      await Promise.all(images.map(image=>image.decode()))
      return images.map(image=>image.getAttribute('src'))
    })
    assert.deepEqual(stanceIcons,['emotes/UI_DrawDrive_R2.png','emotes/UI_Icon_AimToDrive_R2D2.png'])
    assert.equal(await page.locator('[data-stance="3"] svg').count(),1)
    await page.click('#library')
    const patrolGlyphs=page.locator('#content [data-reaction="28"] svg,#content [data-reaction="29"] svg,#content [data-reaction="30"] svg')
    assert.deepEqual(await patrolGlyphs.evaluateAll(nodes=>nodes.map(el=>getComputedStyle(el).color)),Array(3).fill('rgb(255, 255, 255)'))
    await page.click('#close')
    const photos=page.locator('#targets img.photo')
    const paths=await photos.evaluateAll(async images=>{
      await Promise.all(images.map(i=>i.decode()))
      return images.map(i=>i.getAttribute('src'))
    })
    assert.deepEqual(paths,['UI_Render_R2D2','Q5','UI_Render_BB8','UI_Render_BB9E','Depot-RC','Depot-BB'].map(file=>'photos/'+file+'.png'))
    assert.deepEqual(await page.locator('#targets [data-target^="DD:"] small').allTextContents(),['Droid Depot','Droid Depot'])
    const filters=()=>photos.evaluateAll(images=>images.map(i=>getComputedStyle(i).filter))
    assert.deepEqual(await filters(),Array(6).fill('grayscale(1)'))
    await page.click('#connect')
    await page.click('#scan')
    const scanChart=page.locator('#scanChart')
    await scanChart.waitFor()
    assert.equal(await scanChart.evaluate(el=>el.getAnimations({subtree:true}).length),4)
    await page.emulateMedia({reducedMotion:'reduce'})
    assert.equal(await scanChart.evaluate(el=>el.getAnimations({subtree:true}).length),0)
    await page.emulateMedia({reducedMotion:'no-preference'})
    await page.evaluate(()=>window.cancelChooser())
    await page.getByText(/No droid selected/).waitFor()
    assert.ok(await scanChart.isHidden())
    await page.click('#scan')
    await page.locator('#devices .depot-logo').waitFor()
    const tips=page.locator('#connectionTips')
    assert.ok(await tips.isHidden())
    await page.click('#connectionHelp')
    assert.ok(await tips.isVisible())
    assert.equal(await page.locator('#connectionHelp').getAttribute('aria-expanded'),'true')
    assert.ok(await page.locator('#connectionHelp + #close').isVisible())
    await page.click('#connectionHelp')
    assert.ok(await tips.isHidden())
    assert.equal(await page.locator('#devices .depot-logo rect').getAttribute('fill'),'#000')
    const connectDepot=page.locator('#devices [data-link]')
    assert.equal(await connectDepot.innerText(),'Connect')
    assert.equal(await page.locator('#devices [data-profile]').count(),0)
    await connectDepot.click()
    const picker=page.locator('#depotType[open]')
    await picker.waitFor()
    await picker.locator('img').evaluateAll(images=>Promise.all(images.map(i=>i.decode())))
    assert.equal(await picker.locator('#depotName').innerText(),'DD-TEST · Blue · Resistance')
    await page.keyboard.press('Escape')
    await page.locator('#devices [data-link]:enabled').waitFor()
    await connectDepot.click()
    await picker.locator('[data-profile="ball"]').click()
    await picker.waitFor({state:'hidden'})
    await page.locator('#targets .linked[data-target="DD:mock-depot"]').waitFor()
    assert.equal(await page.locator('#targets .linked img').getAttribute('src'),'photos/Depot-BB.png')
    assert.deepEqual(await filters(),[...Array(5).fill('grayscale(1)'),'none'])
    await page.click('#close')
    const modeIds=()=>page.locator('#modes button').evaluateAll(buttons=>buttons.map(b=>b.dataset.page))
    assert.deepEqual(await modeIds(),['drive','location','tour','duet','depotStudio','factory','diagnostics','settings'])
    const writes=await page.evaluate(()=>{ddNotify([35,0,129,64]);return ddWrites})
    await page.click('[data-page="diagnostics"]')
    assert.match(await page.innerText('#ddInfo'),/23 00 81 40/)
    assert.equal(await page.innerText('#ddBit2'),'?')
    await page.evaluate(()=>{for(const n of [2,130,130,3,132])ddNotify([37,178,128,69,65,n])})
    await page.waitForFunction(()=>document.querySelector('#ddBit2').textContent==='1')
    assert.equal(await page.innerText('#ddEdges2'),'1 change')
    assert.match(await page.getAttribute('#ddPath2','d'),/V9H600/)
    await page.selectOption('#ddSpan','10')
    await page.click('#ddPause')
    await page.evaluate(()=>{ddNotify([37,178,128,69,65,2]);ddNotify([42,9])})
    assert.equal(await page.innerText('#ddBit2'),'1')
    assert.doesNotMatch(await page.innerText('#ddLog'),/2A 09/)
    await page.click('#ddPause')
    assert.equal(await page.innerText('#ddEdges2'),'2 changes')
    assert.match(await page.innerText('#ddLog'),/2A 09/)
    assert.equal(await page.evaluate(()=>ddWrites),writes)
    await page.click('#close')
    await page.click('[data-page="factory"]')
    assert.equal(await page.locator('#factoryChoice option').count(),8)
    assert.equal(await page.inputValue('#factoryChoice'),'9')
    assert.equal(await page.evaluate(()=>ddWrites),writes)
    await page.click('#factoryPlay')
    await page.waitForFunction(()=>window.lastDepotWrite?.[2]===12)
    assert.deepEqual(await page.evaluate(()=>lastDepotWrite),[37,0,12,66,9,2])
    assert.ok(await page.isDisabled('#factoryPlay'))
    await page.click('#close')
    await checkMenuOrder()
    await page.click('#settings')
    assert.ok(await page.locator('#settingsFirmware').isHidden())
    await page.click('#settingsHelp')
    assert.equal(await page.locator('#content > :first-child').innerText(),'Drive')
    await page.click('#close')
    await page.click('[data-page="tour"]')
    assert.match(await page.locator('.parkIntro').innerText(),/Blue · Resistance/)
    assert.equal(await page.locator('#bankDD option').count(),12)
    assert.equal(await page.locator('#clipDD option').count(),99)
    assert.ok(await page.locator('#parkOutput option[value=radio]').evaluate(el=>el.disabled))
    assert.ok(await page.locator('#parkWhen').isVisible())
    await page.click('#parkStart')
    assert.match(await page.locator('#parkStatus').innerText(),/Marketplace · 1 of 6/)
    await page.click('#parkStop')
    await page.click('#close')
    await page.click('#connect')
    await page.click('#scan')
    await page.click('#devices [data-unlink]')
    await page.locator('#devices [data-link]:enabled').waitFor()
    assert.deepEqual(await filters(),Array(6).fill('grayscale(1)'))
    assert.equal(await page.locator('#useDemo,#demo').count(),0)
    await page.click('#close')
    assert.equal(await page.locator('[data-target="both"],[data-target="depotAll"]').count(),0)
    for(const model of ['D2','Q5','BB','GB']){
      await page.click('[data-target="'+model+'"]')
      const icons=page.locator('#quick .emote img')
      const r2=['D2','Q5'].includes(model)
      assert.deepEqual(await page.locator('#effectTabs button').allTextContents(),['Reactions','Sounds','Lights'])
      assert.equal(await icons.count(),r2?20:11)
      if(r2){
        const labels=await page.locator('#quick .emote span').allTextContents()
        assert.equal(new Set(labels).size,20)
        assert.ok(!labels.includes('undefined'))
        assert.ok(labels.includes(model==='D2'?'Chatty':'Whisper'))
        assert.ok(labels.includes(model==='D2'?'Happy':'Search'))
      }
      const family=['BB','GB'].includes(model)?'bb':'r2'
      for(const action of ['dance','panic']){
        const tile=page.locator('#quick [data-reaction="'+action+'"] img')
        assert.equal(await tile.getAttribute('src'),'routines/'+family+'-'+action+'.svg')
      }
      await icons.evaluateAll(images=>Promise.all(images.map(i=>i.decode())))
    }
    await page.click('[data-target="D2"]')
    const interactIcon=await page.locator('[data-page="interact"] img').getAttribute('src')
    for(const [id,rolling] of [['wheels',false],['ball',true]]){
      await page.click('[data-target="DD:'+id+'"]')
      assert.deepEqual(await modeIds(),['drive','location','tour','duet','depotStudio','factory','diagnostics','settings'])
      assert.equal(await page.locator('[data-page="duet"] img').getAttribute('src'),interactIcon)
      await page.click('[data-page="depotStudio"]')
      assert.ok(await page.isDisabled('#dsUpload'))
      assert.ok(await page.isDisabled('#dsPlay'))
      assert.equal(await page.locator('#dsSteps button').count(),6)
      assert.ok(await page.locator('#ds').evaluate(e=>e.scrollWidth<=e.clientWidth+1))
      await page.selectOption('#dsKind','delay')
      await page.click('#dsAdd')
      await page.fill('#dsFields input','1250')
      await page.click('#dsUp')
      assert.match(await page.textContent('#dsSummary'),/8.97/)
      await page.click('#dsClear')
      assert.equal(await page.locator('#dsSteps button').count(),0)
      await page.click('#dsUndo')
      assert.equal(await page.locator('#dsSteps button').count(),7)
      await page.click('#dsExample')
      await page.click('#close')
      await page.click('[data-page="factory"]')
      assert.equal(await page.textContent('#factoryVerification'),rolling?'BB · Hardware verification pending':'R-Series · All 8 hardware verified')
      assert.equal(await page.locator('#factoryChoice option').last().textContent(),rolling?'16 · Activation sequence':'8 · Activation Ceremony')
      await page.click('#close')
      assert.equal(await page.locator('#chassis').count(),0)
      for(const selector of ['#depotDome','#lightsDD'])
        assert.equal(await page.locator(selector).isVisible(),!rolling)
    }
    await page.click('[data-page="duet"]')
    await page.click('#parkConnect')
    await page.locator('#devices').waitFor({state:'attached'})
    await page.click('#close')
    await page.click('[data-target="D2"]')
    assert.deepEqual(await modeIds(),['drive','routes','patrol','interact','cinema','explore','studio','settings'])
    await page.click('#settings')
    assert.ok(await page.locator('#settingsFirmware').isVisible())
    await page.click('#close')
    for(const mode of await page.locator('#modes button:not(#settings)').all()){
      await mode.click()
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),await mode.innerText())
    }
    const ship=page.locator('#ship')
    await page.click('[data-tool="sensors"]')
    assert.equal(await page.locator('#sensorToggle').innerText(),'Connect')
    assert.equal(await page.locator('#accel b').first().innerText(),'—')
    await page.click('[data-target="BB"]')
    assert.ok(await page.locator('#drive').isVisible())
    assert.equal(await page.locator('[data-page="sensors"]').count(),0)
    await page.click('[data-page="explore"]')
    // Record the projected marker centers as the canvas draws them.
    await page.evaluate(()=>{
      const ctx=document.querySelector('#ship').getContext('2d')
      const draw=ctx.fillText.bind(ctx)
      window.labels={}
      ctx.fillText=(label,x,y)=>{
        if(/^0[1-5]$/.test(label))window.labels[label]={x,y:y-4}
        draw(label,x,y)
      }
    })
    await page.click('#resetView')
    const labels=()=>page.evaluate(()=>Object.values(window.labels))
    const initial=await labels()
    assert.equal(initial.length,5)
    for(const [index,point] of initial.entries()){
      await ship.click({position:point})
      assert.equal(await page.locator('#decks [aria-pressed=true]').getAttribute('data-deck'),String(index))
    }
    const box=await ship.boundingBox()
    await page.mouse.move(box.x+80,box.y+150)
    await page.mouse.down()
    await page.mouse.move(box.x+240,box.y+120)
    await page.mouse.up()
    assert.notDeepEqual(await labels(),initial)
    await page.click('#resetView')
    assert.deepEqual(await labels(),initial)
    console.log('PASS',viewport.width,'px: cruiser markers, rotation and reset')
    await page.click('#stop')
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Horizontal overflow at '+viewport.width)
    assert.deepEqual(errors,[])
    console.log('PASS',viewport.width,'px: app, chooser cancellation, Depot type selection, droid photos, reaction icons and stop')
    await page.close()

    // Exercise Windows-only navigation with an inert bridge, without a radio.
    const desktop=await browser.newPage({viewport})
    desktop.setDefaultTimeout(6000)
    await desktop.addInitScript(()=>{
      localStorage.setItem('q5Output','pc') // Preference saved by earlier versions.
      window.reactions=[]
      window.depotSounds=[]
      window.r2Sounds=[]
      window.scriptWrites=[]
      window.drives=[]
      window.sensorWrites=[]
      window.deepSleeps=[]
      window.droidTransport={bridge:{},async call(action,{id,packet}={}){
        if(action==='scan'){
          for(const tag of ['ONE','TWO'])this.event({kind:'found',id:tag,name:'D2-'+tag})
          this.event({kind:'found',id:'Q5',name:'Q5-TEST'})
          for(const tag of ['WHEEL','BALL'])this.event({kind:'found',id:tag,name:'DD-'+tag})
          await new Promise(resolve=>window.finishScan=resolve)
          this.event({kind:'scanEnd'})
        }
        if(action!=='write')return
        if(id==='WHEEL'&&packet[2]===12)window.scriptWrites.push(packet)
        if(packet[1]===66&&((packet[2]===5&&packet[5])||(packet[5]===5&&packet[7])))window.drives.push(id)
        if(packet[1]===66&&packet[2]===15&&packet[6]===28)window.depotSounds.push(id)
        const [,,did,cid,seq]=packet
        if(did===19&&cid===0){
          const {frame,Decoder}=await import('./protocol.js')
          const [request]=new Decoder().push(packet)
          window.deepSleeps.push([id,...request.data])
          this.event({kind:'rx',id,data:frame([19,0,0],request.seq,1)})
        }
        if(did===24){
          const {frame,Decoder,floatBytes}=await import('./protocol.js')
          const [{data}]=new Decoder().push(packet)
          window.sensorWrites.push([id,cid,...data])
          this.event({kind:'rx',id,data:frame([did,cid,0],seq,1)})
          if(cid===0&&data[1]===100){
            const sample=[-4.9,-.9,22,.03,.09,.96,.12,-.2,.03,.04,4.5,.1,-.2,.3]
            for(const b of frame([24,2,...sample.flatMap(floatBytes)],255,0))
              this.event({kind:'rx',id,data:[b]})
          }
        }
        if((did===19&&cid===13)||(did===26&&cid===7)){
          const {frame,Decoder,number16}=await import('./protocol.js')
          if(did===26){
            const [{data}]=new Decoder().push(packet)
            window.r2Sounds.push([id,number16(data),data[2]])
          }
          this.event({kind:'rx',id,data:frame([did,cid,0],seq,1)})
        }
        if(did===26&&cid===14&&window.lightWrites)window.lightWrites.push([id,...packet.slice(5,15)])
        if(did===23&&cid===5)window.reactions.push(id)
      }}
    })
    await desktop.goto('http://127.0.0.1:'+server.address().port+'/DroidPub/')
    await desktop.click('#connect')
    await desktop.locator('#scanChart').waitFor()
    await desktop.evaluate(()=>window.finishScan())
    await desktop.locator('#scanChart').waitFor({state:'hidden'})
    assert.ok(await desktop.locator('#connectionHelp').isVisible())
    assert.ok(await desktop.locator('#connectionTips').isHidden())
    await desktop.click('#connectionHelp')
    assert.ok(await desktop.locator('#connectionTips').isVisible())
    await desktop.click('#connectionHelp')
    for(const id of ['ONE','TWO']){
      await desktop.click('[data-link="'+id+'"]')
      await desktop.locator('[data-unlink="'+id+'"]').waitFor()
      assert.equal(await desktop.locator('[data-target="both"]').count(),id==='ONE'?0:1)
    }
    await desktop.click('#close')
    assert.equal(await desktop.locator('#targets .linked').count(),2)
    assert.match(await desktop.locator('#targets .active').innerText(),/D2-TWO/)
    await desktop.click('#quick [data-reaction="14"]')
    assert.ok(await desktop.locator('.fallWarning[role="alert"] svg').isVisible())
    assert.equal(await desktop.evaluate(()=>document.activeElement.id),'cancelFall')
    await desktop.click('#cancelFall')
    assert.deepEqual(await desktop.evaluate(()=>window.reactions),[])
    const modeIcons=()=>desktop.locator('#modes img').evaluateAll(images=>images.map(img=>img.getAttribute('src')))
    const r2Icons=await modeIcons()
    assert.equal(r2Icons.length,7)
    await desktop.click('[data-page="studio"]')
    await desktop.click('[data-tool="sensors"]')
    await desktop.locator('#sensorState.receiving').waitFor()
    await desktop.waitForFunction(()=>document.querySelector('.angles b:last-of-type').innerText!=='—')
    assert.equal(await desktop.locator('#sensorName').innerText(),'D2-TWO')
    assert.equal(await desktop.locator('#accel b').last().innerText(),'0.960')
    assert.equal(await desktop.locator('#gyro b').last().innerText(),'0.30')
    assert.equal(await desktop.locator('.sensorFacts b').nth(4).innerText(),'5.0 cm/s')
    assert.equal(await desktop.locator('.angles b').last().innerText(),'22.0°')
    assert.equal(await desktop.locator('#poseSpeed').inputValue(),'240')
    await desktop.selectOption('#poseSpeed','480')
    const motion=await desktop.evaluate(async()=>{
      const {frame,floatBytes}=await import('./protocol.js')
      const canvas=document.getElementById('attitude')
      const nextFrame=()=>new Promise(resolve=>requestAnimationFrame(resolve))
      await nextFrame()
      // Advance the animation clock independently of software canvas readback time.
      const originalFrame=window.requestAnimationFrame
      const start=performance.now()
      let elapsed=0
      window.requestAnimationFrame=callback=>originalFrame(()=>callback(start+elapsed))
      try {
        // Send two packets together, then let the display animate without more data.
        for(const yaw of [22,92]){
          const values=[-4.9,-.9,yaw,.03,.09,.96,.12,-.2,.03,.04,4.5,.1,-.2,.3]
          window.droidTransport.event({kind:'rx',id:'TWO',data:frame([24,2,...values.flatMap(floatBytes)],255,0)})
        }
        await nextFrame()
        const yaw=document.querySelector('.angles div:last-child b').innerText
        const images=new Set([canvas.toDataURL()])
        for(let i=0;i<4;i++){
          elapsed+=80
          await nextFrame()
          images.add(canvas.toDataURL())
        }
        return {yaw,frames:images.size}
      } finally {
        window.requestAnimationFrame=originalFrame
      }
    })
    assert.equal(motion.yaw,'92.0°')
    assert.ok(motion.frames>=3,'3D view should animate between packets')
    await desktop.click('#zeroYaw')
    await desktop.waitForFunction(()=>document.querySelector('.angles div:last-child b').innerText==='0.0°')
    await desktop.selectOption('#poseSpeed','0')
    const domeMotion=await desktop.evaluate(async()=>{
      const {frame,floatBytes}=await import('./protocol.js')
      const canvas=document.getElementById('attitude'),ctx=canvas.getContext('2d')
      const sample=()=>ctx.getImageData(0,0,canvas.width,canvas.height).data
      await new Promise(resolve=>requestAnimationFrame(resolve))
      const before=sample()
      const values=[-4.9,-.9,92,.03,.09,.96,.12,-.2,.03,.04,94.5,.1,-.2,.3]
      window.droidTransport.event({kind:'rx',id:'TWO',data:frame([24,2,...values.flatMap(floatBytes)],255,0)})
      await new Promise(resolve=>requestAnimationFrame(resolve))
      const after=sample(),mid=4*canvas.width*Math.floor(canvas.height/2)
      // Canvas readback can dither stationary pixels by one channel level.
      return [before.subarray(0,mid).some((n,i)=>Math.abs(n-after[i])>32),
        before.subarray(mid).every((n,i)=>Math.abs(n-after[mid+i])<=1)]
    })
    assert.deepEqual(domeMotion,[true,true],'dome turns while chassis and compass remain fixed')
    assert.equal(await desktop.locator('.sensorFacts b').nth(3).innerText(),'94.5°')
    await desktop.click('#sensorToggle')
    await desktop.waitForFunction(()=>window.sensorWrites.length===5)
    assert.deepEqual(await desktop.evaluate(()=>window.sensorWrites),[
      ['TWO',0,0,0,0,0,0,0,0],['TWO',12,7,128,0,0],['TWO',0,0,100,0,0,7,224,120],
      ['TWO',0,0,0,0,0,0,0,0],['TWO',12,0,0,0,0]])
    await desktop.click('#sensorToggle')
    await desktop.locator('#sensorState.receiving').waitFor()
    await desktop.click('[data-target="D2:ONE"]')
    await desktop.waitForFunction(()=>window.sensorWrites.some(([id,cid,...data])=>id==='ONE'&&cid===0&&data[1]===100))
    assert.equal(await desktop.locator('#sensorName').innerText(),'D2-ONE')
    await desktop.click('#stop')
    assert.equal(await desktop.locator('#sensorState').innerText(),'Paused')
    await desktop.click('[data-page="drive"]')
    console.log('PASS',viewport.width,'px: sensor readings, local zero, pause, resume, target and stop')
    await desktop.click('[data-target="D2:ONE"]')
    await desktop.locator('#domeView').waitFor()
    const dome=desktop.locator('#domeView')
    await dome.scrollIntoViewIfNeeded()
    const domeBox=await dome.boundingBox()
    await desktop.mouse.move(domeBox.x+domeBox.width*.5,domeBox.y+domeBox.height*.5)
    await desktop.mouse.down()
    await desktop.mouse.move(domeBox.x+domeBox.width*.7,domeBox.y+domeBox.height*.5)
    await desktop.mouse.up()
    assert.ok(+await desktop.inputValue('#head')>60)
    await desktop.click('#center')
    await desktop.click('#headLeft')
    assert.equal(await desktop.inputValue('#head'),'-15')
    await desktop.click('#headRight')
    assert.equal(await desktop.inputValue('#head'),'0')
    await desktop.locator('#head').fill('37')
    assert.equal(await desktop.innerText('#angle'),'37°')
    await desktop.click('#center')
    assert.equal(await desktop.inputValue('#head'),'0')
    for(const [key,expected] of [['D2:ONE',['ONE']],['D2:TWO',['TWO']],['both',['ONE','TWO']]]){
      await desktop.click('[data-target="'+key+'"]')
      assert.deepEqual(await modeIcons(),r2Icons,'R2-D2 toolbar icons for '+key)
      await desktop.evaluate(()=>window.reactions=[])
      await desktop.click('#quick [data-reaction="22"]')
      await desktop.waitForFunction(n=>window.reactions.length>=n,expected.length)
      assert.deepEqual(await desktop.evaluate(()=>window.reactions.sort()),expected)
    }
    assert.equal(await desktop.locator('#quick .emote img').count(),11)
    await desktop.click('[data-tab="Lights"]')
    assert.equal(await desktop.locator('#apply').count(),0)
    for(const [id,value,index,expected] of [['front','#112233',3,17],['back','#123456',7,18],['logic','80',6,204],['holo','20',10,51]]){
      await desktop.evaluate(([id,value])=>{
        window.lightWrites=[]
        const control=document.getElementById(id)
        control.value=value
        for(const name of ['input','change'])control.dispatchEvent(new Event(name))
      },[id,value])
      await desktop.waitForFunction(()=>window.lightWrites.length>=2)
      const writes=await desktop.evaluate(()=>window.lightWrites)
      assert.deepEqual(writes.map(row=>row[0]).sort(),['ONE','TWO'])
      assert.ok(writes.every(row=>row[index]===expected))
    }
    await desktop.click('[data-tab="Reactions"]')
    await desktop.evaluate(()=>window.droidTransport.event({kind:'lost',id:'TWO',reason:'Test'}))
    await desktop.locator('[data-target="D2"].active.linked').waitFor()
    assert.match(await desktop.locator('#status').getAttribute('title'),/D2-ONE/)
    assert.equal(await desktop.locator('[data-target="both"]').count(),0)
    assert.equal(await desktop.locator('#quick .emote img').count(),20)
    console.log('PASS',viewport.width,'px: two R2-D2 connections, individual and group commands, disconnect')
    await desktop.click('[data-page="patrol"]')
    await desktop.click('[data-target="DD:wheels"]')
    assert.ok(await desktop.locator('#drive').isVisible())
    assert.equal(await desktop.locator('[data-page="patrol"]').count(),0)
    await desktop.click('[data-page="visitor"]')
    assert.ok(await desktop.locator('#parkChip').isVisible())
    assert.ok(await desktop.locator('#parkPlace').isHidden())
    await desktop.click('#close')
    await desktop.click('#connect')
    await desktop.evaluate(()=>window.finishScan())
    for(const [id,type] of [['WHEEL','wheels'],['BALL','ball']]){
      await desktop.click('[data-link="'+id+'"]')
      await desktop.locator('#depotType[open]').waitFor()
      assert.equal(await desktop.locator('[data-target="depotAll"]').count(),0)
      await desktop.click('[data-profile="'+type+'"]')
      await desktop.locator('[data-target="DD:'+id+'"].active').waitFor({state:'attached'})
    }
    await desktop.click('#close')
    assert.equal(await desktop.locator('[data-target="both"]').count(),0)
    await desktop.click('[data-target="DD:WHEEL"]')
    await desktop.click('[data-page="depotStudio"]')
    await desktop.selectOption('#dsSlot','21')
    await desktop.click('#dsUpload')
    assert.deepEqual(await desktop.evaluate(()=>window.scriptWrites),[])
    await desktop.click('#dsCancel')
    await desktop.click('#dsUpload')
    await desktop.click('#dsCommit')
    await desktop.waitForFunction(()=>document.querySelector('#dsStatus').textContent.includes('Slot 21 sent'))
    await desktop.click('#dsPlay')
    assert.deepEqual(await desktop.evaluate(()=>window.scriptWrites),[[37,0,12,66,21,0],[37,0,12,66,0,1],[37,0,12,66,21,2]])
    await desktop.click('#close')
    await desktop.click('[data-target="depotAll"]')
    assert.equal(await desktop.locator('#status').innerText(),'2 connected')
    assert.ok(await desktop.locator('#depotDome').isHidden())
    await desktop.click('#depotNext')
    await desktop.waitForFunction(()=>window.depotSounds.length>=2)
    assert.deepEqual(await desktop.evaluate(()=>window.depotSounds.sort()),['BALL','WHEEL'])
    await desktop.keyboard.down('w')
    await desktop.waitForFunction(()=>new Set(window.drives).size===2)
    await desktop.keyboard.up('w')
    assert.deepEqual(await desktop.evaluate(()=>[...new Set(window.drives)].sort()),['BALL','WHEEL'])
    await desktop.evaluate(()=>window.droidTransport.event({kind:'lost',id:'BALL',reason:'Test'}))
    await desktop.locator('[data-target="DD:WHEEL"].active').waitFor()
    assert.equal(await desktop.locator('[data-target="depotAll"]').count(),0)
    assert.ok(await desktop.locator('#head').isHidden())
    assert.equal(await desktop.locator('#gauge img').count(),0)
    assert.ok(await desktop.locator('#domeView').isHidden())
    for(const id of ['headLeft','headRight','depotZero'])await desktop.click('#'+id)
    assert.ok(await desktop.locator('#depotDome').isVisible())
    assert.ok(await desktop.locator('[data-page="tour"]').isVisible())
    console.log('PASS',viewport.width,'px: Depot group visibility, shared sound and fallback')
    await desktop.click('#connect')
    await desktop.evaluate(()=>window.finishScan())
    await desktop.click('[data-link="Q5"]')
    await desktop.locator('[data-target="Q5"].active.linked').waitFor()
    await desktop.click('#close')
    await desktop.click('[data-tab="Sounds"]')
    const soundLayout=()=>desktop.evaluate(()=>{
      const top=document.querySelector('.effects').getBoundingClientRect().top
      return [...document.querySelectorAll('.effects,#quick,#quick>*,#volume,#silence')].map(el=>{
        const rect=el.getBoundingClientRect()
        return [el.id,rect.top-top,rect.height]
      })
    })
    assert.equal(await desktop.locator('#q5Output,#pcTest,#q5Playback,[data-audio-status]').count(),0)
    await desktop.click('[data-target="D2"]')
    const standardLayout=await soundLayout()
    await desktop.click('[data-target="Q5"]')
    assert.deepEqual(await soundLayout(),standardLayout)
    await desktop.click('[data-sound="Hey"]')
    await desktop.waitForFunction(()=>window.r2Sounds.some(([id,clip,mode])=>id==='Q5'&&[3896,3901].includes(clip)&&mode===1))
    assert.deepEqual(await soundLayout(),standardLayout)
    await desktop.click('#silence')
    await desktop.click('#library')
    assert.equal(await desktop.locator('#bank').inputValue(),'Q5')
    await desktop.click('[data-file="3929"]')
    await desktop.waitForFunction(()=>window.r2Sounds.some(([id,clip,mode])=>id==='Q5'&&clip===3929&&mode===1))
    assert.equal(await desktop.locator('#content [data-audio-status]').count(),0)
    await desktop.click('#close')
    await desktop.click('#settings')
    assert.equal(await desktop.locator('#settingsRecovery').count(),0)
    await desktop.click('#close')
    await desktop.click('[data-target="D2"]')
    await desktop.click('#settings')
    await desktop.click('#settingsRecovery')
    assert.equal(await desktop.textContent('#recoveryTarget'),'D2-ONE')
    assert.match(await desktop.textContent('#r2Recovery'),/micro-USB/)
    await desktop.click('#cancelRecovery')
    assert.deepEqual(await desktop.evaluate(()=>window.deepSleeps),[])
    await desktop.click('#settingsRecovery')
    await desktop.click('#confirmRecovery')
    await desktop.locator('#recoveryScan:visible').waitFor()
    assert.match(await desktop.textContent('#recoveryState'),/acknowledged/)
    assert.deepEqual(await desktop.evaluate(()=>window.deepSleeps),[['ONE']])
    assert.ok(await desktop.locator('[data-target="Q5"].linked').count())
    await desktop.click('#close')
    console.log('PASS',viewport.width,'px: single R2 deep sleep, cancel, acknowledgement and USB wake instructions')
    await desktop.click('[data-target="BB"]')
    assert.equal(await desktop.locator('#effectTabs .active').getAttribute('data-tab'),'Sounds')
    assert.ok(await desktop.locator('#loadBB').isVisible())
    await desktop.setInputFiles('#bbPack',{name:'bad.json',mimeType:'application/json',buffer:Buffer.from('{}')})
    await desktop.getByText('Choose a valid BB-sounds.json file.').waitFor()
    console.log('PASS',viewport.width,'px: equal R2 sound panels, Q5 onboard sounds and BB pack prompt')
    // Recorded assets are local, so CI can also run without an Android archive.
    const pack=await readFile('.build/bb-voice/BB-sounds.json').catch(error=>{
      if(error.code!=='ENOENT')throw error
    })
    if(pack){
      await desktop.evaluate(()=>{
        window.played=[]
        const start=AudioBufferSourceNode.prototype.start
        AudioBufferSourceNode.prototype.start=function(){
          window.played.push(this.buffer.length)
          this.disconnect()
          return start.call(this)
        }
      })
      await desktop.setInputFiles('#bbPack',{name:'BB-sounds.json',mimeType:'application/json',buffer:pack})
      const before=await desktop.evaluate(()=>window.r2Sounds.length)
      for(const [model,count] of [['BB',245],['GB',33]]){
        await desktop.click('[data-target="'+model+'"]')
        await desktop.click('[data-sound="Hey"]')
        await desktop.waitForFunction(()=>window.played.length===1)
        await desktop.click('#silence')
        await desktop.click('#library')
        assert.equal(await desktop.locator('[data-recording]').count(),count)
        await desktop.selectOption('#bbFilter','Hey')
        assert.equal(await desktop.locator('[data-recording]').count(),model==='BB'?13:2)
        assert.ok(await desktop.locator('#modal').evaluate(d=>d.scrollWidth<=d.clientWidth+1))
        await desktop.locator('[data-recording]').first().click()
        await desktop.waitForFunction(()=>window.played.length===2)
        await desktop.click('#quiet')
        await desktop.click('#close')
        assert.ok(await desktop.evaluate(()=>window.played.every(n=>n>0)))
        await desktop.evaluate(()=>window.played=[])
      }
      assert.equal(await desktop.evaluate(()=>window.r2Sounds.length),before)
      await desktop.reload()
      await desktop.click('[data-target="BB"]')
      await desktop.click('[data-tab="Sounds"]')
      await desktop.locator('#volume').waitFor()
      assert.equal(await desktop.locator('#loadBB').count(),0)
      console.log('PASS',viewport.width,'px: BB recordings, local playback, stop, library and persistent import')
    }
    await desktop.close()
  }
} finally {
  await browser?.close()
  server.close()
}
