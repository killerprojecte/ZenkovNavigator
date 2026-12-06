import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { MutableRefObject } from 'react'
import { makeMarkAtlas, markSignature, surfaceRows } from './surface-marks'
import type { SurfaceMark } from './surface-marks'
import type { CursorSource } from '@/lib/route-playback'
import type { Node, Terrain, Floor } from '@/lib/types'

export type Camera={w:number,h:number,scale:number,c:number,s:number,ct:number,st:number,x:number,y:number,height:number,ceiling:number}
export type RoomCells={id:string;nodes:Node[]}
export type Picker=(x:number,y:number)=>string|undefined
export type Road={nodes:Node[];ink:string;outline:string;width:number}
type V=[number,number,number]
const vertex=`
attribute vec3 position, color;
uniform vec4 bearing;
uniform vec3 origin;
uniform vec2 scale;
uniform highp float pointSize;
varying vec3 tint;
varying highp float height;
void main() {
  vec3 p = position;
  p.y -= origin.z;
  float x = p.x*bearing.y-p.z*bearing.x;
  float axis = p.z*bearing.y+p.x*bearing.x;
  float y = axis*bearing.z-p.y*bearing.w;
  float depth = axis*bearing.w+p.y*bearing.z;
  gl_PointSize = pointSize;
  gl_Position = vec4((x-origin.x)*scale.x, -(y-origin.y)*scale.y, -depth*.001, 1.);
  tint = color;
  height = p.y;
}`
const fragment=`precision mediump float;
varying vec3 tint;
varying highp float height;
uniform float alpha;
uniform highp float pointSize;
uniform highp float ceiling;
uniform bool decals;
uniform sampler2D atlas;
void main() {
  if(pointSize > 0.0) {
    float r=length(gl_PointCoord-.5);
    if(r > .5) discard;
    gl_FragColor=vec4(r > .41 ? vec3(.07) : r > .30 ? vec3(1.) : vec3(.03,.35,.80),1.);
    return;
  }
  if(height > ceiling + (decals ? .20 : 0.0)) discard;
  if (decals) {
    vec4 mark=texture2D(atlas,tint.xy);
    if(mark.a < .08) discard;
    gl_FragColor=mark;
  } else gl_FragColor=vec4(tint,alpha);
}`

function rgb(hex:string):V {return [1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255) as V}
function terrainRows(meshes:Terrain[],lower:boolean,split:boolean,base:V,dark:boolean){
  const vertices:number[]=[]
  for(const mesh of meshes)for(const tri of mesh.triangles){
    const [a,b,c]=tri.map(i=>mesh.positions[i])
    if(split&&((a[1]+b[1]+c[1])/3<1685)!==lower)continue
    const u=b.map((v,k)=>v-a[k]),v=c.map((v,k)=>v-a[k])
    let nx=u[1]*v[2]-u[2]*v[1],ny=u[2]*v[0]-u[0]*v[2],nz=u[0]*v[1]-u[1]*v[0]
    const len=Math.hypot(nx,ny,nz)
    if(len<.00001)continue
    nx/=len;ny/=len;nz/=len
    const tint=mesh.kind==='ground'?base:mesh.kind==='building'?(dark?[.48,.48,.48]:[.80,.80,.80]):[.48,.48,.48]
    const upward=Math.abs(ny)
    // Use visibly different top/side values and separate the two axes.
    // Flat monochrome light reads as structure without fake blur or textures.
    const shade=mesh.kind==='ground'?.76+upward*.24+Math.abs(nz)*.07:.67+upward*.44+Math.abs(nx)*.18
    for(const p of [a,b,c])vertices.push(...p,...tint.map(x=>Math.min(1,x*shade)))
  }
  return new Float32Array(vertices)
}
function roomRows(rooms:RoomCells[],cell:number,highlight?:Set<string>){
  const vertices:number[]=[]
  for(const [i,r] of rooms.entries()){
    if(highlight&&!highlight.has(r.id))continue
    const id=i+1, color=highlight?[.99,.99,.99]:[id&15,id>>4&15,id>>8&15].map(c=>c/15)
    const d=cell*.499
    for(const [,,y] of r.nodes)if(!Number.isFinite(y))throw Error('Invalid room height')
    for(const [,x,y,z] of r.nodes)for(const [u,v] of [[-d,-d],[d,-d],[d,d],[-d,-d],[d,d],[-d,d]])
      vertices.push(x+u,y+.045,z+v,...color)
  }
  return new Float32Array(vertices)
}
function roadRows(segments:Road[],scale:number){
  const verts:number[]=[]
  const paint=(nodes:Node[],width:number,lift:number,tint:V)=>{
    const half=Math.min(2.8,width/Math.max(.1,scale)/2)
    const caps=new Set<Node>()
    for(let i=1;i<nodes.length;i++){
      const a=nodes[i-1],b=nodes[i]
      const [,ax,ay,az]=a,[,bx,by,bz]=b
      const dx=bx-ax,dz=bz-az,len=Math.hypot(dx,dz)
      if(!len)continue
      const x=-dz*half/len,z=dx*half/len
      for(const [n,m] of [[a,-1],[a,1],[b,1],[a,-1],[b,1],[b,-1]] as [Node,number][])
        verts.push(n[1]+x*m,n[2]+lift,n[3]+z*m,...tint)
      caps.add(a);caps.add(b)
    }
    for(const [,x,y,z] of caps)for(let k=0;k<6;k++){
      const a=k*Math.PI/3,b=(k+1)*Math.PI/3
      verts.push(x,y+lift,z,...tint,x+half*Math.cos(a),y+lift,z+half*Math.sin(a),...tint,x+half*Math.cos(b),y+lift,z+half*Math.sin(b),...tint)
    }
  }
  for(const s of segments)paint(s.nodes,s.width+1.6,.10,rgb(s.outline))
  for(const s of segments)paint(s.nodes,s.width,.15,rgb(s.ink))
  return new Float32Array(verts)
}

function setup(canvas:HTMLCanvasElement){
  const gl=canvas.getContext('webgl',{alpha:true,antialias:true,depth:true,stencil:true,powerPreference:'low-power'})
  if(!gl)return
  function compile(g:WebGLRenderingContext,type:number,source:string){
    const shader=g.createShader(type)!
    g.shaderSource(shader,source);g.compileShader(shader)
    if(!g.getShaderParameter(shader,g.COMPILE_STATUS)){g.deleteShader(shader);return null}
    return shader
  }
  const vs=compile(gl,gl.VERTEX_SHADER,vertex),fs=compile(gl,gl.FRAGMENT_SHADER,fragment)
  if(!vs||!fs)return
  const pr=gl.createProgram()!
  gl.attachShader(pr,vs);gl.attachShader(pr,fs);gl.linkProgram(pr)
  gl.deleteShader(vs);gl.deleteShader(fs)
  if(!gl.getProgramParameter(pr,gl.LINK_STATUS)){gl.deleteProgram(pr);return}
  const pos=gl.getAttribLocation(pr,'position'),rgb=gl.getAttribLocation(pr,'color')
  const loc=(s:string)=>gl.getUniformLocation(pr,s)
  const origin=loc('origin'),bearing=loc('bearing'),scale=loc('scale'),alpha=loc('alpha'),ceiling=loc('ceiling'),decals=loc('decals'), pointSize=loc('pointSize')
  const texture=gl.createTexture()!
  let drawnAtlas:HTMLCanvasElement|undefined
  const slots=Array.from({length:5},()=>({buffer:gl.createBuffer()!,data:null as Float32Array|null}))
  function bufferAt(n:number,data:Float32Array){
    const slot=slots[n];gl!.bindBuffer(gl!.ARRAY_BUFFER,slot.buffer)
    if(slot.data!==data){gl!.bufferData(gl!.ARRAY_BUFFER,data,gl!.STATIC_DRAW);slot.data=data}
    gl!.enableVertexAttribArray(pos);gl!.enableVertexAttribArray(rgb)
    gl!.vertexAttribPointer(pos,3,gl!.FLOAT,false,24,0);gl!.vertexAttribPointer(rgb,3,gl!.FLOAT,false,24,12)
    gl!.drawArrays(gl!.TRIANGLES,0,data.length/6)
  }
  const configure=(cam:Camera)=>{
    gl.useProgram(pr)
    gl.disable(gl.DITHER);gl.enable(gl.DEPTH_TEST);gl.depthMask(true);gl.depthFunc(gl.LEQUAL)
    gl.disable(gl.BLEND);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT)
    gl.uniform3f(origin,cam.x,cam.y,cam.height)
    gl.uniform4f(bearing,cam.c,cam.s,cam.ct,cam.st)
    gl.uniform2f(scale,cam.scale*2/cam.w,cam.scale*2/cam.h)
    gl.uniform1f(pointSize,0);gl.uniform1f(alpha,1);gl.uniform1i(decals,0);gl.uniform1f(ceiling,cam.ceiling-cam.height)
  }
  const hasStencil=Boolean(gl.getContextAttributes()?.stencil)
  const limits=gl.getParameter(gl.MAX_VIEWPORT_DIMS) as Int32Array
  const cursorBuffer=gl.createBuffer()!, cursorVertex=new Float32Array(6)
  gl.bindBuffer(gl.ARRAY_BUFFER,cursorBuffer);gl.bufferData(gl.ARRAY_BUFFER,cursorVertex,gl.DYNAMIC_DRAW)
  const render=(cam:Camera,base:Float32Array,selected:Float32Array,route:Float32Array,art?:HTMLCanvasElement,surface?:Float32Array,cursor?:Node)=>{
    const dpr=Math.min(devicePixelRatio||1,3,Math.sqrt(8_300_000/(cam.w*cam.h)),limits[0]/cam.w,limits[1]/cam.h)
    const w=Math.max(1,Math.round(cam.w*dpr)),h=Math.max(1,Math.round(cam.h*dpr))
    if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,w,h);configure(cam)
    if(hasStencil){
      gl.enable(gl.STENCIL_TEST);gl.stencilMask(0xff);gl.clearStencil(0);gl.clear(gl.STENCIL_BUFFER_BIT)
      gl.stencilFunc(gl.ALWAYS,1,0xff);gl.stencilOp(gl.KEEP,gl.KEEP,gl.REPLACE)
    }
    bufferAt(0,base)
    if(hasStencil){gl.stencilFunc(gl.EQUAL,1,0xff);gl.stencilOp(gl.KEEP,gl.KEEP,gl.KEEP)}
    gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.depthMask(false)
    gl.uniform1f(alpha,.22);bufferAt(2,selected)
    gl.disable(gl.BLEND);gl.depthMask(true);gl.uniform1f(alpha,1);bufferAt(3,route)
    if(art&&surface?.length){
      gl.bindTexture(gl.TEXTURE_2D,texture)
      if(art!==drawnAtlas){
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR)
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR)
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE)
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE)
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,art)
        drawnAtlas=art
      }
      gl.enable(gl.BLEND);gl.depthMask(false);gl.uniform1i(decals,1);bufferAt(4,surface)
      gl.uniform1i(decals,0);gl.depthMask(true);gl.disable(gl.BLEND)
    }
    gl.disable(gl.STENCIL_TEST)
    if(cursor){
      const [,x,y,z]=cursor
      cursorVertex[0]=x;cursorVertex[1]=y+.32;cursorVertex[2]=z
      gl.bindBuffer(gl.ARRAY_BUFFER,cursorBuffer);gl.bufferSubData(gl.ARRAY_BUFFER,0,cursorVertex)
      gl.vertexAttribPointer(pos,3,gl.FLOAT,false,24,0);gl.vertexAttribPointer(rgb,3,gl.FLOAT,false,24,12)
      gl.uniform1f(pointSize,Math.min(54,20*dpr));gl.drawArrays(gl.POINTS,0,1);gl.uniform1f(pointSize,0)
    }
  }
  // A single non-MSAA pixel keeps room IDs exact at triangle edges and
  // doesn't overwrite (or force a second redraw of) the onscreen map.
  let hit:WebGLFramebuffer|null=null, hitColor:WebGLRenderbuffer|null=null, hitDepth:WebGLRenderbuffer|null=null
  const read=(x:number,y:number,cam:Camera,base:Float32Array,targets:Float32Array)=>{
    const w=canvas.width,h=canvas.height
    const xx=Math.floor(x*w/cam.w), yy=h-1-Math.floor(y*h/cam.h)
    if(xx<0||xx>=w||yy<0||yy>=h)return 0
    if(!hit){
      hit=gl.createFramebuffer();hitColor=gl.createRenderbuffer();hitDepth=gl.createRenderbuffer()
      if(!hit||!hitColor||!hitDepth)return 0
      gl.bindFramebuffer(gl.FRAMEBUFFER,hit)
      for(const [buf,format,attachment] of [[hitColor,gl.RGBA4,gl.COLOR_ATTACHMENT0],[hitDepth,gl.DEPTH_COMPONENT16,gl.DEPTH_ATTACHMENT]] as const){
        gl.bindRenderbuffer(gl.RENDERBUFFER,buf)
        gl.renderbufferStorage(gl.RENDERBUFFER,format,1,1)
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER,attachment,gl.RENDERBUFFER,buf)
      }
      gl.bindRenderbuffer(gl.RENDERBUFFER,null)
    }else gl.bindFramebuffer(gl.FRAMEBUFFER,hit)
    gl.viewport(-xx,-yy,w,h);configure(cam)
    gl.colorMask(false,false,false,false);bufferAt(0,base);gl.colorMask(true,true,true,true);bufferAt(1,targets)
    const bytes=new Uint8Array(4)
    gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,bytes)
    gl.bindFramebuffer(gl.FRAMEBUFFER,null)
    return bytes[0]/17+bytes[1]/17*16+bytes[2]/17*256
  }
  return {render,read,dispose:()=>{
    for(const slot of slots)gl.deleteBuffer(slot.buffer)
    gl.deleteBuffer(cursorBuffer);gl.deleteTexture(texture);gl.deleteRenderbuffer(hitColor);gl.deleteRenderbuffer(hitDepth);gl.deleteFramebuffer(hit);gl.deleteProgram(pr)
  }}
}

export function TerrainView({meshes,floor,lower,camera,road,dark,rooms,marked,cell,pick,onReady,segments,decals,previewCursor}:{
  previewCursor?:CursorSource;
  segments:Road[];decals:SurfaceMark[];meshes:Terrain[];floor:Floor;lower:boolean;camera:Camera;road:string;dark:boolean;rooms:RoomCells[];marked:Set<string>;cell:number;pick:MutableRefObject<Picker|null>;onReady:(ready:boolean)=>void
}){
  const canvas=useRef<HTMLCanvasElement>(null), gpu=useRef<ReturnType<typeof setup>>(undefined)
  const [images,setImages]=useState(new Map<string,HTMLImageElement>())
  const sources=JSON.stringify([...new Set(decals.flatMap(m=>m.style.kind==='image'&&m.style.detail?[m.style.detail]:[]))].sort())
  useEffect(()=>{
    let ignore=false
    const files=JSON.parse(sources) as string[]
    const missing=files.filter(src=>!images.has(src))
    if(!missing.length)return
    void Promise.all(missing.map(async src=>{
      const image=new Image()
      image.src=src
      try{await image.decode();return [src,image] as const}catch{return undefined}
    })).then(rows=>{if(!ignore&&rows.some(Boolean))setImages(old=>new Map([...old,...rows.flatMap(r=>r?[r]:[])]))})
    return()=>{ignore=true}
  },[sources,images])
  const signature=markSignature(decals)
  const atlas=useMemo(()=>makeMarkAtlas(signature,images),[signature,images])
  const decalsRows=useMemo(()=>surfaceRows(decals,atlas,camera),[decals,atlas,camera])
  const land=useMemo(()=>terrainRows(meshes,lower,floor===3,rgb(road),dark),[meshes,floor,lower,road,dark])
  const targets=useMemo(()=>roomRows(rooms,cell),[rooms,cell])
  const ribbons=useMemo(()=>roadRows(segments,camera.scale),[segments,camera.scale])
  const selected=useMemo(()=>roomRows(rooms,cell,marked),[rooms,cell,marked])
  useEffect(()=>{
    const c=canvas.current;if(!c)return
    const init=()=>{gpu.current=setup(c);onReady(!!gpu.current)}
    const lost=(e:Event)=>{e.preventDefault();gpu.current=undefined;onReady(false)}
    const restored=()=>{init()}
    init()
    c.addEventListener('webglcontextlost',lost)
    c.addEventListener('webglcontextrestored',restored)
    return()=>{gpu.current?.dispose();gpu.current=undefined;c.removeEventListener('webglcontextlost',lost);c.removeEventListener('webglcontextrestored',restored)}
  },[onReady])
  useLayoutEffect(()=>{
    if(!camera.w||!camera.h)return
    const c=canvas.current
    const draw=()=>{
      const n=previewCursor?.current.node
      const cursor=n&&n[0]===floor&&n[2]<=camera.ceiling&&(floor!==3||(n[2]<1685)===lower)?n:undefined
      if(!document.hidden)gpu.current?.render(camera,land,selected,ribbons,atlas?.canvas,decalsRows,cursor)
    }
    const unsubscribe=previewCursor?.subscribe(draw)
    draw()
    c?.addEventListener('webglcontextrestored',draw);document.addEventListener('visibilitychange',draw);window.addEventListener('resize',draw)
    pick.current=(x,y)=>{
      if(!gpu.current)return
      const i=gpu.current.read(x,y,camera,land,targets)
      return rooms[i-1]?.id
    }
    return()=>{unsubscribe?.();pick.current=null;c?.removeEventListener('webglcontextrestored',draw);document.removeEventListener('visibilitychange',draw);window.removeEventListener('resize',draw)}
  },[camera,land,selected,targets,rooms,pick,ribbons,atlas,decalsRows,previewCursor,floor,lower])
  return <canvas className="pointer-events-none absolute inset-0 size-full" ref={canvas} data-testid="terrain-model" data-surface-marks={decals.length} data-world-arrows={decals.filter(d=>d.style.kind==='arrow').length} aria-hidden/>
}
