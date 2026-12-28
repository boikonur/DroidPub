const appVersion = document.querySelector('meta[name="app-version"]')?.content?.replace(/^__APP_VERSION__$/, "")
import {modeIcon} from './library.js'
import {galaxyPanel,identify} from './galaxy.js'
import {grids,sprites,groupGrid} from './emote-icons.js'
import { cmd, degrees, clamp } from './protocol.js'
import { Robot } from './controller.js'
import { WebBluetoothTransport } from './webble.js'
import { WindowsTransport } from './transport.js'
import { models,photo,bb9,isR2 } from './models.js'
import {showDepotStudio} from './depot-studio.js'
import {showFactory} from './factory.js'
import {showDiagnostics} from './diagnostics.js'
import { DepotUnit,depotPanel } from './depot.js'
import { icon, padFace, scanChart } from './graphics.js'
import { emotes, movie, other, sounds } from './catalog.js'
import { installModes } from './modes.js'
import { installSensors } from './sensors.js'
import {installStudio} from './studio.js'
import {firmwarePanel} from './firmware.js'
import {applicationMode,modeLabel} from './firmware-plan.js'
import {hasModeRead} from './mobile.js'
import {names,soundNames} from './tracks.js'
import {bbPlayer} from './bb-audio.js'

const $=id=>document.getElementById(id)
const all=(selector,root=document)=>[...root.querySelectorAll(selector)]
const devices=new Map(), robots=new Map(), keys=new Set()
const native=globalThis.droidTransport??(globalThis.chrome?.webview?new WindowsTransport():new WebBluetoothTransport())
let lastChassis='wheels'
let scanning=false, scanMessage='', target='D2', page='drive', tab='Reactions'
let drawDome
let toastTimer, manualTimer, pointer, lastManual=0, angle=0, direction=null
const modelName=model=>models[model]||'All'
const round=()=>['BB','GB'].includes(target)
const forR2=()=>selected().filter(r=>r.r2)
const bb=bbPlayer(toast)
const localOnly=()=>round()||(target==='both'&&!forR2().length)
const bbModels=()=>round()?[target]:target==='both'?selected().filter(r=>!r.r2).map(r=>r.model):[]
const soundLevel=()=>localOnly()?bb.volume*2.55:forR2()[0]?.volume??128
const quick=()=>round()? [22,'dance','panic',21,16,12]:[22,'dance','panic',15,21,14]
const live=()=>[...robots.values()].filter(r=>r.active&&!r.closing)
let d2Id=null
const d2Units=()=>live().filter(r=>r.model==='D2')
const available=(id,model)=>!robots.has(id)&&(['D2','DD'].includes(model)||![...robots.values()].some(r=>r.model===model))
const depotAll=()=>target==='depotAll'
const depot=()=>depotAll()||target.startsWith('DD:')
const spheros=()=>live().filter(r=>r.model!=='DD')
const readyDepot=()=>depotUnits().filter(r=>r.profile)
const depotUnits=()=>live().filter(r=>r.model==='DD')
const depotKey=r=>'DD:'+r.id
const activeDepot=()=>depotUnits().find(r=>depotKey(r)===target)
function profile(){
  if(depotAll()){
    const types=new Set(readyDepot().map(r=>r.profile))
    return types.size===1?[...types][0]:'mixed'
  }
  return activeDepot()?.profile??({'DD:wheels':'wheels','DD:ball':'ball'}[target]||'')
}
function selected(){
  if(depotAll())return readyDepot()
  if(depot())return [activeDepot()].filter(Boolean)
  if(target==='D2')return d2Units().filter(r=>r.id===d2Id)
  return spheros().filter(r=>target==='both'||target===r.model)
}
const primary=()=>selected()[0]
const charged=r=>['Charged','Charging','Critical'].includes(r.battery)
const dialog=$('modal')
const choice=(obj,chosen)=>Object.entries(obj).map(([v,s])=>`<option value="${v}" ${String(chosen)===v?'selected':''}>${s}</option>`).join('')
const modes=installModes({detach,$,icon,selected,primary,need,stop,toast,choice,send,readSpeed:()=>Number($('speed').value)})
const sensors=installSensors({$,icon,connections})
const panel=depotPanel({$,icon,choice,need,toast,release,selected,profile})
const park=galaxyPanel({$,native,modal,current:activeDepot,units:depotUnits,choice,sound:(r,bank,track)=>r.playTrack(bank,track)})
const firmware=firmwarePanel({$,modal,live:()=>live().filter(r=>r.model!=='D2'||r.id===d2Id),detach,native,target:()=>target,connections})
const studio=installStudio({$,icon,choice,connections,sensors,openFirmware:firmware.open})

function toast(text,ms=2600) {
  clearTimeout(toastTimer)
  const el=dialog.open?$('notice'):$('toast')
  if(!el) return
  el.textContent=text
  el.hidden=false
  toastTimer=setTimeout(()=>el.hidden=true,ms)
}
function modal(title,html,wide=false) {
  pauseMotion()
  $('toast').hidden=true
  $('modalTitle').textContent=title
  dialog.classList.toggle('wide',wide)
  $('content').innerHTML=html+'<p class="notice" id="notice" hidden></p>'
  $('connectionHelp').hidden=!$('connectionTips')
  $('connectionHelp').setAttribute('aria-expanded','false')
  dialog.showModal()
  dialog.scrollTop=0
}
$('close').onclick=()=>dialog.close()
dialog.onclose=()=>{activate('modes',page,'page');park.stop();endScan();$('content').replaceChildren()}
dialog.onclick=e=>{
  const box=dialog.getBoundingClientRect()
  if(!$('close').disabled && e.target===dialog && (e.clientX<box.left||e.clientX>box.right||e.clientY<box.top||e.clientY>box.bottom)) dialog.close()
}
function need(move=false) {
  const group=selected()
  if(depot()){
    if(!group.length){if(!dialog.open)connections();return false}
    if(move&&!group[0].profile){toast('Choose the connected droid type first.');return false}
    return true
  }
  if(group.length<(target==='both'?2:1)) {
    if(!dialog.open) connections()
    toast(target==='both'?'Connect at least two droids for group control.':'Connect '+modelName(target)+'.')
    return false
  }
  if(move && group.some(charged)) {
    toast(group.some(r=>r.battery==='Critical')?'Critical battery. Stop and recharge.':'Unplug the charging cable and check battery status before driving.')
    group.forEach(r=>r.poll?.())
    return false
  }
  return true
}
function send(command,opts) { for(const r of selected()) r.send(command,opts) }
function activate(id,value,attr) {
  for(const el of all('button',$(id))) {
    const active=el.dataset[attr]===value
    el.classList.toggle('active',active)
    if(el.id!=='settings')el.setAttribute('aria-pressed',active)
  }
}
const fleetRenders={D2:'R2D2',BB:'BB8',GB:'BB9E'}
function fleetImage(model){
  const render=fleetRenders[model]
  return render ? `<img class="photo" src="photos/UI_Render_${render}.png" alt="" draggable="false">` : photo(model)
}
function renderFleet(){
  const units=depotUnits()
  const d2=d2Units()
  const tiles=Object.entries(models).flatMap(([key,title])=>{
    if(key==='D2'&&d2.length>1)return d2.map((r,i)=>['D2:'+r.id,r.name,'R2-D2 · '+(i+1),key,true])
    return [[key,title,'Sphero',key,live().some(r=>r.model===key)]]
  })
  if(spheros().length>1)tiles.push(['both','All','Sphero',null,false])
  for(const [type,label,image] of [['wheels','R / C','Depot-RC'],['ball','BB','Depot-BB']]){
    const matches=units.filter(r=>r.profile===type)
    if(!matches.length)tiles.push(['DD:'+type,label,'Droid Depot',image,false])
    for(const unit of matches)tiles.push([depotKey(unit),label+' · '+unit.name.slice(-4),'Droid Depot',image,true])
  }
  if(readyDepot().length>1)tiles.push(['depotAll','All','Droid Depot',null,false])
  const signature=JSON.stringify(tiles)
  if($('targets').dataset.signature!==signature){
    $('targets').dataset.signature=signature
    $('targets').replaceChildren(...tiles.map(([key,title,family,image,online])=>{
      const el=document.createElement('button')
      el.dataset.target=key
      el.classList.toggle('linked',online)
      el.innerHTML=(image?fleetImage(image):icon('both'))+'<span><small>'+family+'</small>'+title+'</span>'
      el.onclick=()=>key.startsWith('D2:')?choose('D2',key.slice(3)):choose(key)
      return el
    }))
  }
  activate('targets',target==='D2'&&d2.length>1?'D2:'+d2Id:target,'target')
  renderModes()
}
const typeDialog=$('depotType')
let pendingDepot=null
function promptDepotType(){
  if(pendingDepot)return
  const unit=depotUnits().find(r=>!r.profile)
  if(!unit)return
  pendingDepot=unit
  $('depotName').textContent=unit.name+(unit.personality?' · '+unit.personality.label:' connected')
  typeDialog.showModal()
}
typeDialog.onclose=()=>{
  const unit=pendingDepot
  pendingDepot=null
  if(unit && depotUnits().includes(unit)){
    if(!unit.profile)void detach(unit)
    else choose(depotKey(unit))
  }
  promptDepotType()
}
for(const button of all('[data-profile]',typeDialog)){
  button.onclick=()=>{
    if(pendingDepot && depotUnits().includes(pendingDepot))
      pendingDepot.profile=button.dataset.profile
    typeDialog.close()
  }
}
$('cancelDepot').onclick=()=>typeDialog.close()
function refresh() {
  const d2=d2Units()
  if(!d2.some(r=>r.id===d2Id))d2Id=d2[0]?.id??null
  // Detach stops motion before falling back to an individual tile.
  if(target==='both'&&spheros().length<2){
    target=spheros()[0]?.model||'D2'
    effects()
  } else if(target==='both'&&tab==='Sounds'&&$('quick').dataset.local!==String(localOnly())){
    effects()
  }
  if(depotAll()&&readyDepot().length<2){
    const remaining=readyDepot()[0]
    target=remaining?depotKey(remaining):'DD:'+lastChassis
  }
  firmware.refresh()
  if(depot()&&!depotAll()&&!activeDepot()){
    const slot=profile()||lastChassis
    const match=depotUnits().find(r=>r.profile===slot)
    target=match?depotKey(match):'DD:'+slot
  }
  const group=selected(), first=group[0], count=live().length-depotUnits().length
  if(page==='studio'&&!isR2(target)) {
    switchPage('drive')
    return
  }
  studio.select(page==='studio',first,target)

  renderFleet()
  $('steering').hidden=depot()
  $('depotControls').hidden=!depot()
  $('spheroControls').hidden=$('aim').hidden=depot()
  if(depot()){if(!depotAll())lastChassis=profile()||lastChassis;panel.update()}
  $('status').className=first?'live':''
  $('status').textContent=target==='both'?count+' connected':first?[first.battery||'Connected',first.voltage].filter(Boolean).join(' · '):'Offline'
  if(target==='both'){
    const warning=group.find(r=>r.battery==='Critical')||group.find(r=>r.battery==='Low')
    if(warning)$('status').textContent=warning.name+' · '+warning.battery
  }
  $('status').title=group.filter(r=>r.r2).map(r=>r.name+' · Power: '+(r.powerState||'pending')+' · Voltage state: '+(r.voltageState||'unavailable')+' · Last sample: '+(r.voltage||'pending')).join('\n')
  if(depot())$('status').textContent=first?(first.confirmed?'Connected':'GATT connected'):'Offline'
  if(depotAll()){$('status').textContent=group.length+' connected';$('status').title=group.map(r=>r.name).join(' · ')}
  else if(first&&target!=='both')$('status').title||=first.name+' · Connected'
  const action=live().length?'Devices · '+live().length:'Connect'
  $('connect').setAttribute('aria-label',action)
  $('connect').title=[action,first&&$('status').textContent,$('status').title].filter(Boolean).join('\n')
  for(const id of ['center','headLeft','headRight','stances'])$(id).hidden=round()
  $('domeRail').hidden=$('head').hidden=$('angle').hidden=round()||depot()
  $('bbControls').hidden=!round()
  $('gauge').hidden=round()
  const dock=depot()?$('depotDome'):$('hardware').closest('article')
  if($('gauge').parentElement!==dock){
    if(depot())dock.prepend($('gauge'))
    else dock.insertBefore($('gauge'),$('domeRail'))
  }
  if(depot()){showDevices();return}
  $('hardware').textContent=round()?'Body & aiming':'Dome & stance'
  showAngle(first?.angle||0)
  for(const el of all('[data-stance]')) {
    const active=group.length>0&&group.every(r=>r.stance===Number(el.dataset.stance))
    el.classList.toggle('active',active)
    if(el.id!=='settings')el.setAttribute('aria-pressed',active)
  }
  if($('volume') && document.activeElement!==$('volume')) setVolumeUI(soundLevel())
  showDevices()
}
function choose(model,id=d2Id) {
  if(target!==model||model==='D2'&&id!==d2Id) stop(false)
  if(model==='D2')d2Id=id
  target=model
  if(depot()){
    if(aiming)setSteering(false)
    switchPage('drive')
  }
  refresh()
  if(!depot())effects()
}
function report(type,r,message) {
  if(robots.get(r.id)!==r) return
  if(type==='bbSector')return bb.sector(message)
  if(type==='bbPattern')return bb.pattern(r.model,message)
  if(type==='position') return modes.position(r)
  if(type==='sensors') return sensors.sample(r,message)
  if(type==='collision') return modes.collision(r)
  if(type==='state') return refresh()
  if(type==='lost') {
    if(r.closing)return
    if(r.waddling||r.stance===3)message+=' Reconnect now to stop Waddle if it is still running.'
    r.active=false
    scanMessage=r.name+' · '+message
    void detach(r)
  }
  if(type==='halt') stop()
  toast(r.name+' · '+message,4400)
}
function receive(event) {
  const {kind,id,name,rssi,reason,data}=event
  if(kind==='beacon')return park.status(event)
  if(kind==='personality'){
    const personality=identify(data),device=devices.get(id),unit=robots.get(id)
    if(!personality||!device?.name.startsWith('DD-')||device.advertisement===data.join(" "))return
    device.advertisement=data.join(" ")
    if(unit)unit.advertisement=device.advertisement
    device.personality=personality
    if(unit)unit.personality=personality
    if(unit&&pendingDepot===unit)$('depotName').textContent=unit.name+' · '+personality.label
    if(unit&&activeDepot()===unit)panel.update()
    showDevices()
    return
  }
  if(kind==='found' && scanning && /^(D2|Q5|GB|BB|DD)-[a-z0-9_-]+$/i.test(name)) {
    if(devices.has(id))return
    devices.set(id,{id,name:name.toUpperCase(),rssi})
    showDevices()
  }
  if(kind==='scanEnd') {scanning=false;scanMessage=reason||'';showDevices()}
  if(kind==='blur') pauseMotion()
  if(kind==='timeout') {stop(false);toast('Movement timed out. Controls stopped.')}
  const r=robots.get(id)
  if(!r || r.closed || (r.closing&&!r.deepSleeping)) return
  if(kind==='rx') r.receive(data)
  if(kind==='lost') report('lost',r,reason)
}
native.event=receive

async function attach(transport,d) {
  const r=d.name.startsWith('DD-')?new DepotUnit(transport,d,report):new Robot(transport,d,report)
  if(!available(r.id,r.model)) return
  robots.set(d.id,r)
  refresh()
  try {
    await r.open()
    if(robots.get(d.id)!==r || r.closing || r.closed)return
    if(r.r2)await modes.onConnect(r)
    if(r.closed||r.closing||robots.get(d.id)!==r)return
    if(r.model==='DD') promptDepotType()
    else {
      pauseMotion()
      target=r.model
      if(r.model==='D2')d2Id=r.id
      effects()
    }
    refresh()
  } catch(e) {
    if(robots.get(d.id)===r && !r.closing) {
      await r.close()
      if(robots.get(d.id)===r)robots.delete(d.id)
      scanMessage=d.name+' · '+e.message
      toast(scanMessage,5200)
      refresh()
    }
  }
}
async function detach(r,sleep=false) {
  if(r.closing || robots.get(r.id)!==r)return
  if(sleep!=='deep')stop(false)
  if(pendingDepot===r)typeDialog.close()
  park.disconnect(r)
  const task=r.close(sleep)
  refresh()
  try { return await task }
  finally {
    if(robots.get(r.id)===r)robots.delete(r.id)
    refresh()
  }
}
function endScan() {
  if(scanning||native.browser) native.call('endScan').catch(()=>{})
  scanning=false
}
async function scan() {
  devices.clear()
  scanning=true
  scanMessage=''
  showDevices()
  try { await native.call('scan') }
  catch(e) {scanning=false;scanMessage=e.message;showDevices()}
}
function showDevices() {
  if(!$('devices')) return
  const list=new Map([...devices,...robots])
  $('scanStatus').textContent=scanMessage||(scanning?(native.browser?'Select a droid in the browser…':'Scanning nearby…'):list.size?'Scan complete.':'No droids found. Wake them and scan again.')
  $('scanChart').toggleAttribute('hidden',!scanning)
  $('scan').disabled=scanning||!!native.unavailable
  $('devices').innerHTML=[...list.values()].map(({id,name,rssi})=>{
    const r=robots.get(id)
    const info=r?(r.closing?'Disconnecting…':r.active?([r.battery,r.voltage].filter(Boolean).join(' · ')||'Connected'):'Connecting…'):Number.isFinite(rssi)?rssi+' dBm':'Browser permission granted'
    const dd=name.startsWith('DD-')
    const personality=(r||devices.get(id)).personality
    const versions=dd&&personality?'<br><small>'+personality.label+'</small>':!dd && r?.active ?
      '<br><small>'+[r.firmware?'Firmware '+r.firmware:'Firmware unavailable',r.boot && 'Boot '+r.boot,r.board!=null && (r.legacy?'HW ':'Board ')+r.board].filter(Boolean).join(' · ')+'</small>':''
    const mode=devices.get(id)?.mode
    const busy=!available(id,name.slice(0,2))||mode==='reading'||mode==='bootloader'
    const key=encodeURIComponent(id)
    const modeCheck=!r&&hasModeRead(name.slice(0,2))?
      '<br><button class="link" data-mode="'+key+'" '+(mode==='reading'?'disabled':'')+' title="Briefly connect to read application mode. This can wake the droid.">'+(mode?'Check again':'Check mode')+'</button> <small role="status">'+modeLabel(mode)+'</small>':''
    return `<div class="device${r?.active&&!r.closing?' linked':''}">${dd?icon('depot',52):photo(name.slice(0,2))}<div><b>${dd?'Droid Depot · ':''}${name}</b><br><small>${info}</small>${versions}${modeCheck}</div>
      ${r?.active?(dd?'':'<button title="Sleep and disconnect" aria-label="Sleep and disconnect" data-sleep="'+key+'" class="bare">'+icon('sleep')+'</button>')+'<button data-unlink="'+key+'">Disconnect</button>':'<button class="primary" data-link="'+key+'" '+(busy?'disabled':'')+'>Connect</button>'}</div>`
  }).join('')
}
$('connectionHelp').onclick=()=>{
  const tips=$('connectionTips')
  if(!tips)return
  tips.hidden=!tips.hidden
  $('connectionHelp').setAttribute('aria-expanded',String(!tips.hidden))
  if(!tips.hidden)dialog.scrollTop=0
}
async function checkMode(id){
  const device=devices.get(id)
  if(!device||robots.has(id)||device.mode==='reading')return
  device.mode='reading'
  showDevices()
  try{
    const bytes=await native.call('inspectMode',{id,model:device.name.slice(0,2)})
    device.mode=applicationMode(bytes)
  }catch{device.mode='unavailable'}
  if(devices.get(id)===device)showDevices()
}
function connections() {
  modal('Bluetooth devices',`<p id="connectionTips" hidden>Wake the droid and close any connected apps. Sphero models start with <b>D2-, Q5-, BB-</b> or <b>GB-</b>. For Galaxy’s Edge, turn off the handheld remote and connect your <b>DD-</b> droid. Choose its type after it connects. Connecting can wake a droid.</p>
    ${native.browser&&!native.unavailable?'<p>Keep this tab visible while driving. Stop before switching apps or locking the screen. A suspended page cannot guarantee a stop.</p>':''}
    <div class="row scanRow">${scanChart()}<small id="scanStatus" role="status"></small><button id="scan" class="link">${icon('refresh')} Scan again</button></div>
    <div id="devices" class="stack"></div>`,true)
  $('scan').onclick=scan
  $('devices').onclick=e=>{
    const data=e.target.closest('button')?.dataset
    if(!data) return
    if(data.mode)return checkMode(decodeURIComponent(data.mode))
    const id=decodeURIComponent(data.link||data.unlink||data.sleep)
    if(data.link) {
      const device=devices.get(id)
      if(!device||device.mode==='reading'||device.mode==='bootloader')return
      delete device.mode
      attach(native,device)
    }
    else if(robots.has(id)) detach(robots.get(id),!!data.sleep)
  }
  if(native.browser){
    devices.clear()
    scanMessage=native.unavailable||'Select one droid at a time, then press Connect.'
    $('scan').textContent='Choose droid'
    $('scan').hidden=!!native.unavailable
    showDevices()
  } else scan()
}
$('connect').onclick=connections
setInterval(()=>{for(const r of live()) if(!r.moving&&!r.performing) {
  r.poll?.()
}},30000)

function help() {
  if(depot())return modal('Droid Depot controls',`
    <h3>Drive</h3><p>Choose R / C for wheels or BB for a rolling body. Drag the pad to drive. Down reverses. Release to brake.</p><h3>Keyboard shortcuts</h3><p>WASD or arrow keys drive. Space or Esc stops all droids.</p>
    ${profile()==='wheels'?'<p>Q and E turn the dome. C requests center. C-series support varies.</p>':''}
    <h3>Group control</h3><p>Droid Depot All appears after two Depot droids are connected and configured. Drive and sounds apply to the whole group. Choose one droid for Galaxy’s Edge modes.</p>
    <h3>Galaxy’s Edge</h3><p>Locations plays a single reaction. Sound tour cycles through six locations. Conversation plays a call and reply between two connected Depot droids. Clips can move your droid, so keep the area clear.</p>
    ${native.bridge?'<p>Droid beacon broadcasts a visiting personality to nearby droids. Leave them awake and disconnected.</p>':''}
    <p>Choose an individual R2-D2 or R2-Q5 and open Studio → Sensors to see orientation, acceleration and rotation. Zero yaw changes only the display.</p>
    <p>Routes, Patrol, Interact, Cinema, Explore and firmware checks are available when you select a Sphero droid.</p>`)
  modal('Using Droid Pub',`<h3>Connect and aim</h3>
    <p>Enable Bluetooth. ${native.browser?'Use Choose droid to grant access, then press Connect. Keep this tab visible.':''} Place each unplugged droid on clear, level flooring away from stairs. Choose Connect, then select the advertised name. For multiple R2-D2s, connect each separately and select its named tile. Sphero All appears when two or more Sphero droids are connected and controls them together. Aim each separately and leave space between them.</p>
    <p>Face the droid away from you and press Set forward. Drag the pad or hold a direction. The third leg deploys before driving. Release to brake. Point down to turn around, or hold Shift while driving to back up.</p>
    <h3>Keyboard shortcuts</h3><div class="stack small">${[['W A S D / arrows','Drive'],['Q / E','Turn the dome'],['C','Center dome'],['1 – 6','Quick reactions'],['Space / Esc','Stop all']].map(([a,b])=>'<div class="row"><b>'+a+'</b>'+b+'</div>').join('')}</div>
    <h3>R2 Studio</h3><p>Select one R2-D2 or R2-Q5. Studio includes timed Trophy Mode sessions, a sequence editor, independent tracks, fine stance and diagnostic readings. Release Hold to drive to brake. Keep the droid on clear, level flooring and stay nearby. Reconnect and use Disable mode if the link drops during Trophy Mode.</p>
    <p>Some reactions travel. Supervise automatic modes. Bluetooth stops are best effort and cannot reach a disconnected robot. Routes are timed and may drift.</p>
    <p>R2 units play onboard audio. BB-8 and BB-9E recordings play on this device. Open Sounds to adjust their volume or try a clip without connecting. BB-8 uses custom lights and turns. BB-9E uses its own animations. Dance and Panic are custom routines. Cinema uses your local movie and cues. Explore uses an original virtual ship.</p>
    <p>Select a Droid Depot tile for Galaxy’s Edge locations, sound tours and conversations.</p>
    <small>Independent remote for Sphero and Droid Depot · ${appVersion ? `v${appVersion} \u00b7 ` : ""}Galaxy’s Edge features inspired by Ruthsarian’s Droid Toolbox</small>`)
}
function setRobotVolume(percent){
  if(!need())return
  for(const r of forR2()){
    r.volume=Math.round(percent*2.55)
    r.send(cmd.setVolume(r.volume),{key:'volume'})
  }
  toast('Volume set to '+percent+'%')
}

function deepSleepRecovery(unit){
  modal('Deep Sleep / Recovery',`
    <section class="stack" id="r2Recovery">
      <strong id="recoveryTarget"></strong>
      <p>Use this if R2 connects but the dome and legs do not respond. Unplug USB first and keep a powered micro-USB cable ready.</p>
      <p id="recoveryState" role="status">Deep sleep disconnects this droid. Bluetooth alone may not wake it.</p>
      <div id="recoveryActions" class="row">
        <button id="cancelRecovery">Cancel</button>
        <button id="confirmRecovery" class="primary">Enter deep sleep</button>
      </div>
      <strong>Wake R2 with USB</strong>
      <ol>
        <li>After disconnection, plug micro-USB into R2 and a powered USB port. Wait for the lights.</li>
        <li>Unplug USB, then scan and reconnect to this R2. If the app is still starting, wait a few seconds and scan again.</li>
        <li>Open Settings → Check firmware. Look for an installed ST version alongside Nordic.</li>
      </ol>
      <button id="recoveryScan" hidden>Scan for R2</button>
    </section>`)
  $('recoveryTarget').textContent=unit.name
  const state=$('recoveryState'),actions=$('recoveryActions'),scanButton=$('recoveryScan')
  $('cancelRecovery').onclick=settings
  scanButton.onclick=connections
  $('confirmRecovery').onclick=async()=>{
    if(actions.hidden)return
    actions.hidden=true
    if(target!=='D2'||primary()!==unit||!unit.active||unit.closing||robots.get(unit.id)!==unit){
      state.textContent='Selection changed or R2 disconnected. No deep sleep request sent.'
    }else{
      state.textContent='Requesting deep sleep… Wait before connecting USB.'
      const confirmed=await detach(unit,'deep')
      state.textContent=confirmed?'Deep sleep acknowledged. Connect USB now.':
        'Deep sleep unconfirmed. The connection closed without a successful reply. Use USB to wake R2 before reconnecting.'
    }
    scanButton.hidden=false
  }
}

function settings(){
  const isDepot=depot()
  const showRobot=isDepot||isR2(target)||target==='both'
  const unit=isDepot?primary():forR2()[0]
  const onboard=isDepot?$('volumeDD').value:Math.round((unit?.volume??128)/2.55)
  function slider(id,label,value,min=0,disabled=false){
    return `<div class="settingLevel">
      <div class="row"><label for="${id}">${label}</label><output for="${id}">${disabled?'Offline':value+'%'}</output></div>
      <input id="${id}" type="range" min="${min}" max="100" value="${value}" ${disabled?'disabled':''}>
    </div>`
  }
  modal('Settings',`<section class="settingsPanel">
    <div class="settingLevels">
      ${showRobot?slider('robotLevel',isDepot?'Depot volume':'R2 volume',onboard,0,!unit):''}
      ${slider('appLevel','BB sounds on this device',bb.volume)}
      ${slider('speedLevel','Drive speed limit',$('speed').value,10)}
    </div>
    <div class="settingActions">
      <button id="settingsDevices">${icon('bluetooth')}Bluetooth devices</button>
      ${isDepot?'':'<button id="settingsFirmware">Check firmware</button><button id="settingsSleep">'+icon('sleep')+'Sleep and disconnect</button>'}
      ${target==='D2'?'<button id="settingsRecovery">Deep Sleep / Recovery</button>':''}
      <button id="settingsTips">Connection help</button>
      <button id="settingsHelp">${icon('help')}Help and shortcuts</button>
    </div>
  </section>`,true)
  for(const input of all('.settingLevel input',$('content'))){
    range(input)
    input.oninput=()=>{
      range(input)
      input.parentElement.querySelector('output').textContent=input.value+'%'
      if(input.id==='speedLevel'){
        $('speed').value=input.value
        $('speed').oninput()
      }
      if(input.id==='appLevel'){
        bb.volume=Number(input.value)
        if(localOnly()&&$('volume'))setVolumeUI(soundLevel())
      }
    }
  }
  if(showRobot)$('robotLevel').onchange=e=>{
    if(isDepot){
      const volume=$('volumeDD')
      volume.value=e.target.value
      volume.dispatchEvent(new Event('input'))
      volume.dispatchEvent(new Event('change'))
    }else{
      setRobotVolume(+e.target.value)
      if($('volume'))setVolumeUI(soundLevel())
    }
  }
  $('settingsDevices').onclick=connections
  if($('settingsRecovery')){
    $('settingsRecovery').disabled=!unit
    $('settingsRecovery').onclick=()=>deepSleepRecovery(unit)
  }
  $('settingsHelp').onclick=help
  $('settingsTips').onclick=()=>{
    connections()
    $('connectionHelp').click()
  }
  if(!isDepot){
    $('settingsFirmware').onclick=firmware.open
    $('settingsSleep').disabled=!selected().length
    $('settingsSleep').onclick=async()=>{
      const group=selected()
      dialog.close()
      await Promise.all(group.map(r=>detach(r,true)))
    }
  }
}
$('settings').onclick=settings

function renderModes(){
  const nav=$('modes'),family=depotAll()?'Droid Depot group':depot()?'Droid Depot':'Sphero'
  const layout=depot()?family:target
  if(nav.dataset.layout===layout)return
  nav.dataset.layout=layout
  document.body.dataset.droid=depot()?profile():target
  nav.setAttribute('aria-label',family+' modes')
  const entries=depotAll()?{drive:'Drive'}:depot()?{...park.menu,depotStudio:'Studio',factory:'Factory Animations',diagnostics:'Diagnostics'}:{drive:'Drive',routes:'Routes',patrol:'Patrol',interact:'Interact',cinema:'Cinema',explore:'Explore'}
  if(isR2(target))Object.assign(entries,{studio:'Studio'})
  const settingsButton=$('settings')
  nav.innerHTML=Object.entries(entries).map(([id,label])=>
    `<button data-page="${id}" ${depot()&&id!=='drive'?'aria-haspopup="dialog"':''}>${modeIcon(target,id,icon)}${label}</button>`).join('')
  for(const el of all('[data-page]',nav))el.onclick=()=>{
    const id=el.dataset.page
    if(depot()&&id!=='drive'){
      if(id==='diagnostics')showDiagnostics(activeDepot(),modal,$,dialog)
      else if(id==='depotStudio')showDepotStudio(activeDepot(),profile(),modal,$,dialog)
      else if(id==='factory')showFactory(activeDepot(),profile(),modal,$,dialog)
      else park.open(id)
      $('parkConnect').onclick=()=>{
        dialog.addEventListener('close',connections,{once:true})
        dialog.close()
      }
      activate('modes',id,'page')
    }else switchPage(id)
  }
  nav.append(settingsButton)
  activate('modes',page,'page')
}
function switchPage(next) {
  if(page===next) return
  pauseMotion()
  page=next
  const stopHost=page==='drive'?$('padControls'):$('modes').parentElement
  stopHost.append($('stop'))
  for(const view of all('.page')) view.hidden=view.id!==page
  activate('modes',page,'page')
  modes.enter(page)
  refresh()
}
for(const el of all('[data-icon]')) el.insertAdjacentHTML('afterbegin',icon(el.dataset.icon))
activate('modes','drive','page')

function range(el) {el.style.setProperty('--pct',(100*(+el.value-el.min)/(el.max-el.min))+'%')}
$('speed').oninput=()=>{range($('speed'));$('rate').textContent=$('speed').value+'%'}
$('speed').oninput()
$('pad').innerHTML=padFace()
function updatePad(x,y) {
  const strength=Math.min(Math.hypot(x,y),1)
  const a=Math.atan2(x,-y)
  const heading=strength>.08?degrees(a*180/Math.PI):0
  $('pad').classList.toggle('driving',strength>=.09)
  $('stick').style.transform='translate('+Math.sin(a)*strength*81+'%,'+(-Math.cos(a)*strength*81)+'%)'
  $('bearing').setAttribute('transform','rotate('+heading+' 180 180)')
  $('heading').textContent=String(heading).padStart(3,'0')+'°'
  if(strength<.09) {
    clearInterval(manualTimer)
    manualTimer=null
    direction=null
    selected().forEach(r=>r.brake())
    return
  }
  direction={heading,strength}
  if(!manualTimer) {
    manualTimer=setInterval(driveTick,125)
    lastManual=0
  }
  driveTick()
}
function driveTick() {
  if(!direction || dialog.open || page!=='drive') return
  const now=performance.now()
  if(now-lastManual<110) return
  lastManual=now
  if(selected().some(charged)) return release()
  const speed=aiming?0:Math.max(1,Math.round($('speed').value*2.55*direction.strength))
  if(!depot()&&selected().map(r=>r.prepare()).some(ms=>ms>0)) {
    $('heading').textContent='Deploying…'
    return
  }
  $('heading').textContent=String(direction.heading).padStart(3,'0')+'°'
  for(const r of selected()) r.drive(speed,direction.heading,!aiming&&keys.has('Shift'),aiming)
}
function release() {
  pointer=null
  keys.clear()
  clearInterval(manualTimer)
  manualTimer=null
  updatePad(0,0)
}
function stop(full=true) {
  bb.stop()
  sensors.pause()
  park.stop()
  release()
  live().forEach(r=>r.stop(full))
  modes.cancel()
  if(full) toast('All controls stopped')
}
function pauseMotion() {
  studio.cancel()
  park.stop()
  if(direction||modes.running()||live().some(r=>r.moving||r.performing||r.waddling||r.stance===3)) stop(false)
  else release()
}
$('stop').onclick=()=>stop()
window.addEventListener('blur',pauseMotion)
if(native.browser)window.addEventListener('pagehide',()=>{
  endScan()
  stop(false)
  for(const r of live())void detach(r)
})
document.addEventListener('visibilitychange',()=>{if(document.hidden){sensors.pause();pauseMotion()}})
let aiming=false
function setSteering(aim){
  release()
  aiming=aim
  $('driveMode').setAttribute('aria-pressed',!aim)
  $('aimMode').setAttribute('aria-pressed',aim)
  $('speed').disabled=aim
  $('pad').classList.toggle('aiming',aim)
  $('pad').setAttribute('aria-label',aim?'Turn in place':'Directional joystick')
}
$('driveMode').onclick=()=>setSteering(false)
$('aimMode').onclick=()=>setSteering(true)
const pad=$('pad')
pad.onpointerdown=e=>{
  if(e.button!==0||pointer!=null||!need(true))return
  pointer=e.pointerId
  pad.setPointerCapture(pointer)
  pad.onpointermove(e)
}
pad.onpointermove=e=>{
  if(pointer!==e.pointerId) return
  const rect=pad.getBoundingClientRect()
  updatePad((e.clientX-rect.left-rect.width/2)/(rect.width*.31),(e.clientY-rect.top-rect.height/2)/(rect.height*.31))
}
pad.onpointerup=pad.onlostpointercapture=pad.onpointercancel=e=>{if(e.pointerId===pointer)release()}
$('aim').onclick=()=>{
  if(!need())return
  release()
  send(cmd.aim)
  selected().forEach(r=>r.heading=0)
  toast('Current direction set as forward')
}
function showAngle(value) {
  angle=clamp(Math.round(value),-160,180)
  $('head').value=angle
  range($('head'))
  $('angle').textContent=angle+'°'
  drawDome?.(angle)
}
function head(value) {
  if(depot()||round()||!need())return showAngle(angle)
  showAngle(value)
  forR2().forEach(r=>{r.angle=angle;r.send(cmd.head(angle),{key:'dome'})})
}
$('head').oninput=e=>head(+e.target.value)
const domeCanvas=$('domeView')
async function loadDome(){
  try{
    const {domeView}=await import('./dome-view.js')
    drawDome=domeView(domeCanvas)
    drawDome(angle)
    domeCanvas.hidden=false
  }catch(error){
    drawDome=undefined
    domeCanvas.hidden=true
    console.warn('Dome preview unavailable',error)
  }
}
domeCanvas.onwebglcontextlost=e=>{e.preventDefault();drawDome=undefined}
domeCanvas.onwebglcontextrestored=loadDome
loadDome()
let domeDrag
domeCanvas.onpointerdown=e=>{
  if(!e.isPrimary||e.button!==0||depot()||round()||!need())return
  domeCanvas.setPointerCapture(e.pointerId)
  domeDrag={id:e.pointerId,x:e.clientX,angle,target,d2Id}
}
domeCanvas.onpointermove=e=>{
  if(domeDrag?.id!==e.pointerId||!domeCanvas.hasPointerCapture(e.pointerId))return
  if(target!==domeDrag.target||d2Id!==domeDrag.d2Id||depot()||round())return
  const next=clamp(Math.round(domeDrag.angle+(e.clientX-domeDrag.x)*340/domeCanvas.clientWidth),-160,180)
  if(next!==angle)head(next)
}
domeCanvas.onlostpointercapture=()=>{domeDrag=undefined}
function turn(sign){
  if(depot())panel.head(-sign)
  else head(angle+sign*15)
}
$('headLeft').onclick=()=>turn(-1)
$('headRight').onclick=()=>turn(1)
$('center').onclick=()=>head(0)
for(const el of all('[data-stance]')) el.onclick=()=>{
  if(!need(true))return
  release()
  for(const r of selected()) {
    if(r.performing)r.cancelReaction()
    if((r.waddling||r.stance===3)&&el.dataset.stance==='3')r.endWaddle()
    else r.setLegs(+el.dataset.stance)
  }
}

$('bbCenter').onclick=()=>$('aim').click()
$('beacon').onclick=()=>{
  if(!need())return
  const on=$('beacon').classList.toggle('active')
  selected().forEach(r=>r.aimLight(on?255:0))
}
$('bbScan').onclick=()=>fire(22)
const labels={...emotes,14:'Fall',dance:'Dance',panic:'Panic',20:'Spin',23:'Sleep pose',28:'Patrol alarm',29:'Patrol hit',30:'Patrolling'}
const q5Titles={...movie,...labels}
const d2Titles={...q5Titles,9:'Annoyed',10:'Chatty',13:'Happy',17:'Sad',18:'Sassy',19:'Scared'}
const reactionTitles=()=>target==='D2'?d2Titles:q5Titles
const badges={14:['fall','#de3945'],22:['scan','#2263e9'],12:['droid','#9653e3'],15:['laugh','#df8b08'],21:['yes','#049c77'],16:['no','#51688b'],7:['alarm','#e34951']}
const soundList=['Hey','Chatty','Positive','Negative','Sad','Alarm']
function reactionGrid(){
  const ids=target==='both'?groupGrid:grids[target]
  if(!ids)return '<div class="tiles">'+quick().map(id=>effectButton(id,labels[id])).join('')+'</div>'
  const kind=target==='BB'?'oval':target==='GB'?'gb':'reaction'
  const titles=target==='BB'?names:target==='GB'?bb9:reactionTitles()
  if(target==='D2'||target==='Q5'){
    const actions=[...ids,'dance','panic']
    return '<div class="tiles original r2Quick">'+actions.map(id=>effectButton(id,titles[id])).join('')+'</div>'
  }
  return '<div class="tiles original">'+ids.map(id=>effectButton(id,titles[id],kind)).join('')+
    '</div><div class="tiles routines">'+['dance','panic'].map(id=>effectButton(id,labels[id])).join('')+'</div>'
}
function effectButton(id,name,kind='reaction') {
  const sprite=['reaction','gb','oval'].includes(kind)&&sprites[target==='both'?'D2':target]?.[id]
  const routine=kind==='reaction' && (id==='dance'||id==='panic')
  const src=routine ? 'routines/'+(round()?'bb':'r2')+'-'+id+'.svg' : sprite && 'emotes/'+sprite+'.png'
  if(src)return '<button class="emote" data-'+kind+'="'+id+'"><img alt="" src="'+src+'"><span>'+name+'</span></button>'
  const [symbol,color]=['sound','file','recording'].includes(kind)?['wave','#2263e9']:badges[id]||['droid','#3563cc']
  return `<button data-${kind}="${id}" style="--color:${color}">${icon(symbol,22)}${name}</button>`
}
function fire(id,raw=false) {
  const pattern=id==='dance'||id==='panic'
  if(!need(pattern||id===14&&!raw))return
  release()
  if(id===14&&!raw) {
    if(!forR2().length)return toast('Fall is for R2 models only.')
    const confirmFall=()=>{
      modal('Fall · Ion Blast','<div class="fallWarning" role="alert"><svg width="40" height="40" viewBox="0 0 32 32" aria-hidden="true"><path d="M14 4Q16 1 18 4L30 26Q31 29 28 29H4Q1 29 2 26Z" fill="currentColor"/><path d="M16 11v8M16 24v.1" stroke="#291905" stroke-width="3.2" stroke-linecap="round"/></svg><strong>Warning! Your droid may tip completely over.</strong></div><p>Unplug the charging cable. Use a soft, flat floor with space on all sides. You may need to stand the droid back up by hand.</p><div class="row"><button id="cancelFall">Cancel</button><button id="fallNow" class="primary">Play Fall on R2</button></div>')
      $('cancelFall').focus()
      $('cancelFall').onclick=()=>dialog.close()
      $('fallNow').onclick=()=>{dialog.close();forR2().forEach(r=>r.react(14))}
    }
    if(dialog.open){dialog.addEventListener('close',confirmFall,{once:true});dialog.close()}
    else confirmFall()
    return
  }
  selected().forEach(r=>{
    if(pattern)r.pattern(id)
    else if(r.r2||id>=7)r.react(id,raw)
    else if(raw)r.react(id,true)
  })
  toast((raw?bb9[id]:reactionTitles()[id]||other[id]||'Motor'))
}
function quickSound(category) {
  if(!round()&&!need())return
  const local=bb.ready?bbModels():[]
  for(const model of local)bb.category(model,category)
  const sent=forR2().map(r=>r.playClip(sounds[r.model][category],category))
  if(!sent.length&&!bb.volume)return toast('Raise the BB volume to hear this clip.')
  if(!local.length&&!sent.some(Boolean))return toast('Please wait before playing another sound.')
  toast(category)
}
function setVolumeUI(value) {
  $('volume').value=Math.round(value/2.55)
  $('vol').textContent=$('volume').value+'%'
  range($('volume'))
}
function volumeControls(){
  return '<div class="inline">'+icon('sound')+'<input type="range" min="0" max="100" aria-label="Volume" id="volume"><b id="vol"></b><button class="link" id="silence">Stop sound</button></div>'
}
function lighting() {
  return `<div class="split"><label class="row">Front <input type="color" id="front" value="#206bff"></label>
    <label class="row">Rear <input type="color" id="back" value="#f42928"></label>
    <label class="small">Logic display<input type="range" id="logic" value="60" max="100"></label>
    <label class="small">Holo projector<input type="range" id="holo" value="45" max="100"></label></div>
    <div class="row"><button id="defaultLights" class="link">Restore defaults</button></div>`
}
function effects() {
  const tabs=['Reactions','Sounds','Lights']
  $('effectTabs').innerHTML=tabs.map(s=>'<button data-tab="'+s+'">'+s+'</button>').join('')
  activate('effectTabs',tab,'tab')
  $('library').hidden=tab==='Lights'
  $('quick').innerHTML=tab==='Reactions'?reactionGrid():
    tab==='Sounds'?'<div class="tiles sounds">'+soundList.map(name=>effectButton(name,name,'sound')).join('')+'</div>'+volumeControls():lighting()
  if(tab==='Sounds') {
    const local=localOnly()
    $('quick').dataset.local=String(local)
    if(local&&!bb.ready){
      $('library').hidden=true
      $('quick').innerHTML='<p>BB sounds play on this device. Choose BB-sounds.json once to enable the original recordings.</p><input id="bbPack" type="file" accept=".json,application/json" hidden><button class="primary" id="loadBB">Load BB sounds</button>'
      $('loadBB').onclick=()=>$('bbPack').click()
      $('bbPack').onchange=async e=>{
        const file=e.target.files[0]
        if(!file)return
        try{await bb.load(file);effects()}
        catch{e.target.value='';toast('Choose a valid BB-sounds.json file.')}
      }
      return
    }
    if(local){
      $('volume').setAttribute('aria-label','BB volume on this device')
      $('quick').insertAdjacentHTML('beforeend','<small>Plays on this device</small>')
    }
    setVolumeUI(soundLevel())
    $('volume').oninput=e=>{
      if(local)bb.volume=+e.target.value
      setVolumeUI(e.target.value*2.55)
    }
    $('volume').onchange=e=>{
      if(local){bb.volume=+e.target.value;return}
      setRobotVolume(+e.target.value)
    }
    $('silence').onclick=()=>{
      if(bbModels().length)bb.stop()
      if(!local&&need())forR2().forEach(r=>r.stopSound())
    }
  } else if(tab==='Lights') {
    if(round()){
      $('front').parentElement.firstChild.textContent='Body '
      $('back').parentElement.hidden=true
      $('logic').parentElement.hidden=true
      $('holo').parentElement.hidden=target==='BB'
      $('holo').parentElement.firstChild.textContent='Head light'
    }
    const controls=['front','back','logic','holo'].map(id=>$(id))
    const color=id=>$(id).value.slice(1).match(/../g).map(s=>parseInt(s,16))
    const values=()=>controls.map(input=>input.value).join(',')
    let last=values()
    function updateLights({target:input}){
      if(input.type==='range')range(input)
      const next=values()
      if(next===last||!need())return
      last=next
      selected().forEach(r=>r.setLight(color('front'),color('back'),$('logic').value*2.55,$('holo').value*2.55))
    }
    for(const input of controls){
      if(input.type==='range')range(input)
      input.oninput=input.onchange=updateLights
    }
    $('defaultLights').onclick=()=>{
      if(!need())return
      send(cmd.defaultLights,{key:'lights'})
      effects()
      toast('Default lights requested')
    }
  }
}
$('effectTabs').onclick=e=>{if(e.target.dataset.tab){tab=e.target.dataset.tab;effects()}}
// Resume inside the user gesture, before a BB-9E sends its delayed sound cue.
document.addEventListener('click',()=>{if(bbModels().length)bb.unlock()},true)
document.addEventListener('click',e=>{
  const button=e.target.closest('[data-reaction],[data-sound],[data-file],[data-gb],[data-oval]')
  if(!button)return
  const {reaction,sound,file}=button.dataset
  if(button.dataset.oval!=null && need(true)){
    const n=+button.dataset.oval
    release()
    selected().filter(r=>r.legacy).forEach(r=>r.pattern('oval',n))
    toast(names[n]+' · Light & turn adaptation')
  }
  if(button.dataset.gb)fire(+button.dataset.gb,true)
  if(reaction)fire(isNaN(+reaction)?reaction:+reaction)
  if(sound)quickSound(sound)
  if(file&&need()){
    const bank=$('bank')?.value
    const units=forR2().filter(r=>r.model===bank)
    if(units.length&&!units.some(r=>r.playClip([+file])))return toast('Please wait before playing another sound.')
    toast(units.length?button.textContent:'Select a connected '+models[bank]+' first.')
  }
  button.classList.add('fired')
  setTimeout(()=>button.classList.remove('fired'),430)
})
$('library').onclick=()=>{
  if(tab==='Reactions') {
    if(target==='GB')return modal('BB-9E reactions','<p>Onboard movements and lights. Keep the floor clear.</p><div class="tiles">'+effectButton('dance','Dance')+effectButton('panic','Panic')+Object.entries(bb9).map(([id,name])=>effectButton(id,name,'gb')).join('')+'</div>',true)
    if(target==='BB')return modal('BB-8 reactions','<p>Adapted from the original action list using lights and stationary turns. No forward travel. Leave space around the droid.</p><div class="tiles">'+effectButton('dance','Dance')+effectButton('panic','Panic')+names.map((name,i)=>effectButton(i,name,'oval')).join('')+'</div>',true)
    const groups=
      {'Custom routines':{dance:'Dance',panic:'Panic'},'Expressions':target==='D2'?{...emotes,9:'Annoyed',10:'Chatty',13:'Happy',14:'Fall · Ion Blast',17:'Sad',18:'Sassy',19:'Scared',20:'Spin',23:'Sleep pose',28:'Patrol alarm',29:'Patrol hit',30:'Patrolling'}:target==='both'?{...emotes,9:'Annoyed / Attention',10:'Chatty / Frustrated',13:'Happy / Search',14:'Fall',17:'Sad / Retreat',18:'Sassy / Fiery',19:'Scared / Understood'}:{...emotes,14:'Fall · Short circuit'},'Cinema reactions':movie,'Idle & charging':target==='D2'?{...other,55:'Motor'}:other}
    modal('All reactions',(target==='both'?'<p>Paired labels show R2-D2 first and R2-Q5 second. BB models use adapted reactions. Fall only applies to R2 models.</p>':'')+'<p>Reactions can include motion, lights and sound. Leave room around each droid. Press Space to stop.</p>'+
      Object.entries(groups).map(([title,items])=>'<h3>'+title+'</h3><div class="tiles">'+Object.entries(items).map(([id,name])=>effectButton(id,name)).join('')+'</div>').join(''),true)
  } else if(tab==='Sounds'){
    const bank=target==='both'?forR2()[0]?.model??bbModels()[0]:target
    const banks=localOnly()?{}:{D2:'R2-D2 sounds',Q5:'R2-Q5 sounds'}
    if(bb.ready&&bbModels().length){
      for(const model of ['BB','GB'])banks[model]=models[model]+' · This device'
    }
    modal(localOnly()?'BB recordings':target==='both'?'Droid sounds':'Onboard sounds','<div class="row"><select id="bank" aria-label="Sound bank">'+choice(banks,bank)+'</select><button id="quiet">Stop sound</button></div><div class="stack" id="files"></div>',true)
    $('quiet').onclick=()=>{
      bb.stop()
      forR2().filter(r=>r.model===$('bank').value).forEach(r=>r.stopSound())
    }
    $('bank').onchange=()=>{
      bb.stop()
      $('bbFilter')?.remove()
      const model=$('bank').value
      if(!isR2(model)){
        const groups=Object.entries(bb.library(model))
        const filter=document.createElement('select')
        filter.id='bbFilter'
        filter.setAttribute('aria-label','Recording category')
        filter.add(new Option('All recordings · '+groups.reduce((n,[,keys])=>n+keys.length,0),''))
        for(const [title,keys] of groups)filter.add(new Option(title+' · '+keys.length,title))
        $('files').before(filter)
        filter.onchange=()=>{
          $('files').innerHTML=groups.filter(([title])=>!filter.value||filter.value===title).map(([title,keys])=>
            '<h3>'+title+'</h3><div class="tiles">'+keys.map(key=>{
              const label=key.replace(/^BB(8|9E)_/i,'').replace(/^WWM_/,'').replaceAll('_',' ').trim()
              return effectButton(key,label,'recording')
            }).join('')+'</div>').join('')
        }
        filter.onchange()
        return
      }
      $('files').innerHTML=Object.entries(sounds[$('bank').value]).map(([category,ids])=>'<h3>'+category+'</h3><div class="tiles">'+ids.map((n,i)=>effectButton(n,soundNames[n]||category+' '+(i+1),'file')).join('')+'</div>').join('')
    }
    $('files').onclick=e=>{
      const key=e.target.closest('[data-recording]')?.dataset.recording
      if(!key)return
      if(!bb.volume)return toast('Raise the BB volume to hear this clip.')
      bb.play($('bank').value,key)
    }
    $('bank').onchange()
  }
}
const movement=['w','a','s','d','ArrowUp','ArrowLeft','ArrowDown','ArrowRight']
const keyName=e=>e.key.length===1?e.key.toLowerCase():e.key
function steer() {
  const held=(x,y)=>Number(keys.has(x)||keys.has(y))
  updatePad(held('d','ArrowRight')-held('a','ArrowLeft'),held('s','ArrowDown')-held('w','ArrowUp'))
}
window.addEventListener('keydown',e=>{
  const key=keyName(e)
  if(key==='Escape'||key===' '&&!e.target.matches?.('input[type=text]')) {
    if(key!=='Escape')e.preventDefault()
    if(!e.repeat)stop()
    return
  }
  if(dialog.open||typeDialog.open||page!=='drive'||e.altKey||e.ctrlKey||e.metaKey)return
  if(e.target.matches?.('select,input') && key.startsWith('Arrow'))return
  if(e.repeat){if(movement.includes(key))e.preventDefault();return}
  if(key==='Shift')keys.add(key)
  if(movement.includes(key)&&pointer==null) {
    e.preventDefault()
    if(!need(true))return
    keys.add(key);steer()
  }
  if(depot()) {
    if(profile()==='wheels'){
      if(key==='c')panel.head(0)
      if(key==='q'||key==='e')turn(key==='q'?-1:1)
    }
    return
  }
  if(key==='q'||key==='e'||key==='c')head(key==='c'?0:angle+(key==='q'?-15:15))
  if(/^[1-6]$/.test(key))fire(quick()[Number(key)-1])
})
window.addEventListener('keyup',e=>{
  const key=keyName(e)
  if(keys.delete(key)&&movement.includes(key))steer()
})
choose('D2')
bb.restore().then(()=>{if(bb.ready&&$('bbPack'))effects()})
