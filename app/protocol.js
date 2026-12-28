/** Portable Sphero v2 codec for single-processor D2/Q5, no platform APIs. */
const ESC = 0xab, START = 0x8d, END = 0xd8
const escapes = new Map([[ESC,0x23], [START,5], [END,0x50]])
const decoded = new Map([...escapes].map(([a,b])=>[b,a]))
const sum = bytes => bytes.reduce((a,b)=>(a+b)&255,0)

export function frame(command, seq, flags=0x0a) {
  const [did,cid,...payload] = command
  const body = [flags,did,cid,seq,...payload]
  body.push(255-sum(body))
  const out = [START]
  for (const b of body) {
    if (!Number.isInteger(b) || b<0 || b>255) throw Error('Invalid byte')
    if (escapes.has(b)) out.push(ESC,escapes.get(b))
    else out.push(b)
  }
  return [...out, END]
}

export class Decoder {
  buffer = null
  escaped = false
  push(bytes) {
    const packets = []
    for (let b of bytes) {
      if (b === START) { this.buffer=[]; this.escaped=false; continue }
      const data = this.buffer
      if (!data) continue
      if (this.escaped) {
        this.escaped=false
        if (!decoded.has(b)) { this.buffer=null; continue }
        b=decoded.get(b)
      } else if (b===ESC) {
        this.escaped=true
        continue
      } else if (b===END) {
        this.buffer=null
        const flags=data[0], offset=1+Number(!!(flags&16))+Number(!!(flags&32))
        const response=!!(flags&1)
        if (data.length < offset+4+Number(response) || sum(data)!==255 || flags&128) continue
        const [did,cid,seq] = data.slice(offset)
        packets.push({did,cid,seq,response,error:response?data[offset+3]:0,
          data:data.slice(offset+3+Number(response),-1)})
        continue
      }
      if (data.length>=2048) this.buffer=null
      else data.push(b)
    }
    return packets
  }
}

export const clamp = (x,lo,hi) => Math.min(hi,Math.max(lo,x))
export const degrees = value => ((Math.round(value)%360)+360)%360
const byte = x => clamp(Math.round(x),0,255)
const word = n => [n>>8,n&255]
export const number16 = bytes => (bytes[0]<<8) + bytes[1]
export function floatBytes(value) {
  const buf = new ArrayBuffer(4)
  new DataView(buf).setFloat32(0,value)
  return Array.from(new Uint8Array(buf))
}
export function floats(bytes) {
  const view=new DataView(Uint8Array.from(bytes).buffer)
  return Array.from({length:Math.floor(bytes.length/4)},(_,i)=>view.getFloat32(i*4))
}
export const cmd = {
  firmware:[17,0], boot:[17,1], board:[17,3],secondary:[17,23],
  secondaryBoot:[17,36],pendingUpdates:[29,13],sku:[17,40],
  wake:[19,13], sleep:[19,1], deepSleep:[19,0], battery:[19,4], voltageState:[19,23], voltage:[19,3], volume:[26,9],
  queryHead:[23,20], queryLegs:[23,37], aim:[22,6], stopAnimation:[23,43],
  stopAudio:[26,10], defaultLights:[26,25], resetLocator:[24,19],
  roll:(speed,heading,reverse=false)=>[22,7,byte(speed),...word(degrees(heading)),Number(reverse)],
  head:angle=>[23,15,...floatBytes(clamp(angle,-160,180))],
  legs:stance=>[23,13,stance],
  reaction:id=>[23,5,...word(id)],
  idle:on=>[23,44,Number(on)],
  sound:(id,mode=0)=>[26,7,...word(id),mode],
  setVolume:level=>[26,8,byte(level)],
  lights:(front,back,logic,holo)=>[26,14,0,255,...[...front,logic,...back,holo].map(byte)],
  stream:on=>[24,0,...word(on?200:0),0,0,on?0x01:0,0,on?0x78:0],
  // R2 sends the selected fields from the highest bit down, standard mask first.
  inertial:[24,0,...word(100),0,0,7,0xe0,0x78], // angles, acceleration, position, velocity
  inertialExtra:on=>[24,12,...(on?[7,0x80,0,0]:[0,0,0,0])], // dome angle, gyroscope
  collisions:on=>[24,17,...(on?[1,90,130,90,130,1]:[0,0,0,0,0,0])]
}
export const batteryLabels=['Charged','Charging','On battery','Good','Low','Critical']
export const errors=['OK','Unknown device','Unknown command','Unsupported feature','Restricted command',
  'Invalid length','Command failed','Invalid setting','Droid is busy','Invalid target','Target unavailable']
