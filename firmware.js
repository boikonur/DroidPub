import {models,photo} from './models.js'
import {releases} from './releases.js'

export function compareVersion(value,ref){
  if(!value)return 'Not read'
  const a=value.split('.').map(Number), b=ref.split('.').map(Number)
  for(let i=0;i<b.length;i++){
    if(a[i]!==b[i])return a[i]<b[i]?'Below archive':'Above archive'
  }
  return 'Matches archive'
}

export function preflight(unit,model){
  if(!unit)return 'Connect a droid to check it. Firmware writes are disabled.'
  const rows=releases.filter(p=>p.Model===models[model])
  const versions=rows.map(p=>unit[p.Chip==='Nordic'||model==='BB'?'firmware':'secondary'])
  const matched=rows.length && rows.every((p,i)=>p.Version===versions[i])
  const flags=unit.pendingUpdates
  const pending=['Nordic','ST','ESP','audio','animations','ST bootloader'].filter((_,i)=>flags&(1<<i))
  const state=versions.some(v=>!v)?'Incomplete version read.':matched?'Installed versions match this model’s archive.':'Versions differ. This alone does not establish a board mismatch.'
  const info=model==='BB'?'':[
    'SKU '+(unit.sku||'unavailable'),'ST boot '+(unit.secondaryBoot||'unavailable'),
    flags==null?'Pending flags unavailable':flags===0?'No pending flags reported':'Pending flags 0x'+flags.toString(16)+' '+pending.join(', ')
  ].join(' · ')
  return [state,info,'No PC flashing. Use Sphero Edu for available updates.'].filter(Boolean).join('\n')
}

export function firmwarePanel({$,modal,live,detach,native,target,virtual,connections}){
  let model
  const get=()=>live().find(r=>r.model===model)
  const chips=()=>releases.filter(p=>p.Model===models[model])
  function refresh(){
    if(!$('fwInfo'))return
    const unit=get()
    $('fwCheck').textContent=virtual()?'Demo · No hardware checks':preflight(unit,model)
    $('fwInfo').textContent=virtual()?'Demo · No hardware readings':unit?[unit.name,unit.battery,unit.voltage,unit.board!=null?'Board '+unit.board:'',unit.boot?'Boot '+unit.boot:''].filter(Boolean).join(' · '):'Offline · Connect to read installed versions'
    $('fwRead').disabled=!unit||virtual()
    $('fwRelease').disabled=!unit||virtual()
    $('fwConnect').hidden=!!unit||virtual()
    for(const p of chips()){
      const value=!virtual()&&unit?.[p.Chip==='Nordic'||model==='BB'?'firmware':'secondary']
      $('fw'+p.Chip).textContent=value||'—'
      $('match'+p.Chip).textContent=compareVersion(value,p.Version)
    }
  }
  function show(){
    $('fwPhoto').innerHTML=photo(model)
    $('fwRows').innerHTML=chips().map(p=>`<section class="fwRow"><div class="row"><b>${p.Chip}</b><span class="tag" id="match${p.Chip}"></span></div>
      <div class="split"><div>Installed <strong id="fw${p.Chip}"></strong></div><div>Archive <strong>${p.Version}</strong></div></div>
      <details><summary>Package details &amp; download</summary><small>${p.File}<br>${p.Bytes} bytes · SHA-256<br>${p.SHA256}<br>${p.Original}</small>
      ${native.browser?'<small>Use the Windows app to save and verify packages.</small>':'<button data-package="'+p.File+'">Save &amp; verify on PC</button>'}<p role="status"></p></details></section>`).join('')
    refresh()
  }
  $('fwOpen').onclick=()=>{
    model=models[target()]?target():live().find(r=>models[r.model])?.model||'D2'
    modal('Sphero firmware',`<div class="inline"><div id="fwPhoto"></div><select class="full" aria-label="Droid model" id="fwModel">${Object.entries(models).map(([m,name])=>'<option value="'+m+'">'+name+'</option>').join('')}</select><button id="fwRead">Refresh</button><button id="fwConnect">Connect</button></div>
      <p id="fwInfo"></p><section class="fwRow"><b>Read-only update check</b><p id="fwCheck" role="status" style="white-space:pre-line"></p><small>Refresh to read bootloader and pending update details. A version match cannot verify the physical board.</small></section><div id="fwRows"></div>
      <small>Star Wars Droids 1.7.2 archive. Versions may differ from current releases. Downloads are for reference and do not install firmware.</small>
      <h3>Update with Sphero Edu</h3>
      <div class="fwGuide"><div><p>1. Charge the droid, then disconnect it from this device.</p><button class="primary" id="fwRelease">Disconnect for update</button>
      <p>2. Scan a code to get Sphero Edu. Connect the droid on your phone and follow any update prompt there. Keep it powered until the update finishes.</p>
      <p>3. Disconnect the phone, then reconnect here to check both versions where available.</p></div>
      <div class="fwCodes"><div><img src="android.png" alt="Google Play QR code">Android</div><div><img src="ios.png" alt="App Store QR code">iPhone</div></div></div>`,true)
    $('fwModel').value=model
    $('fwModel').onchange=e=>{model=e.target.value;show()}
    $('fwRead').onclick=()=>get()?.readVersions(true)
    $('fwRelease').onclick=async()=>{const r=get();if(r)await detach(r)}
    $('fwConnect').onclick=()=>{const d=$('modal');d.addEventListener('close',connections,{once:true});d.close()}
    $('fwRows').onclick=async e=>{
      const b=e.target.closest('button[data-package]')
      if(!b)return
      const msg=b.nextElementSibling
      b.disabled=true
      msg.textContent='Checking package…'
      try{
        await native.call('firmwareFile',{id:b.dataset.package})
        msg.textContent='SHA-256 verified · Saved in %LOCALAPPDATA%\\DroidDeck\\Firmware'
      }catch(err){msg.textContent='Could not verify package. '+err.message}
      finally{b.disabled=false}
    }
    show()
  }
  return refresh
}
