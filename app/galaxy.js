// Protocol reference and inspiration: The Forgettable Mister Ruthsarian,
// https://github.com/ruthsarian/Droid-Toolbox (v0.83). See docs/Droid-Toolbox-license.txt.
export const places={1:'Marketplace',2:'Droid Depot',3:'Resistance',5:'Alert',6:'Dok-Ondar’s Den',7:'First Order'}
export const banks=['Marketplace','Droid Depot','Resistance','Unknown area','Alert','Dok-Ondar’s Den','First Order','Activation','R-unit accessory (unused)','Empty','Blaster','Thruster']
export const chips=['Unknown','R-Series','BB-Series','Blue','Gray','Red','Orange','Purple','Black','CB-23','Yellow','C1-Series','D-O','Blue 2','BD Unit','A-LT Unit','Drum Kit']
const affiliation=[0,1,1,5,1,9,5,1,9,1,5,5,1,5,1,1,1]
const factions=['Scoundrel','Resistance','First Order','No reaction']
export function identify(data){
  if(!data||data.length!==6||data[0]!==3||data[1]!==4||data[4]<128||
     !Array.from(data).every(v=>Number.isInteger(v)&&v>=0&&v<=255))return null
  const chip=data[5], faction=factions[((data[4]-128)>>3)&3]
  const name=chips[chip]||'Chip '+chip
  return {chip,name,faction,paired:!!(data[3]&128),label:name+' · '+faction}
}
export function beacon(kind,id){
  if(kind==='location' && Number.isInteger(id) && places[id])return [10,4,id,12,166,1]
  if(kind==='visitor' && Number.isInteger(id) && affiliation[id])return [3,4,68,129,128+2*affiliation[id],id]
  throw Error('Unsupported beacon')
}
export function tour(first){
  const rest=Object.keys(places).map(Number).filter(n=>n!==first)
  for(let i=rest.length-1;i>0;i--){
    const j=Math.floor(Math.random()*(i+1))
    const swap=rest[i]
    rest[i]=rest[j]
    rest[j]=swap
  }
  return [first,...rest]
}
export function galaxyPanel({$,native,modal,current,units,choice,sound}){
  let timer,watch,serial=0,run=null
  const broadcast=!!native.bridge
  const message=text=>{if($('parkStatus'))$('parkStatus').textContent=text}
  function stop(reason='Stopped'){
    if(!run)return
    clearTimeout(timer)
    clearTimeout(watch)
    const previous=run
    run=null
    if(previous.radio)native.call('endBeacon').catch(()=>message('Could not confirm stop. Close Droid Pub.'))
    if($('parkStart')){
      $('parkStart').disabled=false
      $('parkStop').disabled=true
      $('parkOptions').disabled=false
      message(reason)
    }
  }
  function status(e){
    if(!run||e.id!==run.id)return
    if(e.status==='Started'){
      clearTimeout(watch)
      message('Broadcasting · '+run.label)
    }else if(e.status==='Waiting')message('Waiting for the Windows Bluetooth adapter…')
    else if(['Aborted','Stopped','Expired'].includes(e.status))
      stop('Beacon stopped · '+(e.reason||e.status)+'. Check Bluetooth advertising support.')
  }
  const menu={drive:'Drive',location:'Locations',tour:'Sound tour',duet:'Conversation'}
  if(broadcast)menu.visitor='Droid beacon'
  function open(mode){
    if(mode==='drive'||!Object.hasOwn(menu,mode))return
    const visitor=mode==='visitor',duet=mode==='duet',touring=mode==='tour'

    const unit=current(), others=units().filter(r=>r!==unit&&r.profile)
    const canPlay=!!unit?.active
    const missing=duet?(!canPlay||!others.length):!canPlay&&!broadcast
    const description=duet?'Two Depot droids take turns playing location sounds, four seconds apart.':
      visitor?'Broadcast a visiting personality to nearby Depot droids.':
      touring?'Pick a starting location. The droid plays a sound from each of six locations in turn, with no driving route.':
      'Choose a Galaxy’s Edge location for one reaction.'
    modal(menu[mode],`
      <div class="parkIntro">${unit?unit.name+' · '+(unit.personality?.label||'Personality unavailable'):'Droid Depot · Galaxy’s Edge'}</div>
      <p>${description}</p>
      <fieldset id="parkOptions" class="stack">
        <label id="parkOut" class="stack">Play through<select id="parkOutput">
          <option value="sound" ${canPlay?'':'disabled'}>Selected droid · sound cues</option>
          <option value="radio" ${broadcast?'':'disabled'}>Bluetooth beacon · Windows app</option>
        </select></label>
        <div class="split" ${visitor?'hidden':''}>
          <label class="stack" id="parkWhere">${touring?'Start at':'Location'}<select id="parkPlace">${choice(places,1)}</select></label>
          <label class="stack" id="parkWhen">Time per stop<select id="parkTime">${choice({60:'1 minute',90:'90 seconds',120:'2 minutes'},90)}</select></label>
        </div>
        <label id="parkWho" class="stack">Visiting personality<select id="parkChip">${choice(Object.fromEntries(chips.slice(1).map((name,i)=>[i+1,name+' · '+factions[affiliation[i+1]>>2]])),3)}</select></label>
        <label id="parkPartner" class="stack">Reply from<select id="parkOther">${choice(others.map(r=>r.name),0)}</select></label>
      </fieldset>
      <small id="parkHint"></small>
      <button id="parkConnect" class="primary">Connect a droid</button>
      <div class="split" ${missing?'hidden':''}><button id="parkStart" class="primary">Start</button><button id="parkStop" disabled>Stop</button></div>
      <output role="status" id="parkStatus">Ready</output>
      <small>Inspired by Droid Toolbox by The Forgettable Mister Ruthsarian.</small>`)
    const output=$('parkOutput')
    output.value=canPlay?'sound':broadcast?'radio':'sound'
    function configure(){
      const radio=visitor||(!duet&&output.value==='radio')
      $('parkOut').hidden=visitor||duet||!broadcast||!canPlay
      $('parkWhere').hidden=visitor
      $('parkWhen').hidden=!touring
      $('parkWho').hidden=!visitor
      $('parkPartner').hidden=!duet||missing
      $('parkStart').disabled=missing
      $('parkOptions').hidden=missing
      $('parkStop').hidden=missing
      $('parkStart').hidden=missing
      $('parkConnect').hidden=!missing
      message($('parkStart').disabled?'Connection required':'Ready')
      $('parkStart').textContent=radio?(touring?'Broadcast tour':'Broadcast'):touring?'Start tour':duet?'Start conversation':'Play reaction'
      $('parkHint').textContent=missing?(duet?'Connect two Droid Depot droids and select one to start.':'Connect a Droid Depot droid to play location sounds.'):radio?'Nearby Depot droids may react or move. Use in a clear private area with your own droids. Leave them awake and disconnected. Reactions can take a minute. '+(touring?'One tour only.':'Stops after 90 seconds.'):
        'Some clips include motion. Keep the area clear. Closing this window stops future cues.'
    }
    output.onchange=configure
    configure()
    $('parkStop').onclick=()=>stop()
    $('parkStart').onclick=()=>{
      if(run||missing)return
      const radio=visitor||(!duet&&output.value==='radio')
      const first=+$('parkPlace').value
      const route=touring?tour(first):duet?[first,first]:[first]
      const partners=duet?[unit,others[+$('parkOther').value]]:[unit]
      if(!radio&&partners.some(r=>!units().includes(r)))return message('Reconnect both selected droids before starting.')
      const delay=duet?4000:route.length===1?90000:1000*Number($('parkTime').value)
      const session=run={radio,partners}
      $('parkStart').disabled=true
      $('parkStop').disabled=false
      $('parkOptions').disabled=true
      function step(i){
        if(run!==session)return
        const place=route[i],chip=+$('parkChip').value
        session.label=(visitor?chips[chip]:places[place])+(route.length>1?' · '+(i+1)+' of '+route.length:'')
        if(radio){
          session.id='park-'+(++serial)
          message('Starting · '+session.label)
          const packet=beacon(visitor?'visitor':'location',visitor?chip:place)
          watch=setTimeout(()=>stop('Bluetooth advertising did not start. Check your adapter.'),10000)
          native.call('beacon',{id:session.id,packet}).catch(e=>{if(run===session)stop(e.message)})
        }else{
          const actor=partners[i%partners.length]
          if(!actor||!units().includes(actor))return stop('Droid disconnected')
          sound(actor,place-1,0)
          message(actor.name+' · '+session.label)
        }
        if(i+1<route.length)timer=setTimeout(()=>step(i+1),delay)
        else if(radio)timer=setTimeout(()=>stop('Broadcast complete'),delay)
        else stop('Sent · '+partners[i%partners.length].name+' · '+session.label)
      }
      step(0)
    }
  }
  return {menu,open,stop,status,disconnect(unit){if(run?.partners.includes(unit)&&!run.radio)stop('Droid disconnected')}}
}
