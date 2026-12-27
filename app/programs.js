import {degrees} from './protocol.js'

export const length=(a,b)=>Math.hypot(b.x-a.x,b.y-a.y)

// Simplify a freehand trajectory without losing marked waypoints. The scale is
// expressed in milliseconds per grid cell because wheel slip varies by floor.
export function simplify(points,tolerance=9) {
  if(points.length<3)return points
  const a=points[0], b=points[points.length-1]
  const dx=b.x-a.x,dy=b.y-a.y,d=dx*dx+dy*dy||1
  let worst=tolerance,cut=0
  for(let i=1;i<points.length-1;i++) {
    const p=points[i]
    if(p.effect){cut=i;break}
    const t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/d))
    const error=length(p,{x:a.x+dx*t,y:a.y+dy*t})
    if(error>worst){worst=error;cut=i}
  }
  return cut?[...simplify(points.slice(0,cut+1),tolerance).slice(0,-1),...simplify(points.slice(cut),tolerance)]:[a,b]
}
export function trajectory(points,scale) {
  const clean=simplify(points)
  const steps=[]
  for(let i=1;i<clean.length;i++) {
    const a=clean[i-1],b=clean[i]
    const ms=Math.max(200,Math.round(length(a,b)*scale/50))
    steps.push({heading:degrees(Math.atan2(b.x-a.x,a.y-b.y)*180/Math.PI),ms,from:a,to:b,effect:b.effect})
  }
  return steps
}
export function patrolPlan(pattern,seconds) {
  if(pattern==='roam'){
    const steps=[]
    let remaining=seconds*1000,heading=0
    while(remaining>0){
      const ms=Math.min(remaining,5000+Math.floor(Math.random()*4001))
      steps.push({heading,ms,ramp:true,limit:30+Math.floor(Math.random()*21)})
      remaining-=ms
      heading=degrees(heading+Math.round(Math.random()*70-35))
    }
    return steps
  }
  const plans={square:[0,90,180,270],triangle:[0,120,240],sweep:[0,90,180,90,0,270,180,270]}
  const turns=plans[pattern]
  const n=turns.length*Math.ceil(seconds/(turns.length*1.6))
  return Array.from({length:n},(_,i)=>({heading:turns[i%turns.length],ms:Math.round(seconds*1000/n)}))
}
export function seconds(value) {
  const p=value.trim().split(':')
  if(!p.length||p.length>3||p.some((n,i)=>!/^\d+$/.test(n)||(i>0&&+n>59)))return NaN
  const result=p.reduce((s,n)=>s*60+Number(n),0)
  return result<=359999?result:NaN
}
export function clock(s) {
  const n=Math.max(0,Math.floor(s))
  return [Math.floor(n/3600),Math.floor(n/60)%60,n%60].map(v=>String(v).padStart(2,'0')).join(':')
}
