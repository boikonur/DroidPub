import assert from 'node:assert/strict'
import {WebBluetoothTransport,chooserOptions} from '../app/webble.js'
import {cmd,frame} from '../app/protocol.js'
import {profiles,MobileTransport,modeService,modeCharacteristic} from '../app/mobile.js'

const delay=ms=>new Promise(r=>setTimeout(r,ms))
function fakeDevice(name,withResponse=true){
  const device=Object.assign(new EventTarget(),{name,id:name+'-123456',writes:[]})
  device.gatt={
    connected:false,
    async connect(){this.connected=true;return this},
    disconnect(){
      this.connected=false
      device.dispatchEvent(new Event('gattserverdisconnected'))
    },
    async getPrimaryService(service){
      assert.ok(chooserOptions.optionalServices.includes(service))
      return {async getCharacteristic(uuid){
        const c=new EventTarget()
        c.properties={write:withResponse,writeWithoutResponse:!withResponse,notify:true}
        c.startNotifications=async()=>{device.rx=c}
        c[withResponse?'writeValueWithResponse':'writeValueWithoutResponse']=async bytes=>{
          assert.ok(device.gatt.connected)
          device.writes.push({service,uuid,bytes:[...new Uint8Array(bytes.buffer,bytes.byteOffset,bytes.byteLength)]})
        }
        return c
      }}
    }
  }
  return device
}
assert.equal(chooserOptions.optionalServices.length,5)
{
  const raw=new DataView(Uint8Array.from([9,19,0,0,0,4,0,2,2,8]).buffer,1,8)
  const expected=[19,0,0,0,4,0,2,2]
  const device=fakeDevice('Q5-TEST')
  const args={id:device.id,model:'Q5'}
  const host=new WebBluetoothTransport({requestDevice:async()=>device},true)
  let deny=false,reads=0
  device.gatt.getPrimaryService=async service=>{
    assert.equal(service,modeService)
    return {getCharacteristic:async uuid=>{
      assert.equal(uuid,modeCharacteristic)
      return {async readValue(){reads++;if(deny)throw Error('Read denied');return raw}}
    }}
  }
  await assert.rejects(host.call('inspectMode',args),/chooser/)
  await host.call('scan')
  for(const model of ['BB','DD','GB'])await assert.rejects(host.call('inspectMode',{...args,model}))
  assert.equal(reads,0)
  assert.deepEqual(await host.call('inspectMode',args),expected)
  assert.equal(device.gatt.connected,false)
  deny=true
  await assert.rejects(host.call('inspectMode',args),/Read denied/)
  assert.equal(reads,2)
  assert.equal(device.gatt.connected,false)
  assert.equal(host.devices.size,0)
  assert.deepEqual(device.writes,[])
  const actions=[]
  const client=new MobileTransport({
    async connect(id){actions.push('connect')},
    async read(id,s,c){assert.equal(s,modeService);assert.equal(c,modeCharacteristic);actions.push('read');return raw},
    async disconnect(id){actions.push('disconnect')}
  })
  await assert.rejects(client.call('inspectMode',{...args,model:'BB'}))
  assert.deepEqual(await client.call('inspectMode',args),expected)
  assert.deepEqual(actions,['connect','read','disconnect'])
  console.log('PASS isolated application mode checks, denied read, no wake, writes or notifications')
}
for(const [model,profile] of Object.entries({D2:profiles.modern,Q5:profiles.modern,GB:profiles.modern,BB:profiles.classic,DD:profiles.depot})){
  const device=fakeDevice(model==='DD'?'DROID':model+'-TEST',model!=='BB'&&model!=='DD')
  const {id}=device
  const events=[]
  const host=new WebBluetoothTransport({requestDevice:async options=>{
    assert.ok(options.filters.some(f=>f.name===device.name||f.namePrefix&&device.name.startsWith(f.namePrefix)))
    return device
  }},true)
  host.event=e=>events.push(e)
  await host.call('scan')
  assert.equal(events[0].name.slice(0,2),model)
  assert.equal(events[1].kind,'scanEnd')
  assert.equal(device.gatt.connected,false)
  await host.call('connect',{id,model})
  assert.deepEqual(device.writes,profile.init.map(([service,uuid,bytes])=>({service,uuid,bytes})))
  if(model==='D2'||model==='Q5'){
    // Patrol expects yaw (standard bit 16), locator XY and velocity XY.
    for(const on of [true,false]){
      await host.call('write',{id,packet:frame(cmd.stream(on),7)})
      const expected=on?[24,0,0,200,0,0,1,0,120]:[24,0,0,0,0,0,0,0,0]
      assert.deepEqual(device.writes.at(-1).bytes,frame(expected,7))
    }
  }
  device.rx.value=new DataView(Uint8Array.from([0,2,3,4]).buffer,1,2)
  device.rx.dispatchEvent(new Event('characteristicvaluechanged'))
  assert.deepEqual(events.at(-1),{id,kind:'rx',data:[2,3]})
  await host.call('write',{id,packet:Array(45).fill(42),fallback:[[0],[1]],duration:25})
  assert.deepEqual(device.writes.slice(-3).map(w=>w.bytes.length),[20,20,5])
  assert.equal(device.writes.at(-1).uuid,profile.tx)
  await delay(55)
  assert.deepEqual(device.writes.slice(-2).map(w=>w.bytes),[[0],[1]])
  assert.equal(events.at(-1).kind,'timeout')
  await host.call('write',{id,packet:[9],fallback:[[0]]})
  await host.call('close',{id})
  assert.deepEqual(device.writes.at(-1).bytes,[0])
  assert.equal(device.gatt.connected,false)
  assert.ok(!events.some(e=>e.kind==='lost'))
  const old=device.rx
  await host.call('connect',{id,model})
  old.dispatchEvent(new Event('characteristicvaluechanged'))
  assert.equal(events.at(-1).kind,'timeout')
  device.gatt.disconnect()
  assert.equal(events.at(-1).kind,'lost')
  assert.equal(host.devices.size,0)
  await assert.rejects(host.call('write',{id,packet:[1]}),/closed/)
}
const cancel=new WebBluetoothTransport({requestDevice:async()=>{throw Object.assign(Error(),{name:'NotFoundError'})}},true)
let result
cancel.event=e=>{result=e}
await cancel.call('scan')
assert.match(result.reason,/No droid selected/)
await assert.rejects(new WebBluetoothTransport({},true).scan(),/unavailable/)
await assert.rejects(new WebBluetoothTransport({},false).scan(),/HTTPS/)
const bad=fakeDevice('Q5-ERROR')
bad.gatt.getPrimaryService=async()=>{throw Error('Missing service')}
const host=new WebBluetoothTransport({requestDevice:async()=>bad},true)
await host.scan()
await assert.rejects(host.connect(bad.id,'Q5'),/Missing service/)
assert.equal(host.devices.size,0)
assert.equal(bad.gatt.connected,false)
let resolvePicker
const late=new WebBluetoothTransport({requestDevice:()=>new Promise(r=>{resolvePicker=r})},true)
const selection=late.scan()
await late.endScan()
resolvePicker(bad)
await selection
assert.equal(late.grants.size,0)
console.log('PASS  Web Bluetooth selection, five profiles, GATT setup, chunking, watchdog, disconnect, reconnect and cleanup')
