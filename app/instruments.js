import {drawR2} from './r2-renderer.js'

// Draw at the physical pixel density while keeping measurements in CSS pixels.
function surface(canvas){
  const w=canvas.clientWidth,h=canvas.clientHeight
  if(!w||!h)return
  const scale=Math.min(3,window.devicePixelRatio||1)
  if(canvas.width!==Math.round(w*scale))canvas.width=Math.round(w*scale)
  if(canvas.height!==Math.round(h*scale))canvas.height=Math.round(h*scale)
  const c=canvas.getContext('2d')
  c.setTransform(canvas.width/w,0,0,canvas.height/h,0,0)
  c.clearRect(0,0,w,h)
  c.lineJoin='round'
  c.lineCap='round'
  return {c,w,h}
}
const rad=Math.PI/180
const turn=(x,y,a)=>[x*Math.cos(a)-y*Math.sin(a),x*Math.sin(a)+y*Math.cos(a)]

export const relativeAngle=(n,zero)=>((n-zero+540)%360+360)%360-180

// Each change eases in and out independently. Overlapping changes keep a
// continuous turn moving through packet boundaries, including across ±180°.
export function poseAngles(history,now,duration,since=-Infinity){
  if(!history.length)return []
  const last=history.at(-1),angles=[...last.angles]
  if(last.dome!==undefined)angles.push(last.dome)
  if(duration<=0)return angles
  for(let i=history.length-1;i>0;i--){
    const curr=history[i],prev=history[i-1]
    const t=Math.max(0,now-curr.time)/duration
    if(t>=1||curr.time<=since||curr.time-prev.time>500)break
    // Work back from the latest reading, subtracting the unfinished motion.
    const remaining=1-t*t*(3-2*t)
    for(let axis=0;axis<3;axis++)
      angles[axis]-=remaining*relativeAngle(curr.angles[axis],prev.angles[axis])
    if(angles.length===4)angles[3]-=remaining*relativeAngle(curr.dome,prev.dome)
  }
  return angles
}

// Body X runs across the chassis, Y points forward, Z points up.
// A clockwise heading rotates toward +X. Keep the camera and compass fixed.
export function rotateBody([pitch,roll,yaw]){
  return ([x,y,z])=>{
    ;[x,z]=turn(x,z,roll*rad)
    ;[y,z]=turn(y,z,-pitch*rad)
    ;[x,y]=turn(x,y,-yaw*rad)
    return [x,y,z]
  }
}

export function drawPose(canvas,angles){
  const ctx=surface(canvas)
  if(!ctx)return
  const {c,w,h}=ctx
  const k=Math.min(w/448,h/320)
  c.translate(w/2,h*.48)
  c.scale(k,k)
  // View the front at zero yaw. Turn the compass and the model together.
  const azimuth=150,view=39*rad,s=Math.sin(view),cos=Math.cos(view)
  const project=([x,y,z])=>[x,-y*s-z*cos]
  const circle=(r,a,z=-15)=>project([r*Math.sin((a+azimuth)*rad),r*Math.cos((a+azimuth)*rad),z])
  function path(points,stroke,width=1,fill=null){
    c.beginPath()
    points.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y))
    if(fill){c.closePath();c.fillStyle=fill;c.fill()}
    if(stroke){c.lineWidth=width;c.strokeStyle=stroke;c.stroke()}
  }
  function ring(radius,color,width=1){
    path(Array.from({length:181},(_,i)=>circle(radius,i*2)),color,width)
  }
  // The reference plane stays level while the sensor body rotates above it.
  for(let n=-150;n<=150;n+=30){
    const limit=Math.sqrt(162**2-n*n)
    for(const flip of [true,false]){
      path([-limit,limit].map(m=>project(flip?[m,n,-15]:[n,m,-15])),n?'#96cef21c':'#96cef240')
    }
  }
  ring(162,'#91d5ff3d')
  ring(183,'#b7dfff44')
  ring(188,'#b7dfff24')
  for(let i=0;i<120;i++){
    const major=i%10===0
    path([circle(major?164:172,3*i),circle(180,3*i)],major?'#c5ecff':'#8fcaf781',major?2:1)
  }
  c.textAlign='center'
  c.textBaseline='middle'
  c.font='600 15px "Segoe UI",sans-serif'
  for(const a of [0,90,180,270]){
    c.fillStyle=a===0?'#ffda87':'#aec7e2'
    c.fillText(a+'°',...circle(224,a))
  }
  if(!angles.length){
    c.fillStyle='#12263d'
    c.fillRect(-94,-12,188,42)
    c.fillStyle='#c2daf1'
    c.fillText('Awaiting orientation',0,9)
    return
  }
  const [pitch,roll,heading,dome=0]=angles
  const rotate=rotateBody([pitch,roll,heading+azimuth])
  const shadow=c.createRadialGradient(0,0,0,0,0,110)
  shadow.addColorStop(0,'#000e22bb')
  shadow.addColorStop(1,'#000e2200')
  c.save()
  c.translate(0,70)
  c.scale(1,.34)
  c.fillStyle=shadow
  c.fillRect(-110,-110,220,220)
  c.restore()
  drawR2(c,point=>{
    const [x,y,z]=rotate(point)
    return [x,-y*s-z*cos,-y*cos+z*s]
  },dome)
  c.save()
  c.shadowBlur=10*k
  c.shadowColor='#ffbf4a'
  path([circle(195,heading),circle(164,heading-3.5),circle(171,heading),circle(164,heading+3.5)],'#ffe6a5',1,'#ffbf4a')
  c.restore()
}

const colors=['#73d9ff','#ffbf71','#75efbd']
export function drawTrace(canvas,history,key){
  const ctx=surface(canvas)
  if(!ctx)return
  const {c,w,h}=ctx
  const left=34,right=w-7,top=10,bottom=h-20,mid=(top+bottom)/2
  const peak=history.reduce((max,s)=>Math.max(max,...s[key].map(Math.abs)),0)
  const range=[.5,1,1.25,2,5,10,20,50,100,200,500,1000,2000].find(v=>v>=Math.max(peak,key==='accel'?1.25:1))||Math.ceil(peak)
  const x=age=>right-age*(right-left)/10000
  const y=value=>mid-value*(mid-top)/range
  c.font='11px "Segoe UI",sans-serif'
  c.fillStyle='#b7c9df'
  c.textAlign='right'
  c.textBaseline='middle'
  for(const position of [-1,-.5,0,.5,1]){
    const v=range*position
    if(Number.isInteger(position))c.fillText(String(v),left-7,y(v))
    c.fillStyle=position?'#aacff124':'#aacff164'
    c.fillRect(left,y(v),right-left,1)
    c.fillStyle='#b7c9df'
  }
  for(const age of [10000,7500,5000,2500,0]){
    c.fillStyle='#aacff121'
    c.fillRect(x(age),top,1,bottom-top)
    if(age%5000===0){
      c.textAlign=age===0?'right':age===10000?'left':'center'
      c.fillStyle='#a5bcd5'
      c.fillText(age?'−'+age/1000+' s':'0 s',x(age),h-6)
    }
  }
  const end=history.at(-1)
  if(!end)return
  colors.forEach((color,i)=>{
    c.strokeStyle=c.fillStyle=color
    c.lineWidth=1.8
    c.beginPath()
    let last=-Infinity
    for(const s of history){
      const xy=[x(end.time-s.time),y(s[key][i])]
      if(s.time-last>400)c.moveTo(...xy)
      else c.lineTo(...xy)
      last=s.time
    }
    c.stroke()
    c.beginPath()
    c.arc(right,y(end[key][i]),3,0,Math.PI*2)
    c.fill()
  })
}
