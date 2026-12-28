import {StudioControl,validateCue,validateTimeline,reactions} from './studio-control.js'
import {sounds} from './catalog.js'
import {models,photo} from './models.js'

const pages={living:'Living Droid',timeline:'Timeline',tracks:'Tracks & stance',sensors:'Sensors',diagnostics:'Diagnostics'}
const types={reaction:'Reaction',dome:'Dome',lights:'Lights',sound:'Sound',stance:'Stance',wait:'Wait'}
const icons={living:'wave',timeline:'studio',tracks:'drive',sensors:'sensors',diagnostics:'sensors'}
const storage=model=>'droidpub.sequence.v1.'+model
const example=()=>[
  {kind:'lights',value:[65,145,255,170,255,70,30,115],ms:500},
  {kind:'dome',value:-35,ms:750},{kind:'dome',value:35,ms:750},
  {kind:'dome',value:0,ms:500},{kind:'reaction',value:21,ms:500}
]
const hex=bytes=>'#'+bytes.map(n=>n.toString(16).padStart(2,'0')).join('')
const rgb=s=>s.slice(1).match(/../g).map(x=>parseInt(x,16))
const secs=ms=>Number((ms/1000).toFixed(2))+' s'
function summary(model,{kind,value}){
  if(kind==='dome')return value+'°'
  if(kind==='stance')return value===1?'Tripod':'Stand'
  if(kind==='reaction')return reactions(model)[value]
  if(kind==='lights')return '<i style="background:'+hex(value.slice(0,3))+'"></i> Front <i style="background:'+hex(value.slice(4,7))+'"></i> Rear'
  if(kind==='sound')return Object.keys(sounds[model]).find(k=>sounds[model][k].includes(value))+' · '+value
  return 'Pause'
}

export function installStudio({$,icon,choice,connections,sensors,openFirmware}){
  const root=$('studioTools')
  let model,robot,control,mode='living',list,edit=-1,hold=null
  const drafts=new Map()
  const button=(id,label,primary=false)=>'<button id="'+id+'" class="'+(primary?'primary':'ghost')+'" data-ready>'+label+'</button>'
  const help=text=>'<p class="studioHint">'+text+'</p>'
  function status(text,warn=false){
    $('studioMessage').textContent=text
    $('studioMessage').classList.toggle('warn',warn)
  }
  function busy(kind){
    for(const node of root.querySelectorAll('[data-ready]'))node.disabled=!robot||!!kind
    for(const node of root.querySelectorAll('[data-edit]'))node.disabled=!!kind
    if($('tankHold'))$('tankHold').disabled=!robot||!!kind&&kind!=='tracks'
    if($('trophyOff'))$('trophyOff').disabled=!robot||!!kind&&kind!=='living'
    $('studioCancel').disabled=!kind
    if(!kind){
      if($('playSequence')){
        $('playSequence').disabled=!robot||!list.length
        $('saveSequence').disabled=!list.length
      }
      hold=null
      $('tankHold')?.classList.remove('holding')
      $('studioClock')?.replaceChildren()
      for(const row of root.querySelectorAll('.playing'))row.classList.remove('playing')
    }
  }
  function emit(type,value){
    if(type==='busy')return busy(value)
    if(type==='warning')return status(value,true)
    if(type==='listening'){
      for(const id of ['testStand','testTripod','testCenter'])if($(id))$(id).disabled=!value
      return
    }
    if(type==='event'){
      if($('eventLog'))$('eventLog').textContent=value
      return status(value)
    }
    if(type==='remaining')$('studioClock').textContent=value+' s'
    if(type==='trophy'&&$('trophyRead'))$('trophyRead').textContent=value==null?'Checking…':value?'Enabled':'Disabled'
    if(type==='step'){
      for(const [index,row] of [...$('cueList').children].entries())row.classList.toggle('playing',value===index)
      status('Step '+(value+1)+' of '+list.length+' · '+types[list[value].kind])
    }
    if(type==='sample')value.forEach((v,i)=>$('reading'+i).textContent=String(+v.toFixed(3)))
    const cell=$('reading-'+type)
    if(cell)cell.textContent=value==null||typeof value==='number'&&!Number.isFinite(value)?'Unavailable':
      type==='position'?Number(value).toFixed(1)+' / 338.7':Array.isArray(value)?value.join('  /  '):value
  }
  async function act(fn,done='Complete'){
    const owner=control
    if(!owner)return connections()
    status('Waiting for droid…')
    try{
      const completed=await fn(owner)
      if(completed&&owner===control)status(done)
    }catch(error){if(control===owner)status(error.message,true)}
  }
  function cancel(){
    if(control?.active){
      control.stop()
      status('Stopped')
    }
    hold=null
  }
  function living(){
    const d2=model==='D2'
    $('studioBody').innerHTML=`<article class="card studioHero">
      <div class="studioDial">${photo(model)}</div>
      <div><small>${models[model]} · ONBOARD</small><h2>Trophy Mode</h2>
      <p>Let your droid choose reactions as it senses movement and changes in orientation.</p>
      <div class="row"><label for="livingTime">Duration</label><select data-edit id="livingTime"><option value="30">30 seconds</option><option value="60" selected>1 minute</option><option value="120">2 minutes</option></select></div>
      <div class="studioLine">${button('trophyStart',icon('play')+'Start session',true)}${button('trophyOff','Disable mode')}</div></div></article>
      <article class="card"><div class="row"><h2>Onboard behavior</h2><b id="studioClock"></b></div>
      <div class="studioLine">${button('trophyCheck','Read mode')}<output id="trophyRead">Not checked</output></div>
      <div class="behavior">${[['Movement',d2?8:7,'Excited · Surprised · Happy'],['Idle',3,'Idle 1 · Idle 2 · Idle 3'],['Long pause',d2?15:14,'Scan · Curious · Laugh'],['Orientation',3,(d2?'Annoyed':'Frustrated')+' · Angry']].map(([label,n,desc])=>'<div><b>'+label+'</b><small>'+desc+'</small><strong>'+n+'</strong></div>').join('')}</div>
      ${help('Counts come from the archived firmware. Use clear, level flooring and stay nearby. A lost Bluetooth link can leave this mode on. Reconnect and use Disable mode.')}</article>`
    $('trophyCheck').onclick=()=>act(c=>c.readTrophy(),'Mode checked')
    $('trophyStart').onclick=()=>act(c=>c.living(+$('livingTime').value),'Session ended · Check mode status')
    $('trophyOff').onclick=()=>{
      if(control?.job?.trophy)cancel()
      else control?.turnOff()
      status('Checking that Trophy Mode is off…')
    }
  }
  function drawList(){
    $('cueCount').textContent=list.length+' / 24'
    $('cueList').innerHTML=list.map((cue,i)=>`<li class="${edit===i?'editing':''}">
      <button class="cueEdit" data-edit="${i}" aria-label="Edit step ${i+1}"><b>${String(i+1).padStart(2,'0')}</b>
      <span>${types[cue.kind]}<small>${summary(model,cue)}</small></span><time>${secs(cue.ms)}</time></button>
      <button class="bare" data-edit data-up="${i}" aria-label="Move step ${i+1} up" ${!i?'hidden':''}>${icon('up',17)}</button>
      <button class="bare" data-edit data-remove="${i}" aria-label="Remove step ${i+1}">${icon('close',17)}</button></li>`).join('')
    $('playSequence').disabled=!robot||!list.length
    $('saveSequence').disabled=!list.length
    $('cueSubmit').textContent=edit<0?'Add step':'Update step '+(edit+1)
    $('newCue').hidden=edit<0
    $('durationSum').textContent='Delays · '+secs(list.reduce((sum,c)=>sum+c.ms,0))
  }
  function fields(value){
    const kind=$('cueKind').value
    const select=choices=>'<label>Action<select data-edit id="cueValue">'+choice(choices,value)+'</select></label>'
    let html=''
    if(kind==='reaction')html=select(reactions(model))
    if(kind==='stance')html=select({1:'Tripod',2:'Stand'})
    if(kind==='sound')html=select(Object.fromEntries(Object.entries(sounds[model]).flatMap(([k,ids])=>ids.map((n,i)=>[n,k+' '+(i+1)]))))
    if(kind==='dome')html=`<label>Dome angle (°)<input data-edit id="cueValue" type="number" min="-160" max="180" value="${value??0}"></label>`
    if(kind==='lights'){
      const v=value??[65,145,255,170,255,70,30,115]
      html=`<div class="split"><label>Front<input data-edit type="color" id="cueFront" value="${hex(v.slice(0,3))}"></label>
      <label>Rear<input data-edit type="color" id="cueRear" value="${hex(v.slice(4,7))}"></label>
      <label>Logic<input data-edit type="range" min="0" max="255" id="cueLogic" value="${v[3]}"></label>
      <label>Projector<input data-edit type="range" min="0" max="255" id="cueHolo" value="${v[7]}"></label></div>`
    }
    $('cueFields').innerHTML=html
  }
  function resetEdit(){
    edit=-1
    drawList()
  }
  function timeline(){
    $('studioBody').innerHTML=`<article class="card">
      <div class="row"><h2>Animation Studio</h2><b id="cueCount"></b></div>
      <div class="studioLine">${button('playSequence',icon('play')+'Play',true)}
      <button data-edit id="saveSequence">Save</button><button data-edit id="loadSequence">Load</button>
      <button data-edit id="clearSequence" class="link">Clear</button></div>
      <ol id="cueList"></ol><div class="row"><small id="durationSum"></small><small>${models[model]} · Local preset</small></div>
      </article>
      <article class="card"><h2>Step editor</h2>
      <div class="studioForm"><label>Step type<select id="cueKind" data-edit>${choice(types,'dome')}</select></label>
      <div id="cueFields"></div><label>Delay after step (seconds)<input id="cueDelay" data-edit type="number" value="1" min="0.25" max="10" step=".25"></label></div>
      <div class="studioLine"><button class="primary" data-edit id="cueSubmit">Add step</button><button data-edit class="link" id="newCue">Cancel edit</button></div>
      <label class="studioCheck"><input data-edit type="checkbox" id="linked" checked>Wait for reaction completion</label>
      ${help('Clear the floor before playing. If completion events are unavailable, uncheck this option to stop each reaction after its delay. Save keeps one sequence per model on this device. Nothing is uploaded to firmware.')}</article>`
    edit=-1
    fields()
    drawList()
    $('cueKind').onchange=()=>fields()
    $('cueList').onclick=e=>{
      const b=e.target.closest('button')
      if(!b||control?.active)return
      const {up,remove}=b.dataset
      if(up!=null&&+up>0){list.splice(+up-1,0,list.splice(+up,1)[0]);resetEdit()}
      else if(remove!=null){list.splice(+remove,1);resetEdit()}
      else{
        edit=+b.dataset.edit
        const cue=list[edit]
        $('cueKind').value=cue.kind
        $('cueDelay').value=cue.ms/1000
        fields(cue.value)
        drawList()
        $('cueKind').focus()
      }
    }
    $('newCue').onclick=resetEdit
    $('cueSubmit').onclick=()=>{
      const kind=$('cueKind').value
      const value=kind==='wait'?0:kind==='lights'?[...rgb($('cueFront').value),+$('cueLogic').value,...rgb($('cueRear').value),+$('cueHolo').value]:Number($('cueValue').value||NaN)
      try{
        const cue=validateCue(model,{kind,value,ms:Math.round(1000*+$('cueDelay').value)})
        if(edit>=0)list[edit]=cue
        else if(list.length<24)list.push(cue)
        else return status('The sequence already has 24 steps.',true)
        const added=edit<0
        resetEdit()
        if(added)$('cueList').scrollTop=$('cueList').scrollHeight
        status('Sequence edited')
      }catch(error){status(error.message,true)}
    }
    $('clearSequence').onclick=()=>{list.length=0;resetEdit()}
    $('saveSequence').onclick=()=>{
      try{localStorage.setItem(storage(model),JSON.stringify(validateTimeline(model,list)));status('Sequence saved on this device')}
      catch{status('Could not save this sequence.',true)}
    }
    $('loadSequence').onclick=()=>{
      try{const saved=validateTimeline(model,JSON.parse(localStorage.getItem(storage(model))))
        list.splice(0,list.length,...saved);resetEdit();status('Saved sequence loaded')}
      catch{status('No valid saved sequence for this model.',true)}
    }
    $('playSequence').onclick=()=>act(c=>c.play(list,$('linked').checked),'Sequence complete')
  }
  function tracks(){
    $('studioBody').innerHTML=`<article class="card"><h2>Independent tracks</h2>
      <p>Set each track speed. Negative values reverse the track.</p>
      <div class="studioForm">${['Left','Right'].map(label=>`<label class="trackLabel">${label}<output id="out${label}">15%</output>
      <input id="track${label}" type="range" min="-40" max="40" value="15" step="1"></label>`).join('')}</div>
      <div class="studioLine">${[['Forward',15,15],['Pivot left',-12,12],['Pivot right',12,-12],['Zero',0,0]].map(([label,l,r])=>'<button data-edit data-track="'+l+','+r+'">'+label+'</button>').join('')}</div>
      ${button('tankHold',icon('drive')+'Hold to drive',true)}
      ${help('The third leg deploys first. Release to stop. Each hold is limited to 10 seconds. Keep the floor clear.')}</article>
      <article class="card"><h2>Fine stance</h2><p>Move the shoulder in small steps from its measured position.</p>
      <span class="studioCaption">Shoulder position · firmware units</span>
      <output class="studioPosition" id="reading-position">—</output>
      <div class="studioLine">${[-15,-5,5,15].map(delta=>button('adjust'+delta,(delta>0?'+':'')+delta)).join('')}</div>
      ${button('positionCheck','Read position')}
      ${help('Experimental. Support the body on level flooring. A partial stance can be unstable. Return to Stand or Tripod on the Drive page before moving.')}</article>`
    const sliders=['Left','Right'].map(side=>{
      const s=$('track'+side)
      s.oninput=()=>{$('out'+side).textContent=s.value+'%';s.style.setProperty('--pct',(Number(s.value)+40)*1.25+'%')}
      s.oninput()
      return s
    })
    for(const b of root.querySelectorAll('[data-track]'))b.onclick=()=>b.dataset.track.split(',').forEach((value,i)=>{sliders[i].value=value;sliders[i].oninput()})
    const drive=$('tankHold')
    function start(id){
      if(hold!=null||control?.active||!robot)return
      if(sliders.every(s=>+s.value===0))return status('Choose a nonzero speed.')
      hold=id
      drive.classList.add('holding')
      act(c=>c.tank(()=>sliders.map(s=>+s.value)),'Tracks stopped')
    }
    drive.onpointerdown=e=>{
      if(e.button!==0||hold!=null)return
      e.preventDefault()
      drive.setPointerCapture(e.pointerId)
      start(e.pointerId)
    }
    drive.onpointercancel=drive.onlostpointercapture=drive.onpointerup=e=>{if(hold===e.pointerId)cancel()}
    drive.onkeydown=e=>{if(e.key==='Enter'&&!e.repeat){e.preventDefault();start('key')}}
    drive.onkeyup=e=>{if(e.key==='Enter'&&hold==='key')cancel()}
    drive.onblur=()=>{if(hold==='key')cancel()}
    drive.oncontextmenu=e=>e.preventDefault()
    for(const delta of [-15,-5,5,15])$('adjust'+delta).onclick=()=>act(c=>c.adjust(delta),'Position read back')
    $('positionCheck').onclick=()=>act(c=>c.readPosition(),'Position read back')
  }
  function diagnostics(){
    const fact=(id,name)=>'<div><small>'+name+'</small><b id="'+id+'">—</b></div>'
    $('studioBody').innerHTML=`<article class="card"><h2>Engineering dashboard</h2>
      <div class="studioFacts">${Object.entries({adc:'ADC pair · raw',feedback:'Feedback pair · raw',position:'Shoulder position',cooldown:'Shoulder cooldown',control:'Controller flag',bootReason:'Boot reason code'}).map(([id,name])=>fact('reading-'+id,name)).join('')}</div>
      ${button('scanFacts',icon('refresh')+'Read diagnostics',true)}
      ${help('Each value is a single reading. Unsupported commands are marked unavailable. Raw counters have no confirmed physical units.')}
      <h3>Event monitor</h3>
      ${button('listenEvents','Listen for 60 s')}
      <div class="studioLine"><button id="testCenter" disabled>Center dome</button><button id="testStand" disabled>Stand</button><button id="testTripod" disabled>Tripod</button></div>
      <output id="eventLog" role="status">Stance and dome notifications appear here.</output>
      </article>
      <article class="card"><h2>Extended telemetry</h2>
      <div class="studioFacts">${['Acceleration scalar','Speed · raw','Uptime · s','Temperature estimate · °C','Acceleration ÷ 1,000','Speed ÷ 100'].map((name,i)=>fact('reading'+i,name)).join('')}</div>
      ${button('sampleExtra',icon('sensors')+'Take a sample',true)}
      ${help('This requests one six-field report. Temperature is an experimental die estimate. It does not measure the battery. Some radio versions may decline this mask.')}
      <button class="link" id="studioFirmware">Firmware &amp; recovery checks ${icon('more')}</button></article>`
    $('scanFacts').onclick=()=>act(c=>c.scan(),'Diagnostics complete')
    $('listenEvents').onclick=()=>act(c=>c.monitor(),'Event monitor finished')
    for(const [id,value] of [['testCenter',0],['testStand',2],['testTripod',1]]){
      $(id).onclick=()=>act(c=>c.monitorAction(value),'Action acknowledged')
    }
    $('sampleExtra').onclick=()=>{
      for(let i=0;i<6;i++)$('reading'+i).textContent='—'
      act(c=>c.sample(),'Sample received')
    }
    $('studioFirmware').onclick=openFirmware
  }
  function render(){
    root.innerHTML=`<div class="studioHeader"><div class="studioTabs" role="group" aria-label="Studio tools">
      ${Object.entries(pages).map(([id,title])=>'<button class="ghost" data-tool="'+id+'" aria-pressed="'+(mode===id)+'">'+icon(icons[id],18)+title+'</button>').join('')}</div>
      <div class="studioLine"><b id="studioUnit"></b><button id="studioConnect" class="link">Connect</button><button id="studioCancel" class="ghost">${icon('stop',15)}Stop</button></div>
      </div><div id="studioBody"></div><div id="studioMessage" role="status"></div>`
    $('studioUnit').textContent=robot?.name||models[model]
    $('studioConnect').hidden=!!robot
    $('studioConnect').onclick=connections
    for(const b of root.querySelectorAll('[data-tool]'))b.onclick=()=>{
      if(mode===b.dataset.tool)return
      cancel()
      mode=b.dataset.tool
      render()
    }
    $('studioCancel').onclick=cancel
    const showSensors=mode==='sensors'
    $('sensors').hidden=showSensors===false
    $('studioBody').hidden=showSensors
    $('studioMessage').hidden=showSensors
    sensors.select(showSensors,robot)
    if(showSensors)return
    ;({living,timeline,tracks,diagnostics})[mode]()
    busy('')
    status(robot?'Ready · Single droid':'Offline · Connect '+models[model]+' to use live controls')
  }
  function select(show,next,target){
    if(!show){
      sensors.select(false,null)
      control?.dispose()
      robot=control=model=null
      hold=null
      return
    }
    next=next?.r2?next:null
    if(robot===next&&model===target){
      if(control?.job?.motion&&['Critical','Low','Charged','Charging'].includes(next.battery)){
        cancel()
        status('Motion stopped · Check battery and USB.',true)
      }
      return
    }
    control?.dispose()
    hold=null
    model=target
    robot=next
    control=robot?new StudioControl(robot,emit):null
    if(!drafts.has(model))drafts.set(model,example())
    list=drafts.get(model)
    render()
  }
  return {select,cancel}
}
