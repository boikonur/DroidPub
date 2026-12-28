import {body,dome} from './r2-mesh.js'

// Resolve the console colors once, outside the animation loop. The five
// slots are trim, shell, metal, optical lens and status lamp respectively.
function consoleColors(ctx){
  const style=getComputedStyle(document.documentElement)
  const names=['--blue','--tint','--muted','--bg','--gold']
  names.forEach((name,i)=>{
    ctx.fillStyle=style.getPropertyValue(name)
    ctx.fillRect(i,0,1,1)
  })
  const strip=ctx.getImageData(0,0,names.length,1).data
  const palette=names.map((_,i)=>strip.slice(i*4,i*4+3))
  const [blue,tint]=palette
  palette[1]=tint.map((c,i)=>c*.81+blue[i]*.19)
  return palette
}

// Rotate around the tilted spindle through the center of the original
// hemisphere, in chassis coordinates. Positive dome angles turn right.
export function spinDome(degrees){
  const a=-degrees*Math.PI/180,c=Math.cos(a),s=Math.sin(a)
  const u=-.059,v=-.206,w=Math.sqrt(1-u*u-v*v)
  return ([x,y,z])=>{
    x+=350;y+=1130;z-=5050
    const dot=(u*x+v*y+w*z)*(1-c)
    return [c*x+s*(v*z-w*y)+u*dot-350,
            c*y+s*(w*x-u*z)+v*dot-1130,
            c*z+s*(u*y-v*x)+w*dot+5050]
  }
}

function shade([r,g,b],x,y,z,material){
  const key=Math.max(0,-.52*x+.68*y+.51*z)
  const rim=Math.max(0,.84*x+.47*y-.32*z)
  let light=.54+.56*key+.18*rim
  if(material===0)light=.81+.24*key
  if(material===4)light=1
  const glint=85*Math.max(0,-.30*x+.39*y+.87*z)**22
  const edge=(1-z)**3*64+rim*32
  return [r*light+glint+edge*.32,g*light+glint+edge*.75,b*light+glint+edge]
}

// A small supersampled depth buffer keeps the overlapping panels, lenses and
// struts correctly occluded, including on WebViews without hardware WebGL.
const extent=256
function raster(size){
  const layer=document.createElement('canvas')
  layer.width=layer.height=size
  const ctx=layer.getContext('2d',{willReadFrequently:true})
  const palette=consoleColors(ctx)
  const image=ctx.createImageData(size,size),pixels=image.data
  const depth=new Float32Array(size*size)
  function triangle([ax,ay,az],[bx,by,bz],[cx,cy,cz],material){
    const dx=bx-ax,dy=by-ay,dz=bz-az
    const ex=cx-ax,ey=cy-ay,ez=cz-az
    const area=dx*ey-dy*ex
    if(area>=0)return
    // Screen Y runs down. Reverse the projected winding for lighting.
    const nx=dz*ey-dy*ez,ny=dz*ex-dx*ez,nz=-area
    const len=Math.sqrt(nx*nx+ny*ny+nz*nz)
    const [r,g,b]=shade(palette[material],nx/len,ny/len,nz/len,material)
    const left=Math.max(0,Math.ceil(Math.min(ax,bx,cx)))
    const right=Math.min(size-1,Math.floor(Math.max(ax,bx,cx)))
    const top=Math.max(0,Math.ceil(Math.min(ay,by,cy)))
    const bottom=Math.min(size-1,Math.floor(Math.max(ay,by,cy)))
    const ux=ey/area,uy=-ex/area,vx=-dy/area,vy=dx/area
    for(let y=top;y<=bottom;y++){
      let i=y*size+left
      const u0=(y-ay)*uy,v0=(y-ay)*vy
      for(let x=left;x<=right;x++,i++){
        const u=(x-ax)*ux+u0,v=(x-ax)*vx+v0
        if(u<0||v<0||u+v>1)continue
        const z=az+u*dz+v*ez
        if(z<=depth[i])continue
        depth[i]=z
        const p=4*i
        pixels[p]=r;pixels[p+1]=g;pixels[p+2]=b;pixels[p+3]=255
      }
    }
  }
  // Pick out the silhouette and overlapping parts like the rim of a control.
  function edgeLight(){
    const [r,g,b]=palette[0],step=Math.round(size/extent)
    for(let i=size*step;i<depth.length-size*step;i++){
      const z=depth[i]
      if(z===-Infinity)continue
      const behind=Math.min(depth[i-step],depth[i+step],depth[i-size*step],depth[i+size*step])
      if(z-behind<size*.07)continue
      const p=4*i
      pixels[p]=Math.max(pixels[p],r)
      pixels[p+1]=Math.max(pixels[p+1],g)
      pixels[p+2]=Math.max(pixels[p+2],b)
    }
  }
  return (project,angle)=>{
    pixels.fill(0)
    depth.fill(-Infinity)
    const spin=spinDome(angle)
    const scale=size/extent*178/10000
    for(const part of [body,dome]){
      const points=part.vertices.map(point=>{
        const [x,y,z]=project(part===dome?spin(point):point)
        return [size/2+x*scale,size/2+y*scale,z*scale]
      })
      for(const [a,b,c,material] of part.faces)
        triangle(points[a],points[b],points[c],material)
    }
    edgeLight()
    ctx.putImageData(image,0,0)
    return layer
  }
}

let render,resolution
export function drawR2(context,project,domeAngle){
  // Match the projected size, with a cap for high-density phone screens.
  const size=Math.max(256,Math.min(512,64*Math.ceil(6*context.getTransform().a)))
  if(resolution!==size){
    render=raster(size)
    resolution=size
  }
  const layer=render(project,domeAngle)
  context.imageSmoothingQuality='high'
  context.drawImage(layer,-extent/2,-extent/2,extent,extent)
}
