import {StudioControl} from './studio-control.js'
import {installMotion} from './motion.js'
import {installCinema} from './cinema.js'
import {installExplore} from './explore.js'
import {photo,models} from './models.js'
import {cmd} from './protocol.js'
import {emotes,movie} from './catalog.js'

export function installModes(context) {
  const {$,icon,selected,need,stop,toast,choice}=context
  const motion=installMotion(context),cinema=installCinema(context),explore=installExplore(context)
  $('interact').innerHTML=`<article class="card controls" id="autonomous">
      <h2>Interactions</h2>
      <p id="modeSubtitle"></p>
      <div class="modeRail">
        <input type="range" min="0" max="2" step="1" id="interactionMode" aria-label="Onboard interactions">
        <div id="modeLabels"><button>Human</button><button>Off</button><button>Droid</button></div>
      </div>
      <p id="modeHelp"></p>
      <label><input type="checkbox" id="rememberMode"> Apply this choice when R2-D2 or R2-Q5 connects</label>
      <div class="row"><button id="applyMode" class="primary">Apply</button><output id="chargeResult" aria-live="polite"></output></div>
    </article>
    <article class="card night controls">
    <div class="row"><h2>Interaction log</h2><button class="ghost" id="clearLog">Clear</button></div>
    <div id="talkLog"></div><p id="intro">Select a prompt or start a conversation to see each droid’s response here.</p>
    </article>
    <article class="card controls"><h2>Interact</h2>
      <p>Send a prompt and see how the selected droids respond. Reactions can move your droid, so keep it on a clear floor.</p>
      <div class="tiles" id="prompts"><button data-prompt="hello">Hello</button><button data-prompt="joke">Tell a joke</button><button data-prompt="ask">Ask a question</button></div>
      <label class="stack">Automatic mode<select id="conversation">${choice({companion:'Companion · responds to taps',chat:'Droid conversation · take turns',idle:'Idle · occasional reactions',human:'Onboard · respond to people',droid:'Onboard · respond to other droids'})}</select></label>
      <p id="guide"></p>
      <label class="stack">Session length<select id="length">${choice({30:'30 seconds',60:'1 minute',180:'3 minutes'})}</select></label>
      <output id="onboardStatus" aria-live="polite" hidden></output>
      <button id="speak" class="primary">${icon('interact')}Start interaction</button>
    </article>
    `
  const slider=$('interactionMode')
  const options=['human','off','droid']
  const preference='droidPub.interactions'
  const saved=localStorage.getItem(preference)
  $('rememberMode').checked=options.includes(saved)
  slider.value=options.includes(saved)?options.indexOf(saved):1
  const result=$('chargeResult')
  const labels=$('modeLabels').querySelectorAll('button')
  function displayMode(){
    const mode=options[slider.value]
    slider.setAttribute('aria-valuetext',mode)
    labels.forEach((button,i)=>button.setAttribute('aria-pressed',i===Number(slider.value)))
    $('modeSubtitle').textContent={
      human:'R2-D2 and R2-Q5 can react when they sense you nearby or you pick them up.',
      off:'Turn off Human and Droid interactions on the selected R2.',
      droid:'Nearby compatible droids can talk and react to each other for up to 15 minutes.'
    }[mode]
    $('modeHelp').textContent={
      human:'Keep the droid on a clear floor. After disconnecting, unplug and reconnect USB if already charging. Allow five seconds after disconnecting and between reactions.',
      off:'Connect each R2 to switch off its onboard reactions.',
      droid:'Keep droids on a clear floor. Disconnect them and wait five seconds before interacting.'
    }[mode]
    $('applyMode').textContent=mode==='off'?'Apply':'Apply and disconnect'
    result.textContent=''
  }
  slider.oninput=displayMode
  labels.forEach((button,i)=>button.onclick=()=>{
    slider.value=i
    displayMode()
  })
  displayMode()
  async function applyOnboard(r,mode,disconnect){
    if(!r.r2||r.studio||chat||r.moving||r.performing||r.waddling||r.waddleStop)
      throw new Error('Select one idle R2-D2 or R2-Q5.')
    const owner=new StudioControl(r)
    try{
      if(!await owner.onboardMode(mode))throw new Error('Setting interrupted. Reconnect and try again.')
    }finally{
      owner.dispose()
    }
    if(disconnect)await context.detach(r)
    return models[r.model]+' · '+mode+' confirmed'
  }
  async function onConnect(r){
    const mode=localStorage.getItem(preference)
    if(!r.r2||!options.includes(mode))return
    try{
      toast(await applyOnboard(r,mode,false))
    }catch(error){
      toast('Interaction setting failed. '+error.message)
    }
  }
  $('applyMode').onclick=async()=>{
    const mode=options[slider.value]
    const controls=$('autonomous').querySelectorAll('button,input')
    controls.forEach(control=>control.disabled=true)
    try{
      if($('rememberMode').checked)localStorage.setItem(preference,mode)
      else localStorage.removeItem(preference)
      if(!selected().length){
        result.textContent=$('rememberMode').checked?'Saved for the next R2 connection.':'Automatic setup off. Connect an R2 to apply now.'
        return
      }
      if(!need()||selected().length!==1)throw new Error('Select one R2.')
      result.textContent='Checking the droid…'
      result.textContent=await applyOnboard(selected()[0],mode,mode!=='off')
    }catch(error){
      result.textContent=error.message
    }finally{
      controls.forEach(control=>control.disabled=false)
    }
  }
  let chat=null
  const pick=a=>a[Math.floor(Math.random()*a.length)]
  const answers={hello:[12,21,24,40,54],joke:[15,42,36,35],ask:[21,16,35,46],chat:[35,40,42,21,16,24,46,50]}
  function respond(r,type) {
    const idle=type==='idle'
    const idleIds={D2:[25,26,27],Q5:[25,26,27],GB:[42,43],BB:[22,23]}
    const id=pick(idle?idleIds[r.model]:answers[type])
    const done=r.react(id,idle,idle&&r.legacy?'oval':undefined)
    $('intro').hidden=true
    $('talkLog').insertAdjacentHTML('afterbegin','<div class="inline">'+photo(r.model)+'<div><b>'+models[r.model]+'</b><br><small>'+(idle?'Idle':emotes[id]||movie[id]||'Reaction')+' · '+new Date().toLocaleTimeString()+'</small></div></div>')
    if($('talkLog').children.length>24)$('talkLog').lastChild.remove()
    return done
  }
  $('clearLog').onclick=()=>{$('intro').hidden=false;$('talkLog').replaceChildren()}
  $('prompts').onclick=e=>{
    if(chat?.owners||!e.target.dataset.prompt||!need(true))return
    selected().forEach(r=>respond(r,e.target.dataset.prompt))
  }
  const onboard=mode=>mode==='human'||mode==='droid'
  $('conversation').onchange=()=>{
    const native=onboard($('conversation').value)
    const longest=$('length').lastElementChild
    longest.value=native?'120':'180'
    longest.textContent=native?'2 minutes':'3 minutes'
    $('guide').textContent={
      companion:'Gently tap the body to trigger a response on droids that report impacts. Wait five seconds between taps.',
      chat:'Select All with at least two connected droids. Each droid waits for the previous reaction to finish.',
      human:'Trophy Mode lets the droid react to handling and movement. Keep it on a clear floor. End interaction turns it off.',
      droid:'Selected droids listen for nearby compatible droids on their own. Keep them on a clear floor. End interaction turns this off.',
      idle:'Droids take turns using their own idle reactions with a random pause between turns.'
    }[$('conversation').value]
  }
  $('conversation').onchange()
  $('speak').onclick=()=>{
    if(chat)return stop(false)
    const mode=$('conversation').value
    if(!need(true))return
    const group=selected()
    if(onboard(mode)&&group.some(r=>r.legacy||r.studio))
      return toast('Select available R2-D2, R2-Q5 or BB-9E droids for onboard interactions.')
    if(mode==='chat'&&group.length<2)return toast('Select All with two or more droids.')
    chat={mode,group,turn:0,after:0}
    $('conversation').disabled=$('length').disabled=true
    $('speak').textContent='End interaction'
    if(onboard(mode)){
      const session=chat
      const status=$('onboardStatus')
      status.hidden=false
      status.textContent='Checking interaction mode…'
      session.owners=group.map(r=>new StudioControl(r,(type,value)=>{
        if(type!=='remaining'||chat!==session)return
        session.remaining??=new Map()
        session.remaining.set(r,value)
        status.textContent=session.remaining.size+' of '+group.length+' active · '+Math.max(...session.remaining.values())+' s left'
      }))
      $('prompts').querySelectorAll('button').forEach(b=>b.disabled=true)
      Promise.all(session.owners.map(owner=>owner.living(Number($('length').value),mode)))
        .then(()=>{if(chat===session)stop(false)})
        .catch(error=>{
          if(chat!==session)return
          stop(false)
          toast(error.message)
        })
      return
    }
    if(mode==='companion') {
      group.forEach(r=>r.send(cmd.collisions(true)))
      toast('Listening for taps on the droid')
    } else {
      const session=chat
      const speak=async()=>{
        const finished=await respond(group[session.turn++%group.length],mode)
        if(chat!==session)return
        if(!finished)return stop(false)
        session.timer=setTimeout(speak,mode==='chat'?1000:5000+Math.random()*7000)
      }
      speak()
    }
    chat.end=setTimeout(()=>stop(false),Number($('length').value)*1000)
  }
  function cancel(){
    motion.cancel()
    cinema.cancel()
    explore.cancel()
    if(chat) {
      $('onboardStatus').hidden=true
      chat.owners?.forEach(owner=>owner.dispose())
      if(chat.owners)$('prompts').querySelectorAll('button').forEach(b=>b.disabled=false)
      clearTimeout(chat.timer)
      clearTimeout(chat.end)
      if(chat.mode==='companion')chat.group.forEach(r=>r.send(cmd.collisions(false),{silent:true,cleanup:true}))
      chat=null
      $('conversation').disabled=$('length').disabled=false
      $('speak').textContent='Start interaction'
    }
  }
  return {onConnect,cancel,position:motion.position,enter:motion.draw,
    running:()=>!!chat||motion.running()||cinema.running()||explore.running(),
    collision:r=>{
      motion.collision(r)
      if(chat?.mode==='companion'&&chat.group.includes(r)&&performance.now()>chat.after){
        chat.after=performance.now()+5000
        respond(r,'hello')
      }
    }
  }
}
