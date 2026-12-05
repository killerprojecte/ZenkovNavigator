import type { Node } from '@/lib/types'
import type { Camera } from './terrain'

export type MarkStyle={kind:'image'|'text'|'arrow'|'dot'|'lift'|'flag'|'power'|'pin';color:string;edge:string;detail?:string}
export type SurfaceMark={node:Node;style:MarkStyle;pixels:number;direction?:[number,number]}
const tile=64
const id=(m:MarkStyle)=>JSON.stringify([m.kind,m.color,m.edge,m.detail??''])
export const markSignature=(marks:SurfaceMark[])=>JSON.stringify([...new Set(marks.map(m=>id(m.style)))].sort())

export function makeMarkAtlas(signature:string,images:Map<string,HTMLImageElement>){
  const ids=JSON.parse(signature) as string[]
  if(!ids.length)return undefined
  const columns=Math.ceil(Math.sqrt(ids.length)),canvas=document.createElement('canvas')
  canvas.width=columns*tile;canvas.height=Math.ceil(ids.length/columns)*tile
  const g=canvas.getContext('2d')
  if(!g)return undefined
  const uv=new Map<string,[number,number,number,number]>()
  ids.forEach((key,i)=>{
    const [kind,color,edge,detail]=JSON.parse(key) as [MarkStyle['kind'],string,string,string]
    const bx=(i%columns)*tile,by=Math.floor(i/columns)*tile
    uv.set(key,[(bx+.5)/canvas.width,(by+.5)/canvas.height,(bx+tile-.5)/canvas.width,(by+tile-.5)/canvas.height])
    g.save();g.translate(bx,by)
    g.lineJoin='round';g.lineCap='round'
    if(kind==='image'){
      const image=images.get(detail)
      if(image)g.drawImage(image,2,2,60,60)
    }else if(kind==='arrow'){
      g.beginPath();g.moveTo(11,11);g.lineTo(57,32);g.lineTo(11,53);g.lineTo(18,32);g.closePath()
      g.lineWidth=5;g.fillStyle=color;g.strokeStyle=edge;g.fill();g.stroke()
    }else{
      g.beginPath();g.arc(32,32,26,0,2*Math.PI);g.lineWidth=3.7;g.fillStyle=color;g.strokeStyle=edge;g.fill();g.stroke()
      g.fillStyle=edge;g.strokeStyle=edge;g.lineWidth=4.6;g.beginPath()
      if(kind==='text'){
        g.font=`700 ${detail.length>2?26:34}px system-ui, sans-serif`;g.textAlign='center';g.textBaseline='middle';g.fillText(detail,32,33)
      }else if(kind==='lift'){
        g.moveTo(25,14);g.lineTo(25,35);g.lineTo(18,28);g.moveTo(25,35);g.lineTo(32,28)
        g.moveTo(40,47);g.lineTo(40,26);g.lineTo(33,33);g.moveTo(40,26);g.lineTo(47,33);g.stroke()
      }else if(kind==='power'){
        g.moveTo(35,13);g.lineTo(18,35);g.lineTo(31,35);g.lineTo(29,51);g.lineTo(46,29);g.lineTo(33,29);g.closePath();g.stroke()
      }else if(kind==='flag'){
        g.moveTo(22,48);g.lineTo(22,16);g.quadraticCurveTo(37,12,44,19);g.lineTo(44,35);g.quadraticCurveTo(36,28,22,34);g.stroke()
      }else if(kind==='pin'){
        g.moveTo(32,48);g.bezierCurveTo(12,31,19,18,32,18);g.bezierCurveTo(45,18,52,31,32,48);g.stroke()
        g.beginPath();g.arc(32,29,3.9,0,2*Math.PI);g.fill()
      }else{
        g.arc(32,32,10,0,2*Math.PI);g.fill()
      }
    }
    g.restore()
  })
  return {canvas,uv}
}

export function surfaceRows(marks:SurfaceMark[],atlas:ReturnType<typeof makeMarkAtlas>,camera:Camera){
  const data:number[]=[]
  if(!atlas)return new Float32Array()
  for(const m of marks){
    const tex=atlas.uv.get(id(m.style))
    if(!tex)continue
    const [,x,y,z]=m.node, [u0,v0,u1,v1]=tex
    // Ground-plane quad, not an orthographic billboard: tilting camera
    // foreshortens it and the common terrain depth buffer hides it behind walls.
    const [u,w]=m.direction??[camera.s,-camera.c]
    const h=Math.min(3.4,m.pixels/2/Math.max(.1,camera.scale))
    for(const [a,b] of [[-1,-1],[-1,1],[1,1],[-1,-1],[1,1],[1,-1]]){
      data.push(x+(a*u-b*w)*h,y+.19,z+(a*w+b*u)*h,a<0?u0:u1,b<0?v0:v1,0)
    }
  }
  return new Float32Array(data)
}
