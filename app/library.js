import {artwork} from './artwork.js'
import {sprites} from './emote-icons.js'

const family={D2:'R2D2',both:'R2D2',Q5:'R2Q5',BB:'BB8',GB:'BB9E'}
const modes={drive:'Drive',routes:'DrawAndDrive',patrol:'Patrol',interact:'Autonomous',cinema:'Watch',explore:'AR'}
export function modeIcon(model,mode,fallback){
  // The R2-D2 and BB-8 Interact sprites are identical.
  if(mode==='duet')return modeIcon('D2','interact',fallback)
  if(!family[model])return fallback(mode)
  const type=model==='Q5'&&mode!=='interact'?'R2D2':family[model]
  let name='UI_Icon_'+modes[mode]
  if(mode==='drive'&&model==='BB')name+='_02'
  else if(mode!=='explore'&&!(mode==='cinema'&&model==='BB'))name+='_'+type
  return artwork.Modes.includes(name)?`<img class="modeGlyph" src="icons/${name}.png" alt="">`:fallback(mode)
}

const ideas={
  Modes:'Pin favorite modes to a custom toolbar.',
  Driving:'Add a reverse toggle and a configurable speed boost.',
  Bluetooth:'Show a visual aiming and connection guide for each model.',
  Droids:'Offer a choice of portraits in the droid selector.',
  'Force Band':'Try a gesture tutorial with a phone’s motion sensors. Force Band pairing is not supported.',
  Firmware:'Show a charging and cable checklist before a firmware check.',
  Explore:'Add a scene picker to Explore. The thumbnails are previews only.',
  Interface:'Let each droid use its own faction badge.',
  Reactions:'Build a custom quick menu from favorite reactions.'
}
function title(name){
  return name.replace(/^UI_/, '').replace(/^Icon_/,'').replace(/_Emote_|_WWM_/,'_')
    .replace('ShortCircut','ShortCircuit').replace('Haand','Hand')
    .replace(/_/g,' ').replace(/([a-z])([A-Z])/g,'$1 $2')
    .replace('R2D2','R2-D2').replace('R2Q5','R2-Q5').replace('BB9E','BB-9E').replace('BB8','BB-8')
}
const sections={...artwork,Driving:[...artwork.Driving,'UI_DrawDrive_R2','UI_Icon_AimToDrive_R2D2'],
  Reactions:Object.values(sprites).flatMap(model=>Object.values(model))}
const normalize=s=>s.toLowerCase().replace(/[^a-z0-9]/g,'')

export function showLibrary($,modal,back){
  modal('Sphero icon library',`
    <div class="artTools"><button class="link" id="backHelp">‹ Help</button>
    <input id="artSearch" type="text" placeholder="Search icons" aria-label="Search icons">
    <select id="artGroup" aria-label="Icon category"><option value="">All categories</option>
    ${Object.keys(sections).map(k=>`<option>${k}</option>`).join('')}</select></div>
    <small id="artCount" role="status"></small><div id="artResults"></div>
    <small>Star Wars Droids by Sphero · Android 1.7.2. Artwork belongs to its respective owners.</small>`,true)
  $('backHelp').onclick=back
  function render(){
    const query=normalize($('artSearch').value),group=$('artGroup').value
    let count=0
    $('artResults').innerHTML=Object.entries(sections).map(([key,icons])=>{
      if(group&&key!==group)return ''
      const found=icons.filter(name=>normalize(key+title(name)+name).includes(query))
      if(!found.length)return ''
      count+=found.length
      return `<section><h3>${key} · ${found.length}</h3>
        <p><b>Idea</b> · ${ideas[key]}</p>
        <div class="artGrid">${found.map(name=>{
          const folder=artwork[key]?.includes(name)?'icons':'emotes'
          return `<figure title="${name}"><img src="${folder}/${name}.png" alt="" loading="lazy"><figcaption>${title(name)}</figcaption></figure>`
        }).join('')}</div></section>`
    }).join('')
    $('artCount').textContent=count?count+' icons · Preview only. Browsing sends no droid commands.':'No matches. Try a different name or category.'
  }
  $('artSearch').oninput=$('artGroup').onchange=render
  render()
}
