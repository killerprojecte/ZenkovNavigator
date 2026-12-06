import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, LoaderCircle, LocateFixed, Pause, Play, RotateCcw, X } from 'lucide-react'
import { TacticalMap, DEFAULT_VIEW, onLevel } from '@/components/map'
import type { MapLevel } from '@/components/map'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Slider } from '@/components/ui/slider'
import { previewTrailColor, segmentColor } from '@/lib/route-ink'
import { routeTimeline, sampleRoute } from '@/lib/route-playback'
import type { Cursor, CursorSource, Timeline } from '@/lib/route-playback'
import { FLOOR_NAMES } from '@/lib/types'
import type { Config, MapData, Point, Route } from '@/lib/types'

const PlaybackMap=memo(TacticalMap)
const section=(node:Cursor['node']):MapLevel=>onLevel(node,3,'lower')?'lower':'main'
type PreviewProps={data?:MapData; config:Config; spawn?:Point; dark:boolean; color?:string; roadColor?:string}

export function RoutePreview(props:PreviewProps){
  const [open,setOpen]=useState(false)
  return <Dialog open={open} onOpenChange={setOpen}>
    <DialogTrigger asChild><Button size="lg" variant="outline" className="justify-between" disabled={!props.data||!props.spawn}>
      预览路线 <Play/>
    </Button></DialogTrigger>
    <DialogContent showCloseButton={false} className="flex max-h-[calc(100dvh-1rem)] max-w-[calc(100%-1rem)] flex-col gap-0 overflow-y-auto overscroll-contain p-0 sm:max-w-[min(68rem,calc(100%-3rem))]">
      <div className="flex items-center justify-between gap-3 border-b px-4 py-3 sm:px-5">
        <div className="min-w-0">
          <DialogTitle>路线预览</DialogTitle>
          <DialogDescription className="mt-1.5">从出生点看一遍怎么走。预览不会开始本局。</DialogDescription>
        </div>
        <DialogClose asChild><Button size="icon" variant="ghost" className="size-11 shrink-0" aria-label="关闭路线预览"><X/></Button></DialogClose>
      </div>
      {open&&props.data&&props.spawn&&<PreviewPlan {...props} data={props.data} spawn={props.spawn}/>}
    </DialogContent>
  </Dialog>
}

function PreviewPlan({data,config,spawn,dark,color,roadColor}:PreviewProps&{data:MapData;spawn:Point}){
  const [result,setResult]=useState<{route?:Route;error?:string}>()
  useEffect(()=>{
    const worker=new Worker(new URL('../lib/planner.worker.ts',import.meta.url),{type:'module'})
    const failed=()=>{worker.terminate();setResult({error:'无法生成路线预览。'})}
    worker.onmessage=({data})=>{worker.terminate();setResult(data)}
    worker.onerror=failed;worker.onmessageerror=failed
    const {version,cell,nodes,walk,cardWalk,points,links}=data
    worker.postMessage({id:1,map:{version,cell,nodes,walk,cardWalk,points,links},config,origin:spawn.node,power:0,visited:[]})
    return()=>worker.terminate()
  },[data,config,spawn.node])
  const route=result?.route
  if(!result)return <p role="status" className="flex min-h-48 items-center justify-center gap-2 text-sm text-muted-foreground"><LoaderCircle className="size-4 motion-safe:animate-spin"/> 正在生成预览…</p>
  if(!route||(!route.legs.length&&!route.exit))return <p role="status" className="px-4 py-8 text-sm text-muted-foreground">{result.error??'当前条件下没有可预览的路线，请调整选区或撤离方式。'}</p>
  return <Playback data={data} route={route} origin={spawn.node} dark={dark} color={color} roadColor={roadColor}/>
}

function makeCursor(timeline:Timeline){
  const listeners=new Set<(c:Cursor)=>void>()
  const source:CursorSource={current:sampleRoute(timeline,0),subscribe(fn){listeners.add(fn);return()=>{listeners.delete(fn)}}}
  return {source,draw(cursor:Cursor){source.current=cursor;for(const fn of listeners)fn(cursor)}}
}

function Playback({data,route,origin,dark,color,roadColor}:{data:MapData;route:Route;origin:number;dark:boolean;color?:string;roadColor?:string}){
  const timeline=useMemo(()=>routeTimeline(route,data,origin),[data,route,origin])
  const cursor=useMemo(()=>makeCursor(timeline),[timeline])
  const time=useRef(0)
  const [display,setDisplay]=useState(()=>({scene:cursor.source.current.scene,floor:cursor.source.current.node[0],level:section(cursor.source.current.node)}))
  const [progress,setProgress]=useState(0)
  const [view,setView]=useState(DEFAULT_VIEW)
  const [playing,setPlaying]=useState(()=>!document.hidden&&!matchMedia('(prefers-reduced-motion: reduce)').matches)
  const update=(at:number,report:boolean)=>{
    const previous=cursor.source.current
    const frame=sampleRoute(timeline,at)
    const floor=frame.node[0],level=section(frame.node)
    const newSection=floor!==previous.node[0]||level!==section(previous.node)
    if(newSection)setView(v=>({...DEFAULT_VIEW,angle:v.angle,tilt:v.tilt}))
    if(frame.scene!==previous.scene||newSection)setDisplay({scene:frame.scene,floor,level})
    if(frame.node!==previous.node)cursor.draw(frame)
    else if(frame.scene!==previous.scene)cursor.source.current=frame
    if(report||frame.scene!==previous.scene)setProgress(Math.round(at/timeline.duration*1000))
  }
  useEffect(()=>{
    const reduced=matchMedia('(prefers-reduced-motion: reduce)')
    const visibility=()=>{if(document.hidden)setPlaying(false)}
    const motion=()=>{if(reduced.matches)setPlaying(false)}
    document.addEventListener('visibilitychange',visibility);reduced.addEventListener('change',motion)
    return()=>{document.removeEventListener('visibilitychange',visibility);reduced.removeEventListener('change',motion)}
  },[])
  useEffect(()=>{
    if(!playing)return
    let frame:number,last:number|undefined,drawAt=-Infinity,reported=-Infinity
    const tick=(now:number)=>{
      if(document.hidden){setPlaying(false);return}
      if(last!==undefined)time.current=Math.min(timeline.duration,time.current+now-last)
      last=now
      const ended=time.current===timeline.duration
      if(now-drawAt>=31||ended){
        const report=now-reported>=125||ended
        if(report)reported=now
        drawAt=now
        update(time.current,report)
      }
      if(ended)setPlaying(false)
      else frame=requestAnimationFrame(tick)
    }
    frame=requestAnimationFrame(tick)
    return()=>cancelAnimationFrame(frame)
    // The playback engine only reads this timeline and cursor; view updates use a setter.
  },[playing,timeline,cursor])
  const seek=(at:number)=>{
    setPlaying(false)
    time.current=at;update(at,true)
  }
  const {scene,floor:f,level}=display
  const step=(dir:-1|1)=>{
    const target=Math.min(route.tasks.length,Math.max(0,scene.step+dir))
    seek(timeline.stops[target])
  }
  const toggle=()=>{
    if(time.current===timeline.duration){time.current=0;update(0,true)}
    setPlaying(v=>!v)
  }
  const finish=progress===1000&&time.current===timeline.duration
  return <>
    <div className="flex min-h-11 min-w-0 items-center justify-between gap-2 px-4 py-1.5 sm:px-5">
      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
        <Badge variant="secondary">{FLOOR_NAMES[f]}{f===3?(level==='lower'?' · 下段':' · 上段'):''}</Badge>
        <Badge variant="outline">{scene.step>0?scene.step+' / '+route.tasks.length:'起点'}</Badge>
      </div>
      <div className="ml-auto flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground sm:gap-x-3" aria-label="路线图例">
        <span className="flex items-center gap-1"><span className="h-0.5 w-3 rounded-full" style={{background:previewTrailColor(dark)}}/>已走</span>
        <span className="flex items-center gap-1"><span className="h-1 w-3 rounded-full" style={{background:segmentColor(scene.step,dark,color)}}/>当前</span>
      </div>
      <Button variant="ghost" size="icon-sm" aria-label="复位预览视角" title="复位视角" onClick={()=>setView(DEFAULT_VIEW)}><LocateFixed/></Button>
    </div>
    <div className="h-[clamp(13rem,48dvh,34rem)] shrink-0 border-y bg-muted sm:h-[clamp(16rem,58dvh,38rem)]" data-testid="route-preview-map" data-floor={f} data-ceiling={scene.ceiling}>
      <PlaybackMap data={data} floor={f} level={level} ceiling={f===3?undefined:scene.ceiling} dark={dark} route={route}
        previewCursor={cursor.source} view={view} onView={setView} color={color} roadColor={roadColor} origin={origin} fitRoute
        focusedStep={scene.step}/>
    </div>
    <div className="grid gap-1.5 px-4 pt-3 pb-4 sm:px-5">
      <div className="flex min-h-7 items-center justify-between gap-2 text-sm">
        <p data-testid="preview-action" className="font-medium">{scene.label}</p>
        <span className="shrink-0 text-xs text-muted-foreground">{finish?'已播完':playing?'预览中':'已暂停'}</span>
      </div>
      {!route.exit&&<p role="status" className="text-xs text-muted-foreground">只能预览已找到的部分，当前没有可达撤离点。</p>}
      <Slider thumbLabel="路线播放进度" value={[progress]} max={1000} step={1}
        className="min-h-7" onValueChange={([value])=>seek(timeline.duration*value/1000)}/>
      <div className="flex items-center justify-center gap-2">
        <Button variant="outline" size="icon" className="size-11" disabled={scene.step===0} aria-label="上一步" onClick={()=>step(-1)}><ChevronLeft/></Button>
        <Button className="h-11 min-w-28" onClick={toggle}>
          {finish?<RotateCcw/>:playing?<Pause/>:<Play/>}{finish?'重播':playing?'暂停':'播放'}
        </Button>
        <Button variant="outline" size="icon" className="size-11" disabled={scene.step===route.tasks.length} aria-label="下一步" onClick={()=>step(1)}><ChevronRight/></Button>
      </div>
    </div>
  </>
}
