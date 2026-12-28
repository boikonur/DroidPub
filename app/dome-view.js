import {vertices,indices} from './dome-mesh.js'

export function domeView(canvas){
  const gl=canvas.getContext('webgl2',{antialias:true})
  if(!gl)throw Error('WebGL 2 unavailable')
  const program=gl.createProgram()
  function shader(type,src){
   const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s)
   if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s))
   gl.attachShader(program,s)
  }
  shader(gl.VERTEX_SHADER,`#version 300 es
  layout(location=0) in vec3 pos;

  uniform float a,t;

  vec3 rot(vec3 p){
   float y=sin(a)*p.x+cos(a)*p.y;
   return vec3(cos(a)*p.x-sin(a)*p.y,cos(t)*p.z+sin(t)*y, sin(t)*p.z-cos(t)*y);
  }
  void main(){
   vec3 p=rot(pos/200.);
   float s=4.15;
   gl_Position=vec4(p.x*s/500.,(p.y*s-175.)/340.,-p.z/200.,1.);

  }`)
  shader(gl.FRAGMENT_SHADER,`#version 300 es
  precision highp float;
  out vec4 color;
  void main(){color=vec4(.36,.92,1.,1.);}`)
  gl.linkProgram(program)
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program))
  gl.useProgram(program)
  function upload(target,str){
   const bytes=Uint8Array.from(atob(str),ch=>ch.charCodeAt(0))
   gl.bindBuffer(target,gl.createBuffer());gl.bufferData(target,bytes,gl.STATIC_DRAW)
   return bytes.buffer
  }
  const mesh=new Int16Array(upload(gl.ARRAY_BUFFER,vertices))
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0,3,gl.SHORT,false,12,0)
  const pairs=new Uint16Array(upload(gl.ELEMENT_ARRAY_BUFFER,indices))
  const vertexCount=mesh.length/6
  const lines=new Uint16Array(pairs.length), facing=new Uint8Array(vertexCount)
  gl.enable(gl.DEPTH_TEST)
  return function draw(deg){
   const a=deg*Math.PI/180,t=.26
   gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT)
   gl.uniform1f(gl.getUniformLocation(program,'a'),a)
   gl.uniform1f(gl.getUniformLocation(program,'t'),t)
   const x=-Math.sin(a)*Math.cos(t),y=-Math.cos(a)*Math.cos(t),z=Math.sin(t)
   for(let i=0;i<vertexCount;i++){
     const j=i*6+3
     facing[i]=mesh[j]*x+mesh[j+1]*y+mesh[j+2]*z>0
   }
   let count=0
   // Keep sharp edges and view-dependent silhouettes.
   for(let k=vertexCount;k<pairs.length;k+=3){
     const i=pairs[k],other=pairs[k+2]
     if(other===65535||facing[i]!==facing[other]){
       lines[count++]=i;lines[count++]=pairs[k+1]
     }
   }
   // Depth-only pass hides lines on the far side.
   gl.colorMask(false,false,false,false)
   gl.enable(gl.POLYGON_OFFSET_FILL);gl.polygonOffset(1,2)
   gl.drawArrays(gl.TRIANGLES,0,vertexCount)
   gl.disable(gl.POLYGON_OFFSET_FILL)
   gl.colorMask(true,true,true,true)
   gl.bufferSubData(gl.ELEMENT_ARRAY_BUFFER,0,lines.subarray(0,count))
   gl.drawElements(gl.LINES,count,gl.UNSIGNED_SHORT,0)
  }
}
