 // R-Series script format from russdill/droid_depot. Compare tools/depot_greeting.py.
export const greeting=()=>[
  {type:'center'},{type:'sound',sound:4},
  {type:'left',speed:145,ms:350,pause:320},
  {type:'right',speed:145,ms:650,pause:400},
  {type:'sound',sound:2},{type:'center'}
]
function integer(n,min,max,label){
  if(!Number.isInteger(n)||n<min||n>max)throw Error(label+' must be a whole number from '+min+' to '+max+'.')
  return n
}
const slotId=n=>integer(n,20,127,'Slot')
const word=n=>[n>>8,n&255]
const record=(id,...data)=>[35+data.length,66,id,64+data.length,...data]
const custom=(...data)=>record(15,68,...data)
const dome=(dir,speed,ms)=>custom(2,dir,speed,0,40,...word(ms))
export const playSlot=slot=>[37,0,12,66,slotId(slot),2]

export function compileDepot(steps,slot){
  const packets=[[37,0,12,66,slotId(slot),0]]
  if(!Array.isArray(steps)||!steps.length)throw Error('Add a step to begin.')
  let ms=0
  const starts=[]
  for(const s of steps){
    starts.push(ms)
    switch(s.type){
      case 'center':
        packets.push(custom(1,160,1))
        ms+=3000
        break
      case 'left': case 'right':
        integer(s.speed,1,255,'Speed')
        integer(s.ms,1,5000,'Turn duration')
        integer(s.pause,1,65535,'Pause')
        packets.push(dome(s.type==='left'?0:128,s.speed,s.ms),dome(0,0,s.pause))
        ms+=s.ms+s.pause
        break
      case 'sound':
        packets.push(custom(0,16,integer(s.sound,0,7,'Sound')))
        break
      case 'delay':
        packets.push(record(13,...word(integer(s.ms,1,65535,'Delay'))))
        ms+=s.ms
        break
      default:throw Error('Unknown timeline step.')
    }
  }
  packets.push(record(5,2,0,0,40))
  // Entry length is a single byte. Keep margin for the entry header.
  const bytes=packets.slice(1).reduce((sum,p)=>sum+p.length-2,0)
  if(bytes>240)throw Error('Timeline exceeds the 240-byte Studio limit. Remove a step.')
  packets.push([37,0,12,66,0,1])
  return {packets,starts,ms,bytes}
}
