import {installMotion} from './motion.js'
import {installCinema} from './cinema.js'
import {installExplore} from './explore.js'
import {photo,models} from './models.js'
import {cmd} from './protocol.js'
import {emotes,movie} from './catalog.js'

export function installModes(context) {
  const {$,icon,selected,need,stop,toast,choice}=context
  const motion=installMotion(context),cinema=installCinema(context),explore=installExplore(context)
  $('interact').innerHTML=`<article class="card night controls">
    <div class="row"><h2>Interaction log</h2><button class="ghost" id="clearLog">Clear</button></div>
    <div id="talkLog"></div><p id="intro">Select a prompt or start a conversation to see each droid’s response here.</p>
    </article>
    <article class="card controls"><h2>Interact</h2>
      <p>Send a prompt and see how the selected droids respond. Reactions can move your droid, so keep it on a clear floor.</p>
      <div class="tiles" id="prompts"><button data-prompt="hello">Hello</button><button data-prompt="joke">Tell a joke</button><button data-prompt="ask">Ask a question</button></div>
      <label class="stack">Automatic mode<select id="conversation">${choice({companion:'Companion · responds to taps',chat:'Droid conversation · take turns',idle:'Idle · occasional reactions'})}</select></label>
      <p id="guide"></p>
      <label class="stack">Session length<select id="length">${choice({30:'30 seconds',60:'1 minute',180:'3 minutes'})}</select></label>
      <button id="speak" class="primary">${icon('interact')}Start interaction</button>
    </article>`
  let chat=null
  const pick=a=>a[Math.floor(Math.random()*a.length)]
  const answers={hello:[12,21,24,40,54],joke:[15,42,36,35],ask:[21,16,35,46],idle:[25,26,27,35],chat:[35,40,42,21,16,24,46,50]}
  function respond(r,type) {
    const id=pick(answers[type])
    r.react(id)
    $('intro').hidden=true
    $('talkLog').insertAdjacentHTML('afterbegin','<div class="inline">'+photo(r.model)+'<div><b>'+models[r.model]+'</b><br><small>'+(emotes[id]||movie[id]||'Idle')+' · '+new Date().toLocaleTimeString()+'</small></div></div>')
    if($('talkLog').children.length>24)$('talkLog').lastChild.remove()
  }
  $('clearLog').onclick=()=>{$('intro').hidden=false;$('talkLog').replaceChildren()}
  $('prompts').onclick=e=>{
    if(!e.target.dataset.prompt||!need())return
    selected().forEach(r=>respond(r,e.target.dataset.prompt))
  }
  $('conversation').onchange=()=>{
    $('guide').textContent={
      companion:'Gently tap the body to trigger a response on droids that report impacts. Wait five seconds between taps.',
      chat:'Select All with at least two connected droids. Each takes a turn every five seconds.',
      idle:'The selected droids take turns playing an idle reaction every twelve seconds.'
    }[$('conversation').value]
  }
  $('conversation').onchange()
  $('speak').onclick=()=>{
    if(chat)return stop(false)
    if(!need())return
    const group=selected(),mode=$('conversation').value
    if(mode==='chat'&&group.length<2)return toast('Select All with two or more droids.')
    chat={mode,group,turn:0,after:0}
    $('conversation').disabled=$('length').disabled=true
    $('speak').textContent='End interaction'
    if(mode==='companion') {
      group.forEach(r=>r.send(cmd.collisions(true)))
      toast('Listening for taps on the droid')
    } else {
      const speak=()=>respond(group[chat.turn++%group.length],mode)
      speak()
      chat.timer=setInterval(speak,mode==='chat'?5000:12000)
    }
    chat.end=setTimeout(()=>stop(false),Number($('length').value)*1000)
  }
  function cancel(){
    motion.cancel()
    cinema.cancel()
    explore.cancel()
    if(chat) {
      clearInterval(chat.timer)
      clearTimeout(chat.end)
      if(chat.mode==='companion')chat.group.forEach(r=>r.send(cmd.collisions(false),{silent:true,cleanup:true}))
      chat=null
      $('conversation').disabled=$('length').disabled=false
      $('speak').textContent='Start interaction'
    }
  }
  return {cancel,position:motion.position,enter:motion.draw,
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
