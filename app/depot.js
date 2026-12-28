import {compileDepot,playSlot} from './depot-script.js'
import {banks} from './galaxy.js'
// Galaxy's Edge Droid Depot. This is a separate GATT command format.
// Drive is relative to the chassis, with separate packets for both motors.
import {clamp} from './protocol.js'

const byte=x=>clamp(Math.round(Math.abs(x)),0,255)
const command=(id,...data)=>[0x23+data.length,0x42,id,0x40+data.length,...data]
const custom=(type,...data)=>command(15,0x44,type,...data)
const reg=(address,value)=>custom(0,address,value)
const power=v=>[v<0?128:0,byte(v),1,44,0,0]
export const depotPacket={
  init:[0x22,0x20,1],info:[0x23,0,1,0x40],heartbeat:[0x23,0,14,0x40],
  factory(profile,id){
    const first=profile==='wheels'?1:profile==='ball'?9:0
    if(!first||!Number.isInteger(id)||id<first||id>=first+8)throw Error('Unsupported factory animation')
    // robot_cmd.py script_run uses subcommand 0, action 2. Never open or save.
    return [0x25,0,0x0c,0x42,id,2]
  },
  motor(n,value){const [dir,...rest]=power(value);return command(5,dir|n,...rest)},
  center:custom(1,160,0),
  dome:value=>custom(2,...power(value)),
  bank:n=>reg(31,byte(n)),play:n=>reg(24,byte(n)),next:command(15,68,0,28),
  volume:p=>reg(14,byte(clamp(p,0,100)*31/100)),
  lights:on=>reg(on?72:73,7)
}
export function traction(profile,forward,turn) {
  if(profile==='ball')return [custom(5,...power(forward)),custom(4,...power(turn))]
  if(profile!=='wheels')throw Error('Choose a Depot chassis first.')
  const sum=Math.abs(forward)+Math.abs(turn)
  const scale=Math.max(Math.hypot(forward,turn),1)/Math.max(sum,1)
  return [depotPacket.motor(0,(forward+turn)*scale),depotPacket.motor(1,(forward-turn)*scale)]
}
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))
export class DepotUnit {
  model='DD'
  active=false
  profile=''
  moving=false
  queue=[]
  constructor(transport,device,report) {
    Object.assign(this,device)
    this.transport=transport
    this.report=report
  }
  write(packet,opts={}) {
    if(this.programming||this.scriptFault)throw Error("Studio has locked this connection.")
    if(this.closed || (this.closing&&!this.active))throw Error('Connection closed')
    return this.transport.call('write',{id:this.id,packet,...opts})
  }
  async open(){
    await this.transport.call('connect',{id:this.id,model:'DD'})
    for(let i=0;i<2;i++){await this.write(depotPacket.init);await wait(100)}
    await this.write(depotPacket.info)
    if(this.closed)throw Error('Connection closed')
    this.active=true
    this.heartbeat=setInterval(()=>{
      if(!this.moving && !this.busy)this.enqueue('keep',[depotPacket.heartbeat])
    },9500)
  }
  replies=[]
  signals=[2,3,4].map(id=>({id,edges:[],changes:0}))
  receive(bytes) {
    const packet={time:new Date().toISOString(),hex:Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join(' ').toUpperCase()}
    // Observed six-byte notifications. Bit 7 is a level, with unknown polarity.
    if(/^25 B2 80 45 41 [08][234]$/.test(packet.hex)){
      const signal=this.signals[(bytes[5]&127)-2],level=bytes[5]>>7
      if(signal.level!==level){
        if(signal.level!==undefined)signal.changes++
        signal.level=level
        signal.edges.push({time:Date.parse(packet.time),level})
        if(signal.edges.length>2048)signal.edges.shift()
      }
    }
    this.replies.unshift(packet)
    if(this.replies.length>300)this.replies.pop()
    if(bytes[2]===129)this.idReply=packet
    this.onReply?.()
    if(bytes[2]===129) {
      this.confirmed=true
      this.report('state',this)
    }
  }
  checkStudio(){
    if(this.profile!=='wheels'||!this.active||this.closed||this.closing)throw Error('Connect one R-Series droid.')
    if(this.scriptFault)throw Error('Upload interrupted. Power-cycle the droid and reconnect.')
    if(this.programming||this.moving||this.busy||this.queue.length||this.factoryUntil>Date.now())throw Error('Droid busy. Wait before trying again.')
  }
  async uploadStudio(steps,slot,progress=()=>{}){
    const {packets}=compileDepot(steps,slot)
    this.checkStudio()
    this.programming=true
    try{
      // Do not interleave heartbeat, control writes or automatic retries with recording.
      for(const [i,packet] of packets.entries()){
        if(this.closed||this.closing||!this.active)throw Error('Connection lost.')
        await this.transport.call('write',{id:this.id,packet})
        progress(i+1,packets.length)
        await wait(120)
      }
      await wait(500)
    }catch(error){
      this.scriptFault=true
      throw Error('Upload incomplete. Power-cycle and reconnect before using the droid. '+error.message)
    }finally{this.programming=false}
  }
  async playStudio(slot){
    this.checkStudio()
    const packet=playSlot(slot)
    this.factoryUntil=Date.now()+10000
    await this.write(packet)
  }
  async runFactory(id){
    if(!this.active||this.closed||this.closing)throw Error('Reconnect the droid.')
    if(this.busy||this.moving||this.factoryUntil>Date.now())throw Error('Droid busy. Wait before playing again.')
    const packet=depotPacket.factory(this.profile,id)
    this.factoryUntil=Date.now()+(id%8===0?22000:12000)
    await this.write(packet)
  }
  playTrack(bank,track){
    this.enqueue('Play sound',[depotPacket.bank(bank),depotPacket.play(track)])
  }
  enqueue(key,packets,opts={}) {
    if(this.programming||this.scriptFault||this.closed||!this.active)return
    this.queue=this.queue.filter(b=>b.key!==key)
    const batch={key,packets,opts}
    if(key==='stop')this.queue.unshift(batch)
    else this.queue.push(batch)
    if(!this.busy)this.drain()
  }
  async drain(){
    this.busy=true
    try {
      while(this.queue.length&&!this.closed) {
        const batch=this.current=this.queue.shift()
        for(const [i,p] of batch.packets.entries()){
          if(batch.canceled||this.closed)break
          const clear=batch.key==='stop' && i===batch.packets.length-1
          await this.write(p,{...batch.opts,clear})
          if(i+1<batch.packets.length)await wait(batch.key==='Play sound'?100:18)
        }
        this.current=null
      }
    } catch(e) {
      this.queue=[]
      if(!this.closed)this.report('lost',this,e.message)
    } finally {this.busy=false}
  }
  stops() {
    const packets=traction(this.profile,0,0)
    if(this.profile==='wheels')packets.push(depotPacket.dome(0))
    return packets
  }
  drive(speed,heading,reverse=false) {
    if(!this.profile)return
    const a=heading*Math.PI/180
    const forward=Math.cos(a)*speed*(reverse?-1:1)
    const turn=Math.sin(a)*speed
    this.moving=true
    this.enqueue('drive',traction(this.profile,forward,turn),{fallback:this.stops()})
  }
  head(sign) {
    if(this.profile!=='wheels')return
    this.stop()
    this.moving=true
    this.enqueue('head',[sign?depotPacket.dome(sign*155):depotPacket.center],{fallback:this.stops(),duration:sign?1150:3550})
    this.headTimer=setTimeout(()=>this.stop(),sign?300:2900)
  }
  brake(){this.stop()}
  stop() {
    clearTimeout(this.headTimer)
    if(this.current && this.current.key!=='stop')this.current.canceled=true
    this.queue=this.queue.filter(b=>b.key==='stop')
    if(!this.moving)return
    this.moving=false
    this.enqueue('stop',this.stops())
  }
  async close() {
    if(this.closed||this.closing)return
    this.closing=true
    clearInterval(this.heartbeat)
    this.stop()
    for(let i=0;i<25&&this.busy;i++)await wait(20)
    this.active=false
    this.closed=true
    await this.transport.call('close',{id:this.id}).catch(()=>{})
  }
}

export function depotPanel({$,icon,choice,need,toast,release,selected,profile:readProfile}) {
  const d=depotPacket
  $('depotControls').innerHTML=`<article class="card controls">
    <div class="row"><h2 id="depotHeading">Droid controls</h2><span class="tag" id="depotBadge">Droid Depot</span><button id="depotZero" class="link">${icon('reset')}Center</button></div>
    <p id="depotGuide"></p>
    <div id="depotDome">
      <div class="domeRail"><input id="depotTurn" type="range" min="-1" max="1" value="0" aria-label="Turn dome" aria-valuetext="Neutral"></div>
    </div>
    <p id="depotTip"></p>
    </article>
    <article class="card controls">
    <div class="row"><h2 id="depotSoundTitle">Sounds &amp; lights</h2><button class="link" id="depotNext">Next sound ${icon('arrow',16)}</button></div>
      <div class="inline"><select id="bankDD" class="full" aria-label="Sound bank">${choice(banks.map((name,i)=>(i+1)+' · '+name),0)}</select>
      <select id="clipDD" aria-label="Track">${choice(Object.fromEntries(Array.from({length:99},(_,i)=>[i,'Track '+(i+1)])))}</select>
      <button id="playDD" class="primary">${icon('play',15)}Play</button></div>
      <div class="inline">${icon('sound')}<input type="range" min="0" max="100" value="50" id="volumeDD" aria-label="Depot volume"><output id="volDD">50%</output></div>
      <div class="split" id="lightsDD"><button id="onDD">Lights on</button><button id="offDD">Lights off</button></div>
      <small>Tracks depend on the personality chip. Some include motion.</small>
    </article>`
  function action(key,packets) {
    if(!need())return
    const group=selected()
    for(const unit of group)unit.enqueue(key,packets)
    toast((group.length>1?'Droid Depot All':group[0].name)+' · '+key)
  }
  function head(sign){
    if(!need(true))return
    release()
    for(const unit of selected())unit.head(sign)
  }
  const turn=$('depotTurn')
  turn.oninput=()=>turn.setAttribute('aria-valuetext',['Left','Neutral','Right'][Number(turn.value)+1])
  turn.onchange=()=>{
    const direction=Number(turn.value)
    turn.value=0
    turn.oninput()
    if(direction)head(-direction)
  }
  $('depotZero').onclick=()=>head(0)
  $('playDD').onclick=()=>{if(need())for(const unit of selected())unit.playTrack(+$('bankDD').value,+$('clipDD').value)}
  $('depotNext').onclick=()=>action('Next sound',[d.next])
  $('onDD').onclick=()=>action('Lights on',[d.lights(true)])
  $('offDD').onclick=()=>action('Lights off',[d.lights(false)])
  $('volumeDD').oninput=e=>{
    $('volDD').textContent=e.target.value+'%'
    e.target.style.setProperty('--pct',e.target.value+'%')
  }
  $('volumeDD').onchange=e=>action('Volume',[d.volume(+e.target.value)])
  return {head,update(){
    const profile=readProfile(),group=selected(),unit=group[0]
    $('depotHeading').textContent=group.length>1?'Group steering':profile==='wheels'?'Dome & steering':profile==='ball'?'Ball steering':'Choose chassis'
    $('depotSoundTitle').textContent=profile==='wheels'?'Sounds & lights':'Sounds'
    $('depotGuide').textContent=group.length>1?group.map(r=>r.name).join(' · '):unit?unit.name+' · '+(unit.personality?.label||'Personality unavailable'):'Turn off the handheld remote, restart your droid and choose Connect.'
    $('depotBadge').hidden=profile==='wheels'
    $('depotZero').hidden=$('lightsDD').hidden=$('depotDome').hidden=profile!=='wheels'
    $('depotTip').textContent=profile==='mixed'?'Drive and sound controls apply to all Depot droids. Select an R / C droid for dome and lights.':profile==='wheels'?'Q / E nudges the dome. C requests center. C-series support may vary.':
      profile==='ball'?'Up and down roll the ball. Left and right rotate it.':'Choose wheels or ball to enable drive commands.'
  }}
}
