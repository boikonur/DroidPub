export function showDiagnostics(unit,modal,$,dialog){
  const connected=unit?.active
  modal('Droid Depot Diagnostics',`
    <p>Read-only monitor · Normal connection setup and keepalives still run.</p>
    <button id="parkConnect" ${connected?'hidden':''}>Connect a Depot droid</button>
    ${connected?`<section class="depotMonitor">
      <div class="row"><strong id="ddSource"></strong><button id="ddPause">Pause display</button></div>
      <section class="ddScope" aria-label="Three-channel signal analyzer">
        <div class="row"><strong>Signal analyzer</strong>
          <select id="ddSpan" aria-label="Trace duration"><option value="10">10 s</option><option value="30" selected>30 s</option><option value="120">2 min</option></select>
        </div>
        <div id="ddLevels">${unit.signals.map(({id})=>`<div><b>CH ${id}</b> <output id="ddBit${id}">?</output><span id="ddEdges${id}"></span></div>`).join('')}</div>
        <svg id="ddTrace" viewBox="0 0 600 144" preserveAspectRatio="none" role="img" aria-label="Channel 2, 3 and 4 bit levels over time">
          <path stroke="#394e67" d="M0 48H600M0 96H600M150 0V144M300 0V144M450 0V144"/>
          ${unit.signals.map(({id})=>`<path id="ddPath${id}" fill="none" stroke-width="2" vector-effect="non-scaling-stroke"/>`).join('')}
        </svg>
        <div class="row" id="ddAxis"><span id="ddFrom"></span>UTC<span id="ddTo"></span></div>
        <div id="ddLegend">Bit 7 · Top to bottom CH 2, 3, 4 · ? until first sample · Changes since connection</div>
      </section>
      <details open><summary>Scan and identification</summary><pre id="ddInfo"></pre></details>
      <details><summary>Bluetooth services</summary><pre id="ddServices"></pre></details>
      <strong id="ddCount"></strong>
      <pre id="ddLog" tabindex="0" aria-label="Incoming notifications"></pre>
      <button id="ddCopy">Copy report</button> <span role="status" id="ddResult"></span>
      <p>Newest first · UTC · Last 300 notifications. Raw bytes may contain identifiers.</p>
    </section>`:''}`,true)
  if(!connected)return
  const services=$('ddServices'),log=$('ddLog'),info=$('ddInfo'),source=$('ddSource')
  let paused=false,frame,summary=''
  const utc=t=>new Date(t).toISOString().slice(11,19)
  function draw(){
    if(paused)return
    const end=Date.now(),span=Number($('ddSpan').value)*1000,start=end-span
    $('ddFrom').textContent=utc(start)
    $('ddTo').textContent=utc(end)
    summary=unit.signals.map(({id,level,edges,changes},i)=>{
      const bit=level??'?'
      $('ddBit'+id).textContent=bit
      $('ddEdges'+id).textContent=changes+(changes===1?' change':' changes')
      const y=v=>48*i+(v?9:39)
      let first=edges.length-1
      while(first>0&&edges[first].time>start)first--
      let path=''
      for(let j=first;j>=0&&j<edges.length;j++){
        const edge=edges[j],x=Math.max(0,600*(edge.time-start)/span).toFixed(2)
        path+=path?'H'+x+'V'+y(edge.level):'M'+x+' '+y(edge.level)
      }
      $('ddPath'+id).setAttribute('d',path?path+'H600':'')
      return 'CH '+id+' bit 7 = '+bit+' · changes '+changes
    }).join('\n')
  }
  $('ddSpan').onchange=draw
  function render(){
    frame=null
    source.textContent=(unit.closed||unit.closing?'Disconnected':'Connected')+' · '+(unit.profile==='ball'?'BB':'R/C')
    if(paused)return
    draw()
    const p=unit.personality
    info.textContent=[
      p?p.label+' · Pairing flag '+(p.paired?'set':'clear'):'Personality unavailable',
      'Scan RSSI: '+(Number.isFinite(unit.rssi)?unit.rssi+' dBm':'unavailable'),
      'Advertisement: '+(unit.advertisement?.split(' ').map(n=>Number(n).toString(16).padStart(2,'0')).join(' ').toUpperCase()||'unavailable'),
      'ID candidate (0x81): '+(unit.idReply?.hex||'none received')
    ].join('\n')
    $('ddCount').textContent='Notifications · '+unit.replies.length
    log.textContent=unit.replies.map(r=>r.time.slice(11,23)+'  '+r.hex).join('\n')||'Listening for incoming bytes…'
  }
  $('ddPause').onclick=e=>{
    paused=!paused
    $('ddSpan').disabled=paused
    e.currentTarget.textContent=paused?'Resume display':'Pause display'
    if(!paused)render()
  }
  const status=$('ddResult')
  $('ddCopy').onclick=async()=>{
    try{
      await navigator.clipboard.writeText(['Droid Depot',new Date().toISOString(),source,summary,info,services,log].map(v=>v.textContent??v).join('\n'))
      status.textContent='Copied'
    }catch{status.textContent='Clipboard unavailable. Select the text to copy.'}
  }
  services.textContent='Depot service 09b600a0 · RX 09b600b0 · TX 09b600b1'
  if(unit.transport.bridge){
    services.textContent+='\nReading Windows service list…'
    unit.transport.call('inventory',{id:unit.id}).then(result=>{
      services.textContent=result||'No services returned'
    }).catch(e=>{services.textContent=e.message})
  }else services.textContent+='\nFull inventory available in the Windows app.'
  render()
  unit.onReply=()=>{if(!frame)frame=requestAnimationFrame(render)}
  const check=setInterval(()=>{
    if(unit.closed||unit.closing){render();clearInterval(check)}
    else draw()
  },250)
  dialog.addEventListener('close',()=>{
    clearInterval(check)
    cancelAnimationFrame(frame)
    delete unit.onReply
  },{once:true})
}
