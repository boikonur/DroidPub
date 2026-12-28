const names=['Accelerating sweeps','Quick reversals','Slow scan','Four turns','Short turns','Extended scan','Rapid turns','Activation sequence']
export function showFactory(unit,profile,modal,$,dialog){
  const ball=profile==='ball',first=ball?9:1
  modal('Factory Animations',`
    <strong id="factoryUnit"></strong>
    <p>${ball?'The ball can turn and roll. Use a clear, level floor.':'Keep the dome clear and place the droid on a clear, level floor.'} These onboard routines can move and play sounds. Firmware support varies.</p>
    <label for="factoryChoice">Factory script</label>
    <select id="factoryChoice">${names.map((name,i)=>`<option value="${first+i}">${first+i} · ${!ball&&i===7?'Activation Ceremony':name}</option>`).join('')}</select>
    <strong id="factoryVerification">${ball?'BB · Hardware verification pending':'R-Series · All 8 hardware verified'}</strong>
    <p id="factoryDetail"></p>
    <div class="row" ${unit?'':'hidden'}>
      <button id="factoryPlay" class="primary">Play once</button>
      <button id="factoryStop">Stop motors</button>
    </div>
    <button id="parkConnect" ${unit?'hidden':''}>Connect a Depot droid</button>
    <strong role="status" id="factoryStatus"></strong>
    <p>Closing this panel leaves the routine running. Stop motors sends a stop request. Onboard steps may resume. Use the power switch if needed.</p>`)
  const choice=$('factoryChoice'),play=$('factoryPlay'),status=$('factoryStatus')
  $('factoryUnit').textContent=(ball?'BB':'R-Series')+' · '+(unit?.name||'Offline preview')
  choice.onchange=()=>{
    const i=Number(choice.value)-first
    $('factoryDetail').textContent=(i===7?'Long sequence · ':'')+(ball?'Body turns':i===6?'Dome turns without final centering':'Dome turns and centering')+' · Sound '+[4,3,2,0,1,6,5,7][i]
  }
  choice.onchange()
  if(!unit)return
  const stop=$('factoryStop')
  function refresh(){
    const offline=!unit.active||unit.closed||unit.closing
    const seconds=Math.ceil(((unit.factoryUntil||0)-Date.now())/1000)
    play.disabled=offline||seconds>0
    play.textContent=seconds>0?'Wait '+seconds+' s':'Play once'
    stop.disabled=!!offline
    if(offline)status.textContent='Disconnected'
  }
  play.onclick=async()=>{
    const id=Number(choice.value)
    play.disabled=true
    try{
      await unit.runFactory(id)
      status.textContent='Script '+id+' sent · Completion unconfirmed'
    }catch(e){status.textContent=e.message}
    refresh()
  }
  stop.onclick=()=>{
    unit.moving=true
    unit.stop()
    status.textContent='Motor stop requested'
  }
  refresh()
  const timer=setInterval(refresh,500)
  dialog.addEventListener('close',()=>clearInterval(timer),{once:true})
}
