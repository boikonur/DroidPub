import {cmd} from './protocol.js'
import {drawPose,drawTrace,poseAngles,relativeAngle} from './instruments.js'

const labels=['Pitch','Roll','Yaw']
const fields=['Battery','Voltage warning','Stance','Dome','Speed','Position X / Y']
const stats=names=>names.map(name=>'<div><span>'+name+'</span><b>—</b></div>').join('')
function scope(key,title,unit){
  return `<article class="card scope" id="${key}">
    <div class="row"><h2>${title}</h2><span class="scopeUnit">${unit}</span></div>
    <div class="axisValues">${stats(['X','Y','Z'])}</div>
    <div class="plot"><canvas aria-label="${title} over the last ten seconds"></canvas></div>
  </article>`
}
const number=(n,d=1)=>Number(n.toFixed(d)).toFixed(d).replace('-','−')
const angle=n=>number(n)+'°'

export function installSensors({$,icon,connections}){
  $('sensors').innerHTML=`
    <div class="sensorBar">
      <div class="sensorSource"><strong id="sensorName"></strong>
        <span id="sensorState" role="status"></span><span id="sensorRate"></span>
      </div>
      <button id="sensorToggle" class="ghost"></button>
    </div>
    <article class="card night attitude">
      <div class="row"><h2>3D orientation</h2>
        <button id="zeroYaw" class="link" title="Change the displayed yaw without changing the drive heading"></button>
      </div>
      <div class="pose">
        <canvas id="attitude" aria-label="Body orientation and dome rotation. The gold arrow shows the front of the body."></canvas>
        <label class="poseSpeed">Transition
          <select id="poseSpeed" aria-label="3D transition speed">
            <option value="0">Instant</option>
            <option value="120">Fast</option>
            <option value="240" selected>Smooth</option>
            <option value="480">Slow</option>
          </select>
        </label>
      </div>
      <div class="angles">${stats(labels)}</div>
    </article>
    <div class="sensorScopes">
      ${scope('accel','Accelerometer','g')}
      ${scope('gyro','Gyroscope','°/s')}
    </div>
    <div class="card sensorFacts">${stats(fields)}</div>
    <small class="sensorNote">The arrow points forward. Speed and position are estimates. Battery and stance refresh every 5 s.
      <span title="Adapted from https://poly.pizza/m/dPgkqmBDqgH · https://creativecommons.org/licenses/by/3.0/">R2-D2 by Eric Finn · CC BY 3.0</span></small>`
  const toggle=$('sensorToggle'),zero=$('zeroYaw'),state=$('sensorState')
  const speed=$('poseSpeed')
  if(matchMedia('(prefers-reduced-motion: reduce)').matches)speed.value='0'
  const values=selector=>[...$('sensors').querySelectorAll(selector+' b')]
  const readings={angles:values('.angles'),accel:values('#accel'),gyro:values('#gyro'),facts:values('.sensorFacts')}
  const canvases=['accel','gyro'].map(id=>$(id).querySelector('canvas'))
  let visible=false,robot=null,running=false,session=0,watchdog,poll,raf,zeroAt=null
  let readingsDirty=false,smoothSince=-Infinity
  const history=[]
  const latest=()=>history[history.length-1]
  function update(nodes,data){
    nodes.forEach((node,i)=>{
      const text=data[i]||'—'
      if(node.textContent!==text)node.textContent=text
    })
  }
  function status(label,live=false){
    state.textContent=label
    state.classList.toggle('receiving',live)
    if(!live)$('sensorRate').textContent=''
    toggle.innerHTML=!robot?icon('bluetooth',16)+'Connect':running?icon('pause',16)+'Pause':icon('play',16)+(latest()?'Resume':'Start')
    toggle.className=running?'ghost':'primary'
  }
  function calibrated(angles){
    if(angles.length&&zeroAt!==null)angles[2]=relativeAngle(angles[2],zeroAt)
    return angles
  }
  function paintReadings(s){
    zero.disabled=!s
    const yawLabel=zeroAt===null?'Zero yaw':'Reset yaw'
    if(zero.textContent!==yawLabel)zero.innerHTML=icon('reset',16)+yawLabel
    update(readings.angles,s?calibrated([...s.angles]).map(angle):[])
    update(readings.accel,s?s.accel.map(v=>number(v,3)):[])
    update(readings.gyro,s?s.gyro.map(v=>number(v,2)):[])
    update(readings.facts,s?[s.voltage,s.warning,s.stance,angle(s.dome),
      number(Math.hypot(...s.velocity)*100)+' cm/s',s.position.map(v=>number(v*100)).join(' / ')+' cm']:[])
    readings.facts[1].classList.toggle('sensorWarning',['Low','Critical'].includes(s?.warning))
    drawTrace(canvases[0],history,'accel')
    drawTrace(canvases[1],history,'gyro')
  }
  function paint(now){
    raf=0
    if(!visible)return
    const s=latest(),duration=running?Number(speed.value):0
    if(readingsDirty){
      readingsDirty=false
      paintReadings(s)
    }
    drawPose($('attitude'),calibrated(poseAngles(history,now,duration,smoothSince)))
    if(duration&&history.length>1&&s.time>smoothSince&&now<s.time+duration)
      raf=requestAnimationFrame(paint)
  }
  function redraw(){
    readingsDirty=true
    if(visible&&!raf)raf=requestAnimationFrame(paint)
  }
  const observer=new ResizeObserver(redraw)
  for(const canvas of [$('attitude'),...canvases])observer.observe(canvas)
  function pause(reason='Paused'){
    if(!running)return
    running=false
    session++
    clearTimeout(watchdog)
    clearInterval(poll)
    robot.stopSensors()
    status(reason)
    redraw()
  }
  function pollFacts(){
    if(!running||!robot.active||robot.closing)return
    for(const c of [cmd.voltage,cmd.voltageState,cmd.queryLegs])
      robot.send(c,{silent:true,sensorFact:true,key:'sensorFact'+c[0]+'/'+c[1]})
  }
  async function start(){
    if(!robot||running||document.hidden)return
    const token=++session
    running=true
    history.length=0
    smoothSince=-Infinity
    status('Waiting for data…')
    redraw()
    try{
      const ok=await robot.startSensors()
      if(session!==token)return
      if(!ok)return pause('Unavailable · try again')
      if(!latest())watchdog=setTimeout(()=>pause('No sensor data · try again'),3500)
      pollFacts()
      poll=setInterval(pollFacts,5000)
    }catch(error){
      if(session===token)pause(error.message)
    }
  }
  function sample(source,s){
    if(source!==robot||!running)return
    clearTimeout(watchdog)
    watchdog=setTimeout(()=>pause('Signal lost · last reading'),2500)
    if(!history.length)status('Live',true)
    const fresh=key=>s.time-robot.sensorTimes[key]<11000
    s.voltage=fresh('voltage')?robot.voltage:''
    s.warning=fresh('warning')?robot.voltageState:''
    s.stance=fresh('stance')?['Unknown','Tripod','Stand','Waddle'][robot.stance]:''
    history.push(s)
    while(history.length>300||s.time-history[0].time>10000)history.shift()
    const elapsed=s.time-history[0].time
    const rate=elapsed>=1000?number((history.length-1)*1000/elapsed)+' Hz':''
    if($('sensorRate').textContent!==rate)$('sensorRate').textContent=rate
    redraw()
  }
  function select(show,source){
    const next=show&&source?.r2?source:null
    if(visible===show&&robot===next)return
    pause()
    visible=show
    robot=next
    history.length=0
    zeroAt=null
    if(!show){
      cancelAnimationFrame(raf)
      raf=0
      return
    }
    $('sensorName').textContent=robot?.name||'R2 sensors'
    status(robot?'Paused':'Connect an R2-D2 or R2-Q5')
    redraw()
    if(robot)start()
  }
  toggle.onclick=()=>!robot?connections():running?pause():start()
  speed.onchange=()=>{
    smoothSince=latest()?.time??-Infinity
    redraw()
  }
  zero.onclick=()=>{
    if(!latest())return
    zeroAt=zeroAt===null?latest().angles[2]:null
    smoothSince=latest().time
    redraw()
  }
  return {select,pause,sample}
}
