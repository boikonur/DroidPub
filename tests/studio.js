import assert from 'node:assert/strict'
import {cornerPlan} from '../app/programs.js'
import {Robot} from '../app/controller.js'
import {cmd,Decoder,frame,floatBytes} from '../app/protocol.js'
import {StudioControl,tracks,trophy,validateTimeline} from '../app/studio-control.js'
import {inspectPackages,recoveryInfo} from '../app/firmware.js'
import './firmware.js'
import {webcrypto} from 'node:crypto'

const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))
async function until(test){
  for(let i=0;i<100&&!test();i++)await wait(20)
  assert.ok(test(),'Expected command or notification')
}
function setup(model='D2'){
  const log=[],events=[],failures=[]
  const transport={
    mode:0,stance:1,angle:144,finish:true,
    async call(op,{packet,fallback,clear}={}){
      if(op!=='write')return
      const [{did,cid,data,seq}]=new Decoder().push(packet)
      const id=did*100+cid
      log.push({id,data,fallback,clear})
      let reply=[]
      if(this.reject===id)return robot.receive(frame([did,cid,7],seq,1))
      if(this.silent===id)return
      if(id===2345)this.mode=data[0]
      if(id===2346)reply=[this.mode]
      if(id===2347)this.peer=data[0]
      if(id===2348)reply=[this.peer??0]
      if(id===2337)reply=[this.stance]
      if(id===2313)this.stance=data[0]||2
      if(id===2321)this.angle=new DataView(Uint8Array.from(data).buffer).getFloat32(0)
      if(id===2322)reply=floatBytes(this.angle)
      if(id===2305&&this.finish)setTimeout(()=>robot.receive(frame([23,17,...data],255,8)),30)
      if(id===2408||id===2409)reply=[1,2,3,4]
      if(id===2406||id===2339||id===1732)reply=[1]
      robot.receive(frame([did,cid,0,...reply],seq,1))
      if(id===2400&&data[2]===1){
        const stream=frame([24,2,...[234,20,7,30,.234,.2].flatMap(floatBytes)],255,0)
        robot.receive(stream.slice(0,12));robot.receive(stream.slice(12))
      }
    }
  }
  const robot=new Robot(transport,{id:model,name:model+'-TEST'},(type,r,msg)=>{
    if(type==='halt')r.stop()
    if(type==='error')failures.push(msg)
  })
  robot.active=true;robot.battery='Good';robot.stance=1;robot.lastPowerCheck=performance.now()
  const control=new StudioControl(robot,(type,value)=>events.push([type,value]))
  return {robot,control,transport,events,log,failures}
}

const corners=cornerPlan([{heading:359,ms:600},{heading:1,ms:600,effect:22},{heading:76,ms:600}])
assert.equal(corners[1].stopMs,undefined)
assert.equal(corners[1].effect,22)
assert.equal(corners[1].ms,1600)
assert.equal(corners[2].stopMs,875)
assert.equal(corners[2].turnMs,417)
{
  const {robot,transport,control}=setup()
  transport.finish=false
  const playing=robot.react(22)
  await until(()=>robot.reaction?.accepted)
  robot.receive(frame([23,17,0,15],255,8))
  assert.ok(robot.performing)
  robot.receive(frame([23,17,0,22],255,8))
  assert.equal(await playing,true)
  const pending=robot.react(12)
  robot.stop()
  assert.equal(await pending,false)
  control.dispose()
  await robot.close()
}
{
  const {robot,control,transport,log}=setup()
  robot.battery='Charging'
  transport.peer=1
  assert.equal(await control.onboardMode('human'),true)
  assert.equal(transport.peer,0)
  assert.ok(!log.find(entry=>entry.id===2345).fallback?.length)
  control.dispose()
  assert.equal(transport.mode,1)
  const next=new StudioControl(robot)
  assert.equal(await next.onboardMode('off'),true)
  assert.equal(transport.mode,0)
  assert.equal(await next.onboardMode('droid'),true)
  assert.equal(transport.peer,1)
  assert.equal(await next.onboardMode('off'),true)
  assert.equal(transport.peer,0)
  next.dispose()
  await robot.close()
}
{
  const {robot,control,transport,log}=setup('GB')
  transport.mode=1
  const running=control.living(30,'droid')
  await until(()=>control.trophyOn)
  assert.equal(transport.mode,0)
  assert.equal(transport.peer,1)
  const [off]=new Decoder().push(log.find(r=>r.id===2347).fallback[0])
  assert.deepEqual([off.did,off.cid,...off.data],[23,47,0])
  control.dispose()
  assert.equal(await running,false)
  await until(()=>transport.peer===0)
  await robot.close()
}
{
  const {robot,control,transport,log}=setup('Q5')
  transport.reject=2348
  await assert.rejects(control.living(30,'droid'))
  assert.ok(!log.some(r=>[2345,2347].includes(r.id)))
  control.dispose()
  await robot.close()
}
console.log('PASS Corner timing, matching completion, cancellation and BB-9E onboard interactions')
assert.deepEqual(tracks(-40,20),[22,8,102,51,8])
assert.deepEqual(tracks(0,-10),[22,8,0,26,16])
assert.throws(()=>tracks(41,0))
for(const item of [{kind:'reaction',value:14},{kind:'reaction',value:55},{kind:'lights',value:[1]},
  {kind:'stance',value:3},{kind:'dome',value:190},{kind:'sound',value:1},{kind:'raw',value:0}]){
  assert.throws(()=>validateTimeline('Q5',[{...item,ms:1000}]))
}
assert.throws(()=>validateTimeline('Q5',[]))
assert.match(recoveryInfo({pendingUpdates:24}),/Audio pending.*Animations pending/)
assert.match(recoveryInfo({pendingUpdates:64}),/Additional flags 0x40/)
const bad=await inspectPackages([{name:'unknown.bin',size:1}],'D2',webcrypto.subtle)
assert.equal(bad.complete,false)
assert.match(bad.text,/Missing archive components/)
assert.deepEqual(trophy(false),[23,45,0])
console.log('PASS Studio bounds, Fall exclusion, pending flags and offline file rejection')

{
  const {robot,control,transport,events,log}=setup('Q5')
  const session=control.living(30)
  await until(()=>events.some(([k,v])=>k==='trophy'&&v))
  assert.equal(transport.mode,1)
  robot.stop(true)
  assert.equal(await session,false)
  await until(()=>events.some(([k,v])=>k==='trophy'&&v===false))
  assert.equal(transport.mode,0)
  assert.ok(log.find(r=>r.id===2345&&r.data[0]===1).fallback.length===2)
  assert.ok(log.some(r=>r.id===2345&&r.clear))
  await robot.close()
}
{
  const {robot,control,transport,log}=setup()
  robot.battery='Charging'
  await assert.rejects(control.tank(()=>[10,10]),/USB/)
  assert.equal(log.length,0)
  robot.battery='Good'
  transport.stance=2
  const tank=control.tank(()=>[15,15])
  await until(()=>log.some(r=>r.id===2313&&r.data[0]===1))
  robot.stop()
  assert.equal(await tank,false)
  await wait(300)
  assert.ok(!log.some(r=>r.id===2208))
  assert.ok(log.some(r=>r.id===2313&&r.data[0]===0))
  await robot.close()
}
{
  const {robot,control,transport,log}=setup()
  const tank=control.tank(()=>[-12,12])
  await until(()=>log.some(r=>r.id===2208))
  control.stop()
  await tank
  assert.deepEqual(log.filter(r=>r.id===2208).at(-1).data,[0,0,0])
  assert.equal(robot.moving,false)
  transport.silent=2208
  await assert.rejects(control.tank(()=>[12,12]),/No reply/)
  assert.deepEqual(log.filter(r=>r.id===2208).at(-1).data,[0,0,0])
  await robot.close()
}
console.log('PASS Trophy cleanup, charging guard, interrupted deployment, tank release and ACK loss')
{
  const first=setup('Q5')
  const running=first.control.living(30)
  await until(()=>first.control.trophyOn)
  first.robot.active=false
  await first.robot.close()
  await running
  const next=setup('Q5')
  next.robot.active=false
  next.transport.mode=1
  await next.robot.open()
  await until(()=>next.log.some(r=>r.id===2346))
  assert.equal(next.transport.mode,0)
  assert.ok(next.log.some(r=>r.id===2343))
  await next.robot.close()
  console.log('PASS Interrupted Trophy Mode stopped on reconnect')
}
{
  const {robot,control,transport,log,events}=setup('Q5')
  await control.play([{kind:'reaction',value:21,ms:250},{kind:'sound',value:3914,ms:250}])
  assert.deepEqual(log.find(r=>r.id===2607).data,cmd.sound(3914,1).slice(2))
  assert.ok(!log.some(r=>r.id===2343))
  transport.finish=false
  const seq=control.play([{kind:'reaction',value:22,ms:250},{kind:'dome',value:30,ms:250}])
  await until(()=>control.job?.accepted)
  robot.receive(frame([23,17,0,21],255,8))
  await wait(300)
  assert.ok(!log.some(r=>r.id===2315))
  robot.stop()
  assert.equal(await seq,false)
  await until(()=>log.some(r=>r.id===2343))
  transport.reject=2315
  await assert.rejects(control.play([{kind:'dome',value:30,ms:250}]),/Invalid setting/)
  assert.ok(!control.active)
  transport.reject=null
  await control.scan()
  assert.deepEqual(events.find(e=>e[0]==='adc'),['adc',[258,772]])
  await control.sample()
  assert.equal(events.find(e=>e[0]==='sample')[1][3],30)
  await until(()=>log.some(r=>r.id===2412&&r.data.every(n=>n===0)))
  await control.adjust(5)
  assert.equal(transport.angle,149)
  const monitor=control.monitor()
  await until(()=>events.some(e=>e[0]==='listening'&&e[1]))
  robot.receive(frame([23,58],255,8))
  assert.ok(events.some(e=>e[1]==='Dome reset to center'))
  control.dispose()
  assert.equal(await monitor,false)
  await until(()=>log.some(r=>r.id===2357&&r.data[0]===0))
  await robot.close()
}
{
  const {robot,control,transport,log}=setup()
  transport.finish=false
  const playing=control.play([{kind:'reaction',value:7,ms:250},{kind:'sound',value:2813,ms:250}])
  await until(()=>control.job?.accepted)
  robot.active=false
  await robot.close()
  control.dispose()
  assert.equal(await playing,false)
  assert.ok(!log.some(r=>r.id===2607))
}
console.log('PASS Completion gating, cancellation, rejected moves, raw diagnostics, telemetry, fine stance, events and disconnect')
