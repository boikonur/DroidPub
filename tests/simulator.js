import {Decoder, frame, floatBytes} from '../app/protocol.js'
import {legacyReply} from '../app/legacy.js'

// Simulates packet responses and odometry, including fragmented notifications.
// This adapter has no access to the native Bluetooth bridge.
export class SimulatedTransport {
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
      clearTimeout(r.animation)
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
      case 2305:
        clearTimeout(r.animation)
        r.animation=setTimeout(()=>reply(frame([23,17,...data],255,8)),900)
        break
      case 2343: clearTimeout(r.animation); break
      case 2345: r.trophy=data[0]; break
      case 2346: out=[r.trophy??0]; break
      case 2347: r.peer=data[0]; break
      case 2348: out=[r.peer??0]; break
      case 2320: out=floatBytes(r.head); break
      case 2337: out=[r.stance]; break
      case 2313: r.stance=data[0]||2; break // Simulate a return to two legs after STOP.
      case 2315: r.head=new DataView(Uint8Array.from(data).buffer).getFloat32(0); break
      case 2206: r.yaw=0; break
      case 2207: r.speed=data[0]/380*(data[3]?-1:1); r.yaw=data[1]*256+data[2]; break
      case 2419: r.x=0; r.y=0; break
      case 2412: r.extra=data[0]===7&&data[1]===128; break
      case 2400:
        clearInterval(r.stream)
        if(data[4]===7&&data[5]===0xe0&&data[6]===0x78&&r.extra){
          let i=0
          r.stream=setInterval(()=>{
            const t=++i/10
            const sample=[12*Math.sin(t),8*Math.sin(2*t),25*Math.cos(t),
              .14*Math.sin(2*t),-.21*Math.sin(t),.98, .28,.67,0,0,r.head,
              12*Math.cos(t),16*Math.cos(2*t),-25*Math.sin(t)]
            reply(frame([24,2,...sample.flatMap(floatBytes)],255,0))
          },data[1])
          break
        }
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
