// An original ship schematic projected onto a rotatable virtual inspection table.
// Camera mode only changes the background and never sends or stores frames.
export function installExplore({$,need,selected,icon,toast}) {
  const decks=[
    ['Bridge',0,-110,58,66,'Lookout and navigation controls.',22],
    ['Reactor',0,0,66,100,'The core supplies both engine banks.',35],
    ['Port engine',-91,38,47,151,'Port drive and fuel manifold.',21],
    ['Starboard engine',91,38,47,151,'Starboard drive and power relay.',40],
    ['Hangar',0,104,72,65,'Launch bay and service deck.',12]
  ]
  $('explore').innerHTML=`<article class="card night controls">
    <div class="row"><h2>Survey ship</h2><button class="ghost" id="cameraBtn">Camera overlay</button></div>
    <div id="sky"><video id="camera" autoplay muted playsinline hidden></video><canvas id="ship"></canvas></div>
    <div class="row"><small>Drag to rotate the projection</small><button class="ghost" id="resetView">Reset view</button></div>
    </article><article class="card controls"><h2>Deck explorer</h2>
    <p>Inspect a virtual ship. Select a deck to highlight it, then ask your droid to react. Camera mode places the drawing over a local live view.</p>
    <div class="tiles" id="decks">${decks.map(([name],i)=>'<button data-deck="'+i+'">'+name+'</button>').join('')}</div>
    <div class="block">${icon('explore',28)}<div><h3 id="room"></h3><p id="roomInfo"></p></div></div>
    <button class="primary" id="inspect">Droid reaction</button></article>`
  const screen=$('ship'),ctx=screen.getContext('2d')
  let angle=-.49,tilt=.68,deck=0,pointer,stream,session=0
  function draw() {
    const w=screen.width=screen.clientWidth*2,h=screen.height=screen.clientHeight*2
    const scale=Math.min(w,h)/350
    const project=([x,y,z])=>[w/2+(x*Math.cos(angle)-y*Math.sin(angle))*scale,
      h/2+((x*Math.sin(angle)+y*Math.cos(angle))*Math.cos(tilt)-z*Math.sin(tilt))*scale]
    function path(nodes,color,fill) {
      ctx.beginPath()
      nodes.forEach(p=>ctx.lineTo(...project(p)))
      ctx.closePath()
      ctx.strokeStyle=color
      ctx.lineWidth=2
      if(fill){ctx.fillStyle=fill;ctx.fill()}
      ctx.stroke()
    }
    const cyan='#72cdff'
    for(let i=1;i<=5;i++)path(Array.from({length:72},(_,k)=>[35*i*Math.cos(k*Math.PI/36),35*i*Math.sin(k*Math.PI/36),-21]),'#7cd3ff39')
    for(const sign of [-1,1]) {
      path([[0,-130,0],[sign*148,25,0],[sign*128,115,0],[0,70,0]],cyan,'#18568980')
      for(let j=0;j<4;j++)path([[sign*(40+10*j),36,1],[sign*(40+10*j),85,1]],cyan)
    }
    decks.forEach(([,x,y,width,height],i)=>{
      const color=i===deck?'#ffbf63':cyan, z=i===deck?35:13
      const ring=level=>[[-.32,-.5],[.32,-.5],[.5,-.32],[.5,.4],[.35,.5],[-.35,.5],[-.5,.4],[-.5,-.32]].map(([a,b])=>[x+a*width,y+b*height,level])
      const a=ring(-7), b=ring(z)
      path(a,color)
      a.forEach((p,k)=>path([p,b[k]],color))
      path(b,color,i===deck?'#ffaa3590':'#3274af9c')
      ctx.fillStyle='white'
      ctx.font='bold 24px Segoe UI'
      ctx.textAlign='center'
      ctx.fillText('0'+(i+1),...project([x,y,z]))
    })
  }
  function pick(i) {
    deck=i
    $('room').textContent='0'+(i+1)+' · '+decks[i][0]
    $('roomInfo').textContent=decks[i][5]
    for(const b of $('decks').children)b.classList.toggle('fired',+b.dataset.deck===i)
    draw()
  }
  $('decks').onclick=e=>{if(e.target.dataset.deck)pick(+e.target.dataset.deck)}
  $('inspect').onclick=()=>{if(need()){selected().forEach(r=>r.react(decks[deck][6]));toast(decks[deck][0]+' selected')}}
  screen.onpointerdown=e=>{pointer=e.pointerId;screen.setPointerCapture(pointer)}
  screen.onpointermove=e=>{if(pointer===e.pointerId){angle+=e.movementX*.01;tilt=Math.min(1.3,Math.max(0,tilt+e.movementY*.01));draw()}}
  screen.onlostpointercapture=()=>pointer=null
  $('resetView').onclick=()=>{angle=-.49;tilt=.68;draw()}
  function cancel() {
    session++
    stream?.getTracks().forEach(t=>t.stop())
    stream=null
    $('camera').srcObject=null
    $('camera').hidden=true
    $('cameraBtn').textContent='Camera overlay'
  }
  $('cameraBtn').onclick=async()=>{
    if(stream)return cancel()
    const token=++session
    try {
      const feed=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false})
      if(token!==session)return feed.getTracks().forEach(t=>t.stop())
      stream=feed
      $('camera').srcObject=stream
      $('camera').hidden=false
      $('cameraBtn').textContent='Turn camera off'
    }catch{toast('Camera unavailable. Check Windows camera permissions.')}
  }
  new ResizeObserver(draw).observe(screen)
  pick(0)
  return {cancel,running:()=>!!stream}
}
