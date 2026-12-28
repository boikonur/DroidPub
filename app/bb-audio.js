import builtIn from './bb-recordings.js'

const prefixes={BB:'BB8_',GB:'BB9E_'}
const responses={7:'Alarm',8:'Negative',12:'Excited',13:'Positive',15:'Laugh',16:'Negative',17:'Sad',19:'Alarm',21:'Positive',24:'Hey',35:'Chatty',40:'Positive',42:'Laugh',46:'Negative',50:'Sad',54:'Hey'}

// Keep an imported pack on this device. No account or network is involved.
async function localPack(value) {
  return new Promise((resolve,reject)=>{
    const open=indexedDB.open('DroidPubVoices',1)
    open.onupgradeneeded=()=>open.result.createObjectStore('packs')
    open.onerror=()=>reject(open.error)
    open.onsuccess=()=>{
      const db=open.result
      const tx=db.transaction('packs',value?'readwrite':'readonly')
      const store=tx.objectStore('packs')
      const request=value?store.put(value,'bb'):store.get('bb')
      tx.oncomplete=()=>resolve(request.result)
      tx.onabort=()=>reject(tx.error)
      db.close()
    }
  })
}

export function validPack(p){
  const key=s=>typeof s==='string' && /^[a-zA-Z0-9][a-zA-Z0-9_]{0,62}$/.test(s)
  const clip=s=>key(s)&&Object.hasOwn(p.clips,s)
  return p?.version===1 && !!p.clips && !!p.categories && !!p.sectors && !!p.reactions &&
    Object.keys(p.clips).length<=300 && Object.keys(p.sectors).length===33 &&
    Object.entries(p.clips).every(([k,v])=>key(k)&&typeof v==='string'&&v.length>=512&&v.length<1000000&&/^[a-zA-Z0-9+/]+={0,2}$/.test(v)) &&
    Object.entries(p.categories).every(([k,v])=>key(k)&&Array.isArray(v)&&v.length>0&&v.every(clip)) &&
    Object.values(prefixes).every(prefix=>['Chatty','Hey','Positive','Negative','Sad','Alarm'].every(s=>p.categories[prefix+s])) &&
    Object.values(p.sectors).every(clip) &&
    Object.values(p.reactions).every(s=>clip(s)||(key(s)&&Object.hasOwn(p.categories,s)))
}

export function bbPlayer(notify){
  let bank=validPack(builtIn)?builtIn:null, context, gain
  const previous=new Map(), playing=new Map()
  const saved=Number(localStorage.getItem('bbVolume')??60)
  let volume=Number.isFinite(saved)&&saved>=0&&saved<=100?saved:60

  function stop(model){
    if(!model){for(const key of playing.keys())stop(key);return}
    const current=playing.get(model)
    playing.delete(model)
    current?.source?.stop()
  }
  function unlock(){
    if(!bank||!volume)return
    if(!context){
      context=new AudioContext()
      gain=context.createGain()
      gain.gain.value=volume/100
      gain.connect(context.destination)
    }
    if(context.state==='suspended')context.resume().catch(()=>{})
  }
  async function play(model,event){
    if(!bank||!event||!volume)return
    const list=bank.categories[event]
    if(list){
      const pool=list.length===1?list:list.filter(key=>key!==previous.get(event))
      const choice=pool[Math.floor(Math.random()*pool.length)]
      previous.set(event,choice)
      event=choice
    }
    if(!Object.hasOwn(bank.clips,event))return
    stop(model)
    const request={}
    playing.set(model,request)
    try{
      unlock()
      const bytes=Uint8Array.from(atob(bank.clips[event]),c=>c.charCodeAt(0))
      const buffer=await context.decodeAudioData(bytes.buffer)
      // A newer cue, Stop or a target change can arrive while decoding.
      if(playing.get(model)!==request)return
      const source=context.createBufferSource()
      request.source=source
      source.buffer=buffer
      source.connect(gain)
      source.onended=()=>{
        source.disconnect()
        if(playing.get(model)===request)playing.delete(model)
      }
      source.start()
    }catch{
      if(playing.get(model)!==request)return
      playing.delete(model)
      notify('Could not play this recording. Try another clip or reload the sound pack.')
    }
  }
  function category(model,name){return play(model,prefixes[model]+name)}
  function pattern(model,{name,id}){
    if(name==='oval')return play(model,bank?.reactions[id])
    if(name==='dance'||name==='panic')return category(model,name==='dance'?'Excited':'Alarm')
    if(id===22)return play(model,'BB8_Patrol_Detection_Scan_360')
    return category(model,responses[id]||(name==='alarm'?'Alarm':'Chatty'))
  }
  function library(model){
    const groups={}, included=new Set()
    const prefix=prefixes[model]
    for(const [name,keys] of Object.entries(bank.categories)){
      if(!name.startsWith(prefix))continue
      groups[name.slice(prefix.length)]=keys
      for(const key of keys)included.add(key)
    }
    if(model==='GB'){
      for(const [title,part] of [['Extra','Extra_'],['Head turn','Head_Turn_']])
        groups[title]=Object.values(bank.sectors).filter(k=>k.startsWith(prefix+part))
    }else{
      const sections=[
        ['Cinema',/_WWM_/],['Voice',/_Voice_Act_/],
        ['Movement',/_(Aiming|drive|Headturn|Reverse|Roll|Run|Side_to_Side)/i],
        ['Scan and patrol',/Scan|Patrol|Scrap|Dig_/],
        ['Power',/Battery|Power|Boot_Up/],
        ['Interface',/Interface|Joystick|Menu|Firmware/],
        ['Reactions',/.*/]
      ]
      const remaining=Object.keys(bank.clips).filter(k=>!included.has(k)&&!k.startsWith('BB9E_'))
      for(const key of remaining){
        const [section]=sections.find(([,match])=>match.test(key))
        groups[section]??=[]
        groups[section].push(key)
      }
    }
    return groups
  }
  return {
    get ready(){return !!bank},
    get volume(){return volume},
    set volume(n){
      volume=n
      localStorage.setItem('bbVolume',String(n))
      if(gain)gain.gain.value=n/100
      if(!n)stop()
    },
    unlock,stop,play,pattern,category,library,
    sector:n=>play('GB',bank?.sectors[n]),
    async restore(){
      if(bank)return
      const saved=await localPack().catch(()=>null)
      if(!bank&&validPack(saved))bank=saved
    },
    async load(file){
      if(file.size>16*1024*1024)throw Error('Unexpected file size')
      const value=JSON.parse(await file.text())
      if(!validPack(value))throw Error('Invalid pack')
      stop()
      bank=value
      await localPack(value).catch(()=>notify('Loaded for this session. Browser storage is unavailable.'))
    }
  }
}
