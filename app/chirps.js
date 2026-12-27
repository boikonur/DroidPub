// Short original electronic sound effects. Playback happens on the controller.
let context,master
export let level=90
export function setChirpLevel(n){
  level=n
  if(master)master.gain.value=(n/255)**2*.32
}
export function silence(){
  master?.disconnect()
  master=null
}
export const voices={
  Q5:{Alarm:2,Chatty:2,Hey:2,Negative:1,Positive:2,Sad:1,Shutdown:1},
  BB:{Alarm:1,Chatty:1,Excited:1,Hey:1,Laugh:1,Negative:1,Positive:1,Sad:1},
  GB:{Alarm:5,Chatty:2,Excited:3,Hey:2,Negative:4,Positive:5,Sad:2,Extra:7,'Head turn':3}
}
export function chirp(model,name,index=0){
  context??=new AudioContext()
  context.resume().catch(()=>{})
  silence()
  master=context.createGain()
  master.connect(context.destination)
  setChirpLevel(level)
  const [count,length,end]=({Shutdown:[1,.92,.16],Alarm:[4,.15,1.9],Chatty:[6,.085,1.32],Excited:[5,.12,2.4],Hey:[2,.19,1.65],Laugh:[4,.11,.69],Negative:[2,.23,.46],Positive:[3,.125,1.81],Sad:[1,.62,.34],Extra:[3,.155,.74],'Head turn':[1,.33,1.6]})[name]
  for(let i=0;i<count;i++){
    const osc=context.createOscillator(),env=context.createGain()
    const base=(model==='Q5'?485:model==='GB'?320:745)*(1+index*.094)*(1+.18*Math.sin(i*2.7+index))
    const at=context.currentTime+.01+i*(length+.034)
    osc.type=model==='BB'?'sine':'triangle'
    osc.frequency.setValueAtTime(base,at)
    osc.frequency.exponentialRampToValueAtTime(base*(i%2&&name==='Chatty'?.6:end),at+length)
    env.gain.setValueAtTime(0,at)
    env.gain.linearRampToValueAtTime(.68,at+.013)
    env.gain.exponentialRampToValueAtTime(.001,at+length)
    osc.connect(env).connect(master)
    osc.start(at)
    osc.stop(at+length+.01)
  }
}
