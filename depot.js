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
  receive(bytes) {
    if(bytes[2]===129) {
      this.confirmed=true
      this.report('state',this)
    }
  }
  enqueue(key,packets,opts={}) {
    if(this.closed||!this.active)return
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
          if(i+1<batch.packets.length)await wait(18)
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

export function depotPanel({$,icon,choice,need,toast,release,current,refresh,profile:readProfile}) {
  const d=depotPacket
  $('depotControls').innerHTML=`<article class="card controls">
    <div class="row"><h2 id="depotHeading">Droid controls</h2><span class="tag">Droid Depot</span></div>
    <p id="depotGuide"></p>
    <label class="stack">Chassis<select id="chassis"><option value="">Select type</option><option value="wheels">R-series / C-series · wheels</option><option value="ball">BB-series · rolling</option></select></label>
    <div class="stances" id="depotDome">
      <button id="depotLeft">${icon('left')}Dome</button><button id="depotZero">Center</button><button id="depotRight">Dome${icon('right')}</button>
    </div>
    <p id="depotTip"></p>
    </article>
    <article class="card controls">
    <div class="row"><h2 id="depotSoundTitle">Sounds &amp; lights</h2><button class="link" id="depotNext">Next sound ${icon('arrow',16)}</button></div>
      <div class="inline"><select id="bankDD" class="full" aria-label="Sound bank">${choice({0:'Default',1:'General',2:'Droid Depot',3:'Resistance',4:'Bank 4',5:'Nearby droid',6:'Marketplace',7:'First Order',8:'Activation',9:'Motors',10:'Bank 10',11:'Accessory'},1)}</select>
      <select id="clipDD" aria-label="Track">${choice(Object.fromEntries(Array.from({length:16},(_,i)=>[i,'Track '+(i+1)])))}</select>
      <button id="playDD" class="primary">${icon('play',15)}Play</button></div>
      <div class="inline">${icon('sound')}<input type="range" min="0" max="100" value="50" id="volumeDD" aria-label="Depot volume"><output id="volDD">50%</output></div>
      <div class="split" id="lightsDD"><button id="onDD">Lights on</button><button id="offDD">Lights off</button></div>
      <small>Tracks depend on the personality chip. Some include motion.</small>
    </article>`
  function action(key,packets) {
    if(!need())return
    current().enqueue(key,packets)
    toast(current().name+' · '+key)
  }
  function head(sign){if(!need(true))return;release();current().head(sign)}
  $('depotLeft').onclick=()=>head(1)
  $('depotRight').onclick=()=>head(-1)
  $('depotZero').onclick=()=>head(0)
  $('chassis').onchange=e=>{
    if(!need()){e.target.value='';return}
    release()
    current().profile=e.target.value
    refresh()
  }
  $('playDD').onclick=()=>action('Play sound',[d.bank(+$('bankDD').value),d.play(+$('clipDD').value)])
  $('depotNext').onclick=()=>action('Next sound',[d.next])
  $('onDD').onclick=()=>action('Lights on',[d.lights(true)])
  $('offDD').onclick=()=>action('Lights off',[d.lights(false)])
  $('volumeDD').oninput=e=>{
    $('volDD').textContent=e.target.value+'%'
    e.target.style.setProperty('--pct',e.target.value+'%')
  }
  $('volumeDD').onchange=e=>action('Volume',[d.volume(+e.target.value)])
  return {head,update(){
    const profile=readProfile()
    $('depotHeading').textContent=profile==='wheels'?'Dome & steering':profile==='ball'?'Ball steering':'Choose chassis'
    $('depotSoundTitle').textContent=profile==='wheels'?'Sounds & lights':'Sounds'
    $('depotGuide').textContent=current()?current().name+' · Galaxy’s Edge':'Turn off the handheld remote, restart your droid and choose Connect.'
    $('chassis').disabled=!current()
    $('chassis').value=profile
    $('lightsDD').hidden=$('depotDome').hidden=profile!=='wheels'
    $('depotTip').textContent=profile==='wheels'?'Q / E nudges the dome. C requests center. C-series support may vary.':
      profile==='ball'?'Up and down roll the ball. Left and right rotate it.':'Choose wheels or ball to enable drive commands.'
  }}
}
