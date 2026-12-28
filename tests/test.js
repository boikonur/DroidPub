import assert from 'node:assert/strict'
import './depot-script.js'
import {cmd,frame,Decoder,floatBytes,floats} from '../app/protocol.js'
import {v1frame,legacyReply,V1Decoder} from '../app/legacy.js'
import {Robot} from '../app/controller.js'
import {SimulatedTransport} from './simulator.js'
import {rotateBody,poseAngles} from '../app/instruments.js'
import {spinDome} from '../app/r2-renderer.js'
import {body as bodyMesh,dome as domeMesh} from '../app/r2-mesh.js'
import {WindowsTransport} from '../app/transport.js'
import {MobileTransport} from '../app/mobile.js'
import {trajectory,patrolPlan,seconds,clock} from '../app/programs.js'
import {models} from '../app/models.js'
import {films,names,offsets} from '../app/tracks.js'
import {compareVersion,preflight} from '../app/firmware.js'
import {trackBetween} from '../app/cinema.js'
import {releases} from '../app/releases.js'
import {DepotUnit,depotPacket as dd,traction} from '../app/depot.js'
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))
{
  const writes=[]
  const transport={async call(op,{packet}){
    if(op!=='write')return
    const [p]=new Decoder().push(packet)
    writes.push([p.did,p.cid,...p.data])
  }}
  const other=new Robot(transport,{id:'q',name:'Q5-TEST'},()=>{})
  other.active=true
  await assert.rejects(other.close('deep'),/R2-D2/)
  assert.equal(writes.length,0)
  const r2=new Robot(transport,{id:'d',name:'D2-TEST'},()=>{})
  r2.active=true
  assert.equal(await r2.close('deep'),false)
  assert.deepEqual(writes.filter(([did])=>did===19),[[19,0]])
  assert.ok(r2.closed&&!r2.pending.size)
  console.log('PASS Unconfirmed deep sleep, no retries and model guard')
}
{
  const writes=[],messages=[]
  const robot=new Robot({async call(op,{packet}){writes.push(new Decoder().push(packet)[0])}},
    {name:'D2-TEST',id:'dome'},(kind,r,msg)=>{if(kind==='error')messages.push(msg)})
  robot.active=true
  for(const stale of [false,true]){
    robot.angle=51
    robot.nextWrite=0
    await robot.send(cmd.head(51),{key:'dome'})
    robot.nextWrite=0
    robot.receive(frame([23,15,1],writes.at(-1).seq,1))
    assert.match(messages.at(-1),/Dome command rejected .*23\/15/)
    const read=writes.at(-1)
    assert.deepEqual([read.did,read.cid],[23,20])
    if(stale){
      robot.nextWrite=0
      robot.angle=70
      await robot.send(cmd.head(70),{key:'dome'})
      robot.receive(frame([23,15,0],writes.at(-1).seq,1))
    }
    robot.receive(frame([23,20,0,...floatBytes(12)],read.seq,1))
    assert.equal(robot.angle,stale?70:12)
  }
  assert.deepEqual(writes.map(p=>p.cid),[15,20,15,20,15])
  console.log('PASS R2 dome rejection readback, no repeated movement and stale angle protection')
}
const hex=s=>s.split(' ').map(b=>parseInt(b,16))
assert.equal(releases.length,7)
assert.equal(compareVersion('7.0.101','7.0.99'),'Above archive')
assert.equal(compareVersion('7.1.86','7.1.86'),'Matches archive')
assert.equal(compareVersion(undefined,'7.1.86'),'Not read')
assert.equal(names.length,51)
const example=Object.hasOwn(films,'sample')
assert.equal(Object.keys(films).length,example?1:9)
let total=0
for(const [film,tracks] of Object.entries(films)){
  assert.ok(Number.isFinite(+offsets[film].EN))
  for(const model of Object.keys(models)){
    const track=tracks[model]
    assert.ok(track.length>0)
    for(const [at,id] of track){
      total++
      assert.ok(Number.isFinite(at)&&Number.isInteger(id))
      assert.ok(model==='BB'?names[id]:model==='GB'?id>=18&&id<=41:id>=31&&id<=54)
    }
    const t=track[0][0]
    assert.equal(trackBetween(film,model,t-.1,t),track[0])
    assert.equal(trackBetween(film,model,t-8,t),undefined)
  }
}
assert.equal(total,example?8:5676)
const roam=patrolPlan('roam',60)
assert.equal(roam.reduce((n,r)=>n+r.ms,0),60000)
assert.ok(roam.every(s=>s.ms<=9000&&s.ramp&&s.limit<=50))
console.log(`PASS  Firmware comparisons, ${total} cues, turn profiles and roam limits`)

let deliver
const bridge=new WindowsTransport({
  addEventListener(_,fn){deliver=data=>fn({data})},
  postMessage(req){if(req.op==='fail')throw Error('Bridge unavailable')}
})
const interrupted=assert.rejects(bridge.call('write',{id:'A'}),/lost/)
const other=bridge.call('write',{id:'B'})
deliver({kind:'lost',id:'A'})
deliver({kind:'lost',id:'A'})
await interrupted
const retry=bridge.call('connect',{id:'A'})
deliver({n:1,error:'stale reply'})
assert.equal(bridge.pending.size,2)
deliver({n:2})
deliver({n:3})
await Promise.all([other,retry])
await assert.rejects(bridge.call('fail'),/Bridge unavailable/)
assert.equal(bridge.pending.size,0)
console.log('PASS  Disconnect during write, duplicate loss, concurrent link, stale reply and bridge failure')

// Synthetic responses exercise fragmented BLE delivery without storing device logs.
const reply=(did,cid,seq,...data)=>frame([did,cid,0,...data],seq,9)
const notice=(did,cid,...data)=>frame([did,cid,...data],255,8)
assert.deepEqual(frame(cmd.wake,32),hex('8d 0a 13 0d 20 b5 d8'))
const statusFrames=[
  reply(19,13,1),notice(19,17),reply(19,4,2,1),reply(19,3,3,1,144),
  reply(26,9,4,100),reply(23,37,5,0),reply(23,20,6,...floatBytes(12))
].flat()
const unit=new Robot(null,{name:'Q5-UNIT'},()=>{})
const checks=[]
unit.send=c=>checks.push(c)
unit.readVersions(true)
assert.deepEqual(checks,[[17,0],[17,1],[17,3],[17,23],[17,36],[29,13],[17,40]])
delete unit.send
assert.match(preflight(unit,'Q5'),/Incomplete/)
const versionFrames=[
  reply(17,0,1,0,7,0,0,0,102),reply(17,1,2,0,4,0,1,0,19),reply(17,3,3,3),
  reply(17,23,4),notice(17,24,0,7,0,1,0,87),reply(17,36,5),
  notice(17,37,0,4,0,0,0,20),reply(29,13,6,0,0,0,0),reply(17,40,7,81,82,87)
].flat()
for(const byte of versionFrames)unit.receive([byte])
assert.deepEqual([unit.firmware,unit.boot,unit.secondary,unit.secondaryBoot,unit.board,unit.pendingUpdates,unit.sku],['7.0.102','4.1.19','7.1.87','4.0.20',3,0,'QRW'])
assert.match(preflight(unit,'Q5'),/match this model/)
assert.match(preflight(unit,'D2'),/Versions differ/)
assert.match(preflight({...unit,pendingUpdates:8},'Q5'),/audio/)
console.log('PASS  Read-only firmware command list and simulated dual-processor replies')
for(const b of statusFrames)unit.receive([b])
assert.equal(unit.voltage,'4.00 V')
assert.equal(unit.battery,'Charging')
assert.equal(unit.angle,12)
assert.equal(unit.volume,100)
assert.equal(new Decoder().push(statusFrames).length,7)
for(let seq=0;seq<255;seq++) {
  const packet=frame([23,5,141,171,216,seq],seq)
  const dec=new Decoder()
  const decoded=packet.flatMap(b=>dec.push([b]))
  assert.deepEqual(decoded[0].data,[141,171,216,seq])
  assert.equal(decoded[0].seq,seq)
  packet[2]^=1
  assert.equal(dec.push(packet).length,0)
}
assert.deepEqual(floats(floatBytes(-45)),[-45])
assert.deepEqual(cmd.roll(300,-90),[22,7,255,1,14,0])
assert.deepEqual(cmd.head(-190),[23,15,...floatBytes(-160)])
assert.deepEqual(cmd.lights([1,2,3],[4,5,6],77,88),[26,14,0,255,1,2,3,77,4,5,6,88])
assert.deepEqual(cmd.reaction(14),[23,5,0,14])
assert.deepEqual(v1frame(cmd.wake,0),[255,255,0,1,0,1,253])
assert.deepEqual(v1frame(cmd.roll(0,0),0),[255,255,2,48,0,6,0,0,0,0,0,199])
const v1=new V1Decoder()
v1.track(cmd.battery,5)
const legacy=legacyReply(5,[1,2,1,147,0,0,0,0])
assert.deepEqual(v1.push(legacy.slice(0,4)),[])
assert.equal(v1.push(legacy.slice(4))[0].cid,4)
assert.equal(v1.push([255,254,7,0,1,247])[0].cid,18)
console.log('PASS  Sphero v1 / v2 framing, checksum, synthetic replies, fragmented data and ranges')

const route=trajectory([{x:0,y:50},{x:0,y:0,effect:22},{x:20,y:0},{x:50,y:0}],600)
assert.deepEqual(route.map(s=>[s.heading,s.ms,s.effect]),[[0,600,22],[90,600,undefined]])
for(const pattern of ['square','triangle','sweep']) {
  const steps=patrolPlan(pattern,60)
  assert.ok(Math.abs(steps.reduce((n,s)=>n+s.ms,0)-60000)<50)
}
assert.equal(seconds('2:01:05'),7265)
assert.equal(clock(7265),'02:01:05')
assert.ok(isNaN(seconds('2:68:05')))
console.log('PASS  Waypoints, headings, patrol timing and movie cues')

const sim=new SimulatedTransport()
const reports=[],writes=[]
const call=sim.call.bind(sim)
sim.call=(op,p)=>{
  if(op==='write')writes.push(p)
  return call(op,p)
}
const bots=Object.keys(models).map(id=>new Robot(sim,{id,name:id+'-TEST'},(type,r,m)=>reports.push([type,r.id,m])))
sim.event=event=>bots.find(r=>r.id===event.id).receive(event.data)
await Promise.all(bots.map(b=>b.open()))
// The simulated secondary firmware reply is asynchronous on busy CI runners.
for(let n=0;n<100 && bots.some(b=>b.board==null || (!b.legacy && !b.secondary));n++)await wait(40)
for(const b of bots)assert.deepEqual([b.firmware,b.boot,b.board],b.legacy?['4.63','4.8',1]:['1.2.259','2.0.5',0])
for(const b of bots)assert.equal(b.secondary,b.legacy?undefined:'7.1.86')
assert.ok(bots.every(b=>b.active && b.battery==='Good' && b.voltage==='4.03 V'))
const q5=bots.find(b=>b.model==='Q5')
const bb9e=bots.find(b=>b.model==='GB')
const cue=frame([26,7,5,49,0],255,8)
for(const byte of cue)bb9e.receive([byte])
bb9e.receive(frame([26,7,5,49],255,8))
bb9e.receive(frame([26,7,0],42,1))
q5.receive(cue)
assert.deepEqual(reports.filter(([type])=>type==='bbSector'),[['bbSector','GB',1329]])
console.log('PASS  BB-9E audio sector, fragmented delivery and R2 isolation')
const plays=()=>writes.filter(w=>w.id==='Q5').flatMap(w=>new Decoder().push(w.packet)).filter(p=>p.did===26&&p.cid===7)
assert.equal(q5.playClip([3896]),true)
assert.equal(q5.playClip([3896]),false)
await wait(600)
assert.deepEqual(plays().map(p=>p.data),[[15,56,1]])
assert.equal(q5.audioWaiting,false)
q5.playClip([3896,3901],'Hey')
await wait(550)
q5.playClip([3896,3901],'Hey')
await wait(550)
assert.equal(plays().length,3)
assert.notEqual(plays()[1].data[1],plays()[2].data[1])
q5.playClip([3875])
await wait(600)
assert.deepEqual(plays().at(-1).data,[15,35,1])
assert.equal(q5.playClip([3907]),true)
q5.stop(true)
await wait(420)
assert.equal(q5.audioWaiting,false)
console.log('PASS  Q5 single write, busy mode, duplicate suppression, clip rotation, acknowledgement and cancellation')
assert.ok(!writes.some(w=>w.fallback))
const due=bots.map(b=>b.prepare())
assert.equal(due.filter(n=>n>0).length,2)
assert.ok(!bots[0].drive(60,0))
for(const b of bots){b.send(cmd.resetLocator);b.send(cmd.stream(true))}
await wait(1820)
assert.ok(bots.every(b=>b.drive(80,90)))
await wait(460)
assert.ok(bots.every(b=>b.odometry?.x>0))
for(const b of bots){b.drive(90,80);b.drive(100,70);b.brake()}
await wait(240)
assert.ok([...sim.robots.values()].every(r=>r.speed===0))
for(const b of bots) {
  const motion=writes.filter(w=>w.id===b.id&&w.fallback)
  assert.ok(motion.length>0)
  assert.equal(motion[0].fallback[0][b.legacy?6:5],0)
  b.pattern('dance')
}
await wait(650)
for(const b of bots)b.stop(true)
await wait(750)
const count=writes.length
await wait(460)
assert.equal(writes.length,count)
assert.equal(reports.filter(e=>['error','lost','halt'].includes(e[0])).length,0)
assert.ok(bots.every(b=>!b.performing&&!b.moving))
await Promise.all(bots.map(b=>b.close()))
assert.equal(sim.robots.size,0)
console.log('PASS  Four simultaneous models, tripod interlock, odometry, release, brake frames and routine cancellation')

// Exercise disconnected and delayed R2 leg actions with a simulated motor state.
async function checkWaddle(){
  const link=new SimulatedTransport(),events=[],errors=[]
  const transmit=link.call.bind(link)
  const id='waddle-test'
  let robot,ignore=0,initial=2
  link.event=event=>robot.receive(event.data)
  link.call=async(op,p)=>{
    if(op==='write'){
      const [{did,cid,data}]=new Decoder().push(p.packet)
      if(did===23&&cid===13){
        events.push('legs'+data[0])
        if(data[0]===0&&ignore>0){ignore--;return}
      }
      if(did===23&&cid===37)events.push('query')
    }
    if(op==='close')events.push('close')
    await transmit(op,p)
    if(op==='connect')link.robots.get(id).stance=initial
  }
  async function connect(){
    robot=new Robot(link,{id,name:'Q5-UNIT'},(t,r,m)=>{if(t==='error')errors.push(m)})
    await robot.open()
  }
  async function until(fn){
    for(let i=0;i<240&&!fn();i++)await wait(20)
    assert.ok(fn(),events.join(','))
  }
  await connect()
  robot.setLegs(3)
  robot.endWaddle()
  await until(()=>!robot.waddling)
  assert.ok(!events.includes('legs3'),'A queued Waddle started after its stop')
  robot.stop()
  robot.setLegs(3)
  await until(()=>link.robots.get(id).stance===3)
  ignore=1
  events.length=0
  await robot.close()
  assert.deepEqual(events,['legs0','query','legs0','query','close'])
  initial=3
  await connect()
  await until(()=>events.includes('legs0')&&link.robots.get(id).stance===2&&!robot.waddling)
  robot.stop()
  robot.setLegs(3)
  await until(()=>link.robots.get(id).stance===3)
  robot.active=false
  await robot.close()
  events.length=0
  await connect()
  await until(()=>events.includes('legs0')&&link.robots.get(id).stance===2&&!robot.waddling)
  assert.equal(events[0],'legs0')
  robot.stop()
  robot.setLegs(3)
  await until(()=>link.robots.get(id).stance===3)
  await until(()=>!robot.waddling)
  assert.equal(link.robots.get(id).stance,2)
  assert.deepEqual(errors,[])
  await robot.close()
}
await checkWaddle()
console.log('PASS  Queued Waddle cancellation, disconnect retry, recovery and timed stop')


const log=[]
const adapter=new MobileTransport({
  initialize:async()=>{},requestLEScan:async(_,found)=>found({device:{name:'BB-TEST',deviceId:'one'}}),
  stopLEScan:async()=>{},connect:async()=>{},getServices:async()=>[],
  writeWithoutResponse:async(id,s,c,v)=>log.push([c,v.byteLength]),
  startNotifications:async(id,s,c,callback)=>callback(new DataView(new Uint8Array([0,5,6,0]).buffer,1,2)),
  disconnect:async()=>{}
})
const events=[]
adapter.event=e=>events.push(e)
await adapter.call('scan')
assert.equal(events[0].name,'BB-TEST')
await adapter.call('connect',{id:'one',model:'BB'})
assert.deepEqual(events.at(-1).data,[5,6])
assert.deepEqual(log.map(item=>item[1]),[5,1,1])
await adapter.call('write',{id:'one',packet:Array(23).fill(7),fallback:[[1,2,3]]})
await adapter.suspend()
assert.deepEqual(log.slice(3).map(item=>item[1]),[20,3,3])
await adapter.call('close',{id:'one'})
await adapter.call('connect',{id:'two',model:'Q5'})
assert.ok(log.at(-1)[0].startsWith('00020005'))
await adapter.call('close',{id:'two'})
console.log('PASS  Mobile BLE adapter contract with mock client and both handshake profiles')

assert.deepEqual(dd.init,hex('22 20 01'))
assert.deepEqual(dd.play(0),hex('27 42 0f 44 44 00 18 00'))
assert.deepEqual(dd.volume(100),hex('27 42 0f 44 44 00 0e 1f'))
assert.deepEqual(dd.dome(-160),hex('2b 42 0f 48 44 02 80 a0 01 2c 00 00'))
assert.deepEqual(traction('wheels',100,0)[0],hex('29 42 05 46 00 64 01 2c 00 00'))
assert.deepEqual(traction('wheels',0,100)[1],hex('29 42 05 46 81 64 01 2c 00 00'))
assert.deepEqual(traction('ball',-100,0)[0],hex('2b 42 0f 48 44 05 80 64 01 2c 00 00'))
assert.deepEqual(traction('ball',0,120)[1],hex('2b 42 0f 48 44 04 00 78 01 2c 00 00'))
assert.throws(()=>traction('',100,120))
const depotWrites=[]
const fake={call:async(op,args)=>{if(op==='write'){depotWrites.push(args);await wait(5)}}}
// Consecutive R/C signal bytes, grouped by observation. First sample sets a baseline.
const monitor=new DepotUnit(fake,{},()=>{})
const observed=[
  '02 84 04 82 02 84 04 82 02 84 04 82 02 83 03 82',
  '02 83 82 02 03 82 83 02 03 82 02 84 04 82 02 83 03 82 02 84 04 82 02 83 03 82 02 84 04 82 02 83 03 82 02 83 82 02 03 82 83 02 82 03 02 84 82',
  '02 04 82','02 83 82 02 03','82 83 02 03 82 02 84 82','02 82 02 82 02'
].join(' ').split(' ')
for(const code of observed)monitor.receive([37,178,128,69,65,parseInt(code,16)])
assert.equal(monitor.replies.length,84)
assert.deepEqual(monitor.signals.map(s=>s.level),[0,0,1])
assert.equal(monitor.signals.reduce((sum,s)=>sum+s.changes,0),81)
for(let i=0;i<310;i++)monitor.receive([37,178,128,69,65,2])
monitor.receive([37,178,128,69,66,130])
assert.equal(monitor.replies.length,300)
assert.equal(monitor.signals.reduce((sum,s)=>sum+s.changes,0),81)
assert.deepEqual(dd.factory('wheels',1),[37,0,12,66,1,2])
for(const id of [0,9,17,18,19,20,1.5])assert.throws(()=>dd.factory('wheels',id))
assert.throws(()=>dd.factory('ball',1))
assert.throws(()=>dd.factory('',1))
const depotBots=['wheels','ball'].map(id=>new DepotUnit(fake,{id,name:'DD-'+id},()=>{}))
await Promise.all(depotBots.map(r=>r.open()))
for(const r of depotBots){
  const prior=depotWrites.length
  r.drive(80,0)
  assert.equal(depotWrites.length,prior)
  r.profile=r.id
  r.drive(80,0)
  r.drive(130,90)
  r.stop()
}
await wait(210)
for(const r of depotBots) {
  const local=depotWrites.filter(p=>p.id===r.id)
  assert.deepEqual(local.map(p=>p.packet).slice(-r.stops().length),r.stops())
  assert.ok(local.at(-1).clear)
  assert.deepEqual(local.find(p=>p.fallback).fallback,r.stops())
  assert.ok(local.every(p=>p.packet.length+31===p.packet[0]))
  await r.close()
}
console.log('PASS  Droid Depot chassis gating, R/BB motor packets, turns, audio, two links and priority stops')

import {existsSync} from 'node:fs'
import {grids,sprites} from '../app/emote-icons.js'
assert.deepEqual(grids.D2.slice(0,9),[7,11,14,15,16,17,19,20,21])
assert.deepEqual(grids.Q5.slice(0,9),[7,9,13,14,16,17,18,21,24])
for(const model of ['D2','Q5','BB','GB']){
  const expected=['D2','Q5'].includes(model)?18:9
  assert.equal(new Set(grids[model]).size,expected)
  assert.equal(grids[model].length,expected)
  for(const id of grids[model])assert.ok(sprites[model][id])
  for(const sprite of Object.values(sprites[model]))
    assert.ok(existsSync(new URL('../app/emotes/'+sprite+'.png',import.meta.url)),sprite)
  assert.ok(existsSync(new URL('../app/photos/'+model+'.png',import.meta.url)))
}
assert.ok(existsSync(new URL('../app/photos/D2-full.png',import.meta.url)))
import {groupGrid} from '../app/emote-icons.js'
assert.equal(new Set(groupGrid).size,9)
for(const id of groupGrid) {
  assert.ok(sprites.D2[id] && sprites.Q5[id])
  if(id!==14)assert.equal(sprites.D2[id].split('_').pop(),sprites.Q5[id].split('_').pop())
}

const powerEvents=[]
const powerUnit=new Robot(null,{name:'Q5-POWER'},(kind,r,msg)=>powerEvents.push([kind,msg]))
const batteryReply=(cid,...data)=>powerUnit.receive(frame([19,cid,0,...data],11,9))
batteryReply(4,3)
batteryReply(3,1,110)
assert.equal(powerUnit.voltage,'3.66 V')
batteryReply(23,2)
assert.equal(powerUnit.battery,'Low')
powerUnit.moving=true
batteryReply(23,3)
batteryReply(23,0)
assert.equal(powerUnit.battery,'Critical')
assert.ok(powerEvents.some(([kind])=>kind==='halt'))
batteryReply(23,1)
assert.equal(powerUnit.battery,'Good')
console.log('PASS  R2 voltage warnings independent of displayed 3.66 V and critical stop')

import {identify,beacon,banks,places,tour,galaxyPanel} from '../app/galaxy.js'
assert.equal(banks.length,12)
for(const [id,name] of Object.entries(places)){
  assert.equal(banks[id-1],name)
  assert.deepEqual(beacon('location',+id),[10,4,+id,12,166,1])
}
assert.deepEqual(beacon('visitor',5),[3,4,68,129,146,5])
assert.equal(identify(beacon('visitor',2)).label,'BB-Series · Scoundrel')
assert.equal(identify(beacon('visitor',11)).label,'C1-Series · Resistance')
assert.equal(identify([3,4,68,1,146,231]).label,'Chip 231 · First Order')
assert.equal(identify([3,4,68,129,138]),null)
assert.equal(identify(beacon('location',1)),null)
assert.throws(()=>beacon('location',4))
assert.throws(()=>beacon('visitor',17))
const itinerary=tour(5)
assert.equal(itinerary[0],5)
assert.deepEqual(itinerary.sort(),[1,2,3,5,6,7])
const controls={},get=id=>controls[id]??={},requests=[],cues=[]
const actors=[{name:'First',active:true,profile:'wheels'},{name:'Second',active:true,profile:'ball'}]
const park=galaxyPanel({$:get,native:{bridge:{},async call(op,args){requests.push({op,args})}},
  current:()=>actors[0],units:()=>actors,choice:()=>'',modal:()=>{},sound:(...args)=>cues.push(args)})
assert.deepEqual(Object.keys(park.menu),['drive','location','tour','duet','visitor'])
get('parkPlace').value='2'
park.open('visitor')
get('parkChip').value='5'
get('parkStart').onclick()
assert.deepEqual(requests[0].args.packet,beacon('visitor',5))
park.status({id:requests[0].args.id,status:'Started'})
assert.match(get('parkStatus').textContent,/Broadcasting/)
park.stop()
assert.equal(requests[1].op,'endBeacon')
park.open('duet')
get('parkOther').value='0'
get('parkStart').onclick()
assert.deepEqual(cues[0],[actors[0],1,0])
park.disconnect(actors[1])
assert.equal(get('parkStatus').textContent,'Droid disconnected')
console.log('PASS  Galaxy’s Edge bank numbers, chip and faction, beacons, tour and conversation cancellation')

// R2 inertial data and Patrol use the same notification with different masks.
{
  const samples=[],commands=[]
  const transport=new SimulatedTransport()
  const device=new Robot(transport,{id:'unit',name:'Q5-TEST'},(type,r,sample)=>{
    if(type==='sensors')samples.push(sample)
  })
  const call=transport.call.bind(transport)
  transport.call=(op,args)=>{
    if(op==='write'){
      const [{did,cid,data}]=new Decoder().push(args.packet)
      commands.push([did,cid,...data])
    }
    return call(op,args)
  }
  transport.event=({data})=>device.receive(data)
  await transport.call('connect',{id:'unit',model:'Q5'})
  device.active=true
  const setup=device.startSensors()
  device.stopSensors()
  assert.equal(await setup,false)
  assert.equal(await device.startSensors(),true)
  assert.deepEqual(commands,[cmd.stream(false),cmd.stream(false),cmd.inertialExtra(false),
    cmd.stream(false),cmd.inertialExtra(true),cmd.inertial])
  const fields=[-5,1,2,-.01,.09,.96,.2,-.4,.03,.04,4.5,-.05,.1,.2]
  for(const sample of [fields.slice(0,5),fields.slice(0,13),[NaN,...fields.slice(1)]]){
    device.receive(notice(24,2,...sample.flatMap(floatBytes)))
  }
  assert.equal(samples.length,0)
  assert.equal(device.odometry,null)
  for(const b of notice(24,2,...fields.flatMap(floatBytes)))device.receive([b])
  const {angles,accel,position,velocity,dome,gyro}=samples[0]
  assert.deepEqual([...angles,...accel,...position,...velocity,dome,...gyro],fields.map(Math.fround))
  await wait(180)
  assert.ok(samples.length>=2)
  device.stopSensors()
  const count=samples.length
  await device.send(cmd.stream(true),{ack:true})
  assert.deepEqual(commands.slice(-3),[cmd.stream(false),cmd.inertialExtra(false),cmd.stream(true)])
  await wait(280)
  assert.equal(samples.length,count)
  assert.ok(device.odometry)
  await device.close()
  assert.equal(await device.startSensors(),false)
  const invalid=new Robot(null,{name:'BB-TEST'},()=>{})
  invalid.active=true
  assert.equal(await invalid.startSensors(),false)
  const failed=[],unsupported=new Robot({call:async(op,{packet})=>{
    const [{did,cid,seq,data}]=new Decoder().push(packet)
    failed.push([did,cid,...data])
    unsupported.receive(frame([did,cid,cid===12&&data[0]===7?3:0],seq,9))
  }},{name:'D2-TEST'},()=>{})
  unsupported.active=true
  await assert.rejects(unsupported.startSensors(),/Unsupported feature/)
  assert.equal(unsupported.sensorSession,null)
  await unsupported.send(cmd.battery,{ack:true})
  assert.deepEqual(failed,[cmd.stream(false),cmd.inertialExtra(true),cmd.stream(false),cmd.inertialExtra(false),cmd.battery])
  const front=rotateBody([0,0,90])([0,1,0])
  assert.ok(Math.abs(front[0]-1)<1e-8&&Math.abs(front[1])<1e-8)
  const normal=rotateBody([15,20,45])([0,0,1])
  assert.ok(Math.abs(Math.hypot(...normal)-1)<1e-8)
  const readings=[{time:0,angles:[0,0,179]},{time:100,angles:[20,-10,-179]}]
  assert.deepEqual(poseAngles([],0,200),[])
  assert.deepEqual(poseAngles(readings.slice(0,1),50,200),[0,0,179])
  assert.deepEqual(poseAngles(readings,200,200),[10,-5,-180])
  assert.deepEqual(poseAngles(readings,100,0),[20,-10,-179])
  assert.deepEqual(poseAngles(readings,200,200,100),[20,-10,-179])
  readings.push({time:200,angles:[40,-20,-177]})
  assert.deepEqual(poseAngles(readings,200,200),[10,-5,-180])
  assert.deepEqual(poseAngles(readings,250,200),[20,-10,-179])
  assert.deepEqual(poseAngles(readings,400,200),[40,-20,-177])
  readings.push({time:1200,angles:[0,0,0]})
  assert.deepEqual(poseAngles(readings,1200,200),[0,0,0])
  const head=[{time:0,angles:[0,0,45],dome:-175},{time:100,angles:[0,0,45],dome:175}]
  assert.deepEqual(poseAngles(head,200,200),[0,0,45,180])
  assert.deepEqual(poseAngles(head,300,200),[0,0,45,175])
  assert.equal(bodyMesh.faces.length+domeMesh.faces.length,1072)
  for(const part of [bodyMesh,domeMesh])for(const [a,b,c,material] of part.faces){
    assert.ok(part.vertices[a]&&part.vertices[b]&&part.vertices[c])
    assert.ok(material>=0&&material<5)
  }
  const lens=[350,980,4280]
  const turned=spinDome(90)(lens)
  assert.ok(turned[0]>lens[0])
  const restored=spinDome(-90)(turned)
  assert.ok(restored.every((n,i)=>Math.abs(n-lens[i])<1e-8))
  console.log('PASS  R2 sensor masks, split frames, cancellation, Patrol handoff, 3D body and dome')
}
