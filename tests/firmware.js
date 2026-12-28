import assert from 'node:assert/strict'
import {webcrypto} from 'node:crypto'
import {readFile} from 'node:fs/promises'
import {join} from 'node:path'
import {applicationMode,packagesFor,recheck,snapshot,updatePlan} from '../app/firmware-plan.js'
import {inspectPackages,readForUpdate,savePackages} from '../app/firmware.js'
import {cmd} from '../app/protocol.js'
import {WindowsTransport} from '../app/transport.js'

assert.equal(applicationMode([19,0,0,0,4,0,2,2]),'application')
for(const bytes of [[1],[0,0,0,0,1],[0,0,0,0,1,0,0,2],[0,0,0,0,4,0,2,1]])
  assert.equal(applicationMode(bytes),'bootloader')
for(const bytes of [[],[0],[1,1],[1,1,1,1,2],null,[19,0,0,0,4,0,2,3],[0,0,0,0,4,0,2,258]])
  assert.equal(applicationMode(bytes),'unknown')
for(const model of ['D2','Q5','GB']){
  const [radio,motor]=packagesFor(model)
  const unit={model,id:'first',firmware:radio.Version,secondary:motor.Version,pendingUpdates:0}
  const plan=values=>updatePlan({...unit,...values},model)
  assert.equal(plan({}).title,'No archive update needed')
  assert.deepEqual(plan({firmware:'6.1.80'}).files,[radio,motor])
  assert.deepEqual(plan({secondary:'6.1.80'}).files,[motor])
  assert.deepEqual(plan({firmware:'8.0.0',secondary:'6.1.80'}).files,[motor])
  for(const pendingUpdates of [1,2,3])assert.deepEqual(plan({pendingUpdates}).files,[motor])
  for(const pendingUpdates of [4,8,16,32,64,256,undefined,-1])assert.deepEqual(plan({pendingUpdates}).files,[])
  assert.deepEqual(plan({firmware:'6.0.0',secondary:'8.0.0'}).files,[])
  assert.deepEqual(plan({model:'DD'}).files,[])
  assert.deepEqual(plan({firmware:'7.x.1'}).files,[])
  assert.deepEqual(plan({secondary:undefined}).files,[])
  const before=snapshot(unit)
  assert.match(recheck(before,unit),/No version change/)
  assert.match(recheck(before,{...unit,id:'other'}),/Reconnect the same/)
  assert.match(recheck(before,{...unit,model:'DD'}),/Reconnect the same/)
  assert.match(recheck(before,{...unit,pendingUpdates:undefined}),/incomplete/)
  assert.match(recheck(before,{...unit,pendingUpdates:1}),/pending/)
  assert.match(recheck(before,{...unit,firmware:'6.1.0'}),/decreased/)
  unit.secondary='8.0.0'
  assert.match(recheck(before,unit),/Version change detected/)
  assert.match(recheck({...before,board:1},{...unit,board:2}),/Hardware details changed/)
}
assert.match(updatePlan({model:'D2',firmware:'7.0.99',secondary:'7.1.86',pendingUpdates:0},'D2').detail,/no update.*Nordic \+ ST/)
assert.equal(updatePlan({model:'BB',firmware:'4.60'},'BB').files.length,0)
assert.equal(updatePlan(undefined,'Q5').files.length,0)

// Each retry requests only missing information. Use a virtual clock, no radio.
const clock=globalThis.setTimeout
try{
  const timers=[],writes=[],done=[]
  globalThis.setTimeout=(fn,ms)=>{assert.equal(ms,2000);timers.push(fn)}
  const r={model:'D2',firmware:'7.0.101',readVersions:full=>assert.ok(full),send:command=>writes.push(command)}
  readForUpdate(r,()=>true,ok=>done.push(ok))
  timers.shift()()
  r.secondary='7.1.86'
  for(let i=0;i<4;i++)timers.shift()()
  assert.deepEqual(writes,[cmd.secondary,...Array(4).fill(cmd.pendingUpdates)])
  assert.deepEqual(done,[false])
  assert.equal(timers.length,0)
  readForUpdate(r,()=>false,()=>assert.fail('read survived disconnection'))
  timers.shift()()
  assert.equal(writes.length,5)
  r.pendingUpdates=0
  readForUpdate(r,()=>true,ok=>done.push(ok))
  timers.shift()()
  assert.deepEqual(done,[false,true])
}finally{globalThis.setTimeout=clock}

let receive
const transport=new WindowsTransport({
  addEventListener:(_,callback)=>{receive=callback},
  postMessage:({n})=>receive({data:{n,archive:'verified'}})
})
assert.equal(await transport.call('firmwareFile'),'verified')
assert.equal(await transport.call('endScan'),undefined)
const bad={name:'test.bin',size:237568,arrayBuffer:()=>new ArrayBuffer(237568)}
assert.equal((await inspectPackages([bad],'Q5',webcrypto.subtle)).complete,false)
assert.equal(await savePackages({},packagesFor('D2'),'D2',()=>false),undefined)
await assert.rejects(savePackages({},packagesFor('Q5'),'D2'),/Wrong model/)
console.log('PASS firmware selection, retry limits, before and after comparisons and Windows archive replies')

// Optional local integration run. No vendor files are stored in the repository.
if(process.env.DROID_ARCHIVES){
  const load=async p=>readFile(join(process.env.DROID_ARCHIVES,p.File))
  const local=async p=>{
    const bytes=await load(p)
    return {name:'renamed',size:bytes.length,arrayBuffer:()=>bytes}
  }
  for(const model of ['D2','Q5','GB','BB']){
    const files=packagesFor(model),calls=[]
    const native={async call(op,{id}){
      assert.equal(op,'firmwareFile')
      calls.push(id)
      return (await load(files.find(p=>p.File===id))).toString('base64')
    }}
    const report=await savePackages(native,files,model,undefined,webcrypto.subtle)
    assert.deepEqual(calls,files.map(p=>p.File))
    assert.match(report,/Complete archive match/)
    if(model==='BB'){assert.match(report,/V1Robot/);continue}
    assert.match(report,/116 pages/)
    const planned={D2:64,Q5:63,GB:62}[model]
    assert.ok(report.includes(planned+' planned · '+(116-planned)+' blank pages skipped'))
    assert.match(report,/crc.dat · 14 bytes/)
    assert.ok(report.includes(({D2:'700 groups of 240 bytes + 80',Q5:'698 groups of 240 bytes + 200',GB:'584 groups of 240 bytes + 100'})[model]))
    calls.length=0
    await savePackages(native,[files[1]],model,undefined,webcrypto.subtle)
    assert.deepEqual(calls,[files[1].File])
    const st=await local(files[1])
    const inspect=(list,required)=>inspectPackages(list,model,webcrypto.subtle,required)
    assert.ok((await inspect([st],[files[1]])).complete)
    assert.equal((await inspect([st])).complete,false)
    assert.equal((await inspect([st,st],[files[1]])).complete,false)
    assert.equal((await inspect([await local(packagesFor('BB')[0])],[files[1]])).complete,false)
  }
  console.log('PASS all seven local archives, ST-only selection, duplicate and wrong-model rejection')
}
