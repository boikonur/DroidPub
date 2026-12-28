import assert from 'node:assert/strict'

// Called by the browser tests on the same origin as the app. No BLE devices.
export async function testStudio(browser,base,viewport){
  const page=await browser.newPage({viewport})
  page.setDefaultTimeout(5500)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.addInitScript(()=>{
    window.studioPackets=[]
    window.droidTransport={bridge:{},stance:1,mode:0,checked:0,async call(op,{id,packet}={}){
      if(op==='inspectMode')return [19,0,0,0,4,0,2,this.checked++?2:1]
      if(op==='scan'){
        this.event({kind:'found',name:'D2-TEST',id:'studio'})
        this.event({kind:'scanEnd'})
      }
      if(op!=='write')return
      const {Decoder,frame,floatBytes}=await import('./protocol.js')
      const [{did,cid,seq,data}]=new Decoder().push(packet)
      const n=did*100+cid
      window.studioPackets.push([n,...data])
      let result=[]
      if(n===1700)result=[0,7,0,0,0,101]
      if(n===2913)result=[0]
      if(n===1723)this.event({kind:'rx',id,data:frame([17,24,0,7,0,1,0,this.motorVersion??85],255,8)})
      if(n===1904)result=[3]
      if(n===1923)result=[1]
      if(n===2337)result=[this.stance]
      if(n===2313)this.stance=data[0]||2
      if(n===2345)this.mode=data[0]
      if(n===2346)result=[this.mode]
      if(n===2347)this.peer=data[0]
      if(n===2348)result=[this.peer??0]
      if(n===2322)result=floatBytes(112)
      if(n===2408||n===2409)result=[0,68,0,45]
      if(n===2339||n===2406||n===1732)result=[1]
      this.event({kind:'rx',id,data:frame([did,cid,0,...result],seq,1)})
      if(n===2305)setTimeout(()=>this.event({kind:'rx',id,data:frame([23,17,...data],255,8)}),50)
      if(n===2400&&data[2]===1)this.event({kind:'rx',id,data:frame([24,2,...[500,200,7,30,.5,2].flatMap(floatBytes)],255,0)})
    }}
  })
  try{
    await page.goto(base)
    await page.click('[data-page=studio]')
    assert.ok(await page.locator('#trophyStart').isDisabled())
    await page.click('#studioConnect')
    await page.click('[data-mode=studio]')
    await page.waitForFunction(()=>document.querySelector('[data-link=studio]').disabled&&document.getElementById('devices').textContent.includes('Bootloader indicated'))
    assert.equal(await page.evaluate(()=>window.studioPackets.length),0)
    await page.click('[data-mode=studio]')
    await page.waitForFunction(()=>document.getElementById('devices').textContent.includes('Main application detected'))
    await page.click('[data-link=studio]')
    await page.locator('[data-unlink=studio]').waitFor()
    await page.click('#close')
    await page.waitForFunction(()=>document.getElementById('status').textContent.includes('Good'))
    const layout=async name=>{
      const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1)
      assert.ok(!overflow,name+' overflow at '+viewport.width)
      if(process.env.STUDIO_SHOTS)await page.screenshot({path:process.env.STUDIO_SHOTS+'-'+viewport.width+'-'+name+'.png',fullPage:true})
    }
    await page.click('[data-page=interact]')
    await page.selectOption('#conversation','droid')
    await page.click('#speak')
    await page.waitForFunction(()=>window.droidTransport.peer===1)
    await layout('interact')
    await page.click('#speak')
    await page.waitForFunction(()=>window.droidTransport.peer===0&&window.studioPackets.at(-1)[0]===2348)
    await page.click('[data-page=routes]')
    await page.check('#cornerStops')
    await layout('routes')
    await page.click('[data-page=studio]')
    await layout('living')
    await page.click('#trophyStart')
    await page.waitForFunction(()=>document.querySelector('#trophyRead').textContent==='Enabled')
    await page.click('#stop')
    await page.waitForFunction(()=>document.querySelector('#trophyRead').textContent==='Disabled')
    await page.click('[data-tool=timeline]')
    await layout('timeline')
    await page.click('#clearSequence')
    await page.selectOption('#cueKind','reaction')
    assert.equal(await page.locator('#cueValue option[value="14"]').count(),0)
    await page.selectOption('#cueValue','21')
    await page.fill('#cueDelay','0.25')
    await page.click('#cueSubmit')
    await page.selectOption('#cueKind','lights')
    await page.click('#cueSubmit')
    await page.click('#saveSequence')
    await page.click('#clearSequence')
    assert.equal(await page.locator('#cueList li').count(),0)
    await page.click('#loadSequence')
    assert.equal(await page.locator('#cueList li').count(),2)
    await page.click('#playSequence')
    await page.waitForFunction(()=>document.querySelector('#studioMessage').textContent==='Sequence complete')
    await page.click('[data-tool=tracks]')
    await layout('tracks')
    await page.click('[data-track="-12,12"]')
    const drive=page.locator('#tankHold')
    await drive.scrollIntoViewIfNeeded()
    await drive.hover()
    await page.mouse.down()
    await page.waitForFunction(()=>window.studioPackets.some(([id,l,r,f])=>id===2208&&l&&r&&f===8))
    await page.mouse.up()
    await page.waitForFunction(()=>window.studioPackets.some(([id,l,r])=>id===2208&&!l&&!r))
    await page.click('[data-tool=diagnostics]')
    await page.click('#scanFacts')
    await page.waitForFunction(()=>document.querySelector('#studioMessage').textContent==='Diagnostics complete')
    assert.match(await page.locator('#reading-adc').textContent(),/68\s+\/\s+45/)
    await page.click('#sampleExtra')
    await page.waitForFunction(()=>document.querySelector('#reading3').textContent==='30')
    await layout('diagnostics')
    await page.click('#studioFirmware')
    await page.click('#fwRead')
    await page.waitForFunction(()=>document.querySelector('#fwPlan').textContent==='ST only')
    assert.ok(await page.locator('#fwSave').isVisible())
    assert.ok(await page.locator('#modal').evaluate(d=>d.scrollWidth<=d.clientWidth+1))
    await page.locator('details:has(#fwFiles) summary').click()
    await page.locator('#fwFiles').setInputFiles({name:'invalid.bin',mimeType:'application/octet-stream',buffer:Buffer.from('test')})
    await page.waitForFunction(()=>document.querySelector('#fwFilesResult').textContent.includes('Unknown size'))
    await page.click('#fwRelease')
    await page.waitForFunction(()=>document.querySelector('#fwAfter').textContent.includes('Reconnect the same'))
    await page.evaluate(()=>{window.droidTransport.motorVersion=86})
    await page.click('#fwConnect')
    await page.click('[data-link=studio]')
    await page.locator('[data-unlink=studio]').waitFor()
    await page.click('#close')
    await page.click('#settings')
    await page.click('#settingsFirmware')
    await page.waitForFunction(()=>document.querySelector('#fwAfter').textContent.includes('Version change detected'))
    assert.match(await page.locator('#fwAfter').textContent(),/ST 7\.1\.85 → 7\.1\.86/)
    assert.equal(await page.locator('#fwPlan').textContent(),'No archive update needed')
    assert.ok(await page.locator('#fwSave').isHidden())
    await page.click('#fwEnd')
    assert.ok(await page.locator('#fwReview').isHidden())
    await page.click('#close')
    await page.click('[data-target=GB]')
    assert.equal(await page.locator('[data-page=studio]').count(),0)
    assert.ok(await page.locator('#drive').isVisible())
    assert.deepEqual(errors,[])
    console.log('PASS',viewport.width,'px: Studio, saved timeline, hold to drive, diagnostics and archive rejection')
  }finally{await page.close()}
}
