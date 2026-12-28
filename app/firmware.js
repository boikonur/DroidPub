import {models,photo} from './models.js'
import {releases} from './releases.js'

// Match complete archives by bytes. A renamed file cannot change its destination.
export async function inspectPackages(files,model,subtle=globalThis.crypto?.subtle){
  const expected=releases.filter(p=>p.Model===models[model])
  if(!expected.length||!subtle)throw Error('Use a secure browser or the Windows app to check these files.')
  if(files.length<1||files.length>7)throw Error('Select between one and seven firmware files.')
  const found=new Set(),messages=[]
  let rejected=false
  for(const file of files){
    const candidates=releases.filter(p=>Number(p.Bytes)===file.size)
    let match
    if(candidates.length){
      const digest=new Uint8Array(await subtle.digest('SHA-256',await file.arrayBuffer()))
      const value=Array.from(digest,x=>x.toString(16).padStart(2,'0')).join('').toUpperCase()
      match=candidates.find(p=>p.SHA256===value)
    }
    if(!match||!expected.includes(match)||found.has(match)){
      rejected=true
      messages.push(file.name+' · '+(!match?'Unknown size or checksum':found.has(match)?'Duplicate component':'Wrong model · '+match.Model))
    }else{
      found.add(match)
      messages.push(match.Chip+' '+match.Version+' · SHA-256 verified')
    }
  }
  const missing=expected.filter(p=>!found.has(p)).map(p=>p.Chip)
  if(missing.length)messages.push('Missing archive components · '+missing.join(', '))
  const complete=!rejected&&!missing.length
  messages.unshift(complete?'Complete archive match · '+models[model]:'Archive check incomplete')
  return {complete,text:messages.join('\n')}
}

export function recoveryInfo(unit){
  if(!unit)return 'Connect and refresh to inspect the installed applications.'
  const bits=unit.pendingUpdates
  const flags=bits==null?'Refresh to read update flags.':
    ['Nordic','ST','ESP','Audio','Animations','ST bootloader'].map((label,i)=>
      label+' '+(bits&(1<<i)?'pending':'clear')).join(' · ')+
      ((bits>>>6)?' · Additional flags 0x'+((bits&~63)>>>0).toString(16):'')
  return ['Nordic boot '+(unit.boot||'unavailable')+' · ST boot '+(unit.secondaryBoot||'unavailable'),flags,
    bits?'Pending work reported. Check the droid in Sphero Edu before using it.':'Flags describe local state only.'].join('\n')
}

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

export function firmwarePanel({$,modal,live,detach,native,target,connections}){
  let model
  const get=()=>live().find(r=>r.model===model)
  const chips=()=>releases.filter(p=>p.Model===models[model])
  function refresh(){
    if(!$('fwInfo'))return
    const unit=get()
    $('fwCheck').textContent=preflight(unit,model)
    $('fwRecovery').hidden=!['D2','Q5'].includes(model)
    $('fwFlags').textContent=recoveryInfo(unit)
    $('fwInfo').textContent=unit?[unit.name,unit.battery,unit.voltage,unit.board!=null?'Board '+unit.board:'',unit.boot?'Boot '+unit.boot:''].filter(Boolean).join(' · '):'Offline · Connect to read installed versions'
    $('fwRead').disabled=!unit
    $('fwRelease').disabled=!unit
    $('fwConnect').hidden=!!unit
    for(const p of chips()){
      const value=unit?.[p.Chip==='Nordic'||model==='BB'?'firmware':'secondary']
      $('fw'+p.Chip).textContent=value||'—'
      $('match'+p.Chip).textContent=compareVersion(value,p.Version)
    }
  }
  function show(){
    $('fwPhoto').innerHTML=photo(model)
    $('fwFiles').value=''
    $('fwFilesResult').textContent=''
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
      <details class="fwRow"><summary>Recovery checks &amp; local packages</summary>
      <div class="fwCheckFiles">
        <div id="fwRecovery"><p id="fwFlags" style="white-space:pre-line"></p>
        <small>Audio and animation bits are protocol fields. Support for separate updates on R2 is unconfirmed. The ST reset path does not establish a recovery method.</small></div>
        <label for="fwFiles">Check original firmware files against the selected model</label>
        <input id="fwFiles" type="file" multiple accept=".zip,.bin">
        <output id="fwFilesResult" role="status"></output>
        <small>Files stay on this device. A matching checksum cannot establish board compatibility or restore a droid. No reset or install command is sent.</small>
      </div></details>
      <h3>Update with Sphero Edu</h3>
      <div class="fwGuide"><div><p>1. Charge the droid, then disconnect it from this device.</p><button class="primary" id="fwRelease">Disconnect for update</button>
      <p>2. Scan a code to get Sphero Edu. Connect the droid on your phone and follow any update prompt there. Keep it powered until the update finishes.</p>
      <p>3. Disconnect the phone, then reconnect here to check both versions where available.</p></div>
      <div class="fwCodes"><div><img src="android.png" alt="Google Play QR code">Android</div><div><img src="ios.png" alt="App Store QR code">iPhone</div></div></div>`,true)
    $('fwModel').value=model
    const input=$('fwFiles'),result=$('fwFilesResult')
    input.onchange=async()=>{
      const files=[...input.files],current=model
      if(!files.length){result.textContent='';return}
      result.textContent='Verifying…'
      let text
      try{text=(await inspectPackages(files,current)).text}
      catch(error){text=error.message}
      if(current===model&&input.files[0]===files[0])result.textContent=text
    }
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
