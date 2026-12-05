import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowDownToLine, CreditCard, DoorOpen, Flag, MapPin, Package, Zap } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { MapData, Floor, Point, Route, Node } from '@/lib/types'

export type MapView={angle:number,zoom:number,panX:number,panY:number}
export type MapLevel='main'|'lower'
export const DEFAULT_VIEW:MapView={angle:0,zoom:1,panX:0,panY:0}
export const LOWER_HEIGHT=1685
export const onLevel=(n:Node,f:Floor,level:MapLevel)=>n[0]===f&&(f!==3||(level==='lower')===(n[2]<LOWER_HEIGHT))
type Props={data:MapData,floor:Floor,level:MapLevel,view:MapView,route?:Route,color?:string,roadColor?:string,names?:boolean,spawn?:string,selected?:string[],selecting?:boolean,origin?:number,focus?:number,fitRoute?:boolean,compact?:boolean,onView:(view:MapView)=>void,onPoint?:(point:Point)=>void}
type XY=[number,number]
const rounded=(x:number)=>Math.round(x*100)/100
const ringPath=(ring:XY[], project:(x:number,z:number)=>XY)=>ring.map(([x,z],i)=>(i?'L':'M')+project(x,z).map(rounded).join(',')).join('')+'Z'
export function TacticalMap(p:Props){
  const {data,floor,level,view,route,fitRoute,compact}=p
  const svg=useRef<SVGSVGElement>(null),[size,setSize]=useState({w:0,h:0})
  const drag=useRef<{x:number,y:number,view:MapView,moved:boolean}|null>(null), suppress=useRef(false)
  useEffect(()=>{
    const el=svg.current;if(!el)return
    const ob=new ResizeObserver(([e])=>setSize({w:e.contentRect.width,h:e.contentRect.height}))
    ob.observe(el);return ()=>ob.disconnect()
  },[])
  useEffect(()=>{
    const el=svg.current;if(!el)return
    const scroll=(e:WheelEvent)=>{if(e.ctrlKey)return;e.preventDefault();zoom(e.deltaY<0?.18:-.18)}
    const zoom=(delta:number)=>p.onView({...view,zoom:Math.max(.65,Math.min(4,view.zoom+delta))})
    el.addEventListener('wheel',scroll,{passive:false});return ()=>el.removeEventListener('wheel',scroll)
  },[p.onView,view])
  const rendered=useMemo(()=>{
    const rows=new Map<number,number[]>(), nodes:Node[]=[]
    for(const n of data.nodes){
      if(!onLevel(n,floor,level))continue
      nodes.push(n)
      const [,, ,z]=n,x=n[1],row=rows.get(z)??[]
      row.push(x);rows.set(z,row)
    }
    const tiles:[number,number,number][]=[]
    for(const [z,row] of rows){
      const ordered=[...new Set(row)].sort((a,b)=>a-b)
      let start=ordered[0],end=start
      for(const x of ordered.slice(1)){if(x-end>data.cell+.01){tiles.push([start,end,z]);start=x}end=x}
      tiles.push([start,end,z])
    }
    const points=data.points.filter(x=>onLevel(data.nodes[x.node],floor,level))
    const rooms=(data.areas??[]).filter(x=>x.floor===floor).map(a=>({...a,
      shapes:a.shapes.filter(s=>floor!==3||(level==='lower')===(s[0]<LOWER_HEIGHT)),
    })).filter(x=>x.shapes.length)
    return {nodes,tiles,points,rooms}
  },[data,floor,level])
  const visibleLegs=useMemo(()=>(route?.legs??[]).filter(l=>onLevel(data.nodes[l.from],floor,level)&&onLevel(data.nodes[l.to],floor,level)),[data,route,floor,level])
  const planned=useMemo(()=>new Set(route?.tasks.filter(t=>t.kind==='room').map(t=>t.id)??[]),[route])
  const {w,h}=size,rad=view.angle*Math.PI/180,c=Math.cos(rad),s=Math.sin(rad)
  // Z points east and the projection is orthographic. No height displacement is
  // applied to room boundaries, targets, click areas, or walk lines.
  const rot=(x:number,z:number):XY=>[z*c-x*s,z*s+x*c]
  const box=useMemo(()=>{
    const nodes=(fitRoute?[
      ...visibleLegs.flatMap(l=>[data.nodes[l.from],data.nodes[l.to]]),
      ...(route?.tasks??[]).map(t=>data.nodes[t.node]).filter(n=>onLevel(n,floor,level)),
      ...(p.origin!==undefined&&onLevel(data.nodes[p.origin],floor,level)?[data.nodes[p.origin]]:[]),
      ...rendered.rooms.filter(a=>planned.has(a.id)).flatMap(a=>a.shapes.flatMap(([y,,ring])=>ring.map(([x,z])=>[floor,x,y,z] as Node))),
    ]:[])
    const source=nodes.length>1?nodes:rendered.nodes
    let lx=Infinity,ly=Infinity,hx=-Infinity,hy=-Infinity
    for(const n of source){const [x,y]=rot(n[1],n[3]);lx=Math.min(lx,x);ly=Math.min(ly,y);hx=Math.max(hx,x);hy=Math.max(hy,y)}
    return {x:(lx+hx)/2||0,y:(ly+hy)/2||0,w:Math.max(hx-lx+data.cell,14),h:Math.max(hy-ly+data.cell,14)}
  },[data,floor,level,rendered,route,visibleLegs,planned,fitRoute,c,s,p.origin])
  const pad=compact?22:36, scale=Math.max(.1,Math.min((w-2*pad)/box.w,(h-2*pad)/box.h))*view.zoom
  const project=(x:number,z:number):XY=>{const [a,b]=rot(x,z);return [w/2+view.panX+(a-box.x)*scale,h/2+view.panY+(b-box.y)*scale]}
  const px=(n:Node)=>project(n[1],n[3])
  const pointById=new Map(rendered.points.map(q=>[q.id,q]))
  const selected=new Set(p.selected??[])
  const steps=route?.tasks.filter(t=>t.floor===floor&&onLevel(data.nodes[t.node],floor,level))??[]
  const markers:{step:number;root:XY;position:XY}[]=[]
  if(compact)steps.forEach((t,i)=>{
    if(t.kind!=='room')return
    const root=px(data.nodes[t.node]),[x,y]=root
    const options:XY[]=[[x,y],[x+13,y],[x-13,y],[x,y+12],[x,y-12],[x+13,y+12],[x-13,y-12],[x+25,y],[x-25,y]]
    const position=options.find(([a,b])=>a>=10&&b>=10&&a<=w-10&&b<=h-10&&markers.every(m=>Math.hypot(a-m.position[0],b-m.position[1])>=16))
    if(position)markers.push({step:i+1,root,position})
  })
  const rankedPins=rendered.points.filter(q=>q.kind==='room'?
    !compact&&(q.loot||q.key||p.names):
    !compact&&['card','lift','spawn','arrival','power','portal','exit'].includes(q.kind))
  const priority=(q:Point)=>q.kind==='spawn'?0:q.key||q.kind==='card'?1:q.kind==='room'?3:2
  const visiblePins:{q:Point;root:XY;at:XY}[]=[]
  for(const q of rankedPins.sort((a,b)=>priority(a)-priority(b))){
    const root=px(data.nodes[q.node]),[x,y]=root
    if(x<0||x>w||y<0||y>h)continue
    const useOffsets=q.kind!=='room'||q.key||selected.has(q.id)||p.names
    const offsets=useOffsets?[[0,0],[0,-25],[25,0],[-25,0],[0,25],[18,-18],[-18,-18],[18,18],[-18,18],[0,-51],[51,0],[-51,0],[0,51]]:[[0,0]]
    const at=offsets.map(([dx,dy])=>[x+dx,y+dy] as XY)
      .find(([a,b])=>a>=13&&a<=w-13&&b>=13&&b<=h-13&&visiblePins.every(v=>Math.max(Math.abs(a-v.at[0]),Math.abs(b-v.at[1]))>=24))
    if(at)visiblePins.push({q,root,at})
  }
  const walk=visibleLegs.filter(l=>l.mode==='walk').map(l=>'M'+px(data.nodes[l.from]).map(rounded)+'L'+px(data.nodes[l.to]).map(rounded)).join('')
  const tilePath=useMemo(()=>{
    const d=data.cell*.505
    return rendered.tiles.map(([a,b,z])=>ringPath([[a-d,z-d],[b+d,z-d],[b+d,z+d],[a-d,z+d]],project)).join('')
  },[rendered.tiles,data.cell,w,h,scale,c,s,box.x,box.y,view.panX,view.panY])
  function choose(q:Point){if(!suppress.current)p.onPoint?.(q)}
  const iconFor=(q:Point)=>q.key||q.kind==='card'?CreditCard:q.kind==='lift'?ArrowDownToLine:q.kind==='exit'?DoorOpen:q.kind==='power'?Zap:q.kind==='arrival'?Flag:q.loot?Package:MapPin
  return <div role="region" aria-label={(compact?'小窗':'黑水基地')+'地图'} className="relative size-full overflow-hidden bg-muted">
    <svg ref={svg} data-testid={compact?'overlay-map':'tactical-map'} viewBox={`0 0 ${w||1} ${h||1}`} className="absolute inset-0 size-full touch-none select-none active:cursor-grabbing" aria-label="可拖动的平面地图"
      onPointerDown={e=>{if(e.button!==0)return;suppress.current=false;drag.current={x:e.clientX,y:e.clientY,view,moved:false}}}
      onPointerMove={e=>{const d=drag.current;if(!d||!(e.buttons&1))return;const x=e.clientX-d.x,y=e.clientY-d.y;if(!d.moved&&Math.hypot(x,y)<5)return;d.moved=true;suppress.current=true;e.currentTarget.setPointerCapture(e.pointerId);p.onView({...d.view,panX:d.view.panX+x,panY:d.view.panY+y})}}
      onPointerUp={()=>{drag.current=null}}
      onPointerCancel={()=>{drag.current=null}}>
      <path d={tilePath} fill={p.roadColor??'#bdbdbd'}/>
      {rendered.rooms.map(a=>{
        const q=pointById.get(a.id), active=selected.has(a.id)||planned.has(a.id),focused=q&&p.focus===q.node
        const interactive=p.selecting&&q
      return <path key={a.id} role={interactive?'button':undefined} tabIndex={interactive?0:undefined}
          aria-label={interactive?'地图区域：'+q.label:undefined} aria-pressed={interactive?active:undefined} onKeyDown={e=>{if(interactive&&(e.key==='Enter'||e.key===' ')){e.preventDefault();p.onPoint?.(q)}}}
          data-room={a.id} d={a.shapes.map(([base,top,ring])=>ringPath(ring,project)+a.holes.filter(([low,high])=>low<=top&&high>=base).map(h=>ringPath(h[2],project)).join('')).join('')}
          fill={active?'#a3a3a3':'#fafafa'} fillOpacity={active?.62:compact?.02:.14} fillRule="evenodd"
          stroke={active||focused?'#262626':compact?'#a3a3a3':'#737373'} strokeDasharray={active||focused?undefined:'3 2'} strokeWidth={active||focused?1.6:1}
          className={interactive?'cursor-pointer hover:fill-neutral-300 focus-visible:stroke-black focus-visible:stroke-[3px]':''} onClick={()=>q&&choose(q)} />
      })}
      <g fill="none" strokeLinecap="round" strokeLinejoin="round" pointerEvents="none">
        <path d={walk} stroke="#fff" strokeWidth={compact?6:7}/>
        <path data-route-line d={walk} stroke={p.color??'#171717'} strokeWidth={compact?2.8:3.7}/>
        {visibleLegs.filter(l=>l.mode!=='walk').map((l,i)=><line key={i} x1={px(data.nodes[l.from])[0]} y1={px(data.nodes[l.from])[1]} x2={px(data.nodes[l.to])[0]} y2={px(data.nodes[l.to])[1]} stroke="#171717" strokeWidth={2.6} strokeDasharray="4 5"/>)}
      </g>
      {p.origin!==undefined&&onLevel(data.nodes[p.origin],floor,level)&&<circle cx={px(data.nodes[p.origin])[0]} cy={px(data.nodes[p.origin])[1]} r={5} fill="#fff" stroke="#171717" strokeWidth={2.5}><title>当前位置</title></circle>}
      {visiblePins.filter(v=>v.root[0]!==v.at[0]||v.root[1]!==v.at[1]).map(({q,at,root})=><g key={q.id} pointerEvents="none">
        <line x1={root[0]} y1={root[1]} x2={at[0]} y2={at[1]} stroke="#737373" strokeWidth={1}/>
        <circle cx={root[0]} cy={root[1]} r={2} fill="#262626"/>
      </g>)}
      {markers.map(({step,root,position:[x,y]})=><g key={step} pointerEvents="none">
        <line x1={root[0]} y1={root[1]} x2={x} y2={y} stroke="#171717"/>
        <circle cx={x} cy={y} r={7.3} fill="#171717" stroke="#fff" strokeWidth={1.4}/>
        <text x={x} y={y+.2} dominantBaseline="central" textAnchor="middle" fontWeight={700} fontSize={8.4} fill="#fff">{step}</text>
      </g>)}
      {compact&&steps.filter(t=>t.kind!=='room').map((t,i)=><circle key={t.id+':'+i} cx={px(data.nodes[t.node])[0]} cy={px(data.nodes[t.node])[1]} r={3.4} fill="#171717" stroke="#fff" strokeWidth={1.5}><title>{t.label}</title></circle>)}
    </svg>
    {visiblePins.map(({q,at:[x,y]})=>{
      const Icon=iconFor(q)
      const marked=selected.has(q.id)||planned.has(q.id)||p.spawn===q.id, focused=p.focus===q.node
      return <Button key={q.id} type="button" size="icon-xs" variant={marked||focused?'default':'outline'}
        tabIndex={0} aria-label={q.label+(q.key?' · 卡房':'')} aria-pressed={q.kind==='room'&&p.selecting||q.kind==='spawn'&&p.spawn!==undefined?marked:undefined}
        title={q.label+(q.key?' · 卡房':'')} className="absolute size-6 -translate-x-1/2 -translate-y-1/2 rounded-md shadow-none"
        style={{left:x,top:y}} onClick={()=>choose(q)}>
        {q.kind==='spawn'?<span className="text-xs font-semibold tabular-nums">{q.label.match(/\d+$/)?.[0]??'•'}</span>:<Icon className="size-3.5"/>}
        {p.names&&<span className="pointer-events-none absolute top-6 left-1/2 -translate-x-1/2 rounded bg-background px-1 text-[10px] leading-4 text-foreground">{q.label}</span>}
      </Button>
    })}
  </div>
}
