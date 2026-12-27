// The platform boundary. Each adapter accepts calls and emits ordered events.
// See docs/PORTING.md for the lifecycle and watchdog requirements.
import {Decoder, frame, floatBytes} from './protocol.js'
import {legacyReply} from './legacy.js'

export class WindowsTransport {
  serial=0
  pending=new Map()
  constructor(bridge=globalThis.chrome?.webview) {
    this.bridge=bridge
    bridge?.addEventListener('message',({data:msg})=>{
      if (!msg || typeof msg!=='object')return
      if (msg.kind) {
        if(msg.kind==='lost'){
          for(const [n,p] of this.pending){
            if(p.id!==msg.id || p.op==='close')continue
            clearTimeout(p.timer)
            this.pending.delete(n)
            p.reject(Error(msg.reason||'Bluetooth connection lost.'))
          }
        }
        return this.event?.(msg)
      }
      const pending=this.pending.get(msg.n)
      if (!pending) return
      this.pending.delete(msg.n)
      clearTimeout(pending.timer)
      if (msg.error) pending.reject(Error(msg.error))
      else pending.resolve()
    })
  }
  call(op, params={}) {
    if (!this.bridge) return Promise.reject(Error('Open DroidDeck.exe to use Windows Bluetooth, or try demo mode.'))
    return new Promise((resolve,reject)=>{
      const n=++this.serial
      const timer=setTimeout(()=>{
        this.pending.delete(n)
        reject(Error('Bluetooth operation timed out. Reconnect the droid.'))
      },op==='connect'?23000:op==='firmwareFile'?30000:5000)
      this.pending.set(n,{resolve,reject,timer,id:params.id,op})
      try { this.bridge.postMessage({n,op,...params}) }
      catch(e){clearTimeout(timer);this.pending.delete(n);reject(e)}
    })
  }
}

// Simulates packet responses and odometry, including fragmented notifications.
// This adapter has no access to the native Bluetooth bridge.
export class DemoTransport {
  robots=new Map()
  async call(op,{id,packet,model}={}) {
    if(op==='connect') {
      this.robots.set(id,{model,head:0,stance:2,volume:128,x:0,y:0,yaw:0,speed:0})
      return
    }
    const r=this.robots.get(id)
    if (!r) return
    if (op==='close') {
      clearInterval(r.stream)
      this.robots.delete(id)
      return
    }
    const reply=bytes=>{
      if (this.robots.get(id)!==r) return
      this.event({kind:'rx',id,data:bytes.slice(0,4)})
      this.event({kind:'rx',id,data:bytes.slice(4)})
    }
    if(r.model==='DD'){
      if(packet[2]===1 && packet.length===4)this.event({kind:'rx',id,data:[35,0,129,64]})
      r.packet=packet
      return
    }
    if(packet[0]===255) {
      const [, ,did,cid,seq,,...data]=packet
      if(did===2 && cid===48) {r.speed=data[0]/380*(data[4]?-1:1);r.yaw=data[1]*256+data[2]}
      if(did===2 && cid===19){r.x=0;r.y=0}
      if(did===2 && cid===17) {
        clearInterval(r.stream)
        if(data[5])r.stream=setInterval(()=>{
          const vx=Math.sin(r.yaw*Math.PI/180)*r.speed,vy=Math.cos(r.yaw*Math.PI/180)*r.speed
          r.x+=vx/5;r.y+=vy/5
          const body=[3,0,11,...[r.yaw,r.x*100,r.y*100,vx*1000,vy*1000].flatMap(n=>[(n>>8)&255,n&255])]
          reply([255,254,...body,255-(body.reduce((a,b)=>a+b)&255)])
        },200)
      }
      const outV1=did===0&&cid===2?[1,30,1,4,63,0x48,0,0]:did===0&&cid===32?[1,2,1,147,0,0,0,0]:[]
      return setTimeout(()=>reply(legacyReply(seq,outV1)),14)
    }
    const [{did,cid,seq,data}]=new Decoder().push(packet)
    let out=[]
    switch(did*100+cid) {
      case 1700: out=[0,1,0,2,1,3]; break
      case 1701: out=[0,2,0,0,0,5]; break
      case 1703: out=[0]; break
      case 1723: setTimeout(()=>reply(frame([17,24,0,7,0,1,0,86],255,8)),32); break
      case 1904: out=[3]; break
        case 1923: out=[1]; break
      case 1903: out=[1,147]; break
      case 2609: out=[r.volume]; break
      case 2608: r.volume=data[0]; break
      case 2320: out=floatBytes(r.head); break
      case 2337: out=[r.stance]; break
      case 2313: r.stance=data[0]; break
      case 2315: r.head=new DataView(Uint8Array.from(data).buffer).getFloat32(0); break
      case 2206: r.yaw=0; break
      case 2207: r.speed=data[0]/380*(data[3]?-1:1); r.yaw=data[1]*256+data[2]; break
      case 2419: r.x=0; r.y=0; break
      case 2400:
        clearInterval(r.stream)
        if(data[1]) r.stream=setInterval(()=>{
          const vx=Math.sin(r.yaw*Math.PI/180)*r.speed, vy=Math.cos(r.yaw*Math.PI/180)*r.speed
          r.x+=vx/5; r.y+=vy/5
          reply(frame([24,2,...[r.yaw,r.x,r.y,vx,vy].flatMap(floatBytes)],255,8))
        },200)
        break
    }
    setTimeout(()=>reply(frame([did,cid,0,...out],seq,9)),14)
  }
}
