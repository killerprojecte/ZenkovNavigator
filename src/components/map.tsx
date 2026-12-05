import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowDownToLine, DoorOpen, Flag, MapPin, Package, Zap } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { TerrainView } from '@/components/terrain'
import type { Picker, RoomCells, Road } from '@/components/terrain'
import type { MapData, Floor, Point, Route, Node } from '@/lib/types'

export type MapView={angle:number,tilt:number,zoom:number,panX:number,panY:number}
export type MapLevel='main'|'lower'
export const DEFAULT_VIEW:MapView={angle:-12,tilt:29,zoom:1,panX:0,panY:0}
export const LOWER_HEIGHT=1685
export const onLevel=(n:Node,f:Floor,level:MapLevel)=>n[0]===f&&(f!==3||(level==='lower')===(n[2]<LOWER_HEIGHT))
export const KEY_ICON=import.meta.env.BASE_URL+'markers/PointIconZenkovKey.png'
type Props={data:MapData,floor:Floor,level:MapLevel,ceiling?:number,view:MapView,route?:Route,color?:string,roadColor?:string,names?:boolean,spawn?:string,selected?:string[],selecting?:boolean,locating?:boolean,origin?:number,focus?:number,fitRoute?:boolean,compact?:boolean,onView:(view:MapView)=>void,onPoint?:(point:Point)=>void}
type XY=[number,number]
const rounded=(x:number)=>Math.round(x*100)/100
export function TacticalMap(p:Props){
  const {data,floor,level,view,route,fitRoute,compact}=p
  const ceiling=p.ceiling??2200
  const svg=useRef<SVGSVGElement>(null),[size,setSize]=useState({w:0,h:0}),[gpu,setGPU]=useState(false)
  const picker=useRef<Picker|null>(null)
  const drag=useRef<{x:number,y:number,view:MapView,moved:boolean}|null>(null)
  useEffect(()=>{
    const el=svg.current;if(!el)return
    const ob=new ResizeObserver(([e])=>setSize({w:e.contentRect.width,h:e.contentRect.height}))
    ob.observe(el);return ()=>ob.disconnect()
  },[])
  useEffect(()=>{
    const el=svg.current;if(!el)return
    const scroll=(e:WheelEvent)=>{if(e.ctrlKey)return;e.preventDefault();p.onView({...view,zoom:Math.max(.65,Math.min(4,view.zoom+(e.deltaY<0?.18:-.18)))})}
    el.addEventListener('wheel',scroll,{passive:false});return ()=>el.removeEventListener('wheel',scroll)
  },[p.onView,view])
  const nodes=useMemo(()=>data.nodes.filter(n=>onLevel(n,floor,level)&&n[2]<=ceiling),[data,floor,level,ceiling])
  const points=useMemo(()=>data.points.filter(x=>onLevel(data.nodes[x.node],floor,level)&&data.nodes[x.node][2]<=ceiling),[data,floor,level,ceiling])
  const byId=useMemo(()=>new Map(points.map(q=>[q.id,q])),[points])
  const rooms=useMemo<RoomCells[]>(()=>points.filter(p=>p.kind==='room').map(p=>({
    id:p.id,nodes:(data.roomCells?.[p.id]??[p.node]).map(i=>data.nodes[i]).filter(n=>onLevel(n,floor,level)&&n[2]<=ceiling)
  })),[data,floor,level,points,ceiling])
  const pathLegs=useMemo(()=>(route?.legs??[]).filter(l=>onLevel(data.nodes[l.from],floor,level)&&onLevel(data.nodes[l.to],floor,level)),[data,route,floor,level])
  const segments=useMemo<Road[]>(()=>pathLegs.filter(l=>l.mode==='walk').map(l=>[data.nodes[l.from],data.nodes[l.to]]),[data,pathLegs])
  const planned=useMemo(()=>new Set(route?.tasks.filter(t=>t.kind==='room').map(t=>t.id)??[]),[route])
  const selected=useMemo(()=>new Set(p.selected??[]),[p.selected])
  const marked=useMemo(()=>new Set([...selected,...planned]),[selected,planned])
  const {w,h}=size,rad=view.angle*Math.PI/180,c=Math.cos(rad),s=Math.sin(rad)
  // Orthographic three-dimensional camera. Tilt shows real wall elevation
  // without making room boundaries into floating perspective polygons.
  const pitch=view.tilt*Math.PI/180,ct=Math.cos(pitch),st=Math.sin(pitch)
  const centerHeight=nodes[0]?.[2]??0
  const coord=(x:number,y:number,z:number):XY=>[z*c-x*s,(z*s+x*c)*ct-(y-centerHeight)*st]
  const box=useMemo(()=>{
    const targets=fitRoute?[
      ...pathLegs.flatMap(l=>[data.nodes[l.from],data.nodes[l.to]]),
      ...(route?.tasks??[]).map(t=>data.nodes[t.node]).filter(n=>onLevel(n,floor,level)),
      ...(p.origin!==undefined&&onLevel(data.nodes[p.origin],floor,level)?[data.nodes[p.origin]]:[]),
      ...rooms.filter(a=>planned.has(a.id)).flatMap(a=>a.nodes),
    ]:[]
    let lx=Infinity,ly=Infinity,hx=-Infinity,hy=-Infinity
    const include=(x:number,y:number,z:number)=>{const [a,b]=coord(x,y,z);lx=Math.min(lx,a);ly=Math.min(ly,b);hx=Math.max(hx,a);hy=Math.max(hy,b)}
    for(const n of targets.length>1?targets:nodes)include(n[1],n[2],n[3])
    if(targets.length<=1)for(const m of data.terrain?.[floor]??[])for(const [x,y,z] of m.positions)
      if(y<=ceiling&&(floor!==3||(y<LOWER_HEIGHT)===(level==='lower')))include(x,y,z)
    if(!Number.isFinite(lx))return {x:0,y:0,w:1,h:1}
    return {x:(lx+hx)/2,y:(ly+hy)/2,w:Math.max(hx-lx+data.cell,14),h:Math.max(hy-ly+data.cell,14)}
  },[data,floor,level,ceiling,nodes,route,pathLegs,rooms,planned,fitRoute,c,s,ct,st,centerHeight,p.origin])
  const pad=compact?22:30, scale=Math.max(.1,Math.min((w-2*pad)/box.w,(h-2*pad)/box.h))*view.zoom
  const centerX=box.x-view.panX/scale,centerY=box.y-view.panY/scale
  const project=(x:number,y:number,z:number):XY=>{const [a,b]=coord(x,y,z);return [w/2+(a-centerX)*scale,h/2+(b-centerY)*scale]}
  const px=(n:Node)=>project(n[1],n[2],n[3])
  const camera=useMemo(()=>({w,h,scale,c,s,ct,st,x:centerX,y:centerY,height:centerHeight,ceiling}),[w,h,scale,c,s,ct,st,centerX,centerY,centerHeight,ceiling])
  const steps=route?.tasks.filter(t=>onLevel(data.nodes[t.node],floor,level))??[]
  const markers:{step:number;root:XY;position:XY}[]=[]
  if(compact)steps.forEach((t,i)=>{
    if(t.kind!=='room')return
    const root=px(data.nodes[t.node]),[x,y]=root
    const options:XY[]=[[x,y],[x+13,y],[x-13,y],[x,y+12],[x,y-12],[x+13,y+12],[x-13,y-12],[x+25,y],[x-25,y]]
    const position=options.find(([a,b])=>a>=10&&b>=10&&a<=w-10&&b<=h-10&&markers.every(m=>Math.hypot(a-m.position[0],b-m.position[1])>=16))
    if(position)markers.push({step:i+1,root,position})
  })
  const rankedPins=points.filter(q=>q.kind==='room'? !compact&&(q.loot||q.key||p.names||marked.has(q.id)):
    !compact&&['card','lift','spawn','arrival','power','portal','exit'].includes(q.kind))
  const priority=(q:Point)=>q.kind==='spawn'?0:q.key||q.kind==='card'?1:q.kind==='room'?3:2
  const pins:{q:Point;root:XY;at:XY}[]=[]
  for(const q of rankedPins.sort((a,b)=>priority(a)-priority(b))){
    const root=px(data.nodes[q.node]),[x,y]=root
    if(x<0||x>w||y<0||y>h)continue
    const offsets=q.kind!=='room'||q.key||marked.has(q.id)||p.names?[[0,0],[0,-25],[25,0],[-25,0],[0,25],[18,-18],[-18,-18],[18,18],[-18,18],[0,-51],[51,0],[-51,0],[0,51]]:[[0,0]]
    const at=offsets.map(([dx,dy])=>[x+dx,y+dy] as XY)
      .find(([a,b])=>a>=13&&a<=w-13&&b>=13&&b<=h-13&&pins.every(v=>Math.max(Math.abs(a-v.at[0]),Math.abs(b-v.at[1]))>=24))
    if(at)pins.push({q,root,at})
  }
  let walk='',last=-1
  for(const l of pathLegs){
    if(l.mode!=='walk'){last=-1;continue}
    if(last!==l.from)walk+='M'+px(data.nodes[l.from]).map(rounded)
    walk+='L'+px(data.nodes[l.to]).map(rounded);last=l.to
  }
  // Software fallback retains the original triangular geometry and depth order
  // rather than covering the floor with rectangular region outlines.
  const fallback=useMemo(()=>{
    if(gpu)return []
    return (data.terrain?.[floor]??[]).flatMap(m=>m.triangles.map(t=>{
      const v=t.map(i=>m.positions[i])
      const height=v.reduce((s,p)=>s+p[1],0)/3
      if(height>ceiling||floor===3&&(height<LOWER_HEIGHT)!==(level==='lower'))return null
      const depth=v.reduce((total,[x,y,z])=>total+(z*s+x*c)*st+(y-centerHeight)*ct,0)
      const vertical=Math.abs(v[0][1]-v[1][1])+Math.abs(v[0][1]-v[2][1])>.8
      return {v,depth,color:m.kind==='building'?(vertical?'#a3a3a3':'#d0d0d0'):m.kind==='rail'?'#666':vertical?'#525252':p.roadColor??'#737373'}
    }).filter(t=>t!==null)).sort((a,b)=>a.depth-b.depth)
  },[data,floor,level,gpu,ceiling,centerHeight,ct,st,c,s,p.roadColor])
  function pointerPick(e:React.PointerEvent<SVGSVGElement>){
    if(!p.onPoint||(!p.selecting&&!p.locating)||e.button!==0)return
    const bounds=e.currentTarget.getBoundingClientRect(), x=e.clientX-bounds.left,y=e.clientY-bounds.top
    let id=picker.current?.(x,y)
    if(!gpu){
      // Match individual height-bearing selection cells in fallback.
      let bestDepth=-Infinity
      for(const r of rooms)for(const n of r.nodes){
        const [a,b]=px(n)
        const d=(n[3]*s+n[1]*c)*st+(n[2]-centerHeight)*ct
        if(Math.abs(a-x)<=scale*data.cell*.65&&Math.abs(b-y)<=scale*data.cell*.65&&d>bestDepth){bestDepth=d;id=r.id}
      }
    }
    const q=id&&byId.get(id);if(q)p.onPoint(q)
  }
  const iconFor=(q:Point)=>q.kind==='lift'?ArrowDownToLine:q.kind==='exit'?DoorOpen:q.kind==='power'?Zap:q.kind==='arrival'?Flag:q.loot?Package:MapPin
  return <div role="region" aria-label={(compact?'小窗':'黑水基地')+'地图'} className="relative size-full overflow-hidden bg-muted">
    {data.terrain&&<TerrainView meshes={data.terrain[floor]} camera={camera} floor={floor} lower={level==='lower'} road={p.roadColor??'#737373'} rooms={rooms} marked={marked} cell={data.cell} pick={picker} onReady={setGPU} segments={segments} routeColor={p.color??'#171717'}/>}
    <svg ref={svg} data-testid={compact?'overlay-map':'tactical-map'} data-model={gpu?'3d':'software'} viewBox={`0 0 ${w||1} ${h||1}`} className="absolute inset-0 size-full touch-none select-none active:cursor-grabbing" aria-label="可拖动的立体地图"
      onPointerDown={e=>{if(e.button!==0)return;drag.current={x:e.clientX,y:e.clientY,view,moved:false}}}
      onPointerMove={e=>{const d=drag.current;if(!d||!(e.buttons&1))return;const x=e.clientX-d.x,y=e.clientY-d.y;if(!d.moved&&Math.hypot(x,y)<5)return;d.moved=true;e.currentTarget.setPointerCapture(e.pointerId);p.onView({...d.view,panX:d.view.panX+x,panY:d.view.panY+y})}}
      onPointerUp={e=>{if(drag.current&&!drag.current.moved)pointerPick(e);drag.current=null}}
      onPointerCancel={()=>{drag.current=null}}>
      {!gpu&&<g pointerEvents="none">{fallback.map(({v,color},i)=><path key={i} fill={color} d={'M'+v.map(pos=>project(...pos).map(rounded).join(',')).join('L')+'Z'}/>)}</g>}
      {rooms.map(r=>{
        const point=byId.get(r.id)!,[x,y]=px(data.nodes[point.node])
        return <circle key={r.id} data-room={r.id} cx={x} cy={y} r={8} role={p.selecting?'button':undefined} tabIndex={p.selecting?0:undefined}
          aria-label={p.selecting?'地图区域：'+point.label:undefined} aria-pressed={p.selecting?marked.has(r.id):undefined}
          onKeyDown={e=>{if(p.selecting&&(e.key==='Enter'||e.key===' ')){e.preventDefault();p.onPoint?.(point)}}}
          fill="transparent" stroke={!gpu&&marked.has(r.id)?'#fafafa':'transparent'} strokeWidth={1.5}
          className="focus-visible:stroke-foreground focus-visible:outline-none" style={{pointerEvents:'none'}}/>
      })}
      <g fill="none" strokeLinecap="round" strokeLinejoin="round" pointerEvents="none">
        {!gpu&&<path d={walk} stroke="#fff" strokeWidth={compact?5.5:6.3}/>}
        <path data-route-line d={walk} stroke={p.color??'#171717'} opacity={gpu?(compact?.24:0):1} strokeDasharray={gpu?'2 4':undefined} strokeWidth={compact?2.4:3.0}/>
        {pathLegs.filter(l=>l.mode==='gate').map((l,i)=><line key={i} x1={px(data.nodes[l.from])[0]} y1={px(data.nodes[l.from])[1]} x2={px(data.nodes[l.to])[0]} y2={px(data.nodes[l.to])[1]} stroke="#fafafa" strokeWidth={2.7} strokeDasharray="4 5"/>)}
      </g>
      {p.origin!==undefined&&onLevel(data.nodes[p.origin],floor,level)&&<circle cx={px(data.nodes[p.origin])[0]} cy={px(data.nodes[p.origin])[1]} r={5} fill="#fff" stroke="#171717" strokeWidth={2.5}><title>当前位置</title></circle>}
      {pins.filter(v=>v.root[0]!==v.at[0]||v.root[1]!==v.at[1]).map(({q,at,root})=><g key={q.id} pointerEvents="none">
        <line x1={root[0]} y1={root[1]} x2={at[0]} y2={at[1]} stroke="#5c5c5c" strokeWidth={1}/>
        <circle cx={root[0]} cy={root[1]} r={2} fill="#191919" stroke="#fff" strokeWidth={.7}/>
      </g>)}
      {markers.map(({step,root,position:[x,y]})=><g key={step} pointerEvents="none">
        <line x1={root[0]} y1={root[1]} x2={x} y2={y} stroke="#171717"/>
        <circle cx={x} cy={y} r={7.3} fill="#171717" stroke="#fff" strokeWidth={1.4}/>
        <text x={x} y={y+.2} dominantBaseline="central" textAnchor="middle" fontWeight={700} fontSize={8.4} fill="#fff">{step}</text>
      </g>)}
      {compact&&steps.filter(t=>t.kind!=='room').map((t,i)=><circle key={t.id+':'+i} cx={px(data.nodes[t.node])[0]} cy={px(data.nodes[t.node])[1]} r={3.4} fill="#171717" stroke="#fff" strokeWidth={1.5}><title>{t.label}</title></circle>)}
    </svg>
    {pins.map(({q,at:[x,y]})=>{
      const Icon=iconFor(q), card=q.key||q.kind==='card', active=marked.has(q.id)||p.spawn===q.id||p.focus===q.node
      return <Button key={q.id} type="button" size="icon-xs" variant={active?'default':'outline'}
        aria-label={q.label+(q.key?' · 卡房':'')} aria-pressed={q.kind==='room'&&p.selecting||q.kind==='spawn'&&p.spawn!==undefined?marked.has(q.id)||p.spawn===q.id:undefined}
        title={q.label+(q.key?' · 卡房':'')} className="absolute size-6 -translate-x-1/2 -translate-y-1/2 rounded-md shadow-none"
        style={{left:x,top:y}} onClick={()=>p.onPoint?.(q)}>
        {q.kind==='spawn'?<span className="text-xs font-semibold tabular-nums">{q.label.match(/\d+$/)?.[0]??'•'}</span>:card?<img alt="" src={KEY_ICON} className="size-5"/>:<Icon className="size-3.5"/>}
        {p.names&&<span className="pointer-events-none absolute top-6 left-1/2 -translate-x-1/2 rounded bg-background px-1 text-[10px] leading-4 text-foreground">{q.label}</span>}
      </Button>
    })}
  </div>
}
