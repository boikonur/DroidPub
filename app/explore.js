// An original ship schematic projected onto a rotatable virtual inspection table.
// Camera mode only changes the background and never sends or stores frames.
export function installExplore({$,need,selected,icon,toast}) {
  const decks=[
    ['Bridge',[0,73,71],'The command tower houses the navigation crew and twin sensor arrays.',22],
    ['Reactor',[0,-13,33],'The main reactor powers the shields and all three ion thrusters.',35],
    ['Port engine',[-92,117,14],'The port cooling vanes vent heat from the left drive bank.',21],
    ['Starboard engine',[92,117,14],'The starboard drive bank balances thrust during tight turns.',40],
    ['Hangar',[0,-95,14],'The forward launch bay has room for a shuttle and its astromechs.',12]
  ]
  $('explore').innerHTML=`<article class="card night controls">
    <div class="row"><h2>Vesper cruiser</h2><button class="ghost" id="cameraBtn">Camera overlay</button></div>
    <div id="sky"><video id="camera" autoplay muted playsinline hidden></video><canvas id="ship" aria-label="Vesper cruiser hologram. Drag to rotate or choose a station using the deck buttons."></canvas></div>
    <div class="row"><button id="calibrateView" class="ghost"><img src="icons/UI_Icon_AR.png" width="32" alt="">Calibrate</button><small id="viewHint">Drag to rotate</small><button class="ghost" id="resetView">Reset view</button></div>
    </article><article class="card controls"><h2>Deck explorer</h2>
    <p>Select a station on the hologram or in the list. Your droid responds when you press Droid reaction.</p>
    <div class="tiles" id="decks">${decks.map(([name],i)=>'<button data-deck="'+i+'"><b>0'+(i+1)+'</b>'+name+'</button>').join('')}</div>
    <div class="block">${icon('explore',28)}<div><h3 id="room"></h3><p id="roomInfo"></p></div></div>
    <button class="primary" id="inspect">Droid reaction</button></article>`
  const screen=$('ship'),ctx=screen.getContext('2d')
  let home=.82,homeTilt=.94
  let angle=home,tilt=.94,deck=0,pointer,stream,session=0,markers=[]
  function draw(){
    const w=screen.clientWidth,h=screen.clientHeight
    if(w<=58||h<=80)return
    const ratio=Math.min(2,window.devicePixelRatio||1)
    screen.width=w*ratio
    screen.height=h*ratio
    ctx.scale(ratio,ratio)
    ctx.lineJoin='round'
    const sin=Math.sin(angle),cos=Math.cos(angle),ct=Math.cos(tilt),st=Math.sin(tilt)
    const plane=([x,y,z=0])=>[x*cos-y*sin,(x*sin+y*cos)*ct-z*st]
    const hull=[[-6,-200],[6,-200],[102,32],[94,36],[116,85],[130,91],[143,130],[114,151],[-114,151],[-143,130],[-130,91],[-116,85],[-94,36],[-102,32]]
    const bounds=hull.concat([[-40,94,83],[40,94,83],[-110,172],[110,172]]).map(plane)
    const range=i=>[Math.min(...bounds.map(p=>p[i])),Math.max(...bounds.map(p=>p[i]))]
    const [l,r]=range(0),[top,bottom]=range(1)
    const k=Math.min((w-58)/(r-l),(h-80)/(bottom-top),Math.min(w,h)/245)
    const project=p=>{
      const [x,y]=plane(p)
      return [w/2+(x-(l+r)/2)*k,h/2+(y-(top+bottom)/2)*k]
    }
    function line(points,stroke,width=.7,fill){
      ctx.beginPath()
      for(const p of points)ctx.lineTo(...p)
      if(fill){ctx.closePath();ctx.fillStyle=fill;ctx.fill()}
      ctx.strokeStyle=stroke
      ctx.lineWidth=width
      ctx.stroke()
    }
    const cyan='#8cddff',ice='#d4f7ff',amber='#ffca70',edge='#60b4ef'
    const wire=(points,color=cyan,width)=>line(points.map(project),color,width)
    const ring=(x,y,r,n=32)=>Array.from({length:n},(_,i)=>[x+r*Math.cos(i*2*Math.PI/n),y+r*Math.sin(i*2*Math.PI/n)])
    const lift=(shape,z)=>shape.map(([x,y])=>[x,y,z])
    const panel=(shape,z,fill,stroke=edge,width=.65)=>line(lift(shape,z).map(project),stroke,width,fill)
    const rect=(x,y,a,b)=>[[x-a,y-b],[x+a,y-b],[x+a,y+b],[x-a,y+b]]
    // Extrude the plates, drawing just the walls facing the viewer.
    function plate(shape,z,d,fill,stroke=cyan,windows=false){
      const low=lift(shape,z).map(project),high=lift(shape,z+d).map(project)
      high.forEach(([x,y],i)=>{
        const j=(i+1)%shape.length,[u,v]=high[j]
        if(u>=x)return
        line([low[i],low[j],high[j],high[i]],stroke,.65,'#09284a')
        if(windows)for(let f=.04;f<.98;f+=4*k/(x-u)){
          const a=x+(u-x)*f,b=y+(v-y)*f+d*st*k*.55
          line([[a,b],[a-1.6,b+1.6*(v-y)/(x-u)]],ice,1.25)
        }
      })
      line(high,stroke,.85,fill)
    }
    if(!stream){
      const bg=ctx.createRadialGradient(w/2,h/2,0,w/2,h/2,w*.68)
      bg.addColorStop(0,'#123b61');bg.addColorStop(1,'#040f21')
      ctx.fillStyle=bg;ctx.fillRect(0,0,w,h)
      for(let i=1;i<290;i++){
        ctx.fillStyle=i%7?'#bbdeff55':'#e4faffaa'
        ctx.fillRect((i*73.619%1)*w,(i*i*17.4397%1)*h,1,i%7?1:1.6)
      }
    }
    for(const radius of [100,185,192,220]){
      const circle=ring(0,0,radius,120)
      wire(lift([...circle,circle[0]],-26),'#69caff44')
    }
    for(let i=0;i<96;i++){
      const a=i*Math.PI/48
      wire([193,i%4?196:202].map(r=>[r*Math.cos(a),r*Math.sin(a),-26]),'#74cfff66')
    }
    // A recessed illuminated trench runs between the two armor shells.
    plate(hull,-11,6,'#20507c')
    plate(hull.map(([x,y])=>[x*.98,y*.98]),-5,6,'#092645',edge,true)
    plate(hull,1,7,'#1e527e')
    for(const s of [-1,1]){
      const flank=(y,f)=>[s*(6+(y+200)*.407)*f,y]
      for(let j=0;j<12;j++){
        const a=-189+j*27,b=a+25
        for(let i=0;i<4;i++){
          const f=i*.23+.03,g=f+.215
          panel([flank(a,f),flank(a,g),flank(b,g),flank(b,f)],8,
            ['#194a76','#245985','#19426a','#29618b'][(i+j*3)%4],'#539cd0',.48)
        }
        if(j>2)wire(lift([flank(a+6,.68),flank(a+6,.85)],8),cyan,1)
      }
      for(let j=0;j<6;j++){
        const y=-50+j*25,x=s*(37+j*8)
        plate(ring(x,y,6,8),8,3,'#316995')
        for(const offset of [-1.6,1.6])wire([[x+offset,y,12],[x+offset,y-11,13]],ice,1)
      }
      const active=deck===(s<0?2:3)
      plate(rect(s*92,117,18,29),8,6,active?'#885424':'#14426e',active?amber:edge)
      for(let y=98;y<=138;y+=5)wire([[s*79,y,14],[s*105,y,14]],active?amber:cyan,1.3)
    }
    // Three ion thrusters, visible from the stern.
    if(cos>0)for(const x of [-54,0,54]){
      const nozzle=(y,r)=>ring(x,-2,r).map(([a,b])=>project([a,y,b]))
      const a=nozzle(149,13),b=nozzle(169,16)
      for(let i=0;i<32;i+=2)line([a[i],b[i]],edge)
      line(b,cyan,1,'#145590')
      ctx.shadowBlur=14;ctx.shadowColor='#36d9ff'
      line(nozzle(170,11),ice,2,'#61deff')
      ctx.shadowBlur=0
    }
    plate([[-4,-171],[4,-171],[23,-28],[-23,-28]],8,4,'#1e5888')
    plate(rect(0,-95,9,23),12,2,deck===4?'#885424':'#081e38',deck===4?amber:cyan)
    for(let i=-115;i<-70;i+=6)wire([[-7,i,14],[7,i,14]],deck===4?amber:edge)
    for(let i=0;i<3;i++){
      const a=26-i*11,b=67-i*11,y=-47+i*32
      plate([[-a,y],[a,y],[b,92],[b-8,122],[-b+8,122],[-b,92]],8+i*8,8,'#245881',cyan,true)
    }
    for(let i=0;i<3;i++)plate(ring(0,-13,17-5*i,16),24+i*3,3,deck===1?'#955629':'#113759',deck===1?amber:cyan)
    for(const s of [-1,1])for(let i=0;i<7;i++)panel(rect(26*s,46+i*9,8,2),32,'#102b52')
    plate(rect(0,79,18,23),32,18,'#204771',edge,true)
    plate(rect(0,79,11,15),50,10,'#316999')
    const bridge=[[-35,64],[35,64],[42,76],[34,91],[-34,91],[-42,76]]
    plate(bridge,60,11,deck===0?'#9b612d':'#26618f',deck===0?amber:ice,true)
    for(const x of [-27,27]){
      for(let j=0;j<3;j++)plate(ring(x,78,8-j*1.6,10),71+j*3,3,'#4286ac',ice)
    }
    for(const x of [-5,0,5])wire([[x,82,71],[x,82,x?82:88]],ice,1.3)
    ctx.fillStyle='#06172e22'
    for(let y=0;y<h;y+=4)ctx.fillRect(0,y,w,1)
    // Keep the callouts clear of one another even in edge-on views.
    const stations=decks.map(([,pos])=>project(pos))
    markers=[]
    stations.forEach(([x,y],i)=>{
      const active=deck===i,color=active?amber:cyan
      const outward=Math.atan2(y-h/2,x-w/2)
      let best=Infinity,u,v
      for(const radius of [49,70,94]){
        for(let j=0;j<24;j++){
          const a=outward+j*Math.PI/12
          const px=x+radius*Math.cos(a),py=y+radius*Math.sin(a)
          if(px<17||px>w-17||py<17||py>h-17)continue
          const distance=([mx,my])=>Math.hypot(mx-px,my-py)
          const score=radius-38*Math.cos(a-outward)+
            (markers.some(p=>distance(p)<42)?1000:0)+(stations.some(p=>distance(p)<31)?250:0)
          if(score<best){best=score;u=px;v=py}
        }
      }
      markers.push([u,v])
      line([[x,y],[u,v]],color,1.2)
      ctx.fillStyle=color;ctx.beginPath();ctx.arc(x,y,3,0,7);ctx.fill()
      ctx.beginPath();ctx.arc(u,v,13,0,7)
      ctx.fillStyle=active?amber:'#071b31';ctx.fill();ctx.strokeStyle=color;ctx.stroke()
      ctx.fillStyle=active?'#142034':ice;ctx.font='bold 12px Consolas, monospace';ctx.textAlign='center'
      ctx.fillText('0'+(i+1),u,v+4)
    })
  }
  function pick(i) {
    deck=i
    $('room').textContent='0'+(i+1)+' · '+decks[i][0]
    $('roomInfo').textContent=decks[i][2]
    for(const b of $('decks').children){
      b.classList.toggle('fired',+b.dataset.deck===i)
      b.setAttribute('aria-pressed',+b.dataset.deck===i)
    }
    draw()
  }
  $('decks').onclick=e=>{if(e.target.dataset.deck)pick(+e.target.dataset.deck)}
  $('inspect').onclick=()=>{if(need()){selected().forEach(r=>r.react(decks[deck][3]));toast(decks[deck][0]+' selected')}}
  screen.onpointerdown=e=>{
    if(!e.isPrimary)return
    pointer={id:e.pointerId,x:e.clientX,y:e.clientY,angle,tilt}
    screen.setPointerCapture(e.pointerId)
  }
  screen.onpointermove=e=>{
    if(pointer?.id!==e.pointerId)return
    const dx=e.clientX-pointer.x,dy=e.clientY-pointer.y
    if(!pointer.drag&&Math.hypot(dx,dy)<5)return
    pointer.drag=true
    angle=pointer.angle+dx*.01
    tilt=Math.min(1.23,Math.max(0,pointer.tilt+dy*.01))
    draw()
  }
  screen.onpointerup=e=>{
    if(pointer?.id!==e.pointerId||pointer.drag)return
    const i=markers.findIndex(([x,y])=>Math.hypot(e.offsetX-x,e.offsetY-y)<19)
    if(i>=0)pick(i)
  }
  screen.onlostpointercapture=e=>{if(pointer?.id===e.pointerId)pointer=null}
  $('calibrateView').onclick=()=>{
    home=angle
    homeTilt=tilt
    $('viewHint').textContent='View set'
    toast('Current projection saved as the reset view for this session.')
  }
  $('resetView').onclick=()=>{angle=home;tilt=homeTilt;draw()}
  function cancel() {
    session++
    stream?.getTracks().forEach(t=>t.stop())
    stream=null
    $('camera').srcObject=null
    $('camera').hidden=true
    draw()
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
      draw()
      $('cameraBtn').textContent='Turn camera off'
    }catch{toast('Camera unavailable. Check camera permissions.')}
  }
  new ResizeObserver(draw).observe(screen)
  pick(0)
  return {cancel,running:()=>!!stream}
}
