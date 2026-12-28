// Adapter for a future Capacitor shell. Inject BleClient from
// @capacitor-community/bluetooth-le at the mobile entry point.
const v1=suffix=>'22bb746f-'+suffix+'-7554-2d6f-726568705327'
const v2=prefix=>prefix+'-574f-4f20-5370-6865726f2121'
const view=bytes=>new DataView(Uint8Array.from(bytes).buffer)
const ascii=text=>Array.from(new TextEncoder().encode(text))
export const modeService=v2('00020001'),modeCharacteristic=v2('00020004')
export const hasModeRead=model=>['D2','Q5','GB'].includes(model)
export const profiles={
  depot:{service:'09b600a0-3e42-41fc-b474-e9c0c8f0c801',tx:'09b600b1-3e42-41fc-b474-e9c0c8f0c801',rx:'09b600b0-3e42-41fc-b474-e9c0c8f0c801',init:[]},
  classic:{service:v1('2ba0'),tx:v1('2ba1'),rx:v1('2ba6'),init:[
    [v1('2bb0'),v1('2bbd'),ascii('011i3')],[v1('2bb0'),v1('2bb2'),[7]],[v1('2bb0'),v1('2bbf'),[1]]
  ]},
  modern:{service:v2('00010001'),tx:v2('00010002'),rx:v2('00010002'),init:[
    [v2('00020001'),v2('00020005'),ascii('usetheforce...band')]
  ]}
}
export class MobileTransport {
  devices=new Map()
  event=()=>{}
  constructor(client){this.client=client}
  async scan() {
    await this.endScan()
    if(!this.ready) {await this.client.initialize();this.ready=true}
    this.scanning=true
    await this.client.requestLEScan({},result=>{
      let name=result.localName||result.device.name||''
      const data=result.manufacturerData?.[0x0183]
      const depotAd=data?.byteLength===6&&data.getUint8(0)===3&&data.getUint8(1)===4
      if(depotAd||name.toUpperCase()==='DROID'||result.uuids?.includes(profiles.depot.service))name='DD-'+result.device.deviceId.replace(/[^0-9a-f]/gi,'').slice(-4)
      if(this.scanning&&/^(D2|Q5|BB|GB|DD)-/i.test(name))
        this.event({kind:'found',id:result.device.deviceId,name,rssi:result.rssi})
      if(this.scanning&&depotAd)this.event({kind:'personality',id:result.device.deviceId,data:Array.from(new Uint8Array(data.buffer,data.byteOffset,6))})
    })
    this.timer=setTimeout(async()=>{
      await this.endScan()
      this.event({kind:'scanEnd'})
    },12000)
  }
  async endScan(){
    clearTimeout(this.timer)
    if(this.scanning) {
      this.scanning=false
      await this.client.stopLEScan().catch(()=>{})
    }
  }
  async connect(id,model,inspect=false) {
    if(this.scanning){await this.endScan();this.event({kind:'scanEnd'})}
    if(this.devices.has(id))throw Error('Connection busy.')
    const profile=model==='DD'?profiles.depot:model==='BB'?profiles.classic:profiles.modern
    const device={profile,id,chain:Promise.resolve(),inspect}
    this.devices.set(id,device)
    try {
      await this.client.connect(id,()=>{
        if(this.devices.get(id)!==device)return
        clearTimeout(device.timer)
        this.devices.delete(id)
        if(!inspect)this.event({kind:'lost',id,reason:'Bluetooth connection lost.'})
      })
      if(inspect){
        try{
          const value=await this.client.read(id,modeService,modeCharacteristic)
          if(this.devices.get(id)!==device)throw Error('Bluetooth session ended.')
          return Array.from(new Uint8Array(value.buffer,value.byteOffset,value.byteLength))
        }finally{if(this.devices.get(id)===device)await this.close(id)}
      }
      const services=await this.client.getServices(id)
      device.writable=new Set(services.flatMap(s=>s.characteristics.filter(c=>c.properties.write).map(c=>c.uuid.toLowerCase())))
      for(const [service,characteristic,bytes] of profile.init)await this.write(device,service,characteristic,bytes)
      await this.client.startNotifications(id,profile.service,profile.rx,data=>{
        if(this.devices.get(id)===device)
          this.event({kind:'rx',id,data:Array.from(new Uint8Array(data.buffer,data.byteOffset,data.byteLength))})
      })
    } catch(e){if(this.devices.get(id)===device)await this.close(id);throw e}
  }
  write(device,service,characteristic,bytes) {
    const method=device.writable.has(characteristic)?'write':'writeWithoutResponse'
    return this.client[method](device.id,service,characteristic,view(bytes))
  }
  send(device,packet) {
    const {service,tx}=device.profile
    const op=device.chain.then(async()=>{
      for(let offset=0;offset<packet.length;offset+=20)
        await this.write(device,service,tx,packet.slice(offset,offset+20))
    })
    device.chain=op.catch(()=>{})
    return op
  }
  async brake(device) {
    const packets=device.fallback||[]
    clearTimeout(device.timer)
    device.fallback=null
    for(const packet of packets)await this.send(device,packet).catch(()=>{})
  }
  async close(id) {
    const device=this.devices.get(id)
    if(!device)return
    await this.brake(device)
    this.devices.delete(id)
    await this.client.disconnect(id).catch(()=>{})
  }
  async suspend() {
    this.event({kind:'blur'})
    await Promise.all([...this.devices.values()].map(d=>this.brake(d)))
  }
  async call(op,{id,model,packet,clear,fallback,duration}={}) {
    if(op==='scan')return this.scan()
    if(op==='endScan')return this.endScan()
    if(op==='inspectMode'){
      if(!hasModeRead(model))throw Error('Unsupported droid.')
      return this.connect(id,model,true)
    }
    if(op==='connect')return this.connect(id,model)
    if(op==='close')return this.close(id)
    const device=this.devices.get(id)
    if(!device||device.inspect||op!=='write')throw Error('Connection closed.')
    if(fallback) {
      clearTimeout(device.timer)
      device.fallback=fallback
      device.timer=setTimeout(()=>{
        this.brake(device)
        this.event({kind:'timeout',id})
      },duration||850)
    }
    await this.send(device,packet)
    if(clear){clearTimeout(device.timer);device.fallback=null}
  }
}
