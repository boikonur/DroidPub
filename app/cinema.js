import {movie} from './catalog.js'
import {seconds,clock} from './programs.js'
import {films,offsets,names} from './tracks.js'
import {bb9,models} from './models.js'
const titles={sample:'Example · two reactions'}
export function trackBetween(film,model,from,to){
  if(to<from || to-from>=2)return
  return films[film]?.[model]?.find(([at])=>at>from && at<=to)
}

export function installCinema({$,selected,need,toast,choice,icon}) {
  $('cinema').innerHTML=`<article class="card night controls">
    <div class="row"><h2>Watch together</h2><label class="file ghost">Open movie<input type="file" id="movieFile" accept="video/*" hidden></label></div>
    <video id="moviePlayer" controls playsinline hidden></video>
    <div id="elapsed">00:00:00</div>
    <div class="row"><button id="restart" class="ghost">${icon('reset',16)}Reset</button><button id="clockToggle" class="ghost">Start timer</button></div>
    <p id="mediaHint">Start the timer alongside a movie on your TV, or open a local video. Choose when your droids react using the cue list.</p>
    <div class="inline"><input type="checkbox" id="peaks" disabled><label for="peaks">React to loud moments in a local video</label></div>
    <small>Local playback only. No movie recognition. Automatic reactions use volume changes.</small>
    </article>
    <article class="card controls"><h2>Movie cues</h2>
      <label class="stack">Reaction track<select id="filmTrack">${choice({custom:'My own cues',...titles},'custom')}</select></label>
      <div id="archiveTrack" hidden>
        <div class="split"><label class="stack">Language<select id="filmLang">${choice({EN:'English',PT:'Portuguese',FR:'French',DE:'German',ES:'Spanish',IT:'Italian',JA:'Japanese',KO:'Korean',ZH:'Chinese'},'EN')}</select></label>
        <label class="stack">Offset (seconds)<input id="filmShift" type="number" step="1" min="-600" max="600" value="0"></label></div>
        <p id="filmInfo"></p><button id="nextScene">Jump to next cue</button>
        <p>Each droid follows its own track. Positive offsets delay reactions. BB-8 uses adapted light and turn routines.</p>
      </div>
      <div id="manualTrack" class="stack">
      <label class="stack">Reaction<select id="movieReaction">${choice(movie,35)}</select></label>
      <div class="split"><button id="previewCue">Play now</button><button id="stamp">Use current time</button></div>
      <div class="row"><input type="text" id="timeInput" aria-label="Cue time" placeholder="hh:mm:ss" value="00:00:05"><button id="addCue">${icon('plus',17)} Add cue</button></div>
      <div id="cues"></div></div><p id="cueStatus">Cues save locally. Keep this window active and give the droids room to move.</p>
      <button class="primary" id="arm">Enable reactions</button>
    </article>`
  const video=$('moviePlayer')
  let cues=[],source='',key='cinema.timer',elapsed=0,start=null,armed=false,last=-1,context,analyser,buffer
  let movingAverage=0,lastPeak=-10
  const film=()=>$('filmTrack').value
  const shift=()=>Math.max(-600,Math.min(600,+$('filmShift').value||0))
  function preset(){
    armed=false
    const tracks=films[film()]
    $('archiveTrack').hidden=!tracks
    $('manualTrack').hidden=!!tracks
    $('filmShift').value=offsets[film()]?.[$('filmLang').value]||0
    $('filmInfo').textContent=tracks?Object.entries(tracks).map(([m,t])=>models[m]+' · '+t.length).join('   /   '):''
    $('cueStatus').textContent='Enable reactions and start playback. Keep the floor clear.'
    render()
  }
  $('filmTrack').onchange=$('filmLang').onchange=preset
  $('filmShift').oninput=()=>{armed=false;render()}
  $('nextScene').onclick=()=>{
    const group=selected()
    const times=(group.length?group.map(r=>r.model):Object.keys(models)).map(m=>films[film()][m].find(([at])=>at+shift()>now()+1)?.[0]).filter(Number.isFinite)
    if(!times.length)return toast('No more cues on this track.')
    seek(Math.max(0,Math.min(...times)+shift()-1))
  }
  function render(){
    $('cues').innerHTML=cues.map((cue,i)=>'<div class="row"><button class="link" data-seek="'+i+'">'+clock(cue.at)+'</button><b>'+movie[cue.id]+'</b><button class="bare" aria-label="Remove cue" data-del="'+i+'">'+icon('close',17)+'</button></div>').join('')||'<p>Add your first cue above.</p>'
    $('arm').textContent=armed?'Disable reactions':'Enable reactions'
    $('clockToggle').textContent=source?(video.paused?'Play movie':'Pause movie'):start===null?'Start timer':'Pause timer'
  }
  function load() {
    cues=JSON.parse(localStorage.getItem(key)||'[]').filter(c=>movie[c.id]&&Number.isInteger(c.at))
    render()
  }
  function save() {
    cues.sort((a,b)=>a.at-b.at)
    localStorage.setItem(key,JSON.stringify(cues))
    render()
  }
  function now() {return source?video.currentTime:elapsed+(start===null?0:(performance.now()-start)/1000)}
  function seek(t) {
    if(source) video.currentTime=t
    elapsed=t
    if(start!==null)start=performance.now()
    last=t-0.01
    lastPeak=t-10
    $('elapsed').textContent=clock(t)
  }
  function play(id) {
    if(!need())return
    selected().forEach(r=>r.react(id))
    $('cueStatus').textContent=clock(now())+' · '+movie[id]
    lastPeak=now()
  }
  function cancel(){
    armed=false
    elapsed=now()
    start=null
    if(!video.paused)video.pause()
    render()
  }
  $('previewCue').onclick=()=>play(+$('movieReaction').value)
  $('stamp').onclick=()=>$('timeInput').value=clock(now())
  $('restart').onclick=()=>seek(0)
  $('arm').onclick=()=>{
    if(!armed&&!need(true))return
    armed=!armed
    last=now()-0.05
    render()
  }
  $('addCue').onclick=()=>{
    const at=seconds($('timeInput').value)
    if(!Number.isFinite(at))return toast('Use a time like 00:01:30.')
    cues=cues.filter(c=>c.at!==at)
    cues.push({at,id:+$('movieReaction').value})
    save()
  }
  $('cues').onclick=e=>{
    const button=e.target.closest('button')
    if(!button)return
    if(button.dataset.del!=null){cues.splice(+button.dataset.del,1);save()}
    else seek(cues[+button.dataset.seek].at)
  }
  $('movieFile').onchange=e=>{
    const file=e.target.files[0]
    if(!file)return
    cancel()
    if(source)URL.revokeObjectURL(source)
    source=URL.createObjectURL(file)
    key='cinema.'+file.name+'.'+file.size
    video.src=source
    video.hidden=false
    $('peaks').disabled=false
    $('mediaHint').textContent=file.name
    last=-1;lastPeak=-10
    load()
  }
  video.onplay=video.onpause=render
  video.onseeking=()=>{last=video.currentTime-0.1;lastPeak=video.currentTime}
  video.onerror=()=>{cancel();toast('This device could not play the file. Try an H.264 MP4.')}
  $('peaks').onchange=()=>{
    if(!context) {
      context=new AudioContext()
      analyser=context.createAnalyser()
      context.createMediaElementSource(video).connect(analyser)
      analyser.connect(context.destination)
      buffer=new Uint8Array(analyser.fftSize)
    }
    context.resume()
  }
  $('clockToggle').onclick=()=>{
    if(source) {
      if(video.paused)video.play().catch(()=>toast('Cannot play this file.'))
      else video.pause()
    } else if(start===null)start=performance.now()
    else {elapsed=now();start=null}
    render()
  }
  setInterval(()=>{
    if($('cinema').hidden)return
    const t=now()
    $('elapsed').textContent=clock(t)
    if(!armed || (source?video.paused:start===null))return
    if(films[film()]){
      const played=[]
      for(const r of selected()){
        const cue=trackBetween(film(),r.model,last-shift(),t-shift())
        if(!cue)continue
        if(['Charged','Charging','Critical'].includes(r.battery)){cancel();return toast('Check the charging cable and battery.')}
        const id=cue[1]
        if(r.legacy)r.pattern('oval',id)
        else r.react(id,true)
        played.push(models[r.model]+' · '+(r.legacy?names[id]:r.r2?movie[id]:bb9[id]))
      }
      if(played.length){$('cueStatus').textContent=clock(t)+' · '+played.join(' / ');lastPeak=t}
    }else if(t-last<2) {
      const cue=cues.find(c=>last<c.at&&t>=c.at)
      if(cue) play(cue.id)
    }
    last=t
    if(source && analyser && $('peaks').checked) {
      analyser.getByteTimeDomainData(buffer)
      const volume=Math.sqrt(buffer.reduce((s,n)=>s+(n-128)**2,0)/buffer.length)
      movingAverage=.96*movingAverage+.04*volume
      if(volume>Math.max(14,2*movingAverage)&&t-lastPeak>10)play(volume>36?48:50)
    }
  },120)
  load()
  return {cancel,running:()=>armed||start!==null||!video.paused}
}
