import {MobileTransport,profiles,modeService,modeCharacteristic} from './mobile.js'

// The chooser grants origin-scoped access. Keep device handles in this tab only.
const prefixes=['D2-','Q5-','BB-','GB-','DD-']
export const chooserOptions={
  filters:[...prefixes.map(namePrefix=>({namePrefix})),{name:'DROID'},{services:[profiles.depot.service]},
    {manufacturerData:[{companyIdentifier:0x0183}]}],
  optionalManufacturerData:[0x0183],
  optionalServices:[...new Set(Object.values(profiles).flatMap(p=>[p.service,...p.init.map(([service])=>service)]))]
}
function deviceName(device){
  const name=(device.name||'').trim().toUpperCase()
  if(/^(D2|Q5|BB|GB|DD)-[A-Z0-9_-]+$/.test(name))return name
  // Depot units may advertise only their service or manufacturer data.
  // Require the Depot GATT profile before sending any initialization packets.
  if(name && name!=='DROID' && !name.startsWith('DROID ') && !name.startsWith('DD '))throw Error('Unrecognized droid name.')
  return 'DD-'+(device.id.replace(/[^a-z0-9]/gi,'').slice(-6).toUpperCase()||'DROID')
}

export class WebBluetoothTransport extends MobileTransport {
  browser=true
  grants=new Map()
  scanId=0
  constructor(api=globalThis.navigator?.bluetooth,secure=globalThis.isSecureContext){
    super()
    this.api=api
    this.unavailable=!secure?'Bluetooth requires HTTPS or localhost.':
      !api?.requestDevice?'Web Bluetooth is unavailable. Use Chrome or Edge on Windows, or Chrome on Android.':''
  }
  async scan(){
    if(this.unavailable)throw Error(this.unavailable)
    this.stopWatch()
    const ticket=++this.scanId
    try {
      // No await before requestDevice: the picker requires an active user gesture.
      const device=await this.api.requestDevice(chooserOptions)
      if(ticket!==this.scanId)return
      const name=deviceName(device)
      this.grants.set(device.id,{device,name})
      this.event({kind:'found',id:device.id,name})
      if(name.startsWith('DD-'))this.watchChip(device)
      this.event({kind:'scanEnd',reason:this.devices.has(device.id)?'Already connected.':'Selected '+name+'. Press Connect to wake it.'})
    } catch(e){
      if(ticket!==this.scanId)return
      if(e.name==='NotFoundError')this.event({kind:'scanEnd',reason:'No droid selected. Choose a device to try again.'})
      else throw Error(e.name==='SecurityError'?'Bluetooth permission blocked. Open this page directly and allow Bluetooth.':e.message)
    }
  }
  // Advertisement events are optional. A missing grant must never block GATT.
  watchChip(device){
    if(!device.watchAdvertisements)return
    const controller=new AbortController()
    const listener=e=>{
      const view=e.manufacturerData?.get(0x0183)
      if(!view||view.byteLength!==6||view.getUint8(0)!==3||view.getUint8(1)!==4)return
      this.event({kind:'personality',id:device.id,data:Array.from(new Uint8Array(view.buffer,view.byteOffset,6))})
      cleanup()
    }
    const cleanup=()=>{
      if(this.unwatch!==cleanup)return
      this.unwatch=null
      clearTimeout(timer)
      device.removeEventListener('advertisementreceived',listener)
      controller.abort()
    }
    const timer=setTimeout(cleanup,10000)
    this.unwatch=cleanup
    device.addEventListener('advertisementreceived',listener)
    try {Promise.resolve(device.watchAdvertisements({signal:controller.signal})).catch(cleanup)}
    catch {cleanup()}
  }
  stopWatch(){this.unwatch?.()}
  async endScan(){this.scanId++;this.stopWatch()}
  current(d){
    if(this.devices.get(d.id)!==d)throw Error('Bluetooth session ended.')
  }
  async bounded(d,op,ms=4500){
    this.current(d)
    let timer
    try {
      const result=await Promise.race([op(),new Promise((_,reject)=>{
        timer=setTimeout(()=>reject(Error('Bluetooth timed out. Reconnect the droid.')),ms)
      })])
      this.current(d)
      return result
    } finally {clearTimeout(timer)}
  }
  release(d,disconnect=true){
    if(this.devices.get(d.id)!==d)return
    clearTimeout(d.timer)
    this.devices.delete(d.id)
    d.device.removeEventListener('gattserverdisconnected',d.lost)
    d.rx?.removeEventListener('characteristicvaluechanged',d.notify)
    if(disconnect)try{d.device.gatt.disconnect()}catch{}
  }
  async connect(id,model,inspect=false){
    const grant=this.grants.get(id)
    if(!grant||grant.name.slice(0,2)!==model)throw Error('Select this droid in the Bluetooth chooser first.')
    if(this.devices.has(id))throw Error('Already connecting.')
    const {device}=grant
    const profile=model==='DD'?profiles.depot:model==='BB'?profiles.classic:profiles.modern
    const d={id,device,profile,chain:Promise.resolve(),inspect}
    this.devices.set(id,d)
    d.lost=()=>{
      if(this.devices.get(id)!==d)return
      this.release(d,false)
      if(!inspect)this.event({kind:'lost',id,reason:'Bluetooth connection lost. Reconnect when the droid is nearby.'})
    }
    device.addEventListener('gattserverdisconnected',d.lost)
    try{
      const server=await this.bounded(d,()=>device.gatt.connect().then(s=>{
        if(!this.devices.has(id))s.disconnect()
        return s
      }),12000)
      const services=new Map()
      const characteristic=async(service,uuid)=>{
        if(!services.has(service))services.set(service,await this.bounded(d,()=>server.getPrimaryService(service)))
        return this.bounded(d,()=>services.get(service).getCharacteristic(uuid))
      }
      if(inspect){
        const c=await characteristic(modeService,modeCharacteristic)
        const value=await this.bounded(d,()=>c.readValue())
        this.release(d)
        return Array.from(new Uint8Array(value.buffer,value.byteOffset,value.byteLength))
      }
      for(const [service,uuid,bytes] of profile.init){
        const c=await characteristic(service,uuid)
        await this.writeValue(d,c,Uint8Array.from(bytes))
      }
      d.tx=await characteristic(profile.service,profile.tx)
      d.rx=profile.tx===profile.rx?d.tx:await characteristic(profile.service,profile.rx)
      if(!d.rx.properties.notify&&!d.rx.properties.indicate)throw Error('The droid does not support Bluetooth notifications.')
      d.notify=e=>{
        if(this.devices.get(id)!==d)return
        const v=e.target.value
        this.event({kind:'rx',id,data:Array.from(new Uint8Array(v.buffer,v.byteOffset,v.byteLength))})
      }
      d.rx.addEventListener('characteristicvaluechanged',d.notify)
      await this.bounded(d,()=>d.rx.startNotifications())
    }catch(e){
      this.release(d)
      throw Error('Could not connect. Close other droid apps and retry. '+e.message)
    }
  }
  writeValue(d,c,bytes){
    return this.bounded(d,()=>{
      if(c.properties.write&&c.writeValueWithResponse)return c.writeValueWithResponse(bytes)
      if(c.properties.writeWithoutResponse&&c.writeValueWithoutResponse)return c.writeValueWithoutResponse(bytes)
      if((c.properties.write||c.properties.writeWithoutResponse)&&c.writeValue)return c.writeValue(bytes)
      throw Error('Bluetooth characteristic is not writable.')
    },1800)
  }
  // MobileTransport serializes packets, chunks writes and arms the motion deadline.
  async write(d,service,uuid,bytes){
    this.current(d)
    try{await this.writeValue(d,d.tx,Uint8Array.from(bytes))}
    catch(e){
      if(this.devices.get(d.id)===d){
        this.release(d)
        this.event({kind:'lost',id:d.id,reason:'Bluetooth write failed. '+e.message})
      }
      throw e
    }
  }
  async close(id){
    const d=this.devices.get(id)
    if(!d)return
    try{await this.brake(d)}finally{this.release(d)}
  }
  async call(op,args){
    if(op==='firmwareFile')throw Error('Use the Windows app to download and verify firmware.')
    return super.call(op,args)
  }
}
