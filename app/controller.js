import {cmd, frame, Decoder, errors, number16, floats, degrees, batteryLabels} from './protocol.js'
import {v1frame, V1Decoder} from './legacy.js'
import {isR2,toGB} from './models.js'
import {names} from './tracks.js'
import {recoverTrophy} from './studio-control.js'

const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms))
const packetKey=(d,c,s)=>[d,c,s].join('/')
// Enabled build 808 profile durations in milliseconds, indexed by native ID.
const reactionTimes={
  D2:[
    2000,2000,2000,2000,2000,2000,2000,5630,5910,3810,
    4520,11400,2230,2520,8420,3280,3440,3700,5510,6330,
    7010,1170,8600,3210,3890,2000,2000,2000,2000,2000,
    2000,2000,2000,2000,2000,2000,2000,2000,2000,2000,
    2000,2000,2000,2000,2000,2000,2000,2000,2000,2000,
    2000,2000,2000,2000,2000,
  ],
  Q5:[
    2000,2000,2000,2000,2000,2000,2000,2240,3820,1090,
    2250,8910,1850,19560,11040,1990,1680,11600,2740,1800,
    null,1080,6310,null,5720,2000,2000,2000,null,null,
    null,2000,2000,2000,2000,1890,2000,2000,2000,2000,
    2000,2000,2000,2000,2000,2000,2000,2000,2000,2000,
    2000,2000,2040,2000,2000,
  ],
  GB:[
    2450,1520,3600,1460,1560,1770,5000,5000,2970,5000,
    2250,5000,5000,4980,4990,5000,1870,2000,2000,2000,
    2000,2000,2000,2000,2000,2000,2000,2000,2000,2000,
    2000,2000,2000,2000,2000,2000,5010,2000,2000,2000,
    2000,2000,2000,2000,
  ],
}
const motionKey='move'
// Only remember unfinished leg actions within this process, never in logs or storage.
const interruptedWaddles=new Set()

// Per-robot pacing, independent of the UI frame rate. Supersede stale inputs,
// including unsent drive packets, so releasing a key cannot leave a backlog.
export class Robot {
  decoder=new Decoder()
  pending=new Map()
  queue=[]
  seq=0
  heading=0
  angle=0
  domeRequest=0
  stance=0
  // A delayed stance report must never disarm the Waddle stop.
  waddling=false
  waddleStop=null
  volume=128
  lastClip=new Map()
  audioLockedUntil=0
  powerState=''
  voltageState=''
  get battery(){
    if(this.powerState==='Critical'||this.voltageState==='Critical')return 'Critical'
    if(this.voltageState==='Low')return 'Low'
    return this.powerState
  }
  set battery(value){this.powerState=value}
  voltage=''
  active=false
  closed=false
  readyAt=0
  odometry=null
  sensorSession=null
  sensorTimes={}
  constructor(transport,device,report) {
    this.transport=transport
    Object.assign(this,device)
    this.model=this.name.slice(0,2)
    this.r2=isR2(this.model)
    this.legacy=this.model==='BB'
    this.encode=this.legacy?v1frame:frame
    if(this.legacy) this.decoder=new V1Decoder()
    this.report=report
  }
  async open() {
    await this.transport.call('connect',{id:this.id,model:this.model})
    if(this.closed) throw Error('Connection canceled')
    // A BLE connection alone is insufficient. Verify the droid acknowledges wake.
    await this.send(cmd.wake,{ack:true})
    if(this.closed) throw Error('Connection lost')
    this.active=true
    void recoverTrophy(this)
    if(this.r2){
      if(interruptedWaddles.has(this.id))this.endWaddle()
      else this.send(cmd.queryLegs,{recovery:true,silent:true,cleanup:true})
    }
    this.poll(false)
    if(this.r2)for(const c of [cmd.volume,cmd.queryHead]) this.send(c,{silent:true})
    this.readVersions()
    if(this.r2)this.checkVoltageState()
  }
  readVersions(preflight=false){
    if(preflight){
      this.firmware=this.board=this.boot=this.secondary=this.secondaryBoot=this.pendingUpdates=this.sku=undefined
      this.report('state',this)
    }
    for(const c of this.legacy?[cmd.firmware]:[cmd.firmware,cmd.boot,cmd.board,cmd.secondary]) this.send(c,{silent:true})
    if(preflight&&!this.legacy)for(const c of [cmd.secondaryBoot,cmd.pendingUpdates,cmd.sku])this.send(c,{silent:true})
  }
  checkVoltageState(){
    this.lastPowerCheck=performance.now()
    this.send(cmd.voltageState,{silent:true,key:'voltageState'})
  }
  poll(includeState=true){
    if(includeState && this.r2)this.checkVoltageState()
    this.send(cmd.battery,{silent:true})
    if(!this.legacy)this.send(cmd.voltage,{silent:true})
  }
  setLight(rgb,rear=rgb,logic=120,holo=0) {
    const c=this.r2?cmd.lights(rgb,rear,logic,holo):[26,14,0,7,...rgb]
    this.send(c,{key:'lights'})
    if(this.model==='GB')this.send([26,14,0,16,Math.round(holo)],{key:'cap'})
  }
  aimLight(level) {
    if(this.r2)return
    this.send(this.legacy?[26,33,level]:[26,14,0,8,level],{key:'aimLight'})
  }
  playClip(ids,category=''){
    if(!this.active||this.closing||!this.r2||!ids.length)return false
    const q5=this.model==='Q5'
    if(q5 && (this.audioWaiting || performance.now()<this.audioLockedUntil))return false
    const last=this.lastClip.get(category)
    const options=q5 && ids.length>1?ids.filter(n=>n!==last):ids
    const id=options[Math.floor(Math.random()*options.length)]
    this.lastClip.set(category,id)
    if(!q5){this.send(cmd.sound(id));return true}
    // Q5 mode 1 only plays when idle. Never replay a missing ACK.
    this.audioWaiting=true
    this.audioLockedUntil=performance.now()+500
    this.send(cmd.sound(id,1),{key:'sound',ack:true})
      .catch(e=>{if(!this.closed)this.report('error',this,e.message)})
      .finally(()=>{this.audioWaiting=false})
    return true
  }
  stopSound(){
    this.drop(j=>j.opts.key==='sound')
    this.audioLockedUntil=0
    this.send(cmd.stopAudio,{silent:true})
  }
  send(command,opts={}) {
    if(this.closed) return Promise.resolve(false)
    if(this.r2&&command[0]===23&&command[1]===15){
      opts={...opts,domeRequest:++this.domeRequest}
      this.drop(j=>j.opts.key==='domeReadback')
    }
    return new Promise((resolve,reject)=>{
      const job={command,opts,resolve,reject}
      if(opts.key) this.drop(j=>j.opts.key===opts.key)
      if(opts.now){this.queue.unshift(job);this.resume?.()}
      else this.queue.push(job)
      this.run()
    })
  }
  drop(predicate) {
    this.queue=this.queue.filter(j=>{
      if (!predicate(j)) return true
      j.resolve(false)
      return false
    })
  }
  async run() {
    if (this.running) return
    this.running=true
    while(this.queue.length && !this.closed) {
      // Keep later commands behind the stop and its matching leg-state read.
      if(this.waddleStop&&!this.queue[0].opts.waddleCleanup)break
      const remaining=this.nextWrite-performance.now()
      if (remaining>0 && !this.queue[0].opts.now) {
        await new Promise(resolve=>{this.resume=resolve;setTimeout(resolve,remaining)})
        this.resume=null
        continue
      }
      const {command,opts,resolve,reject}=this.queue.shift()
      const seq=this.seq
      this.seq=(seq+1)%240
      let packet,fallback
      try {
        packet=this.encode(command,seq)
        fallback=opts.fallback?.map((c,i)=>this.encode(c,250+i))
      } catch(e) {
        if(opts.ack)reject(e)
        else { resolve(false); this.report('error',this,e.message) }
        continue
      }
      if(this.legacy) this.decoder.track(command,seq)
      const key=packetKey(command[0],command[1],seq)
      const finishError=message=>{
        if (opts.ack) reject(Error(message))
        else {
          resolve(false)
          if (!opts.silent && !this.closed) this.report('error',this,message)
        }
      }
      const timer=setTimeout(()=>{
        this.pending.delete(key)
        if (opts.ack) finishError('No reply from '+this.name+'. Reconnect and try again.')
        if (opts.key===motionKey && this.moving && performance.now()-(this.lastDriveReply||0)>1350)
          this.report('halt',this,'No drive acknowledgment. Stopping.')
      },opts.timeout??(opts.ack?3500:1500))
      this.pending.set(key,{resolve,finishError,opts,timer})
      this.nextWrite=performance.now()+120
      try {
        await this.transport.call('write',{id:this.id,packet,fallback,clear:!!opts.clear,duration:opts.duration})
        if(!opts.ack) resolve(true)
      } catch(e) {
        clearTimeout(timer)
        this.pending.delete(key)
        finishError(e.message)
        if (this.active && !this.closed) this.report('lost',this,e.message)
      }
    }
    this.running=false
  }
  async startSensors() {
    if(!this.r2||!this.active||this.closed||this.closing||this.sensorSession)return false
    const session=this.sensorSession={}
    try {
      // One shared stream, so disable it before changing the extended mask.
      for(const command of [cmd.stream(false),cmd.inertialExtra(true),cmd.inertial]){
        if(session!==this.sensorSession)return false
        if(!await this.send(command,{ack:true,key:'sensorSetup'}))return false
      }
      return this.sensorSession===session
    } catch(error) {
      if(this.sensorSession!==session)return false
      this.stopSensors()
      throw error
    }
  }
  stopSensors() {
    if(!this.sensorSession)return
    this.sensorSession=null
    this.drop(j=>j.opts.key==='sensorSetup'||j.opts.sensorFact)
    if(this.closed||!this.active)return
    // Keep both writes ahead of any subsequent Patrol or dashboard session.
    for(const command of [cmd.stream(false),cmd.inertialExtra(false)])
      this.send(command,{cleanup:true})
  }
  receive(bytes) {
    for(const {did,cid,seq,error,response,data} of this.decoder.push(bytes)) {
      const key=packetKey(did,cid,seq)
      const job=response && this.pending.get(key)
      if(this.deepSleeping&&!job?.opts.deepSleep)continue
      if(job) {
        clearTimeout(job.timer)
        this.pending.delete(key)
        if (error) {
          const rejected=this.r2&&did===23&&cid===15&&error===1
          if(rejected&&job.opts.key==='dome'&&job.opts.domeRequest===this.domeRequest&&this.active&&!this.closing){
            // Read the angle once without replaying the rejected movement.
            this.send(cmd.queryHead,{key:'domeReadback',silent:true,domeRequest:this.domeRequest})
          }
          const message=rejected?'Dome command rejected (23/15). If it repeats, reconnect R2.':
            (this.legacy?'BB-8 error '+error:errors[error]||'Device error')+' ('+did+'/'+cid+')'
          job.finishError(message)
          if(job.opts.key===motionKey || job.opts.key==='pattern') this.report('halt',this,message)
          continue
        }
        if(job.opts.key===motionKey) this.lastDriveReply=performance.now()
        job.opts.onReply?.()
        if(job.opts.ack) job.resolve(job.opts.readData?data:job.opts.legState?data[0]:true)
      }
      if(error) continue
      const reaction=this.reaction
      if(!response&&did===23&&cid===17&&seq===255&&data.length===2&&
        reaction?.accepted&&reaction.id===number16(data))this.finishReaction(true)
      if(!response)this.studio?.receive(did,cid,seq,data)
      switch(did*100+cid) {
        case 2913:
          if(!this.legacy && response && data.length>0 && data.length<=4)
            this.pendingUpdates=data.reduce((n,b)=>256*n+b,0)
          break
        case 1740:
          if(!this.legacy && response && data.length>=3 && data.length<=4){
            const sku=String.fromCharCode(...data).replace(/\0+$/,'')
            if(/^[a-z0-9-]{3}$/i.test(sku))this.sku=sku
          }
          break
        case 1724: case 1737:
          if(!this.legacy && !response && seq===255 && data.length===6)
            this[cid===24?'secondary':'secondaryBoot']=[0,2,4].map(i=>number16(data.slice(i))).join('.')
          break
        case 1700: case 1701:
          if(!response) break
          if(this.legacy && data.length===8) {
            this.firmware=data[3]+'.'+data[4]
            this.boot=(data[5]>>4)+'.'+(data[5]&15)
            this.board=data[2]
          } else if(!this.legacy && data.length===6) {
            this[cid===0?'firmware':'boot']=[0,2,4].map(i=>number16(data.slice(i))).join('.')
          }
          break
        case 1703:
          if(response && data.length===1)this.board=data[0]
          break
        case 1903:
          if(data.length===2) {
            this.voltage=(number16(data)/100).toFixed(2)+' V'
            this.sensorTimes.voltage=performance.now()
          }
          break
        case 1923:
          if(!this.r2||!response||data.length!==1||![1,2,3].includes(data[0]))continue
          this.voltageState=['','OK','Low','Critical'][data[0]]
          this.sensorTimes.warning=performance.now()
          if(this.voltageState==='Critical' && this.moving)this.report('halt',this,'Critical battery')
          break
        case 1904: case 1906:
          if (this.legacy) {
            this.battery=['Unknown','Charging','Good','Low','Critical'][data[1]]||'Unknown'
            if(data.length>=4)this.voltage=(number16(data.slice(2))/100).toFixed(2)+' V'
          } else this.battery=batteryLabels[data[0]]||'Unknown'
          if (this.battery==='Critical' && this.moving) this.report('halt',this,'Critical battery')
          break
        case 2607:
          // BB-9E requests controller audio using a big-endian sector and mode.
          // R2 play acknowledgements do not request local playback.
          if(this.model==='GB' && this.active && !this.closing && data.length===3)
            this.report('bbSector',this,number16(data))
          continue
        case 2609: this.volume=data[0]??128; break
        case 2320: {
          if(data.length!==4)continue
          if(job?.opts.key==='domeReadback'&&job.opts.domeRequest!==this.domeRequest)continue
          const measured=floats(data)[0]
          if(!Number.isFinite(measured))continue
          this.angle=Math.round(measured)
          break
        }
        case 2337:
          if(!job||!data.length||this.waddling||this.waddleStop||this.performing||this.readyAt===Infinity)continue
          this.stance=data[0]
          this.sensorTimes.stance=performance.now()
          if(this.stance===3&&job.opts.recovery)this.endWaddle()
          break
        case 2402: {
          if(this.sensorSession) {
            if(response||seq!==255||data.length!==56)continue
            const values=floats(data)
            if(values.every(Number.isFinite))this.report('sensors',this,{
              time:performance.now(),angles:values.slice(0,3),
              accel:values.slice(3,6),position:values.slice(6,8),velocity:values.slice(8,10),
              dome:values[10],gyro:values.slice(11,14)
            })
            continue
          }
          if(data.length!==20) continue
          const [yaw,x,y,vx,vy]=floats(data)
          if([yaw,x,y,vx,vy].every(Number.isFinite)) {
            this.odometry={yaw,x,y,v:Math.hypot(vx,vy)}
            this.report('position',this)
          }
          continue
        }
        case 2418: this.report('collision',this); continue
        default: continue
      }
      this.report('state',this)
    }
  }
  setLegs(value) {
    if(!this.r2)return
    if(value===3&&(this.waddling||this.waddleStop))return
    if(this.waddling||this.stance===3)this.endWaddle()
    this.stance=value
    this.readyAt=performance.now()+1550
    if(value===3){
      this.waddling=true
      interruptedWaddles.add(this.id)
      this.send(cmd.legs(3),{key:'waddle',fallback:[cmd.legs(0)],duration:4000})
    }
    else {
      this.readyAt=Infinity
      this.send(cmd.legs(value),{key:'legs',ack:true}).then(ok=>{
        if(ok && this.stance===value) this.readyAt=performance.now()+1550
      }).catch(e=>{
        this.stance=0
        this.report('halt',this,e.message)
      })
    }
    if(value===3) this.waddleTimer=setTimeout(()=>this.endWaddle(),3500)
    this.report('state',this)
  }
  endWaddle() {
    if(!this.r2||this.closed)return
    if(this.waddleStop)return this.waddleStop
    clearTimeout(this.waddleTimer)
    this.drop(j=>j.opts.key==='waddle')
    this.waddling=true
    interruptedWaddles.add(this.id)
    this.waddleStop=Promise.resolve().then(()=>this.verifyWaddleStop()).finally(()=>{
      this.waddleStop=null
      this.run()
      if(!this.closed)this.report('state',this)
    })
    return this.waddleStop
  }
  async verifyWaddleStop(){
    const priority={now:true,cleanup:true,waddleCleanup:true,silent:true}
    for(let attempt=0;attempt<2&&this.active&&!this.closed;attempt++){
      // Keep the transport watchdog armed until the droid reports a stable state.
      const acknowledged=await this.send(cmd.legs(0),{...priority,ack:true,timeout:250}).catch(()=>false)
      if(!this.active||this.closed)break
      await delay(110)
      if(!this.active||this.closed)break
      const state=await this.send(cmd.queryLegs,{...priority,ack:true,legState:true,timeout:350}).catch(()=>null)
      // Zero is UNKNOWN, not a sensor confirmation. Retry once even if STOP was accepted.
      const unknown=state===0&&acknowledged&&attempt===1
      if(state===1||state===2||unknown){
        if(unknown)this.report('error',this,'Stop acknowledged but leg state unknown. Check that the droid stopped.')
        interruptedWaddles.delete(this.id)
        this.waddling=false
        if(this.stance===3)this.stance=state
        // Disarm via a read, without issuing another motion command.
        await this.send(cmd.queryHead,{...priority,clear:true})
        return true
      }
    }
    if(!this.closed&&this.active){
      this.drop(j=>!j.opts.cleanup&&(j.opts.fallback||j.opts.key==='legs'))
      if(this.patternActive)this.cancelReaction()
      this.stance=3
      this.report('error',this,'Waddle stop unconfirmed. Press Stop all or reconnect to check the legs.')
    }
    return false
  }
  prepare() {
    if(this.performing) this.cancelReaction()
    if(!this.r2)return 0
    if(this.stance!==1) this.setLegs(1)
    return Math.max(0,this.readyAt-performance.now())
  }
  drive(speed,heading,reverse=false,aiming=false) {
    if(this.prepare()>0) return false
    this.heading=degrees(heading)
    this.moving=true
    // One state read per three seconds. Queue behind motion and never ahead of a brake.
    const check=this.r2 && !this.queue.length && performance.now()-this.lastPowerCheck>=3000
    const packet=cmd.roll(aiming?0:speed,this.heading,reverse)
    if(aiming&&this.legacy)packet.push(2)
    this.send(packet,{
      key:motionKey, fallback:[cmd.roll(0,this.heading)]
    })
    if(check)this.checkVoltageState()
    return true
  }
  brake() {
    this.drop(j=>j.opts.key===motionKey)
    if (this.moving) {
      this.moving=false
      this.send(cmd.roll(0,this.heading),{now:true,clear:true})
      this.resume?.()
      if(this.r2&&!this.closing){
        clearTimeout(this.afterBrake)
        this.afterBrake=setTimeout(()=>{
          if(this.active&&!this.closed&&!this.closing&&!this.moving&&!this.performing)this.poll()
        },300)
      }
    }
  }
  // Resolve the current waiter even when a stop, replacement or disconnect wins.
  finishReaction(completed){
    const reaction=this.reaction
    if(!reaction)return
    this.reaction=null
    clearTimeout(this.actionTimer)
    this.performing=false
    reaction.resolve(completed)
    if(completed)this.send(this.r2?cmd.queryLegs:cmd.battery,{silent:true,clear:true})
    this.report('state',this)
  }
  react(id,raw=false,patternName) {
    if(this.closed||this.closing)return Promise.resolve(false)
    if(this.legacy){
      const pattern=patternName??([7,8,16,31,45,47,48].includes(id)?'alarm':'pulse')
      this.pattern(pattern,id)
      return new Promise(resolve=>{this.patternDone=resolve})
    }
    if(!this.r2 && !raw)id=toGB[id]??2
    if(this.performing)this.cancelReaction()
    this.brake()
    if(this.waddling||this.stance===3) this.endWaddle()
    this.stance=0
    this.performing=true
    clearTimeout(this.actionTimer)
    const reaction={id,accepted:false}
    this.reaction=reaction
    const done=new Promise(resolve=>{reaction.resolve=resolve})
    this.send(cmd.reaction(id),{key:'reaction',fallback:[cmd.stopAnimation],duration:22000,
      ack:true,onReply:()=>{reaction.accepted=true}}).then(ok=>{
      if(this.reaction!==reaction)return
      if(!ok)return this.finishReaction(false)
      // Allow for firmware without completion reports and placeholder timings.
      const ms=reactionTimes[this.model]?.[id]
      this.actionTimer=setTimeout(()=>this.finishReaction(true),ms?Math.max(4500,ms+900):12500)
    }).catch(error=>{
      if(this.reaction!==reaction)return
      this.cancelReaction()
      this.report('error',this,error.message)
    })
    this.report('state',this)
    return done
  }
  cancelReaction() {
    this.finishReaction(false)
    this.patternDone?.(false)
    this.patternDone=null
    this.performing=false
    clearTimeout(this.actionTimer)
    this.drop(j=>['reaction','pattern'].includes(j.opts.key))
    if(this.patternActive) {
      this.patternActive=false
      if(this.waddling||this.stance===3)this.endWaddle()
      if(this.r2) this.send(cmd.head(0),{clear:true})
      else this.send(cmd.roll(0,this.heading),{now:true,clear:true})
      this.send(cmd.defaultLights,{silent:true})
    } else if(!this.legacy)this.send(cmd.stopAnimation,{now:true,clear:true})
  }
  // Original, bounded routines. Do not use the fall command in any sequence.
  pattern(name,id=0) {
    this.stop(false)
    const oval=this.legacy && name==='oval' && names[id]
    const dance=name==='dance', panic=name==='panic'||name==='alarm'||/angry|shock|scared|alarm|fiery|buzz|frustrated/i.test(oval)
    const slow=/slow|sad|tired|bow|relieved|ominous/i.test(oval)
    const warm=/happy|yes|joy|giddy|laugh|thumbs|excited/i.test(oval)
    const left=/left/i.test(oval),right=/right/i.test(oval)
    this.patternActive=this.performing=true
    const count=dance?10:oval?3+id%5:panic?7:4, interval=dance?405:slow?640:oval?260+id%4*55:355
    if(this.r2) {
      if(dance)this.setLegs(3)
      const track=this.model==='D2'?(panic?3797:2600):(panic?3864:3914)
      if(this.model==='Q5')this.playClip([track])
      else this.send(cmd.sound(track),{key:'sound'})
    } else this.report('bbPattern',this,{name,id})
    let i=0
    const tick=()=>{
      if(!this.patternActive||this.closed)return
      if(i===count) {this.patternDone?.(true);this.patternDone=null;this.cancelReaction();this.report('state',this);return}
      const rgb=panic?(i%2?[255,135,0]:[255,0,15]):warm?(i%2?[255,195,30]:[80,255,75]):slow?(i%2?[15,25,90]:[90,140,225]):(i%2?[32,104,255]:[0,255,170])
      const sign=left&&!right?-1:right&&!left?1:i%2?1:-1
      const motion=this.r2?cmd.head(sign*(panic?78:45)):cmd.roll(0,this.heading+sign*(dance?65:left||right?45:slow?15:20+id%4*10))
      if(this.legacy)motion.push(2) // v1 heading calibration with zero forward speed
      const fallback=this.r2?[cmd.legs(0),cmd.head(0)]:[cmd.roll(0,this.heading)]
      this.send(motion,{key:'pattern',fallback,duration:1450})
      this.setLight(rgb,rgb,i%2?255:50,i%2?0:255)
      i++
      this.actionTimer=setTimeout(tick,interval)
    }
    tick()
    this.report('state',this)
  }
  stop(all=false) {
    this.stopSensors()
    this.drop(j=>!j.opts.clear && !j.opts.cleanup && (!j.opts.ack || j.opts.key==='legs' || j.opts.key==='sound'))
    this.studio?.stop()
    if(this.readyAt===Infinity) {this.stance=0;this.readyAt=0}
    if(this.waddling||this.stance===3) this.endWaddle()
    if(this.performing) this.cancelReaction()
    this.brake()
    if(all && this.r2) this.send(cmd.stopAudio,{silent:true})
    this.resume?.()
  }
  async close(sleep=false) {
    if(this.closed || this.closing) return
    const deep=sleep==='deep'
    if(deep&&(!this.active||this.model!=='D2'))throw Error('Select a connected R2-D2.')
    let confirmed=false
    this.closing=true
    this.studio?.stop()
    clearTimeout(this.afterBrake)
    if(this.active) {
      this.stop(true)
      if(this.waddleStop){
        const result=await Promise.race([this.waddleStop,delay(1900)])
        if(result===undefined)this.report('error',this,'Disconnecting without Waddle confirmation. Reconnect if still moving.')
      }
      this.active=false
      if(deep){
        this.deepSleeping=true
        try{
          confirmed=await Promise.race([
            this.send(cmd.deepSleep,{ack:true,deepSleep:true,timeout:2200}),
            delay(3500).then(()=>false)
          ])
        }catch{confirmed=false}
      }else await Promise.race([this.send(sleep?cmd.sleep:cmd.stream(false),{silent:true}),delay(850)])
    }
    this.closed=true
    this.finishReaction(false)
    this.patternDone?.(false)
    clearTimeout(this.actionTimer)
    clearTimeout(this.waddleTimer)
    this.drop(()=>true)
    for(const {timer,opts,finishError} of this.pending.values()) {
      clearTimeout(timer)
      if(opts.ack) finishError('Droid disconnected')
    }
    this.pending.clear()
    await this.transport.call('close',{id:this.id}).catch(()=>{})
    if(deep)return confirmed
  }
}
