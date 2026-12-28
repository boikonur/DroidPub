import {models} from './models.js'
import {releases} from './releases.js'

export const packagesFor=model=>releases.filter(p=>p.Model===models[model])
export const installed=(unit,p)=>unit?.[p.Chip==='Nordic'||p.Model===models.BB?'firmware':'secondary']

// VD1SetPendingUpdateFlagsStep reads the application characteristic before
// deciding if the regular API is available. Do not infer firmware validity.
export function applicationMode(data){
  if(!Array.isArray(data)||![1,5,8].includes(data.length)||
     !data.every(x=>Number.isInteger(x)&&x>=0&&x<=255))return 'unknown'
  const flag=data.length===1?data[0]:data.length===8&&data[6]!==0?data[7]:data[4]
  if(flag===1)return 'bootloader'
  // The client takes additional version-specific paths on older radios.
  // Report only the main-app combination observed on hardware.
  if(data.length===8&&data[4]>3&&data[6]===2&&flag===2)return 'application'
  return 'unknown'
}

export function modeLabel(mode){
  return ({
    reading:'Reading mode…',
    application:'Main application detected',
    bootloader:'Bootloader indicated. Leave the droid powered. Check the original updater.',
    unknown:'Mode unconfirmed. No firmware changes made.',
    unavailable:'Could not read mode. Check range and close other apps.'
  })[mode]||''
}

function compare(value,ref){
  if(typeof value!=='string'||!/^\d+(\.\d+)+$/.test(value))return
  const a=value.split('.').map(Number), b=ref.split('.').map(Number)
  if(a.length!==b.length||a.some(n=>n>65535))return
  for(let i=0;i<b.length;i++)if(a[i]!==b[i])return a[i]<b[i]?-1:1
  return 0
}

export function compareVersion(value,ref){
  const order=compare(value,ref)
  return order==null?'Not read':['Below archive','Matches archive','Above archive'][order+1]
}

// The managed app uses String.Compare for dotted versions. Keep that
// prediction separate from numeric ordering and the local download guard.
export function apkSelection(unit,files){
  const below=chip=>{
    const p=files.find(p=>p.Chip===chip)
    return installed(unit,p)<p.Version
  }
  if(below('Nordic'))return 'Nordic + ST'
  if(unit.pendingUpdates||below('ST'))return 'ST only'
  return 'no update'
}

// Model the 1.7.2 component decision. No plan is an authorization to write.
export function updatePlan(unit,model){
  const files=packagesFor(model)
  const result=(title,detail,selected=[])=>({title,detail,files:selected})
  if(!unit||unit.model!==model||!files.length)
    return result('No droid selected','Connect this model to compare it with the original app.')
  const order=chip=>{
    const p=files.find(p=>p.Chip===chip)
    return compare(installed(unit,p),p.Version)
  }
  const st=order('ST')
  if(model==='BB')return result('BB-8 · V1Robot','BB-8 uses a different updater. Only the ST version and archive can be checked here.')
  const nordic=order('Nordic')
  if(nordic==null||st==null)
    return result('Waiting for both versions','Both Nordic and ST versions are needed to select files.')
  const flags=unit.pendingUpdates
  if(!Number.isInteger(flags)||flags<0||flags>0xffffffff)
    return result('Pending state unknown','Automatic file selection needs a valid reply from the droid.')
  if(flags>3)
    return result('Review pending components','These flags include work outside the two application images. Check the original updater.')
  const choice=apkSelection(unit,files)
  const numeric=nordic<0?'Nordic + ST':flags||st<0?'ST only':'no update'
  if(choice!==numeric)return result('Version comparison differs',
    'Original app · '+choice+'. Numeric comparison · '+numeric+'. The app compared version text. Automatic file selection stopped.')
  if(choice==='no update')return result('No archive update needed',
    nordic||st?'One or both versions are newer than the archive.':'Both versions match and no pending work was reported.')
  if(st>0)return result('Newer ST version','The original plan would include an older ST application. Archive selection stopped.')
  if(choice==='Nordic + ST')return result(choice,'The Nordic version is below the archive. The original app selects Nordic first, then ST.',files)
  return result('ST only',flags?
    'A processor update is pending. The app’s pending branch selects ST. Check the flags before using the vendor app.':
    'Nordic meets the requirement. Only the ST version is below the archive.',files.filter(p=>p.Chip==='ST'))
}

export function snapshot(unit){
  const {id,model,firmware,secondary,pendingUpdates,board,sku}=unit
  return {id,model,firmware,secondary,pendingUpdates,board,sku}
}

export function recheck(before,unit){
  if(!unit||!before.id||unit.id!==before.id||unit.model!==before.model)
    return 'Reconnect the same '+models[before.model]+' and reopen Firmware to compare versions.'
  if(['sku','board'].some(k=>before[k]!=null&&unit[k]!=null&&before[k]!==unit[k]))
    return 'Hardware details changed. Verify the droid before comparing versions.'
  const rows=packagesFor(before.model).map(p=>{
    const a=installed(before,p),b=installed(unit,p)
    return {chip:p.Chip,a,b,order:a&&compare(b,a)}
  })
  const legacy=before.model==='BB'
  if(rows.some(r=>r.order==null)||(!legacy&&unit.pendingUpdates==null))
    return 'Comparison incomplete. Refresh to read the versions and pending state.'
  const status=!legacy&&unit.pendingUpdates?'Work still pending.':
    rows.some(r=>r.order<0)?'A version decreased. Check the droid.':
    rows.some(r=>r.order>0)?'Version change detected.':'No version change detected.'
  const changes=rows.map(({chip,a,b})=>chip+' '+a+' → '+b)
  if(!legacy)changes.push('Pending flags '+(before.pendingUpdates==null?'unknown':before.pendingUpdates)+' → '+unit.pendingUpdates)
  return [status,...changes].join('\n')
}

// Only called after a whole-file digest match. The three pinned ZIPs contain
// two stored entries, no descriptors, compression or nested paths.
function nordicMembers(bytes){
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
  const u16=i=>view.getUint16(i,true), u32=i=>view.getUint32(i,true)
  const members=new Map()
  let pos=0
  for(let i=0;i<2;i++){
    const size=u32(pos+18), nameEnd=pos+30+u16(pos+26), start=nameEnd+u16(pos+28)
    const name=new TextDecoder().decode(bytes.subarray(pos+30,nameEnd))
    if(u32(pos)!==0x04034b50||u16(pos+6)||u16(pos+8)||size!==u32(pos+22)||start+size>bytes.length)
      throw Error('Unsupported Nordic archive layout.')
    members.set(name,bytes.subarray(start,start+size))
    pos=start+size
  }
  if(u32(pos)!==0x02014b50||members.get('crc.dat')?.length!==14||!members.get('app.bin')?.length)
    throw Error('Incomplete Nordic archive.')
  return members
}

function layout(p,bytes){
  if(p.Model===models.BB)return 'V1Robot · '+bytes.length+' bytes'
  if(p.Chip==='ST'){
    if(bytes.length%2048)throw Error('Incomplete ST page.')
    let skipped=0
    for(let i=0;i<bytes.length;i+=2048)
      if(bytes.subarray(i,i+2048).every(b=>b===255))skipped++
    const pages=bytes.length/2048
    return pages+' pages of 2,048 bytes · '+(pages-skipped)+' planned · '+skipped+' blank pages skipped'
  }
  const files=nordicMembers(bytes),length=files.get('app.bin').length
  return 'crc.dat · '+files.get('crc.dat').length+' bytes · app.bin · '+length+' bytes\n'+
    Math.floor(length/240)+' groups of 240 bytes + '+length%240+' bytes'
}

// Accept renamed files, never take the target model or component from a name.
export async function inspectPackages(files,model,subtle=globalThis.crypto?.subtle,required=packagesFor(model)){
  const expected=packagesFor(model)
  if(!subtle)throw Error('Use a secure browser or the Windows app to check these files.')
  if(!required.length||required.some(p=>!expected.includes(p)))throw Error('Invalid firmware selection.')
  if(files.length<1||files.length>7)throw Error('Select between one and seven firmware files.')
  const found=new Set(),messages=[]
  let rejected=false
  for(const file of files){
    const candidates=releases.filter(p=>Number(p.Bytes)===file.size)
    let match,bytes
    if(candidates.length){
      bytes=new Uint8Array(await file.arrayBuffer())
      const digest=new Uint8Array(await subtle.digest('SHA-256',bytes))
      const value=Array.from(digest,x=>x.toString(16).padStart(2,'0')).join('').toUpperCase()
      match=candidates.find(p=>p.SHA256===value&&Number(p.Bytes)===bytes.length)
    }
    if(!match||!expected.includes(match)||found.has(match)){
      rejected=true
      messages.push(file.name+' · '+(!match?'Unknown size or checksum':found.has(match)?'Duplicate component':'Wrong model · '+match.Model))
    }else{
      found.add(match)
      messages.push(match.Chip+' '+match.Version+' · SHA-256 verified · '+layout(match,bytes))
    }
  }
  const missing=required.filter(p=>!found.has(p)).map(p=>p.Chip)
  if(missing.length)messages.push('Missing archive components · '+missing.join(', '))
  const complete=!rejected&&!missing.length
  const scope=required.length===expected.length?'Complete archive match':required[0].Chip+' file verified'
  messages.unshift(complete?scope+' · '+models[model]:'Archive check incomplete')
  return {complete,text:messages.join('\n')}
}
