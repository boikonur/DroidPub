import {artwork} from './artwork.js'

const family={D2:'R2D2',both:'R2D2',Q5:'R2Q5',BB:'BB8',GB:'BB9E'}
const modes={drive:'Drive',routes:'DrawAndDrive',patrol:'Patrol',interact:'Autonomous',cinema:'Watch',explore:'AR'}
export function modeIcon(model,mode,fallback){
  // The R2-D2 and BB-8 Interact sprites are identical.
  if(mode==='depotStudio')return fallback('studio')
  if(mode==='factory')return fallback('cinema')
  if(mode==='diagnostics')return fallback('sensors')
  if(mode==='duet')return modeIcon('D2','interact',fallback)
  if(mode==='sensors'||!family[model])return fallback(mode)
  const type=model==='Q5'&&mode!=='interact'?'R2D2':family[model]
  let name='UI_Icon_'+modes[mode]
  if(mode==='drive'&&model==='BB')name+='_02'
  else if(mode!=='explore'&&!(mode==='cinema'&&model==='BB'))name+='_'+type
  return artwork.Modes.includes(name)?`<img class="modeGlyph" src="icons/${name}.png" alt="">`:fallback(mode)
}
