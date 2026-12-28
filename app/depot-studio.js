import {compileDepot,greeting} from './depot-script.js'

const labels={center:'Center dome',left:'Turn left',right:'Turn right',sound:'Sound',delay:'Delay'}
const seconds=n=>(n/1000).toFixed(2)+' s'
const key='droidpub.depot.timeline.v1'
function readDraft(){
  try{
    const draft=JSON.parse(localStorage.getItem(key))
    compileDepot(draft.steps,draft.slot)
    return draft
  }catch{return {steps:greeting(),slot:20}}
}
const detail=s=>s.type==='sound'?'#'+s.sound:s.type==='center'?'3 s':s.type==='delay'?seconds(s.ms):seconds(s.ms)+' + '+seconds(s.pause)

export function showDepotStudio(unit,profile,modal,$,dialog){
  let {steps,slot}=readDraft()
  const history=[]
  let selected=0,plan,writing=false,confirming=false
  const ball=profile==='ball'
  modal('Droid Depot Studio',`
    <section id="ds">
      <div class="dsBar"><strong id="dsTarget"></strong><button id="parkConnect" ${unit&&!ball?'hidden':''}>Connect R-Series</button></div>
      <fieldset id="dsEdit">
        <div class="dsBar"><strong>Timeline</strong><button id="dsExample">Load Curious Greeting</button><button id="dsUndo">Undo</button><button id="dsClear">Clear</button></div>
        <div class="dsGrid">
          <div>
            <div class="dsBar"><select aria-label="New step" id="dsKind">${Object.entries(labels).map(([v,n])=>`<option value="${v}">${n}</option>`).join('')}</select><button id="dsAdd">+ Add step</button></div>
            <div id="dsSteps" aria-label="Timeline steps"></div>
          </div>
          <div class="dsInspector">
            <div id="dsFields"></div>
            <div id="dsActions"><button id="dsUp" aria-label="Move earlier">↑</button><button id="dsDown" aria-label="Move later">↓</button><button id="dsRemove">Remove</button></div>
            <small>Start times are estimates. Sounds can overlap. Each turn stops before its pause.</small>
          </div>
        </div>
        <div id="dsSummary"></div>
        <div class="dsBar dsTransport">
          <label>Slot <select id="dsSlot">${Array.from({length:108},(_,i)=>`<option>${20+i}</option>`).join('')}</select></label>
          <button id="dsUpload">Upload timeline</button>
          <button id="dsPlay">Play slot</button>
          <button id="dsStop">Stop motors</button>
        </div>
        <small>Playback runs the stored slot, even if your draft differs. Keep the droid clear. Motor stop may not cancel later steps.</small>
        <div id="dsConfirm" hidden><p id="dsWarning"></p><button id="dsCommit">Replace slot</button> <button id="dsCancel">Cancel</button></div>
      </fieldset>
      <div id="dsStatus" role="status"></div>
    </section>`,true)
  const edit=$('dsEdit'),status=$('dsStatus'),list=$('dsSteps'),fields=$('dsFields')
  const target=$('dsTarget'),close=$('close')
  $('dsSlot').value=slot
  function confirmUpload(value){
    confirming=value
    $('dsConfirm').hidden=!value
    refresh()
    if(value){
      $('dsWarning').textContent='Replace slot '+slot+' on '+unit.name+' with these '+steps.length+' steps? Existing contents cannot be backed up. Keep power and Bluetooth on until finished.'
      $('dsCommit').textContent='Replace slot '+slot
      $('dsConfirm').scrollIntoView({block:'nearest'})
    }
  }
  function refresh(){
    const offline=!unit?.active||unit.closed||unit.closing
    $('parkConnect').hidden=!offline&&!ball
    const blocked=offline||ball||unit?.scriptFault
    const wait=Math.ceil(((unit?.factoryUntil||0)-Date.now())/1000)
    target.textContent=ball?'R-Series editor · BB unsupported':offline?'R-Series · Offline editor':unit.name+' · R/C'
    $('dsUpload').disabled=blocked||!plan||wait>0||confirming
    $('dsPlay').disabled=blocked||wait>0||confirming
    $('dsCommit').disabled=blocked||!plan||wait>0
    $('dsPlay').textContent=wait>0?'Wait '+wait+' s':'Play slot '+slot
    $('dsStop').disabled=!!blocked
    if(unit?.scriptFault)status.textContent='Upload interrupted. Power-cycle the droid and reconnect.'
  }
  function update(){
    confirmUpload(false)
    status.textContent=''
    plan=null
    try{
      plan=compileDepot(steps,slot)
      $('dsSummary').textContent=steps.length+' steps · '+seconds(plan.ms)+' estimated · '+plan.bytes+'/240 bytes'
      try{localStorage.setItem(key,JSON.stringify({steps,slot}));status.textContent='Draft saved on this device.'}
      catch{status.textContent='Local storage unavailable. Keep Studio open.'}
    }catch(error){
      $('dsSummary').textContent=error.message
      status.textContent='Draft not saved.'
    }
    $('dsUndo').disabled=!history.length
    const example=JSON.stringify(steps)===JSON.stringify(greeting())
    $('dsExample').textContent=example?'Curious Greeting ✓':'Load Curious Greeting'
    $('dsExample').disabled=example
    list.replaceChildren()
    steps.forEach((s,i)=>{
      const b=document.createElement('button')
      b.dataset.kind=s.type
      b.setAttribute('aria-pressed',String(i===selected))
      for(const value of [plan?seconds(plan.starts[i]):i+1,labels[s.type],detail(s)]){
        const span=document.createElement('span')
        span.textContent=value
        b.append(span)
      }
      b.onclick=()=>{selected=i;render()}
      list.append(b)
    })
    refresh()
  }
  function remember(){
    history.push({steps:steps.map(s=>({...s})),selected})
    if(history.length>50)history.shift()
  }
  $('dsUndo').onclick=()=>{
    if(!history.length)return
    const saved=history.pop()
    steps=saved.steps
    selected=saved.selected
    render()
  }
  function render(){
    const s=steps[selected]
    fields.replaceChildren()
    const title=document.createElement('strong')
    title.textContent=s?(selected+1)+' · '+labels[s.type]:'Add a step to edit it'
    fields.append(title)
    $('dsActions').hidden=!s
    $('dsUp').disabled=selected===0
    $('dsDown').disabled=selected===steps.length-1
    function field(name,label,max,min=1){
      const wrap=document.createElement('label')
      wrap.textContent=label
      const input=document.createElement('input')
      input.type='number'
      input.min=min
      input.max=max
      input.value=s[name]??''
      let changed=false
      input.onfocus=()=>{changed=false}
      input.oninput=()=>{
        if(!changed)remember()
        changed=true
        s[name]=input.valueAsNumber
        update()
      }
      wrap.append(input)
      fields.append(wrap)
    }
    if(s?.type==='sound')field('sound','Sound ID · 0–7',7,0)
    if(s?.type==='delay')field('ms','Delay (ms)',65535)
    if(s?.type==='center')fields.append('Automatic centering · 3 s')
    if(s?.type==='left'||s?.type==='right'){
      field('speed','Speed · 1–255',255)
      field('ms','Turn (ms)',5000)
      field('pause','Pause (ms)',65535)
    }
    update()
    list.children[selected]?.scrollIntoView({block:'nearest'})
  }
  $('dsAdd').onclick=()=>{
    const type=$('dsKind').value
    const step=type==='sound'?{type,sound:4}:type==='center'?{type}:type==='delay'?{type,ms:500}:{type,speed:145,ms:350,pause:320}
    remember()
    selected=steps.push(step)-1
    render()
  }
  function move(delta){
    const next=selected+delta
    if(!steps[next])return
    remember()
    steps.splice(next,0,steps.splice(selected,1)[0])
    selected=next
    render()
  }
  $('dsUp').onclick=()=>move(-1)
  $('dsDown').onclick=()=>move(1)
  $('dsRemove').onclick=()=>{remember();steps.splice(selected,1);selected=Math.max(0,selected-1);render()}
  $('dsClear').onclick=()=>{remember();steps=[];selected=0;render()}
  $('dsExample').onclick=()=>{remember();steps=greeting();selected=0;render()}
  $('dsSlot').onchange=e=>{slot=Number(e.target.value);update()}
  $('dsUpload').onclick=()=>confirmUpload(true)
  $('dsCancel').onclick=()=>{confirmUpload(false);refresh()}
  $('dsCommit').onclick=async()=>{
    if(!confirming||writing||!plan)return
    confirmUpload(false)
    writing=edit.disabled=close.disabled=true
    try{
      await unit.uploadStudio(steps,slot,(n,total)=>{status.textContent='Sending '+n+' of '+total+'…'})
      status.textContent='Slot '+slot+' sent. Play the slot to check it. No readback available.'
    }catch(e){status.textContent=e.message}
    finally{writing=edit.disabled=close.disabled=false;refresh()}
  }
  $('dsPlay').onclick=async()=>{
    const requested=slot
    try{
      await unit.playStudio(requested)
      status.textContent='Playback requested for slot '+requested+'.'
    }catch(e){status.textContent=e.message}
    refresh()
  }
  $('dsStop').onclick=()=>{unit.moving=true;unit.stop();status.textContent='Motor stop requested.'}
  render()
  const cancel=e=>{if(writing)e.preventDefault()}
  dialog.addEventListener('cancel',cancel)
  const timer=setInterval(refresh,500)
  dialog.addEventListener('close',()=>{
    clearInterval(timer)
    dialog.removeEventListener('cancel',cancel)
  },{once:true})
}
