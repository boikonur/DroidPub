import {cmd,floatBytes,floats,number16} from './protocol.js'
import {emotes,movie,other,sounds} from './catalog.js'

export const trophy=on=>[23,45,Number(on)]
export const trophyState=[23,46]
export const stancePosition=[23,22]
const events=on=>[[23,42,Number(on)],[23,57,Number(on)]]
const park=[22,8,0,0,0]
// Remember only sessions this process started. Retry a stop after a link loss.
// The original three-way selector uses two mutually exclusive onboard flags.
const peer=on=>[23,47,Number(on)]
const peerState=[23,48]
const interrupted=new Map()
export async function recoverTrophy(robot){
  const session=interrupted.get(robot.id)
  if(!session)return
  const opts={cleanup:true,ack:true,timeout:1400}
  try{
    await robot.send(session.set(false),opts)
    if(!robot.active||robot.closing)return
    await robot.send(cmd.stopAnimation,opts)
    const data=await robot.send(session.get,{...opts,readData:true})
    if(data?.length!==1||data[0]!==0)throw Error()
    if(interrupted.get(robot.id)===session)interrupted.delete(robot.id)
  }catch{
    if(robot.active&&!robot.closing)robot.report('error',robot,'Interaction stop unconfirmed. Reconnect and check the droid.')
  }
}
const standardOff=cmd.stream(false)
const extendedOff=cmd.inertialExtra(false)
const fail=message=>{throw Error(message)}
const whole=(n,lo,hi)=>Number.isInteger(n)&&n>=lo&&n<=hi

export function tracks(left,right){
  if(![left,right].every(n=>whole(n,-40,40)))fail('Track speed must be within 40%.')
  return [22,8,...[left,right].map(n=>Math.round(Math.abs(n)*255/100)),(left<0?8:0)|(right<0?16:0)]
}
export function reactions(model){
  const common={...emotes,...movie,...other}
  if(model==='D2')Object.assign(common,{9:'Annoyed',10:'Chatty',13:'Happy',17:'Sad',18:'Sassy',19:'Scared'})
  delete common[14]
  return common
}
export function validateCue(model,{kind,value,ms}){
  if(!whole(ms,250,10000))fail('Choose a delay between 0.25 and 10 seconds.')
  const valid=kind==='wait'?value===0:
    kind==='dome'?whole(value,-160,180):
    kind==='stance'?[1,2].includes(value):
    kind==='sound'?Object.values(sounds[model]).some(ids=>ids.includes(value)):
    kind==='lights'?Array.isArray(value)&&value.length===8&&value.every(n=>whole(n,0,255)):
    kind==='reaction'?whole(value,0,55)&&Object.hasOwn(reactions(model),value):false
  if(!valid)fail('Invalid step for this droid.')
  return {kind,value:Array.isArray(value)?[...value]:value,ms}
}
export function validateTimeline(model,list){
  if(!Array.isArray(list)||!whole(list.length,1,24))fail('Choose 1 to 24 steps.')
  return list.map(item=>validateCue(model,item))
}

const diagnostics=[
  ['position',stancePosition,4,d=>floats(d)[0]],
  ['cooldown',[23,39],1,d=>d[0]],
  ['adc',[24,8],4,d=>[number16(d),number16(d.slice(2))]],
  ['feedback',[24,9],4,d=>[number16(d),number16(d.slice(2))]],
  ['control',[24,6],1,d=>d[0]],
  ['bootReason',[17,32],1,d=>d[0]]
]

// One owner for a selected R2. Never retain a motion job across a mode change.
export class StudioControl {
  constructor(robot,emit=()=>{}){
    if((!robot.r2&&robot.model!=='GB')||robot.studio)fail('Select a single R2 droid.')
    this.robot=robot
    robot.studio=this
    this.emit=emit
  }
  get active(){return !!this.job}
  requireMotion(){
    const r=this.robot
    if(!['Good','On battery'].includes(r.battery)||['Low','Critical'].includes(r.voltageState))
      fail('Check battery status and unplug USB before using motion.')
    if(r.waddling||r.waddleStop||r.stance===3||r.performing||r.moving&&!this.job?.driving)
      fail('Stop other movement first.')
  }
  check(job){
    const r=this.robot
    if(this.job!==job||r.studio!==this||r.closed||r.closing||!r.active)fail('Studio stopped.')
    if(job.motion)this.requireMotion()
  }
  async run(kind,task,motion=true){
    if(!this.robot.r2&&kind!=='living')fail('Select an R2 droid for this control.')
    if(this.job)fail('Stop the current action first.')
    if(motion&&(this.trophyOn||this.stopping||interrupted.has(this.robot.id)))
      fail('Confirm that Trophy Mode is disabled before moving.')
    const job={kind,motion}
    this.job=job
    try{
      this.check(job)
      this.emit('busy',kind)
      await task(job)
      if(this.job!==job)return false
      this.finish(job,true)
      return true
    }catch(error){
      if(this.job!==job)return false
      this.stop()
      throw error
    }
  }
  async ask(job,command,options={}){
    this.check(job)
    const result=await this.robot.send(command,{studio:true,ack:true,readData:true,timeout:1400,...options})
    this.check(job)
    if(result===false)fail('Command cancelled.')
    return result
  }
  cleanup(command,opts={}){
    const r=this.robot
    if(!r.active||r.closed)return
    r.send(command,{cleanup:true,silent:true,...opts})
  }
  finish(job,success){
    if(this.job!==job)return
    this.job=null
    job.resolve?.(false)
    clearTimeout(job.timer)
    const r=this.robot
    r.drop(j=>j.opts.studio)
    if(job.driving){
      r.moving=false
      this.cleanup(park,{now:true,clear:true})
    }
    if(job.trophy)this.turnOff()
    if(job.reaction!=null)this.cleanup(cmd.stopAnimation,{now:true,clear:true})
    if(job.position||job.deploying){
      r.stance=0
      r.readyAt=0
      this.cleanup(cmd.legs(0),{now:true,clear:true})
    }
    if(job.stream){
      this.cleanup(standardOff)
      this.cleanup(extendedOff)
    }
    if(job.notify){
      this.emit('listening',false)
      for(const command of events(false))this.cleanup(command)
    }
    if(!success&&job.kind==='sequence'){
      if(job.sound)this.cleanup(cmd.stopAudio)
      if(job.light)this.cleanup(cmd.defaultLights)
      if(job.dome)this.cleanup(cmd.head(0))
    }
    this.emit('busy','')
  }
  stop(){
    if(this.job)this.finish(this.job,false)
  }
  dispose(){
    this.stop()
    if(this.robot.studio===this)this.robot.studio=null
  }
  async pause(job,ms){
    await new Promise(resolve=>{
      job.resolve=resolve
      job.timer=setTimeout(resolve,ms)
    })
    job.resolve=null
    this.check(job)
  }
  receive(did,cid,seq,data){
    const job=this.job
    if(seq!==255||!job)return
    if(did===23&&cid===17&&data.length===2&&job.reaction===number16(data)){
      if(job.accepted){
        job.ended=true
        job.complete?.(true)
      }
    }
    if(job.notify&&did===23){
      if(cid===58&&!data.length)this.emit('event','Dome reset to center')
      if(cid===38&&data.length===1&&data[0]<=4)
        this.emit('event','Stance · '+['Unknown','Tripod','Stand','Waddle','In motion'][data[0]])
    }
    if(job.stream&&did===24&&cid===2&&data.length===24){
      const values=floats(data)
      if(values.every(Number.isFinite))job.sample=values
    }
  }
  readTrophy(){
    return this.run('check',async job=>{
      const data=await this.ask(job,trophyState)
      if(data.length!==1||data[0]>1)fail('Trophy status unavailable.')
      this.trophyOn=!!data[0]
      if(!this.trophyOn&&interrupted.get(this.robot.id)?.set===trophy)interrupted.delete(this.robot.id)
      this.emit('trophy',this.trophyOn)
    },false)
  }
  turnOff(){
    const r=this.robot
    if(!r.active||r.closed||this.stopping)return
    const session=interrupted.get(r.id)??{set:trophy,get:trophyState}
    this.stopping=true
    this.trophyOn=null
    this.emit('trophy',null)
    this.cleanup(cmd.stopAnimation)
    r.send(session.set(false),{ack:true,now:true,cleanup:true,clear:true,timeout:1100})
      .then(ok=>ok&&r.active&&!r.closed&&r.send(session.get,{ack:true,readData:true,cleanup:true,timeout:1100}))
      .then(data=>{
        if(data?.length!==1||data[0]!==0)fail('Trophy stop not confirmed.')
        if(interrupted.get(r.id)===session)interrupted.delete(r.id)
        if(r.studio!==this||this.job?.trophy)return
        this.trophyOn=false
        this.emit('trophy',false)
      }).catch(()=>{r.report('error',r,'Interaction stop unconfirmed. Reconnect and check mode.')})
      .finally(()=>{this.stopping=false})
  }
  onboardMode(mode){
    return this.living(null,mode==='off'?'human':mode,mode!=='off')
  }
  living(seconds,mode='human',charging){
    const persistent=charging!==undefined
    if(persistent&&(!this.robot.r2||typeof charging!=='boolean'))
      fail('Select an R2 droid for charging interactions.')
    return this.run('living',async job=>{
      if(!persistent&&![30,60,120].includes(seconds))fail('Choose a session duration.')
      if(!['human','droid'].includes(mode))fail('Choose an interaction mode.')
      const session=mode==='human'?{set:trophy,get:trophyState}:{set:peer,get:peerState}
      const other=mode==='human'?{set:peer,get:peerState}:{set:trophy,get:trophyState}
      // Check support before making any change. Never leave both behaviors enabled.
      const prior=await this.ask(job,session.get)
      if(prior.length!==1||prior[0]>1)fail('Interaction status unavailable.')
      const opposite=await this.ask(job,other.get)
      if(opposite.length!==1||opposite[0]>1)fail('Interaction status unavailable.')
      if(opposite[0]===1){
        await this.ask(job,other.set(false))
        const off=await this.ask(job,other.get)
        if(off.length!==1||off[0]!==0)fail('The previous interaction mode is still active.')
      }
      if(charging===false){
        if(prior[0])await this.ask(job,trophy(false))
        const state=await this.ask(job,trophyState)
        if(state.length!==1||state[0]!==0)fail('Could not confirm interactions are off.')
        interrupted.delete(this.robot.id)
        this.trophyOn=false
        this.emit('trophy',false)
        return
      }
      if(persistent&&prior[0]===1){
        interrupted.delete(this.robot.id)
        return
      }
      job.trophy=true
      interrupted.set(this.robot.id,session)
      const guard={fallback:[session.set(false),cmd.stopAnimation],duration:8000}
      await this.ask(job,session.set(true),persistent?{}:guard)
      const state=await this.ask(job,session.get)
      if(state.length!==1||state[0]!==1)fail('This droid did not confirm interaction mode.')
      this.trophyOn=true
      this.emit('trophy',true)
      if(persistent){
        // The droid owns Human interactions after disconnect. Only timed jobs need cleanup.
        job.trophy=false
        interrupted.delete(this.robot.id)
        return
      }
      const end=performance.now()+seconds*1000
      let renew=performance.now()+4000
      while(performance.now()<end){
        this.emit('remaining',Math.ceil((end-performance.now())/1000))
        await this.pause(job,Math.min(1000,end-performance.now()))
        if(performance.now()>=renew&&performance.now()<end){
          const state=await this.ask(job,session.get,guard)
          if(state.length!==1||state[0]!==1)fail('Interaction mode ended.')
          renew=performance.now()+4000
        }
      }
    },!persistent)
  }
  async stance(job,value){
    const r=this.robot
    job.deploying=true
    r.stance=0
    await this.ask(job,cmd.legs(value),{fallback:[cmd.legs(0)],duration:5500})
    for(let i=0;i<6;i++){
      await this.pause(job,i?350:1550)
      const data=await this.ask(job,cmd.queryLegs)
      if(data.length===1&&data[0]===value){
        r.stance=value
        r.readyAt=performance.now()
        job.deploying=false
        await this.ask(job,cmd.queryHead,{clear:true})
        return
      }
    }
    fail('Stance not confirmed. Check the legs.')
  }
  tank(read){
    return this.run('tracks',async job=>{
      const r=this.robot
      this.emit('event','Checking tripod…')
      const data=await this.ask(job,cmd.queryLegs)
      if(data.length!==1||data[0]!==1)await this.stance(job,1)
      this.check(job)
      job.driving=r.moving=true
      this.emit('event','Tracks active · Release to stop')
      const end=performance.now()+10000
      while(performance.now()<end){
        const [left,right]=read()
        if(!left&&!right)break
        await this.ask(job,tracks(left,right),{key:'move',timeout:650,fallback:[park],duration:800})
        await this.pause(job,120)
        if(performance.now()-r.lastPowerCheck>=3000)r.checkVoltageState()
      }
    })
  }
  adjust(delta){
    return this.run('position',async job=>{
      if(![-15,-5,5,15].includes(delta))fail('Invalid step.')
      const data=await this.ask(job,stancePosition)
      const position=floats(data)[0],next=position+delta
      if(data.length!==4||!Number.isFinite(position)||position<0||position>338.7||next<0||next>338.7)
        fail('Position unavailable or outside travel.')
      job.position=true
      this.robot.stance=0
      await this.ask(job,[23,21,...floatBytes(next)],{fallback:[cmd.legs(0)],duration:3500})
      await this.pause(job,1500)
      const reading=await this.ask(job,stancePosition)
      const actual=floats(reading)[0]
      if(reading.length!==4||!Number.isFinite(actual))fail('Position not confirmed.')
      this.emit('position',actual)
    })
  }
  readPosition(){
    return this.run('positionRead',async job=>{
      const data=await this.ask(job,stancePosition)
      const actual=floats(data)[0]
      if(data.length!==4||!Number.isFinite(actual))fail('Position unavailable.')
      this.emit('position',actual)
    },false)
  }
  async playReaction(job,id,linked){
    job.reaction=id
    job.accepted=false
    job.ended=false
    this.robot.stance=0
    await this.ask(job,cmd.reaction(id),{fallback:[cmd.stopAnimation],duration:17500,
      onReply:()=>{job.accepted=true}})
    job.accepted=true
    if(!linked)return
    const done=job.ended||await new Promise(resolve=>{
      job.complete=job.resolve=resolve
      job.timer=setTimeout(()=>resolve(false),15000)
    })
    clearTimeout(job.timer)
    job.complete=job.resolve=null
    this.check(job)
    if(!done)fail('No completion event. Try timed playback.')
    job.reaction=null
    await this.ask(job,cmd.queryHead,{clear:true})
  }
  play(list,linked=true){
    const steps=validateTimeline(this.robot.model,list)
    return this.run('sequence',async job=>{
      for(const [index,{kind,value,ms}] of steps.entries()){
        this.check(job)
        this.emit('step',index)
        if(kind==='dome'){job.dome=true;await this.ask(job,cmd.head(value))}
        if(kind==='stance')await this.stance(job,value)
        if(kind==='lights'){job.light=true;await this.ask(job,[26,14,0,255,...value])}
        if(kind==='sound'){job.sound=true;await this.ask(job,cmd.sound(value,this.robot.model==='Q5'?1:0))}
        if(kind==='reaction')await this.playReaction(job,value,linked)
        await this.pause(job,ms)
        if(job.reaction!=null){
          await this.ask(job,cmd.stopAnimation,{clear:true})
          job.reaction=null
        }
      }
    })
  }
  scan(){
    return this.run('scan',async job=>{
      for(const [name,command,bytes,decode] of diagnostics){
        let result=null
        try{
          const data=await this.ask(job,command,{timeout:850})
          if(data.length===bytes)result=decode(data)
        }catch{this.check(job)}
        this.emit(name,result)
      }
    },false)
  }
  sample(){
    return this.run('sample',async job=>{
      // Standard bits 9, 2, 1, 0 followed by extended 22 and 21. One report.
      job.stream=true
      for(const c of [standardOff,[24,12,0,96,0,0],[24,0,0,100,1,0,0,2,7]])await this.ask(job,c)
      for(let i=0;i<12&&!job.sample;i++)await this.pause(job,100)
      if(!job.sample)fail('No extended report from this build.')
      this.emit('sample',job.sample)
    },false)
  }
  monitor(){
    return this.run('monitor',async job=>{
      job.notify=true
      for(const c of events(true))await this.ask(job,c)
      this.emit('listening',true)
      this.emit('event','Listening for stance and dome resets')
      await this.pause(job,60000)
    },false)
  }
  async monitorAction(stance){
    const job=this.job
    if(!job?.notify||job.testing||![0,1,2].includes(stance))return false
    this.requireMotion()
    if(this.trophyOn||this.stopping||interrupted.has(this.robot.id))fail('Disable Trophy Mode first.')
    job.testing=job.motion=true
    this.emit('listening',false)
    try{
      if(stance){
        this.robot.stance=0
        job.deploying=true
        await this.ask(job,cmd.legs(stance),{fallback:[cmd.legs(0)],duration:5000})
        await new Promise(resolve=>setTimeout(resolve,1800))
        this.check(job)
        const actual=await this.ask(job,cmd.queryLegs)
        if(actual[0]!==stance)fail('Stance not confirmed.')
        this.robot.stance=stance
        job.deploying=false
        await this.ask(job,cmd.queryHead,{clear:true})
      }else await this.ask(job,cmd.head(0))
      job.testing=job.motion=false
      this.emit('listening',true)
      return true
    }catch(error){
      if(this.job!==job)return false
      this.stop()
      throw error
    }
  }
}
