import { useEffect, useMemo, useRef } from 'react'
import type { MapData, Floor, Point, Route, Node } from '@/lib/types'

export type MapView={angle:number,zoom:number,tilt:number,panX:number,panY:number}
export const DEFAULT_VIEW:MapView={angle:-22,zoom:1,tilt:32,panX:0,panY:0}
type Props={data:MapData,floor:Floor,view:MapView,route?:Route,color:string,roadColor:string,roomNames:boolean,selected:string[],origin?:number,focus?:number,onView:(view:MapView)=>void,onPoint:(point:Point)=>void}
const TAU=Math.PI*2
export function TacticalMap(p:Props){
  const canvas=useRef<HTMLCanvasElement>(null),latest=useRef(p),frame=useRef(0),size=useRef([0,0]),project=useRef<(n:Node)=>[number,number]>(()=>[0,0])
  const visible=useMemo(()=>p.data.nodes.filter(n=>n[0]===p.floor),[p.data,p.floor])
  const pins=useMemo(()=>p.data.points.filter(x=>x.floor===p.floor&&['spawn','power','exit','portal','arrival'].includes(x.kind)),[p.data,p.floor])
  const rooms=useMemo(()=>p.data.points.filter(x=>x.floor===p.floor&&x.kind==='room'),[p.data,p.floor])
  const areas=useMemo(()=>(p.data.areas??[]).filter(x=>x.floor===p.floor),[p.data,p.floor])
  const hitAreas=useRef<{point:Point;path:Path2D}[]>([])
  const labels=useRef<{point:Point;left:number;top:number;width:number;height:number}[]>([])
  latest.current=p
  const render=useRef<()=>void>(()=>{})
  render.current=()=>{
    const c=canvas.current, ctx=c?.getContext('2d')
    if(!c||!ctx||document.hidden||!visible.length)return
    const {view,data,route,color,roadColor,origin,focus}=latest.current
    const [w,h]=size.current, dpr=Math.min(2,window.devicePixelRatio||1)
    if(w===0||h===0)return
    if(c.width!==Math.round(w*dpr)||c.height!==Math.round(h*dpr)){c.width=Math.round(w*dpr);c.height=Math.round(h*dpr)}
    ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h)
    const xs=visible.map(n=>n[1]), ys=visible.map(n=>n[2]), zs=visible.map(n=>n[3])
    const minX=Math.min(...xs), maxX=Math.max(...xs), minY=Math.min(...ys),maxY=Math.max(...ys), minZ=Math.min(...zs),maxZ=Math.max(...zs)
    const centerX=(maxX+minX)/2,centerZ=(maxZ+minZ)/2,centerY=(maxY+minY)/2
    const s=Math.min(w,h)*.81/Math.max(maxX-minX,maxZ-minZ,1)*view.zoom
    const rad=view.angle*Math.PI/180,cos=Math.cos(rad),sin=Math.sin(rad), tilt=view.tilt/90,lat=Math.cos(tilt*Math.PI*.42),up=Math.sin(tilt*Math.PI*.42)
    const flat=(x:number,y:number,z:number):[number,number]=>{
      const dx=x-centerX,dz=z-centerZ
      return [w/2+view.panX+(dx*cos-dz*sin)*s,h/2+view.panY+((dx*sin+dz*cos)*lat-(y-centerY)*.67*up)*s]
    }
    project.current=(n)=>flat(n[1],n[2],n[3])
    const byBand=new Map<number,Path2D>(),shadow=new Path2D(), step=data.cell*.53
    const small=p.view.zoom<1.7
    for(const n of visible){
      const layer=Math.floor((n[2]-minY)/4)
      const shapes=byBand.get(layer)??new Path2D();byBand.set(layer,shapes)
      const corners=[flat(n[1]-step,n[2],n[3]-step),flat(n[1]+step,n[2],n[3]-step),flat(n[1]+step,n[2],n[3]+step),flat(n[1]-step,n[2],n[3]+step)]
      shapes.moveTo(corners[0][0],corners[0][1]);shadow.moveTo(corners[0][0],corners[0][1]+5)
      for(const [x,y] of corners.slice(1)){shapes.lineTo(x,y);shadow.lineTo(x,y+5)}
      shapes.closePath();shadow.closePath()
    }
    ctx.fillStyle='#070717';ctx.fill(shadow)
    const rgb=[1,3,5].map(i=>parseInt(roadColor.slice(i,i+2),16))
    for(const [band,shape] of [...byBand.entries()].sort((a,b)=>a[0]-b[0])){
      const bright=Math.min(30,Math.max(0,band)*2.0)
      ctx.fillStyle='rgb('+rgb.map(c=>Math.min(255,c+bright)).join(',')+')';ctx.fill(shape)
      if(!small){ctx.strokeStyle='#aaa0ff14';ctx.lineWidth=.35;ctx.stroke(shape)}
    }
    const projectedAreas=areas.flatMap(a=>a.shapes.map(shape=>({id:a.id,shape,holes:a.holes}))).sort((a,b)=>a.shape[0]-b.shape[0])
    const highlighted=new Set<string>(p.selected)
    const byId=new Map(rooms.map(r=>[r.id,r]))
    hitAreas.current=[]
    for(const {id,shape,holes} of projectedAreas){
      const [base,top,ring]=shape,area=new Path2D()
      const trace=(coords:[number,number][])=>{
        if(!coords.length)return
        const points=coords.map(([x,z])=>flat(x,base+.35,z))
        area.moveTo(...points[0]);for(const point of points.slice(1))area.lineTo(...point);area.closePath()
      }
      trace(ring);for(const [low,high,inner] of holes)if(low<=top&&high>=base)trace(inner)
      const focused=byId.get(id)?.node===focus,selected=highlighted.has(id)
      ctx.lineWidth=focused?1.65:selected?1.3:.85
      ctx.strokeStyle=focused?'#e9ddff':selected?'#c4b5fda3':'#ad9df75e'
      ctx.fillStyle=focused?'#d6c5ff28':selected?'#a78bfa22':'#a78bfa0c'
      ctx.fill(area,'evenodd');ctx.stroke(area)
      const point=byId.get(id);if(point)hitAreas.current.push({point,path:area})
    }
    if(route){
      ctx.lineJoin='round';ctx.lineCap='round'
      const walking=new Path2D()
      for(const l of route.legs){
        const a=data.nodes[l.from],b=data.nodes[l.to]
        if(a[0]!==p.floor||b[0]!==p.floor)continue
        const m=project.current(a),n=project.current(b)
        if(l.mode==='walk'){walking.moveTo(...m);walking.lineTo(...n)}
        else {ctx.save();ctx.strokeStyle=l.mode==='finalLift'?'#67e8f9':'#c4b5fd';ctx.lineWidth=2;ctx.setLineDash([6,6]);ctx.beginPath();ctx.moveTo(...m);ctx.lineTo(...n);ctx.stroke();ctx.restore()}
      }
      ctx.lineWidth=6;ctx.strokeStyle='#070716';ctx.stroke(walking)
      ctx.lineWidth=3;ctx.strokeStyle=color;ctx.stroke(walking)
    }
    const pin=(n:number,fill:string,label?:string,r=4)=>{
      const [x,y]=project.current(data.nodes[n]);ctx.beginPath();ctx.arc(x,y,r,0,TAU);ctx.fillStyle=fill;ctx.fill();ctx.strokeStyle='#0f0f23';ctx.lineWidth=1.5;ctx.stroke()
      if(label){ctx.font='600 12px system-ui,sans-serif';ctx.strokeStyle='#0f0f23';ctx.lineWidth=3;ctx.strokeText(label,x+8,y-5);ctx.fillStyle='#f5f2ff';ctx.fillText(label,x+8,y-5)}
    }
    for(const x of pins){
      if(x.kind==='room'||x.node===origin)continue
      const active=origin===x.node||focus===x.node
      const namedAnchor=x.floor===3&&(x.kind==='arrival'||x.kind==='exit')
      pin(x.node,x.kind==='arrival'?'#86efac':x.kind==='power'?'#fbbf24':x.kind==='exit'?'#fda4af':x.kind==='portal'?'#67e8f9':'#c4b5fd',
          active||namedAnchor?x.label:x.kind==='spawn' ? x.label.at(-1):undefined,active||namedAnchor?6:4)
    }
    const labelRows:{point:Point;left:number;top:number;width:number;height:number}[]=[]
    const traveled=new Set(route?.tasks.filter(t=>t.kind==='room'&&t.floor===p.floor).map(t=>t.id)??[])
    const rows=rooms.map((point,i)=>({point,i,xy:project.current(data.nodes[point.node])}))
    const occupancy:{left:number;top:number;width:number;height:number}[]=[]
    const visibleName=(x:number,y:number,width:number,height:number)=>x>=6&&y>=8&&x+width<w-7&&y+height<h-35&&
      !(x<115&&y<88)&&!(x+width>w-57&&y>h-190)&&
      !occupancy.some(a=>x<a.left+a.width+2&&x+width+2>a.left&&y<a.top+a.height+3&&y+height+3>a.top)
    for(const {point,i,xy:[x,y]} of rows.sort((a,b)=>Number(b.point.node===focus)-Number(a.point.node===focus)||Number(highlighted.has(b.point.id))-Number(highlighted.has(a.point.id))||a.xy[1]-b.xy[1])){
      if(x<-4||y<-4||x>w+4||y>h+4)continue
      const active=point.node===focus,selected=highlighted.has(point.id)||traveled.has(point.id)
      const text=point.label, index=String(i+1).padStart(2,'0')
      ctx.font='600 11px system-ui,sans-serif'
      const textW=ctx.measureText(text).width+12,labelH=20
      const anchors=[[x+9,y-11],[x-textW-9,y-11],[x+10,y-32],[x-textW-9,y+9],[x+10,y+9]]
      const at=(p.roomNames||active)?anchors.find(([left,top])=>visibleName(left,top,textW,labelH)):undefined
      pin(point.node,point.key?'#fcd99a':selected?'#e5d7ff':'#ae9ae7',undefined,active?5:3)
      if(at){
        const [left,top]=at;const box={point,left,top,width:textW,height:labelH}
        occupancy.push(box);labelRows.push(box)
        ctx.lineWidth=.7;ctx.strokeStyle='#d8c8ff7d';ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(left>x?left:left+textW,top+labelH/2);ctx.stroke()
        ctx.fillStyle=active?'#54467d':'#17132bef';ctx.fillRect(left,top,textW,labelH)
        ctx.strokeRect(left+.5,top+.5,textW-1,labelH-1)
        ctx.font='600 11px system-ui,sans-serif';ctx.fillStyle='#fbf8ff';ctx.fillText(text,left+6,top+14)
      }else{
        ctx.font='700 9px system-ui,sans-serif';ctx.lineWidth=2.5;ctx.strokeStyle='#111027';ctx.strokeText(index,x+4,y-3);ctx.fillStyle='#dfd1ff';ctx.fillText(index,x+4,y-3)
      }
    }
    labels.current=labelRows
    if(origin!==undefined&&data.nodes[origin]?.[0]===p.floor)pin(origin,'#86efac','当前',6)
    if(focus!==undefined&&data.nodes[focus]?.[0]===p.floor)pin(focus,color,undefined,7)
  }
  const draw=()=>{if(frame.current)return; frame.current=requestAnimationFrame(()=>{frame.current=0;render.current()})}
  useEffect(()=>{
    const capture=(rect:DOMRectReadOnly)=>{size.current=[rect.width,rect.height];draw()}
    const observer=new ResizeObserver(entries=>capture(entries[0].contentRect))
    if(canvas.current){observer.observe(canvas.current);capture(canvas.current.getBoundingClientRect())}
    const onVisible=()=>{if(!document.hidden)draw()}
    document.addEventListener('visibilitychange',onVisible)
    return()=>{observer.disconnect();document.removeEventListener('visibilitychange',onVisible);cancelAnimationFrame(frame.current);frame.current=0}
  },[])
  useEffect(draw)
  const drag=useRef<{x:number,y:number,view:MapView,pointer:number}|null>(null)
  const nearest=(x:number,y:number)=>{
    if(!canvas.current)return
    const b=canvas.current.getBoundingClientRect()
    const bx=x-b.x,by=y-b.y
    const clicked=labels.current.find(r=>bx>=r.left&&bx<=r.left+r.width&&by>=r.top&&by<=r.top+r.height)
    if(clicked){p.onPoint(clicked.point);return}
    let d=18,winner:Point|undefined
    for(const pin of [...pins,...rooms]){const [cx,cy]=project.current(p.data.nodes[pin.node]),n=Math.hypot(cx-(x-b.x),cy-(y-b.y));if(n<d){d=n;winner=pin}}
    if(winner){p.onPoint(winner);return}
    const ctx=canvas.current.getContext('2d')
    if(ctx){
      ctx.save();ctx.resetTransform()
      const hit=[...hitAreas.current].reverse().find(a=>ctx.isPointInPath(a.path,bx,by,'evenodd'))
      ctx.restore()
      if(hit)p.onPoint(hit.point)
    }
  }
  return <canvas ref={canvas} aria-label="可旋转的黑水基地地图，标有区域边界和编号。可通过区域列表查看完整名称。" role="img"
    onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);drag.current={x:e.clientX,y:e.clientY,pointer:e.pointerId,view:p.view}}}
    onPointerMove={e=>{const d=drag.current;if(d&&e.pointerId===d.pointer)p.onView({...d.view,panX:d.view.panX+e.clientX-d.x,panY:d.view.panY+e.clientY-d.y})}}
    onPointerUp={e=>{const d=drag.current;drag.current=null;if(d&&Math.hypot(e.clientX-d.x,e.clientY-d.y)<5)nearest(e.clientX,e.clientY)}}
    onPointerCancel={()=>{drag.current=null}}
    onWheel={e=>{if(e.ctrlKey)return;p.onView({...p.view,zoom:Math.max(.6,Math.min(3,p.view.zoom-e.deltaY*.001))})}}
  />
}
