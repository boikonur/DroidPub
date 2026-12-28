import {models,photo} from './models.js'
import {cmd} from './protocol.js'
import {compareVersion,inspectPackages,installed,packagesFor,recheck,snapshot,updatePlan} from './firmware-plan.js'

export {compareVersion,inspectPackages}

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

export function preflight(unit,model){
  if(!unit)return 'Connect a droid to check it. Firmware writes are disabled.'
  const rows=packagesFor(model)
  const versions=rows.map(p=>installed(unit,p))
  const matched=rows.length && rows.every((p,i)=>p.Version===versions[i])
  const flags=unit.pendingUpdates
  const pending=['Nordic','ST','ESP','audio','animations','ST bootloader'].filter((_,i)=>flags&(1<<i))
  const state=versions.some(v=>!v)?'Incomplete version read.':matched?'Installed versions match this model’s archive.':'Versions differ. This alone does not establish a board mismatch.'
  const info=model==='BB'?'':[
    'SKU '+(unit.sku||'unavailable'),'ST boot '+(unit.secondaryBoot||'unavailable'),
    flags==null?'Pending flags unavailable':flags===0?'No pending flags reported':'Pending flags 0x'+flags.toString(16)+' '+pending.join(', ')
  ].join(' · ')
  return [state,info].filter(Boolean).join('\n')
}

// One initial read, then retry only missing replies. Never poll a new connection.
export function readForUpdate(unit,active,done){
  let attempt=1,timer
  unit.readVersions(true)
  function check(){
    if(!active()||unit.closing||unit.closed)return
    const missing=[]
    if(!unit.firmware)missing.push(cmd.firmware)
    if(unit.model!=='BB'){
      if(!unit.secondary)missing.push(cmd.secondary)
      if(unit.pendingUpdates==null)missing.push(cmd.pendingUpdates)
    }
    if(!missing.length||attempt>=5){done(!missing.length);return}
    attempt++
    for(const command of missing)unit.send(command,{silent:true})
    timer=setTimeout(check,2000)
  }
  timer=setTimeout(check,2000)
  return ()=>clearTimeout(timer)
}

export async function savePackages(native,files,model,active=()=>true,subtle){
  const local=[]
  for(const p of files){
    if(!packagesFor(model).includes(p))throw Error('Wrong model.')
    if(!active())return
    const data=await native.call('firmwareFile',{id:p.File})
    if(!data)throw Error('Reopen the updated Windows app to check package contents.')
    const bytes=Uint8Array.from(atob(data),c=>c.charCodeAt(0))
    local.push({name:p.File,size:bytes.length,arrayBuffer:()=>bytes.buffer})
  }
  if(!active())return
  const report=await inspectPackages(local,model,subtle,files)
  if(!report.complete)throw Error(report.text)
  return report.text+'\nSaved in %LOCALAPPDATA%\\DroidDeck\\Firmware'
}

export function firmwarePanel({$,modal,live,detach,native,target,connections}){
  let model,before,cancelRead,context
  const get=()=>live().find(r=>r.model===model)
  const chips=()=>packagesFor(model)
  function read(){
    const unit=get()
    if(!unit)return
    cancelRead?.()
    const status=$('fwReading')
    status.textContent='Checking installed versions…'
    cancelRead=readForUpdate(unit,()=>get()===unit&&$('fwReading')===status,complete=>{
      status.textContent=complete?'':'Some replies are missing after five attempts. Refresh to try again.'
      refresh()
    })
  }
  function refresh(){
    if(!$('fwInfo'))return
    const unit=get(),plan=updatePlan(unit,model)
    const key=plan.title+'|'+[unit?.firmware,unit?.secondary,unit?.pendingUpdates].join('|')
    if(context?.unit!==unit||context?.key!==key){
      if(context?.unit!==unit){
        cancelRead?.()
        $('fwReading').textContent=''
      }
      context={unit,key,plan}
      $('fwSave').disabled=false
      $('fwSaveResult').textContent=''
      $('fwFiles').value=''
      $('fwFilesResult').textContent=''
    }
    $('fwPlan').textContent=plan.title
    $('fwDecision').textContent=plan.detail
    $('fwSave').hidden=!!native.browser||!plan.files.length
    $('fwFilesLabel').textContent='Check '+(plan.files.length===1?'the selected ST file':model==='BB'?'the BB-8 BIN':'the Nordic ZIP and ST BIN')+' locally'
    $('fwReview').hidden=!before
    $('fwAfter').textContent=before?recheck(before,unit):''
    $('fwCheck').textContent=unit?preflight(unit,model):''
    $('fwRecovery').hidden=model==='BB'
    $('fwFlags').textContent=recoveryInfo(unit)
    $('fwInfo').textContent=unit?[unit.name,unit.battery,unit.voltage,unit.board!=null?'Board '+unit.board:'',unit.boot?'Boot '+unit.boot:''].filter(Boolean).join(' · '):'Offline · Connect to read installed versions'
    $('fwRead').disabled=!unit
    $('fwRelease').disabled=!unit||!!before
    $('fwConnect').hidden=!!unit
    for(const p of chips()){
      const value=installed(unit,p)
      $('fw'+p.Chip).textContent=value||'—'
      $('match'+p.Chip).textContent=compareVersion(value,p.Version)
    }
  }
  function show(){
    cancelRead?.()
    context=undefined
    $('fwPhoto').innerHTML=photo(model)
    $('fwReading').textContent=''
    $('fwRows').innerHTML=chips().map(p=>`<section class="fwRow"><div class="row"><b>${p.Chip}</b><span class="tag" id="match${p.Chip}"></span></div>
      <div class="split"><div>Installed <strong id="fw${p.Chip}"></strong></div><div>Archive <strong>${p.Version}</strong></div></div>
      <details><summary>Package details &amp; download</summary><small>${p.File}<br>${p.Bytes} bytes · SHA-256<br>${p.SHA256}<br>${p.Original}</small>
      ${native.browser?'<small>Use the Windows app to save and verify packages.</small>':'<button data-package="'+p.File+'">Save &amp; verify on PC</button>'}<p role="status"></p></details></section>`).join('')
    refresh()
    const unit=get()
    if(unit&&((before?.model===model&&before.id===unit.id)||(model!=='BB'&&unit.pendingUpdates==null)))read()
  }
  function open(){
    model=models[target()]?target():live().find(r=>models[r.model])?.model||'D2'
    modal('Sphero firmware',`<div class="inline"><div id="fwPhoto"></div><select class="full" aria-label="Droid model" id="fwModel">${Object.entries(models).map(([m,name])=>'<option value="'+m+'">'+name+'</option>').join('')}</select><button id="fwRead">Refresh</button><button id="fwConnect">Connect</button></div>
      <p id="fwInfo"></p>
      <section id="fwReview" class="fwRow" hidden><b>Before and after</b>
        <p id="fwAfter" role="status" style="white-space:pre-line"></p><button id="fwEnd">End comparison</button></section>
      <section class="fwRow"><div class="row"><b id="fwPlan"></b><span class="tag">1.7.2 archive</span></div>
        <p id="fwDecision" role="status"></p><p id="fwReading" role="status"></p>
        <p id="fwCheck" style="white-space:pre-line"></p>
        <button id="fwSave" hidden>Save &amp; verify selected files</button>
        <p id="fwSaveResult" role="status" style="white-space:pre-line"></p>
        <small>Read-only check against Star Wars Droids by Sphero. This archive may be older than current releases. Droid Pub never installs these files.</small>
      </section><div id="fwRows"></div>
      <details class="fwRow"><summary>Recovery checks &amp; local packages</summary>
      <div class="fwCheckFiles">
        <div id="fwRecovery"><p id="fwFlags" style="white-space:pre-line"></p>
        <small>To inspect startup mode before connecting, choose Check mode beside a disconnected droid in the device list. This reads the radio only. A bootloader indication cannot establish that recovery is possible.</small></div>
        <label id="fwFilesLabel" for="fwFiles"></label>
        <input id="fwFiles" type="file" multiple accept=".zip,.bin">
        <output id="fwFilesResult" role="status"></output>
        <small>Files stay on this device. A matching checksum cannot establish board compatibility or restore a droid. No reset or install command is sent.</small>
      </div></details>
      <h3>Check for an update on your phone</h3>
      <p><b>Replaced a board?</b> Confirm compatibility first. The model name and version numbers cannot verify a replacement.</p>
      <div class="fwGuide"><div><p>1. Fully charge the droid. Keep Droid Pub open to remember its versions during this session.</p>
      <button class="primary" id="fwRelease">Remember versions &amp; disconnect</button>
      <p>2. Open the original Star Wars Droids app if you still have it, or scan a code for Sphero Edu. Only proceed if the app offers an update. Keep the droid close and powered throughout.</p>
      <p>3. Once finished, disconnect the phone. Reconnect the same droid here and open Firmware again to compare.</p></div>
      <div class="fwCodes"><div><img src="android.png" alt="Google Play QR code">Android</div><div><img src="ios.png" alt="App Store QR code">iPhone</div></div></div>`,true)
    $('fwModel').value=model
    $('modal').addEventListener('close',()=>{cancelRead?.();context=undefined},{once:true})
    const input=$('fwFiles'),result=$('fwFilesResult')
    input.onchange=async()=>{
      const files=[...input.files],current=context
      if(!files.length){result.textContent='';return}
      result.textContent='Verifying…'
      let text
      const required=current.plan.files.length?current.plan.files:chips()
      try{text=(await inspectPackages(files,model,undefined,required)).text}
      catch(error){text=error.message}
      if(current===context&&input.files[0]===files[0])result.textContent=text
    }
    $('fwModel').onchange=e=>{model=e.target.value;show()}
    $('fwRead').onclick=read
    $('fwSave').onclick=async e=>{
      const current=context,b=e.currentTarget,msg=$('fwSaveResult')
      b.disabled=true
      msg.textContent='Checking selected files…'
      try{
        const text=await savePackages(native,current.plan.files,model,()=>current===context)
        if(current===context)msg.textContent=text
      }catch(err){if(current===context)msg.textContent='Could not verify files. '+err.message}
      finally{if(current===context)b.disabled=false}
    }
    $('fwEnd').onclick=()=>{before=undefined;refresh()}
    $('fwRelease').onclick=async()=>{
      const r=get()
      if(!r||before)return
      if(chips().some(p=>!installed(r,p))){
        $('fwReading').textContent='Refresh and wait for installed versions before disconnecting.'
        return
      }
      before=snapshot(r)
      cancelRead?.()
      try{await detach(r)}
      catch{before=undefined;if($('fwReading'))$('fwReading').textContent='Could not confirm disconnection. Check Bluetooth devices.'}
      refresh()
    }
    $('fwConnect').onclick=()=>{const d=$('modal');d.addEventListener('close',connections,{once:true});d.close()}
    $('fwRows').onclick=async e=>{
      const b=e.target.closest('button[data-package]')
      if(!b)return
      const msg=b.nextElementSibling,p=chips().find(p=>p.File===b.dataset.package)
      b.disabled=true
      msg.textContent='Checking package…'
      try{
        msg.textContent=await savePackages(native,[p],model)
      }catch(err){msg.textContent='Could not verify package. '+err.message}
      finally{b.disabled=false}
    }
    show()
  }
  return {open,refresh}
}
