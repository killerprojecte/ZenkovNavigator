import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ArrowDownToLine, DoorOpen, Flag, MapPin, Orbit, Zap } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { TerrainView } from '@/components/terrain'
import type { SurfaceMark } from '@/components/surface-marks'
import type { CursorSource } from '@/lib/route-playback'
import type { Picker, RoomCells, Road } from '@/components/terrain'
import { directionalArrows, numberedTasks, previewRouteStage, previewTrailColor, routeOutline, segmentColor, transferStrokes, walkStrokes } from '@/lib/route-ink'
import type { MapData, Floor, Point, Route, Node } from '@/lib/types'

import { dragView, pinchView } from '@/lib/map-gestures'
import type { MapView, XY as TouchPoint } from '@/lib/map-gestures'
export type { MapView } from '@/lib/map-gestures'
export { MIN_TILT, MAX_TILT } from '@/lib/map-gestures'
export type MapLevel='main'|'lower'
export const DEFAULT_VIEW:MapView={angle:0,tilt:29,zoom:1,panX:0,panY:0}
export const LOWER_HEIGHT=1685
export const onLevel=(n:Node,f:Floor,level:MapLevel)=>n[0]===f&&(f!==3||(level==='lower')===(n[2]<LOWER_HEIGHT))
const marker=(file:string)=>import.meta.env.BASE_URL+'markers/'+file
export const KEY_ICON=marker('PointIconZenkovKey.png')
export const EXIT_ICON=marker('PointIconEvacuate.png')
export const PORTAL_ICON=marker('Zenkov_MapIcon27.png')
const shownExit=(q:Point)=>q.kind==='exit'&&(q.exit==='top'||q.exit==='final'||q.id==='173200090:201')
const exitIcon=(q:Point)=>q.exit==='final'?marker('PointIconBoss03.png'):EXIT_ICON
const pinImage=(q:Point)=>q.key||q.kind==='card'?KEY_ICON:q.kind==='exit'?exitIcon(q):q.kind==='portal'?PORTAL_ICON:undefined
type Props={data:MapData,floor:Floor,level:MapLevel,ceiling?:number,view:MapView,route?:Route,color?:string,roadColor?:string,names?:boolean,spawn?:string,selected?:string[],selecting?:boolean,locating?:boolean,origin?:number,focus?:number,focusedStep?:number,dark?:boolean,fitRoute?:boolean,compact?:boolean,previewCursor?:CursorSource,onView:(view:MapView)=>void,onPoint?:(point:Point)=>void}
type XY=[number,number]
const rounded=(x:number)=>Math.round(x*100)/100
export function TacticalMap(p:Props){
  const {data,floor,level,view,route,fitRoute,compact,previewCursor}=p
  const transfers=useMemo(()=>transferStrokes(route,data),[route,data])
  const focusNodes=useMemo(()=>{
    if(previewCursor||p.focusedStep===undefined)return []
    const visible=(n:Node)=>onLevel(n,floor,level)
    const step=numberedTasks(route).find(q=>q.step===p.focusedStep)?.task
    const walk=walkStrokes(route,data.nodes,visible,1,false).filter(s=>s.step===p.focusedStep).flatMap(s=>s.nodes)
    const links=transfers.filter(t=>t.step===p.focusedStep).flatMap(t=>[t.from,t.to,...t.rail??[]]).filter(visible)
    return [...walk,...links,...(step&&visible(data.nodes[step.node])?[data.nodes[step.node]]:[])]
  },[route,data,floor,level,p.focusedStep,transfers,previewCursor])
  // Reveal a selected lower-level segment without painting it through a roof.
  const high=focusNodes.reduce((h,n)=>Math.max(h,n[2]),-Infinity)
  const ceiling=p.ceiling??(Number.isFinite(high)&&floor!==3?high+5:2200)
  const svg=useRef<SVGSVGElement>(null),[size,setSize]=useState({w:0,h:0}),[gpu,setGPU]=useState(false)
  const picker=useRef<Picker|null>(null)
  const drag=useRef<{x:number,y:number,view:MapView,moved:boolean,rotate:boolean,pointer:number}|null>(null)
  const touch=useRef<{points:Map<number,TouchPoint>;base:TouchPoint[];start:MapView;last:MapView;moved:boolean;rotate:boolean}|null>(null)
  const [orbit,setOrbit]=useState(false)
  const suppressClick=useRef(false)
  const dark=!!p.dark
  const roadColor=p.roadColor??(dark?'#747474':'#454545')
  const halo=dark?'#171717':'#fafafa', ink=dark?'#fafafa':'#171717'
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
  const planned=useMemo(()=>new Set(route?.tasks.filter(t=>t.kind==='room').map(t=>t.id)??[]),[route])
  const selected=useMemo(()=>new Set(p.selected??[]),[p.selected])
  const marked=useMemo(()=>new Set([...selected,...planned]),[selected,planned])
  // The game minimaps for all three floors use screen right = -mesh X
  // and screen down = -mesh Z. Zero rotation is that shared bearing.
  const {w,h}=size,rad=(view.angle-90)*Math.PI/180,c=Math.cos(rad),s=Math.sin(rad)
  // Orthographic three-dimensional camera. Tilt shows real wall elevation
  // without making room boundaries into floating perspective polygons.
  const pitch=view.tilt*Math.PI/180,ct=Math.cos(pitch),st=Math.sin(pitch)
  const centerHeight=nodes[0]?.[2]??0
  const fitBearing=-Math.PI/2
  const fc=Math.cos(fitBearing),fs=Math.sin(fitBearing)
  const ft=DEFAULT_VIEW.tilt*Math.PI/180, fct=Math.cos(ft),fst=Math.sin(ft)
  const coord=(x:number,y:number,z:number):XY=>[x*s-z*c,(z*s+x*c)*ct-(y-centerHeight)*st]
  const box=useMemo(()=>{
    const targets=focusNodes.length?focusNodes:fitRoute?[
      ...transfers.flatMap(t=>t.rail?.filter(n=>onLevel(n,floor,level))??[]),
      ...pathLegs.flatMap(l=>[data.nodes[l.from],data.nodes[l.to]]),
      ...(route?.tasks??[]).map(t=>data.nodes[t.node]).filter(n=>onLevel(n,floor,level)),
      ...(p.origin!==undefined&&onLevel(data.nodes[p.origin],floor,level)?[data.nodes[p.origin]]:[]),
      ...rooms.filter(a=>planned.has(a.id)).flatMap(a=>a.nodes),
    ]:[]
    let lx=Infinity,ly=Infinity,hx=-Infinity,hy=-Infinity
    const include=(x:number,y:number,z:number)=>{const a=x*fs-z*fc,b=(z*fs+x*fc)*fct-(y-centerHeight)*fst;lx=Math.min(lx,a);ly=Math.min(ly,b);hx=Math.max(hx,a);hy=Math.max(hy,b)}
    const hasFit=focusNodes.length>0||targets.length>1
    for(const n of hasFit?targets:nodes)include(n[1],n[2],n[3])
    if(!hasFit)for(const m of data.terrain?.[floor]??[])for(const [x,y,z] of m.positions)
      if(y<=ceiling&&(floor!==3||(y<LOWER_HEIGHT)===(level==='lower')))include(x,y,z)
    if(!Number.isFinite(lx))return {x:0,y:0,w:1,h:1}
    return {x:(lx+hx)/2,y:(ly+hy)/2,w:Math.max(hx-lx+data.cell,focusNodes.length?25:14),h:Math.max(hy-ly+data.cell,focusNodes.length?25:14)}
  },[data,floor,level,ceiling,nodes,route,pathLegs,rooms,planned,fitRoute,focusNodes,transfers,fc,fs,fct,fst,centerHeight,p.origin])
  const pad=compact?22:30, scale=Math.max(.1,Math.min((w-2*pad)/box.w,(h-2*pad)/box.h))*view.zoom
  const pivotX=box.x*fs+box.y/fct*fc,pivotZ=-box.x*fc+box.y/fct*fs
  const [baseX,baseY]=coord(pivotX,centerHeight,pivotZ)
  const centerX=baseX-view.panX/scale,centerY=baseY-view.panY/scale
  const project=(x:number,y:number,z:number):XY=>{const [a,b]=coord(x,y,z);return [w/2+(a-centerX)*scale,h/2+(b-centerY)*scale]}
  const px=(n:Node)=>project(n[1],n[2],n[3])
  const fallbackCursor=useRef<SVGGElement>(null)
  useLayoutEffect(()=>{
    const el=fallbackCursor.current
    if(!previewCursor||!el)return
    const draw=()=>{
      const n=previewCursor.current.node
      const visible=onLevel(n,floor,level)&&n[2]<=ceiling
      el.setAttribute('visibility',visible?'visible':'hidden')
      if(visible)el.setAttribute('transform','translate('+px(n).join(' ')+')')
    }
    draw()
    return previewCursor.subscribe(draw)
  })
  const camera=useMemo(()=>({w,h,scale,c,s,ct,st,x:centerX,y:centerY,height:centerHeight,ceiling}),[w,h,scale,c,s,ct,st,centerX,centerY,centerHeight,ceiling])
  const numbered=numberedTasks(route).filter(({task})=>onLevel(data.nodes[task.node],floor,level)&&data.nodes[task.node][2]<=ceiling)
  const steps=numbered.map(v=>v.task)
  const cursorStep=previewCursor?p.focusedStep??0:undefined
  const stage=(step:number)=>cursorStep===undefined?undefined:previewRouteStage(step,cursorStep)
  const shown=(step:number)=>cursorStep===undefined?p.focusedStep===undefined||step===p.focusedStep:stage(step)!=='future'
  const inkFor=(step:number)=>stage(step)==='past'?previewTrailColor(dark):segmentColor(step,dark,p.color)
  const segments=useMemo<(Road&{step:number;past:boolean})[]>(()=>{
    const visible=(n:Node)=>onLevel(n,floor,level)&&n[2]<=ceiling
    const walking=walkStrokes(route,data.nodes,visible,scale,!!compact)
    const rail=transfers.flatMap(t=>t.rail?.every(visible)?[{step:t.step,nodes:t.rail,shared:false}]:[])
    const strokes=[...walking,...rail].filter(s=>shown(s.step))
    if(previewCursor)strokes.sort((a,b)=>a.step-b.step)
    return strokes.map(s=>{
      const ink=inkFor(s.step),past=stage(s.step)==='past'
      return {step:s.step,nodes:s.nodes,ink,past,outline:routeOutline(ink),width:past?2:s.shared?(compact?1.9:2.2):(compact?3:3.6)}
    })},[route,data.nodes,floor,level,ceiling,scale,compact,p.focusedStep,dark,p.color,transfers,previewCursor])
  const rankedPins=points.filter(q=>{
    if(q.kind==='exit')return shownExit(q)&&(!compact||route?.exit?.id===q.id)
    if(q.kind==='room')return !compact&&(q.key||p.names)
    if(compact)return (q.kind==='portal'||q.kind==='lift')&&steps.some(t=>t.kind==='link'&&t.node===q.node)
    return ['card','lift','spawn','arrival','power','portal'].includes(q.kind)
  })
  const pins=rankedPins.map(q=>{
    const node:Node=q.marker?[q.floor,...q.marker]:data.nodes[q.node]
    return {q,node,at:px(node)}
  })
    .filter(({q,at:[x,y]})=>(q.marker?.[1]??-Infinity)<=ceiling&&x>=-12&&x<=w+12&&y>=-12&&y<=h+12)
  const drawn=segments.map(s=>({s,points:s.nodes.map(px)}))
  const gates=numbered.filter(({task,step})=>task.mode==='gate'&&shown(step)).flatMap(({task,step})=>{
    const l=route?.legs[task.afterLeg??Number(task.id.split(':')[1])]
    if(!l||l.mode!=='gate'||!onLevel(data.nodes[l.to],floor,level)||data.nodes[l.to][2]>ceiling)return []
    return [{nodes:[data.nodes[l.from],data.nodes[l.to]],from:px(data.nodes[l.from]),to:px(data.nodes[l.to]),ink:inkFor(step),step}]
  })
  const arrows:{step:number;at:XY;angle:number;ink:string;outline:string;node:Node;direction:[number,number]}[]=[]
  const markers:{step:number;position:XY;ink:string;outline:string;node:Node}[]=[]
  for(const {task,step} of previewCursor?[...numbered].reverse():numbered){
    if((task.kind!=='room'&&!segments.some(s=>s.step===step))||!shown(step))continue
    const position=px(data.nodes[task.node]);const [x,y]=position
    if((p.focusedStep===undefined||stage(step)==='past')&&[...markers.map(m=>m.position),...pins.map(q=>q.at)].some(([u,v])=>Math.hypot(x-u,y-v)<16))continue
    const ink=inkFor(step)
    markers.push({step,position,ink,outline:routeOutline(ink),node:data.nodes[task.node]})
  }
  const transferBadges=transfers.filter(t=>shown(t.step)).flatMap(t=>{
    const ink=inkFor(t.step)
    return [t.from,t.to].flatMap(node=>onLevel(node,floor,level)&&node[2]<=ceiling?[{step:t.step,position:px(node),ink,outline:routeOutline(ink),node}]:[])
  })
  const allBadges=[...markers.filter(m=>!transferBadges.some(t=>t.step===m.step&&t.node===m.node)),...transferBadges]
  const badges=previewCursor?allBadges.sort((a,b)=>a.step-b.step).filter((mark,i,rows)=>{
    if(stage(mark.step)!=='past')return true
    const [x,y]=mark.position
    return !rows.slice(i+1).some(later=>Math.hypot(x-later.position[0],y-later.position[1])<14)
  }):allBadges
  const occupied=[...pins.map(q=>q.at),...badges.map(q=>q.position)]
  for(const {s,points} of previewCursor?[...drawn].reverse():drawn){
    const phase=.30+.12*(s.step%4)
    // Space arrows along the actual ground path, not the flattened preview.
    // Panning/rotating can't move one to a different place along its segment.
    const ground:XY[]=s.nodes.map(n=>[n[1]*scale,n[3]*scale])
    for(const d of directionalArrows(ground,s.past?100:compact?40:60,phase)){
      const [f,x,y,z]=s.nodes[d.edge], [,u,v,w]=s.nodes[d.edge+1]
      const len=Math.hypot(u-x,w-z)
      if(!len)continue
      const node:Node=[f,x+(u-x)*d.fraction,y+(v-y)*d.fraction,z+(w-z)*d.fraction]
      const at=px(node)
      if(at[0]<8||at[0]>size.w-8||at[1]<8||at[1]>size.h-8||occupied.some(([x,y])=>Math.hypot(at[0]-x,at[1]-y)<10))continue
      const [sx,sy]=points[d.edge],[ex,ey]=points[d.edge+1]
      arrows.push({at,angle:Math.atan2(ey-sy,ex-sx)*180/Math.PI,step:s.step,ink:s.ink,outline:s.outline,
        node,direction:[(u-x)/len,(w-z)/len]})
      occupied.push(at)
    }
  }
  const decals:SurfaceMark[]=pins.map(({q,node})=>{
    const img=pinImage(q), active=marked.has(q.id)||p.spawn===q.id||p.focus===q.node
    return {node,pixels:compact?23:24,style:{kind:img?'image':q.kind==='spawn'?'text':q.kind==='arrival'?'flag':q.kind==='lift'?'lift':q.kind==='power'?'power':'pin',
      color:active?ink:halo,edge:active?halo:ink,detail:img??(q.kind==='spawn'?q.label.match(/\d+$/)?.[0]:undefined)}}
  })
  if(p.origin!==undefined){
    const node=data.nodes[p.origin]
    if(onLevel(node,floor,level)&&node[2]<=ceiling)decals.push({node,pixels:13,style:{kind:'dot',color:halo,edge:ink}})
  }
  for(const a of arrows)decals.push({node:a.node,direction:a.direction,pixels:compact?13:15,style:{kind:'arrow',color:a.ink,edge:a.outline}})
  for(const m of badges)decals.push({node:m.node,pixels:compact?18:21,style:{kind:'text',color:m.ink,edge:m.outline,detail:String(m.step)}})
  const groundRoads=useMemo(()=>{
    const roads=[...segments,...gates.flatMap(g=>{
      const [a,b]=g.nodes, t=(s:number):Node=>[a[0],a[1]+(b[1]-a[1])*s,a[2]+(b[2]-a[2])*s,a[3]+(b[3]-a[3])*s]
      return [[0,.23],[.39,.61],[.77,1]].map(([from,to])=>({nodes:[t(from),t(to)],ink:g.ink,outline:routeOutline(g.ink),step:g.step,width:stage(g.step)==='past'?1.65:2.2}))
    })]
    return previewCursor?roads.sort((a,b)=>a.step-b.step):roads
  },[segments,route,floor,level,p.focusedStep,ceiling,dark,p.color,previewCursor])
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
      return {v,depth,color:m.kind==='building'?(dark?(vertical?'#424242':'#777777'):(vertical?'#939393':'#dedede')):m.kind==='rail'?'#888888':roadColor}
    }).filter(t=>t!==null)).sort((a,b)=>a.depth-b.depth)
  },[data,floor,level,gpu,ceiling,centerHeight,ct,st,c,s,dark,roadColor])
  function pointerPick(e:React.PointerEvent<HTMLDivElement>){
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
  function finishTouch(e:React.PointerEvent<HTMLDivElement>,cancelled=false){
    const gesture=touch.current
    if(!gesture?.points.has(e.pointerId))return
    gesture.points.delete(e.pointerId)
    if(gesture.points.size){
      gesture.start=gesture.last
      gesture.base=[...gesture.points.values()].slice(0,2)
      return
    }
    touch.current=null
    if(!cancelled&&!gesture.moved&&!(e.target as Element).closest('button'))pointerPick(e)
    if(cancelled||gesture.moved)suppressClick.current=true
  }
  const iconFor=(q:Point)=>q.kind==='lift'?ArrowDownToLine:q.kind==='exit'?DoorOpen:q.kind==='power'?Zap:q.kind==='arrival'?Flag:MapPin
  return <div role="region" aria-label={(compact?'小窗':'黑水基地')+'地图'} className="relative size-full touch-none overflow-hidden bg-muted cursor-grab active:cursor-grabbing"
    onContextMenu={e=>e.preventDefault()}
    onPointerDown={e=>{
      if((e.target as Element).closest('[data-map-control]'))return
      if(e.pointerType==='touch'){
        const first=!touch.current
        if(first){
          suppressClick.current=false
          touch.current={points:new Map(),base:[],start:view,last:view,moved:false,rotate:!orbit}
        }
        const gesture=touch.current!
        gesture.points.set(e.pointerId,{x:e.clientX,y:e.clientY})
        if(gesture.points.size<=2){
          gesture.start=gesture.last
          gesture.base=[...gesture.points.values()]
        }
        if(!first){
          gesture.moved=true;suppressClick.current=true
          for(const id of gesture.points.keys())e.currentTarget.setPointerCapture(id)
        }
        return
      }
      if(!e.isPrimary||e.button!==0&&e.button!==2)return
      suppressClick.current=false
      drag.current={x:e.clientX,y:e.clientY,view,moved:false,rotate:e.button===0,pointer:e.pointerId}
    }}
    onPointerMove={e=>{
      if(e.pointerType==='touch'){
        const gesture=touch.current
        if(!gesture?.points.has(e.pointerId))return
        gesture.points.set(e.pointerId,{x:e.clientX,y:e.clientY})
        const [a,b]=gesture.points.values(),[from,second]=gesture.base
        if(!a||!from)return
        const x=a.x-from.x,y=a.y-from.y
        if(!gesture.moved&&Math.hypot(x,y)<6)return
        if(!gesture.moved){
          gesture.moved=true;suppressClick.current=true;e.currentTarget.setPointerCapture(e.pointerId)
        }
        if(b&&second){
          const {left,top,width,height}=e.currentTarget.getBoundingClientRect()
          gesture.last=pinchView(gesture.start,[from,second],[a,b],{x:left+width/2,y:top+height/2})
        }else gesture.last=dragView(gesture.start,x,y,gesture.rotate)
        p.onView(gesture.last)
        return
      }
      const d=drag.current;if(!d||d.pointer!==e.pointerId||!e.buttons)return
      const x=e.clientX-d.x,y=e.clientY-d.y
      if(!d.moved&&Math.hypot(x,y)<5)return
      if(!d.moved){d.moved=true;suppressClick.current=true;e.currentTarget.setPointerCapture(e.pointerId)}
      // Reverse only the mouse orbit; touch and translation keep their bearings.
      const sign=d.rotate&&e.pointerType==='mouse'?-1:1
      p.onView(dragView(d.view,sign*x,sign*y,d.rotate))
    }}
    onPointerUp={e=>{
      if(e.pointerType==='touch'){finishTouch(e);return}
      if(drag.current?.pointer!==e.pointerId)return
      if(!drag.current.moved&&!(e.target as Element).closest('button'))pointerPick(e)
      drag.current=null
    }}
    onPointerCancel={e=>{
      if(e.pointerType==='touch'){finishTouch(e,true);return}
      drag.current=null;suppressClick.current=true
    }}
    onLostPointerCapture={e=>{
      // The initial touch can transfer its implicit capture from a pin or
      // the SVG to the map. That child event does not end the gesture.
      if(e.target!==e.currentTarget)return
      if(e.pointerType==='touch'){finishTouch(e,true);return}
      drag.current=null
    }}
    onClickCapture={e=>{if(suppressClick.current&&e.detail){e.preventDefault();e.stopPropagation();suppressClick.current=false}}}>
    {data.terrain&&<TerrainView meshes={data.terrain[floor]} camera={camera} floor={floor} lower={level==='lower'} road={roadColor} dark={dark} rooms={rooms} marked={marked} cell={data.cell} pick={picker} onReady={setGPU} segments={groundRoads} decals={decals} previewCursor={previewCursor}/>}
    <svg ref={svg} data-testid={compact?'overlay-map':'tactical-map'} data-model={gpu?'3d':'software'} data-angle={view.angle} data-tilt={view.tilt} data-zoom={view.zoom}
      viewBox={`0 0 ${w||1} ${h||1}`} preserveAspectRatio="none" className="absolute inset-0 size-full select-none active:cursor-grabbing" aria-label="可拖动的立体地图">
      {!gpu&&<g pointerEvents="none">{fallback.map(({v,color},i)=><path key={i} fill={color} d={'M'+v.map(pos=>project(...pos).map(rounded).join(',')).join('L')+'Z'}/>)}</g>}
      {rooms.map(r=>{
        const point=byId.get(r.id)!,[x,y]=px(data.nodes[point.node])
        return <circle key={r.id} data-room={r.id} cx={x} cy={y} r={8} role={p.selecting?'button':undefined} tabIndex={p.selecting?0:undefined}
          aria-label={p.selecting?'地图区域：'+point.label:undefined} aria-pressed={p.selecting?marked.has(r.id):undefined}
          onKeyDown={e=>{if(p.selecting&&(e.key==='Enter'||e.key===' ')){e.preventDefault();p.onPoint?.(point)}}}
          fill="transparent" stroke={!gpu&&marked.has(r.id)?ink:'transparent'} strokeWidth={1.5}
          className="focus-visible:stroke-foreground focus-visible:outline-none" style={{pointerEvents:'none'}}/>
      })}
      <g data-route-walk="" visibility={gpu?'hidden':undefined} fill="none" strokeLinecap="round" strokeLinejoin="round" pointerEvents="none">
        {drawn.map(({s,points},i)=>{
          const d=points.map((xy,j)=>(j?'L':'M')+xy.map(rounded).join(',')).join('')
          return <g key={s.step+':'+i}>
            {!gpu&&<path d={d} stroke={s.outline} strokeWidth={s.width+1.6}/>}
            <path data-route-line={s.step} data-route-stage={stage(s.step)} d={d} stroke={s.ink} opacity={1} strokeWidth={s.width*.65}/>
          </g>
        })}
        {gates.map(({step,from,to,ink})=><line key={step} data-route-stage={stage(step)} x1={from[0]} y1={from[1]} x2={to[0]} y2={to[1]} stroke={ink} strokeWidth={2.7} strokeDasharray="2 4"/>)}
      </g>
      <g pointerEvents="none" visibility={gpu?'hidden':undefined} aria-hidden="true">
        {arrows.map(({step,at:[x,y],angle,ink,outline},i)=><path key={step+':'+i} data-route-arrow={step} d={compact?'M -3 -3 L 3.7 0 L -3 3 Z':'M -4 -3.7 L 4.5 0 L -4 3.7 Z'} fill={ink} stroke={outline}
          strokeWidth={1.2} strokeLinejoin="round" transform={`translate(${rounded(x)} ${rounded(y)}) rotate(${rounded(angle)})`}/>)}
      </g>
      {!gpu&&p.origin!==undefined&&onLevel(data.nodes[p.origin],floor,level)&&<circle cx={px(data.nodes[p.origin])[0]} cy={px(data.nodes[p.origin])[1]} r={5} fill={halo} stroke={ink} strokeWidth={2.5}><title>当前位置</title></circle>}
      {badges.map(({step,position:[x,y],ink,outline},i)=><g key={step+':'+i} data-step-anchor={step} visibility={gpu?'hidden':undefined} pointerEvents="none">
        <circle cx={x} cy={y} r={step>99?9:7.3} fill={ink} stroke={outline} strokeWidth={1.4}/>
        <text x={x} y={y+.2} dominantBaseline="central" textAnchor="middle" fontWeight={700} fontSize={8.4} fill={outline}>{step}</text>
      </g>)}
      {!gpu&&compact&&steps.filter(t=>t.kind!=='room'&&t.kind!=='exit'&&!pins.some(({q})=>(q.kind==='portal'||q.kind==='lift')&&q.node===t.node)).map((t,i)=><circle key={t.id+':'+i} cx={px(data.nodes[t.node])[0]} cy={px(data.nodes[t.node])[1]} r={3.4} fill={ink} stroke={halo} strokeWidth={1.5}><title>{t.label}</title></circle>)}
      {!gpu&&previewCursor&&<g ref={fallbackCursor} pointerEvents="none" aria-hidden="true">
        <circle r={9} fill="#0859cc" stroke="#111" strokeWidth={3}/>
        <circle r={7} fill="none" stroke="#fff" strokeWidth={2}/>
      </g>}
    </svg>
    <Button data-map-control type="button" size="icon-sm" variant={orbit?'default':'outline'} aria-pressed={orbit}
      aria-label="切换触屏平移" title="切换单指平移；双指可平移和捏合缩放"
      className="absolute right-2 bottom-2 z-10 bg-background/90 [@media(pointer:fine)]:hidden text-foreground aria-pressed:bg-primary aria-pressed:text-primary-foreground" onClick={()=>setOrbit(x=>!x)}><Orbit/></Button>
    {pins.map(({q,at:[x,y]})=>{
      const icon=pinImage(q)
      const Icon=iconFor(q), card=q.key||q.kind==='card', active=marked.has(q.id)||p.spawn===q.id||p.focus===q.node
      if((compact||previewCursor)&&gpu)return null
      if((compact||previewCursor)&&!icon)return <span key={q.id} title={q.label} style={{left:x,top:y}}
        className="pointer-events-none absolute grid size-4 -translate-x-1/2 -translate-y-1/2 place-items-center rounded border border-border bg-background text-foreground"><Icon className="size-3"/></span>
      if(compact||previewCursor)return <img key={q.id} alt={q.label} title={q.label} src={icon} className="pointer-events-none absolute size-6 -translate-x-1/2 -translate-y-1/2 object-contain" style={{left:x,top:y}}/>
      return <Button key={q.id} type="button" size="icon-xs" variant={active?'default':'outline'}
        aria-label={q.label+(q.key?' · 卡房':'')} aria-pressed={q.kind==='room'&&p.selecting||q.kind==='spawn'&&p.spawn!==undefined?marked.has(q.id)||p.spawn===q.id:undefined}
        data-surface-anchor={gpu?'true':undefined} data-map-marker={q.key?'key-room':q.kind} title={q.label+(q.key?' · 卡房':'')} className={'absolute size-6 -translate-x-1/2 -translate-y-1/2 rounded-md shadow-none transition-none hover:z-10 focus-visible:z-10 '+(gpu?'!border-transparent !bg-transparent':'')}
        style={{left:x,top:y}} onClick={()=>p.onPoint?.(q)}>
        <span className={gpu?'contents [&>*]:opacity-0':'contents'}>{q.kind==='spawn'?<span className="text-xs font-semibold tabular-nums">{q.label.match(/\d+$/)?.[0]??'•'}</span>:card?<img alt="" src={KEY_ICON} className="size-5"/>:icon?<img alt="" src={icon} className="size-5"/>:<Icon className="size-3.5"/>}</span>
        {p.names&&<span className="pointer-events-none absolute top-6 left-1/2 -translate-x-1/2 rounded bg-background px-1 text-[10px] leading-4 text-foreground">{q.label}</span>}
      </Button>
    })}
  </div>
}
