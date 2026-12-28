import builtIn from './bb-recordings.js'

const prefixes={BB:'BB8_',GB:'BB9E_'}
const responses={7:'Alarm',8:'Negative',12:'Excited',13:'Positive',15:'Laugh',16:'Negative',17:'Sad',19:'Alarm',21:'Positive',24:'Hey',35:'Chatty',40:'Positive',42:'Laugh',46:'Negative',50:'Sad',54:'Hey'}

export function bbPlayer(notify){
  const bank=builtIn
  const previous=new Map(), playing=new Map()
  const saved=Number(localStorage.getItem('bbVolume')??60)
  let volume=Number.isFinite(saved)&&saved>=0&&saved<=100?saved:60

  function stop(model){
    if(!model){for(const key of playing.keys())stop(key);return}
    const audio=playing.get(model)
    if(!audio)return
    playing.delete(model)
    audio.pause()
    audio.removeAttribute('src')
    audio.load()
  }
  async function play(model,event){
    if(!event||!volume)return
    const list=bank.categories[event]
    if(list){
      const pool=list.length===1?list:list.filter(key=>key!==previous.get(event))
      const choice=pool[Math.floor(Math.random()*pool.length)]
      previous.set(event,choice)
      event=choice
    }
    if(!bank.clips.includes(event))return
    stop(model)
    const audio=new Audio(new URL('./bb-clips/'+event+'.mp3',import.meta.url).href)
    playing.set(model,audio)
    audio.volume=volume/100
    audio.onended=()=>{if(playing.get(model)===audio)playing.delete(model)}
    try{await audio.play()}
    catch{
      if(playing.get(model)!==audio)return
      playing.delete(model)
      notify('Could not play the recording. Check your connection and browser audio settings.')
    }
  }
  function category(model,name){return play(model,prefixes[model]+name)}
  function pattern(model,{name,id}){
    if(name==='oval')return play(model,bank.reactions[id])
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
      const remaining=bank.clips.filter(k=>!included.has(k)&&!k.startsWith('BB9E_'))
      for(const key of remaining){
        const [section]=sections.find(([,match])=>match.test(key))
        groups[section]??=[]
        groups[section].push(key)
      }
    }
    return groups
  }
  return {
    get volume(){return volume},
    set volume(n){
      volume=n
      localStorage.setItem('bbVolume',String(n))
      for(const audio of playing.values())audio.volume=n/100
      if(!n)stop()
    },
    stop,play,pattern,category,library,
    sector:n=>play('GB',bank.sectors[n])
  }
}
