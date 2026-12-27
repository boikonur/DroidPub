// BB-8 uses Sphero API v1.2. Translate the controller's operations at the
// wire boundary so steering, cancellation and timing stay shared.
import {floatBytes,number16} from './protocol.js'
const check=data=>255-(data.reduce((a,b)=>a+b,0)&255)
export function v1frame([d,c,...payload],seq) {
  let command
  switch(d*100+c) {
    case 1700: command=[0,2];break
    case 1913: command=[0,1];break
    case 1904: command=[0,32];break
    case 1901: command=[0,34,0,0,0,0,0];break
    case 2206: command=[2,1,0,0];break
    case 2207: command=[2,48,...payload.slice(0,3),payload[4]??(payload[0]?1:0),payload[3]];break
    case 2614: command=[2,32,...payload.slice(2,5)];break
    case 2625: command=[2,32,0,0,0];break
    case 2633: command=[2,33,payload[0]];break
    case 2417: command=[2,18,...payload];break
    case 2419: command=[2,19,1,0,0,0,0,0,0];break
    case 2400: {
      const on=!!payload[1]
      command=[2,17,0,80,0,1,0,on?1:0,0,0,0,on?13:0,on?128:0,0,0]
      break
    }
    default: throw Error('Unsupported BB-8 command')
  }
  const [did,cid,...data]=command
  const body=[did,cid,seq,data.length+1,...data]
  return [255,255,...body,check(body)]
}
export function legacyReply(seq,data=[]) {
  const b=[0,seq,data.length+1,...data]
  return [255,255,...b,check(b)]
}
export class V1Decoder {
  bytes=[]
  sent=new Map()
  track(command,seq) {this.sent.set(seq,command)}
  push(chunk) {
    this.bytes.push(...chunk)
    const b=this.bytes, packets=[]
    while(b.length>=5) {
      if(b[0]!==255||(b[1]!==255&&b[1]!==254)){b.shift();continue}
      const response=b[1]===255, length=response?b[4]:number16(b.slice(3,5))
      if(!length||length>512){b.shift();continue}
      if(b.length<5+length)break
      const packet=b.splice(0,5+length)
      if(check(packet.slice(2))!==0) continue
      const data=packet.slice(5,-1)
      if(response) {
        const seq=packet[3], command=this.sent.get(seq)
        if(!command)continue
        this.sent.delete(seq)
        const [did,cid]=command
        packets.push({did,cid,seq,data,response,error:packet[2]})
      } else if(packet[2]===7) packets.push({did:24,cid:18,data})
      else if(packet[2]===3&&data.length>=10) {
        const v=new DataView(Uint8Array.from(data).buffer)
        const values=[v.getInt16(0),v.getInt16(2)/100,v.getInt16(4)/100,v.getInt16(6)/1000,v.getInt16(8)/1000]
        packets.push({did:24,cid:2,data:values.flatMap(floatBytes)})
      }
    }
    return packets
  }
}
