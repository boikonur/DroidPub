import {scanChart} from './graphics.js'
import {cmd,clamp} from './protocol.js'
import {length,simplify,trajectory,cornerPlan,patrolPlan} from './programs.js'
import {emotes} from './catalog.js'

const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms))
const palette={D2:'#78cbff',Q5:'#ffb86e',BB:'#ff775f',GB:'#8be2bd'}
export function installMotion({$,selected,need,stop,toast,choice,send,readSpeed,icon}) {
  const hint='<p>Use a clear floor away from drops. Set forward on the Drive screen first. Keep watch and press Space to stop. Collision reports can arrive late.</p>'
  const actions={12:'Excited',15:'Laugh',16:'No',21:'Yes',22:'Scan',24:'Surprised'}
  $('routes').innerHTML=`<article class="card night controls">
    <div class="row"><h2>Draw &amp; drive</h2><button id="routeTool" class="ghost" aria-pressed="false" title="Switch between freehand and point drawing"><img src="icons/UI_Icon_DrawAndDrive_R2D2.png" width="32" alt=""><span>Freehand</span></button></div>
    <svg id="map" viewBox="0 0 550 400">
      <defs><pattern id="grid" width="50" height="50" patternUnits="userSpaceOnUse"><path d="M50 0H0V50" stroke="#93c6f099" stroke-width="1.5" fill="none"/></pattern></defs>
      <rect width="550" height="400" fill="url(#grid)" />
      <g id="line"></g><g id="marker"></g>
    </svg>
    <div class="row"><span id="routeInfo"></span><button id="undo" class="ghost">Undo</button></div>
    <div class="row"><button id="clearPath" class="ghost">${icon('reset')}Reset</button><button class="primary" id="runRoute"></button></div>
    </article>
    <article class="card controls"><h2>Route controls</h2>
      <p>Drag on the grid or click to place points. Add a reaction at the last point, then continue drawing. Timed routes may drift.</p>
      <div class="inline"><select id="waypoint" aria-label="Waypoint reaction" class="full">${choice(actions,22)}</select><button id="mark">${icon('tag',17)}Add here</button></div>
      <label class="stack">Travel time per square<select id="scale">${choice({350:'0.35 seconds',600:'0.6 seconds',900:'0.9 seconds'},600)}</select></label>
      <label class="inline"><input type="checkbox" id="cornerStops"> Slow down and stop before turns of 75° or more</label>
      <div class="split"><button id="saveRoute">Save route</button><button id="loadRoute">Load saved</button></div>
      ${hint}
    </article>`
  $('patrol').innerHTML=`<article class="card night controls">
    <div class="row"><h2>Patrol monitor</h2><span id="eta">Standby</span></div>
    <div class="patrolInstruments">
      <div id="patrolClock">${scanChart('clockFace')}<output id="elapsed">00:00</output></div>
      <div class="acceleration"><small>Estimated acceleration · m/s²</small>
        <svg viewBox="0 0 240 64" aria-label="Change in reported speed over time"><path d="M0 32H240" stroke="#88a4cb"/><g id="speedTrace"></g></svg>
      </div>
    </div>
    <svg viewBox="0 0 500 355" id="radar">
      <g stroke="#6688bd" stroke-width="1" fill="none" opacity=".55"><path d="M0 178h500M250 0v355"/>
      ${[40,80,120,160].map(r=>'<circle cx="250" cy="178" r="'+r+'"/>').join('')}</g>
      <g id="tracks"></g>
    </svg>
    <div id="metrics">Position and speed will appear during patrol.</div>
    </article><article class="card controls"><h2>Patrol settings</h2>
      <p>Follow a timed pattern alone or with all connected droids. Live trails use the robots’ own position estimates.</p>
      <label class="stack">Pattern<select id="pattern">${choice({square:'Square',triangle:'Triangle',sweep:'Area sweep',roam:'Roam · 5–9 second legs, gradual turns'})}</select></label>
      <small id="roamHint" hidden>Use a large open space. Roam accelerates and slows over one second. Speed stays within your setting. No automatic return.</small>
      <label class="stack">Driving time<select id="duration">${choice({8:'8 seconds',16:'16 seconds',30:'30 seconds',60:'1 minute'})}</select></label>
      <div class="block">${icon('patrol',25)}<p>Stops the group on a reported impact. No edge or obstacle detection.</p></div>
      ${hint}<button id="runPatrol" class="primary"></button>
    </article>`
  let points=[],history=[],drawing=null,job=null,trails=new Map()
  $('pattern').onchange=()=>$('roamHint').hidden=$('pattern').value!=='roam'
  const map=$('map')
  const steps=()=>{
    const plan=trajectory(points,+$('scale').value)
    return $('cornerStops').checked?cornerPlan(plan):plan
  }
  const speed=()=>Math.min(readSpeed(),40)
  function draw() {
    const list=simplify(points)
    $('line').innerHTML=points.length?
      '<polyline fill="none" stroke="#8adfff" stroke-dasharray="10 9" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" points="'+list.map(p=>p.x+','+p.y).join(' ')+'"/>'+
      list.map((p,i)=>`<circle cx="${p.x}" cy="${p.y}" r="${p.effect?10:6}" fill="${p.effect?'#ffbf6b':i?'#76c7ff':'#55e4b7'}" stroke="#153659" stroke-width="2"/>${p.effect?'<text x="'+clamp(p.x,45,505)+'" y="'+(p.y>30?p.y-16:p.y+23)+'" fill="white" text-anchor="middle" font-size="15">'+actions[p.effect]+'</text>':''}`).join(''):
      '<text x="275" y="200" fill="#c6d9fc" font-size="19" text-anchor="middle">Draw your path here</text>'
    const plan=steps()
    const time=plan.reduce((n,s)=>n+s.ms,0)
    const turns=plan.reduce((n,s)=>n+(s.stopMs||0)+(s.turnMs||0),0)
    $('routeInfo').textContent=(time/1000).toFixed(1)+' s driving · '+points.filter(p=>p.effect).length+' reactions'+(turns?' · '+(turns/1000).toFixed(1)+' s turning':'')
    $('runRoute').disabled=!time||!!job
    $('runPatrol').disabled=!!job
    for(const id of ['runRoute','runPatrol'])$(id).innerHTML=icon('play',16)+'Start '+(id==='runRoute'?'route':'patrol')+' · '+speed()+'%'
  }
  function addPoint(e,threshold) {
    if(job||points.length>=600)return
    const location=new DOMPoint(e.clientX,e.clientY).matrixTransform(map.getScreenCTM().inverse())
    const p={x:Math.round(clamp(location.x,8,542)),y:Math.round(clamp(location.y,8,392))}
    if(points.length && length(points.at(-1),p)<threshold)return
    points.push(p)
    draw()
  }
  const snapshot=()=>{history.push(points.map(p=>({...p})));if(history.length>50)history.shift()}
  let pointMode=false
  $('routeTool').onclick=()=>{
    pointMode=!pointMode
    $('routeTool').setAttribute('aria-pressed',pointMode)
    $('routeTool').querySelector('span').textContent=pointMode?'Point by point':'Freehand'
  }
  map.onpointerdown=e=>{
    if(job||drawing!==null)return
    drawing=e.pointerId
    map.setPointerCapture(drawing)
    snapshot()
    addPoint(e,4)
  }
  map.onpointermove=e=>{if(!pointMode&&e.pointerId===drawing)addPoint(e,12)}
  map.onlostpointercapture=map.onpointerup=map.onpointercancel=e=>{if(e.pointerId===drawing)drawing=null}
  $('clearPath').onclick=()=>{if(!job){snapshot();points=[];draw()}}
  $('undo').onclick=()=>{if(!job&&history.length){points=history.pop();draw()}}
  $('scale').onchange=$('cornerStops').onchange=draw
  $('mark').onclick=()=>{
    if(job)return
    if(points.length<2)return toast('Draw a path first.')
    snapshot()
    points.at(-1).effect=+$('waypoint').value
    draw()
  }
  $('saveRoute').onclick=()=>{
    if(points.length<2)return toast('Draw a path first.')
    localStorage.setItem('route',JSON.stringify({points,scale:$('scale').value,corners:$('cornerStops').checked}))
    toast('Route saved on this device')
  }
  $('loadRoute').onclick=()=>{
    if(job)return
    const saved=JSON.parse(localStorage.getItem('route')||'null')
    if(!saved)return toast('No route saved yet.')
    snapshot()
    points=saved.points
    $('scale').value=saved.scale
    $('cornerStops').checked=saved.corners===true
    draw()
  }
  function cancel() {
    if(!job)return
    const current=job
    job=null
    if(current.patrol){
      clearInterval(current.timer)
      $('patrolClock').classList.remove('running')
    }
    for(const r of current.group) {
      r.brake()
      r.send(cmd.collisions(false),{silent:true,cleanup:true})
      if(current.patrol)r.send(cmd.stream(false),{silent:true,cleanup:true})
    }
    $('marker').replaceChildren()
    $('eta').textContent='Stopped'
    draw()
  }
  async function run(plan,patrol=false) {
    if(job||!plan.length||!need(true))return
    let remaining=plan.reduce((sum,s)=>sum+s.ms,0)
    if(remaining>60500||plan.filter(s=>s.effect).length>8)return toast('Limit the route to 60 driving seconds and 8 reactions.')
    const group=selected(), run=job={group,patrol}
    const current=()=>run===job
    const status=msg=>$(patrol?'eta':'routeInfo').textContent=msg
    const velocity=Math.round(speed()*2.55)
    trails=new Map()
    draw()
    status('Preparing droids…')
    if(patrol) {
      $('tracks').replaceChildren()
      $('speedTrace').replaceChildren()
      $('elapsed').textContent='00:00'
      $('patrolClock').classList.add('running')
      const started=performance.now()
      run.timer=setInterval(()=>{
        const seconds=Math.floor((performance.now()-started)/1000)
        $('elapsed').textContent=[Math.floor(seconds/60),seconds%60].map(n=>String(n).padStart(2,'0')).join(':')
      },250)
      $('metrics').textContent='Waiting for sensor data…'
      send(cmd.resetLocator)
      send(cmd.stream(true))
    }
    send(cmd.collisions(true))
    await delay(patrol?450:150)
    for(const step of plan) {
      if(!current())return
      if(group.some(r=>['Charged','Charging','Critical'].includes(r.battery))) {
        stop(false)
        return toast('Check the charging cable and battery before driving.')
      }
      while(group.map(r=>r.prepare()).some(ms=>ms>0)) {
        await delay(80)
        if(!current())return
      }
      if(step.stopMs){
        status('Turning · '+step.heading+'°')
        group.forEach(r=>r.brake())
        await delay(step.stopMs)
        if(!current())return
        group.forEach(r=>r.drive(0,step.heading))
        await delay(step.turnMs)
        if(!current())return
        if(group.some(r=>['Charged','Charging','Critical'].includes(r.battery)))return stop(false)
      }
      const driveSpeed=step.slow?Math.round(velocity*3/8):velocity
      const start=performance.now()
      while(current()) {
        const elapsed=performance.now()-start
        if(elapsed>=step.ms)break
        const v=step.ramp?Math.round(Math.min(velocity,step.limit*2.55)*Math.min(1,(elapsed+100)/1000,(step.ms-elapsed)/1000)):driveSpeed
        group.forEach(r=>r.drive(v,step.heading))
        status(Math.ceil((remaining-elapsed)/1000)+' s left · '+step.heading+'°')
        if(!patrol) {
          const {from,to}=step, t=elapsed/step.ms
          $('marker').innerHTML=`<circle cx="${from.x+(to.x-from.x)*t}" cy="${from.y+(to.y-from.y)*t}" r="11" fill="white" stroke="#2e6ffa" stroke-width="4"/>`
        }
        await delay(Math.min(200,step.ms-elapsed))
      }
      if(!current())return
      remaining-=step.ms
      if(step.effect) {
        status(emotes[step.effect])
        const finished=await Promise.all(group.map(r=>r.react(step.effect)))
        if(!current())return
        if(!finished.every(Boolean)){
          stop(false)
          return toast('Waypoint reaction interrupted. Route stopped.')
        }
      }
    }
    if(!current())return
    cancel()
    status('Completed')
    toast(patrol?'Patrol complete':'Route complete')
  }
  $('runRoute').onclick=()=>run(steps())
  $('runPatrol').onclick=()=>run(patrolPlan($('pattern').value,+$('duration').value),true)
  function position(r) {
    if(!job?.patrol || !job.group.includes(r))return
    if(!trails.has(r))trails.set(r,[])
    const track=trails.get(r)
    const now=performance.now()
    const previous=track.at(-1)
    const dt=previous?(now-previous.time)/1000:0
    const acceleration=dt>=.05&&dt<1.5?(r.odometry.v-previous.v)/dt:null
    track.push({...r.odometry,time:now,acceleration})
    $('speedTrace').innerHTML=[...trails].map(([unit,path])=>{
      let start=true
      const trace=path.slice(-60).map(sample=>{
        if(sample.acceleration===null){start=true;return ''}
        const x=240-(now-sample.time)/50
        const y=32-clamp(sample.acceleration,-3,3)*10
        const command=start?'M':'L'
        start=false
        return command+x+','+y
      }).join('')
      return `<path d="${trace}" fill="none" stroke="${palette[unit.model]}" stroke-width="2"/>`
    }).join('')
    const size=Math.max(1,...[...trails.values()].flat().map(p=>Math.max(Math.abs(p.x),Math.abs(p.y))))
    const xy=p=>[250+156*p.x/size,178-156*p.y/size]
    $('tracks').innerHTML=[...trails].map(([unit,path])=>{
      const m=unit.model
      const [x,y]=xy(path.at(-1))
      return `<polyline points="${path.map(p=>xy(p).join(',')).join(' ')}" fill="none" stroke="${palette[m]}" stroke-width="3"/><circle cx="${x}" cy="${y}" r="6" fill="${palette[m]}"/>`
    }).join('')
    $('metrics').innerHTML=[...trails].map(([unit,path])=>{
      const model=unit.model
      const {x,y,v}=path.at(-1)
      return '<span style="color:'+palette[model]+'">'+unit.name+' ('+x.toFixed(2)+', '+y.toFixed(2)+') m · '+v.toFixed(2)+' m/s</span>'
    }).join(' / ')
  }
  draw()
  return {draw,position,cancel,running:()=>!!job,collision:r=>{
    if(job?.group.includes(r)){stop(false);toast(r.name+' reported an impact. Group stopped.')}
  }}
}
