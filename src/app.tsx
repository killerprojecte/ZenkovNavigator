import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ArrowDownUp, ArrowRight, Check, CreditCard, DoorOpen, Flag, Layers, LoaderCircle, MapPin, Minus, PanelTopOpen, Plus, RotateCcw, Settings2, TrainFront, X, Zap } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Separator } from '@/components/ui/separator'
import { Slider } from '@/components/ui/slider'
import { Switch } from '@/components/ui/switch'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { DEFAULT_VIEW, MIN_TILT, MAX_TILT, EXIT_ICON, KEY_ICON, PORTAL_ICON, onLevel, TacticalMap } from '@/components/map'
import type { MapLevel } from '@/components/map'
import { RoutePreview } from '@/components/route-preview'
import { numberedTasks, routeOutline, ROUTE_COLORS, segmentColor } from '@/lib/route-ink'
import { FLOOR_NAMES, FLOORS, powerBit } from '@/lib/types'
import type { Config, Floor, MapData, Point, Route, Task } from '@/lib/types'
import { isTauri, invoke } from '@tauri-apps/api/core'
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow'
import { listen, emit } from '@tauri-apps/api/event'

const DEFAULT:Config={spawn:'spawn:173201202',mode:'selected',selected:[],top:false,topMode:'loot',exit:'final',allowReference:true,rails:true,lowerRail:false,topCard:false}
const SESSION='zenkov.run.v2', SETTINGS='zenkov.preferences.v2', OVERLAY='zenkov.overlay.v2'
type Run={id:string;config:Config;floor:Floor;origin:number;power:number;visited:string[]}
type Appearance='system'|'light'|'dark'
type Preferences={angle:number;tilt:number;color?:string;roadColor?:string;names:boolean;theme:Appearance;cameraBasis?:'minimap'}
type Snapshot={floor:Floor;level:MapLevel;runId?:string;route?:Route;origin?:number;color?:string;roadColor?:string;theme?:Appearance;angle?:number;tilt?:number}
const EMPTY:Snapshot={floor:1,level:'main'}
const PREF:Preferences={angle:DEFAULT_VIEW.angle,tilt:DEFAULT_VIEW.tilt,names:false,theme:'system',cameraBasis:'minimap'}
const nativeMobile=()=>isTauri()&&/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)
function read<T>(key:string,fallback:T):T {try{return JSON.parse(localStorage.getItem(key)??'null')??fallback}catch{return fallback}}
function write(key:string,value:unknown){try{localStorage.setItem(key,JSON.stringify(value))}catch{/* Storage may be disabled. */}}
function storedPreferences():Preferences {
  const old=read(SETTINGS,PREF)
  if(old.cameraBasis==='minimap')return old
  return {...old,angle:DEFAULT_VIEW.angle,cameraBasis:'minimap',theme:old.theme??'system',
    color:old.color==='#171717'?undefined:old.color,roadColor:old.roadColor==='#575757'?undefined:old.roadColor}
}
function useAppearance(theme:Appearance){
  const [systemDark,setSystemDark]=useState(()=>matchMedia('(prefers-color-scheme: dark)').matches)
  useEffect(()=>{
    const media=matchMedia('(prefers-color-scheme: dark)')
    const update=()=>setSystemDark(media.matches)
    media.addEventListener('change',update);update()
    return()=>media.removeEventListener('change',update)
  },[])
  const dark=theme==='system'?systemDark:theme==='dark'
  useLayoutEffect(()=>{
    document.documentElement.classList.toggle('dark',dark)
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content',dark?'#171717':'#ffffff')
  },[dark])
  return dark
}
function useMap(){
  const [data,setData]=useState<MapData>(),[error,setError]=useState(''),[reload,setReload]=useState(0)
  useEffect(()=>{
    const c=new AbortController()
    fetch(import.meta.env.BASE_URL+'data/darkwater.mapdata',{signal:c.signal})
      .then(r=>{if(!r.ok||!r.body)throw new Error('地图加载失败');return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).json()})
      .then(setData).catch(e=>{if(!c.signal.aborted)setError(e.message??'地图加载失败')})
    return()=>c.abort()
  },[reload])
  return {data,error,retry:()=>{setError('');setReload(x=>x+1)}}
}
function Toggle({label,detail,checked,onChange}:{label:string;detail?:string;checked:boolean;onChange:(a:boolean)=>void}){
  return <label className="flex min-h-10 cursor-pointer items-center justify-between gap-3 text-sm"><span>{label}{detail&&<span className="block text-xs text-muted-foreground">{detail}</span>}</span><Switch aria-label={label} checked={checked} onCheckedChange={onChange}/></label>
}
function Options<T extends string>({label,value,options,pick}:{label:string;value:T;options:readonly (readonly [T,string])[];pick:(v:T)=>void}){
  return <Tabs aria-label={label} value={value} onValueChange={v=>pick(v as T)}><TabsList aria-label={label} className="h-10 w-full">{options.map(([k,n])=><TabsTrigger key={k} value={k} className="min-w-0 px-1.5">{n}</TabsTrigger>)}</TabsList></Tabs>
}
const LEVELS=[['main','庄园上段'],['lower','主机区下段']] as const
const fromNode=(data:MapData, f:Floor, id:number):MapLevel=>onLevel(data.nodes[id],f,'lower')&&f===3?'lower':'main'
function Icon({task}:{task:Task}){
  if(task.mode==='finalLift')return <img className="size-4 shrink-0" src={PORTAL_ICON} alt=""/>
  const Component=task.kind==='power'?Zap:task.kind==='exit'?DoorOpen:task.mode==='rail'?TrainFront:task.mode==='gate'?CreditCard:task.kind==='link'?ArrowDownUp:task.kind==='arrive'?Flag:MapPin
  return <Component className="size-4 shrink-0 text-muted-foreground" aria-hidden/>
}
function StepNumber({step,dark,color}:{step:number;dark:boolean;color?:string}){
  const ink=segmentColor(step,dark,color)
  return <span data-step-number={step} className="inline-grid h-5 min-w-5 shrink-0 place-items-center rounded-sm px-1 text-[10px] font-semibold tabular-nums"
    style={{background:ink,color:routeOutline(ink)}}>{step}</span>
}
function Overlay(){
  const [snap,setSnap]=useState(()=>read(OVERLAY,EMPTY))
  const dark=useAppearance(snap.theme??storedPreferences().theme)
  const [focusedStep,setFocusedStep]=useState<number>()
  const [localBearing,setLocalBearing]=useState<{angle:number;tilt:number}>()
  const resetPan=()=>{setPan(DEFAULT_VIEW);setLocalBearing(undefined)}
  const [manual,setManual]=useState<{floor:Floor;at:MapLevel;view:MapLevel}>(),[pan,setPan]=useState(DEFAULT_VIEW)
  const {data,error,retry}=useMap()
  useEffect(()=>{
    const sync=(e:StorageEvent)=>{if(e.key===OVERLAY)setSnap(read(OVERLAY,EMPTY))}
    addEventListener('storage',sync)
    const registration=isTauri()?listen<Snapshot>('zenkov-overlay',e=>setSnap(e.payload)):null
    void registration?.then(()=>emit('zenkov-overlay-ready')).catch(()=>{})
    return()=>{removeEventListener('storage',sync);void registration?.then(unlisten=>unlisten()).catch(()=>{})}
  },[])
  useEffect(()=>{setManual(undefined)},[snap.floor,snap.level,snap.runId])
  useEffect(()=>{resetPan()},[snap.floor,snap.level,snap.runId,snap.origin])
  const level=manual?.floor===snap.floor&&manual.at===snap.level?manual.view:snap.level
  const steps=numberedTasks(snap.route).filter(({task:t})=>data&&onLevel(data.nodes[t.node],snap.floor,level))
  useEffect(()=>{setFocusedStep(undefined)},[snap.route,level])
  const close=()=>{if(isTauri())void invoke('close_overlay');else window.close()}
  return <main className="grid h-dvh min-h-0 grid-rows-[auto_auto_minmax(0,1fr)_auto] overflow-hidden bg-background">
    <header data-tauri-drag-region className="flex items-center gap-2 border-b px-3 py-1.5 text-sm">
      <Layers className="pointer-events-none size-4"/><strong className="pointer-events-none flex-1">{FLOOR_NAMES[snap.floor]} · 路线小窗</strong>
      <Button size="icon-sm" variant="ghost" aria-label="复位小窗地图" onClick={resetPan}><RotateCcw/></Button>
      <Button size="icon-sm" variant="ghost" aria-label="关闭小窗" onClick={close}><X/></Button>
    </header>
    <div className="flex min-h-9 flex-wrap items-center justify-between gap-2 border-b px-3 py-1.5 text-xs">
      {snap.floor===3?<Options label="小窗分段" value={level} options={LEVELS} pick={v=>{setManual({floor:snap.floor,at:snap.level,view:v});resetPan()}}/>:<span>当前楼层</span>}
    </div>
    {data?<TacticalMap compact fitRoute data={data} floor={snap.floor} level={level} dark={dark} focusedStep={focusedStep} view={{...pan,...(localBearing??{angle:snap.angle??DEFAULT_VIEW.angle,tilt:snap.tilt??DEFAULT_VIEW.tilt})}} onView={v=>{
      const angle=localBearing?.angle??snap.angle??DEFAULT_VIEW.angle, tilt=localBearing?.tilt??snap.tilt??DEFAULT_VIEW.tilt
      if(v.angle!==angle||v.tilt!==tilt)setLocalBearing({angle:v.angle,tilt:v.tilt})
      setPan(v)
    }} route={snap.route} origin={snap.origin} color={snap.color} roadColor={snap.roadColor}/>:<div className="grid place-items-center text-sm">{error?<Button variant="outline" onClick={retry}>重新加载地图</Button>:'加载地图…'}</div>}
    <div className="min-h-0 max-h-[min(28dvh,8rem)] overflow-y-auto overscroll-contain border-t px-3 py-2 text-xs">
      {steps.length?<ol aria-label="本段路线步骤" className="space-y-1">{steps.map(({task:t,step})=><li key={step}>
        <Button type="button" variant={focusedStep===step?'secondary':'ghost'} size="sm" aria-pressed={focusedStep===step}
          className="h-auto min-h-6 w-full justify-start gap-2 px-1 py-0.5 text-left text-xs whitespace-normal"
          onClick={()=>{setPan(DEFAULT_VIEW);setFocusedStep(v=>v===step?undefined:step)}}><StepNumber step={step} dark={dark} color={snap.color}/><Icon task={t}/><span>{t.label}</span></Button>
      </li>)}</ol>:<p className="text-muted-foreground">{snap.runId?'本段没有剩余步骤':'请在主窗口开始导航'}</p>}
    </div>
  </main>
}
export function App(){return (isTauri()?getCurrentWebviewWindow().label==='route-overlay':new URLSearchParams(location.search).has('overlay'))?<Overlay/>:<Navigator/>}
function Navigator(){
  const {data,error,retry}=useMap()
  const [run,setRun]=useState<Run|undefined>(()=>read(SESSION,undefined))
  const [draft,setDraft]=useState<Config>(()=>run?.config??DEFAULT)
  const [floor,setFloor]=useState<Floor>(()=>run?.floor??1),[level,setLevel]=useState<MapLevel>('main')
  const [pref,setPref]=useState(storedPreferences)
  const dark=useAppearance(pref.theme)
  const [view,setView]=useState(()=>({...DEFAULT_VIEW,angle:pref.angle,tilt:pref.tilt??DEFAULT_VIEW.tilt}))
  const [focusedStep,setFocusedStep]=useState<number>()
  const [route,setRoute]=useState<Route>(),[planning,setPlanning]=useState(false),[planError,setPlanError]=useState('')
  const [settings,setSettings]=useState(false),[focus,setFocus]=useState<number>(),[arrival,setArrival]=useState(false),[overview,setOverview]=useState(false),[overlayError,setOverlayError]=useState('')
  const [levelPicked,setLevelPicked]=useState(false),[heightCut,setHeightCut]=useState('all')
  const slices= floor===1?[['34.8','仅下部平台'],['44.2','隐藏最高平台']]:floor===2?[['695','仅下部平台'],['719','隐藏最高平台']]:[]
  const cut=heightCut==='all'?undefined:Number(heightCut)
  const worker=useRef<Worker|null>(null),sent=useRef<MapData|undefined>(undefined),request=useRef(0)
  const current=run?.config??draft
  const points=useMemo(()=>new Map(data?.points.map(p=>[p.id,p])??[]),[data])
  const activeLevel=data&&run?fromNode(data,run.floor,run.origin):'main'
  const viewedLevel=levelPicked?level:run?.floor===floor?activeLevel:'main'
  useEffect(()=>{
    const w=new Worker(new URL('./lib/planner.worker.ts',import.meta.url),{type:'module'})
    worker.current=w;sent.current=undefined
    w.onmessage=e=>{if(e.data.id===request.current){setRoute(e.data.route);setPlanError(e.data.error??'');setPlanning(false)}}
    w.onerror=()=>{setPlanError('路线计算失败');setPlanning(false)}
    return()=>{worker.current=null;w.terminate()}
  },[])
  useEffect(()=>{write(SESSION,run??null)},[run])
  const [savedBearing,setSavedBearing]=useState(()=>({angle:view.angle,tilt:view.tilt}))
  useEffect(()=>{
    const timer=setTimeout(()=>setSavedBearing({angle:view.angle,tilt:view.tilt}),140)
    return()=>clearTimeout(timer)
  },[view.angle,view.tilt])
  useEffect(()=>{write(SETTINGS,{...pref,...savedBearing})},[savedBearing,pref])
  useEffect(()=>{
    if(!data||!run||!worker.current)return
    const id=++request.current
    setPlanning(true);setPlanError('');setRoute(undefined)
    const map=sent.current===data?undefined:{
      version:data.version,cell:data.cell,nodes:data.nodes,walk:data.walk,cardWalk:data.cardWalk,points:data.points,links:data.links
    }
    worker.current.postMessage({id,map,config:run.config,origin:run.origin,power:run.power,visited:run.visited})
    sent.current=data
  },[data,run])
  const snapshot:Snapshot={floor:run?.floor??1,level:activeLevel,runId:run?.id,route,origin:run?.origin,...savedBearing,color:pref.color,roadColor:pref.roadColor,theme:pref.theme}
  const last=useRef(snapshot)
  useEffect(()=>{
    last.current=snapshot
    write(OVERLAY,snapshot)
    if(isTauri())void emit('zenkov-overlay',snapshot).catch(()=>{})
  },[snapshot.floor,snapshot.level,snapshot.runId,snapshot.origin,route,savedBearing,pref.color,pref.roadColor,pref.theme])
  useEffect(()=>{
    if(!isTauri())return
    const u=listen('zenkov-overlay-ready',()=>void emit('zenkov-overlay',last.current).catch(()=>{}))
    return()=>{void u.then(f=>f()).catch(()=>{})}
  },[])
  const update=<K extends keyof Config>(key:K,value:Config[K])=>{
    if(!run)setDraft(d=>({...d,[key]:value}))
    else if(key==='topCard'||key==='allowReference')setRun(r=>r&&({...r,config:{...r.config,[key]:value}}))
  }
  function changeFloor(f:Floor){setFloor(f);setHeightCut('all');setLevelPicked(false);setFocus(undefined);setArrival(false);setView(v=>({...DEFAULT_VIEW,angle:v.angle,tilt:v.tilt}))}
  function showSpawns(){changeFloor(1)}
  function start(){
    const p=points.get(draft.spawn);if(!p)return
    setRun({id:crypto.randomUUID().slice(0,8),config:draft,floor:p.floor,origin:p.node,power:0,visited:[]})
    changeFloor(p.floor)
  }
  function finish(){request.current++;setRun(undefined);setRoute(undefined);setPlanning(false);setPlanError('');setArrival(false);setFocus(undefined)}
  function arrive(p:Point){
    if(!run)return
    setRun({...run,floor:p.floor,origin:p.node,config:p.floor===3?{...run.config,top:true}:run.config,power:p.floor>1?run.power|powerBit(1):run.power})
    changeFloor(p.floor)
  }
  function done(t:Task){
    if(!run||!data||planning)return
    const leg=t.kind==='link'?route?.legs[Number(t.id.split(':')[1])]:undefined
    const node=leg?.to??t.node, f=data.nodes[node][0]
    setRun({...run,origin:node,floor:f,power:t.kind==='power'?run.power|powerBit(t.floor):run.power,visited:t.kind==='room'?[...new Set([...run.visited,t.id])]:run.visited})
    changeFloor(f);setFocus(node)
  }
  const popup=useRef<Window|null>(null)
  const [overlayOpen,setOverlayOpen]=useState(false)
  const [overlayBusy,setOverlayBusy]=useState(false)
  useEffect(()=>{
    if(isTauri()){
      const unlisten=listen('zenkov-overlay-closed',()=>setOverlayOpen(false))
      return()=>{void unlisten.then(f=>f()).catch(()=>{})}
    }
    const sync=()=>{if(popup.current?.closed){popup.current=null;setOverlayOpen(false)}}
    const close=()=>popup.current?.close()
    addEventListener('focus',sync);addEventListener('pagehide',close)
    return()=>{removeEventListener('focus',sync);removeEventListener('pagehide',close);close()}
  },[])
  async function openOverlay(){
    setOverlayError('')
    if(isTauri()){
      setOverlayBusy(true)
      try{await invoke(overlayOpen?'close_overlay':'open_overlay');setOverlayOpen(!overlayOpen)}
      catch{setOverlayError(overlayOpen?'未能收起小窗。请用小窗标题栏关闭。':'路线小窗未能打开')}
      finally{setOverlayBusy(false)}
      return
    }
    if(popup.current&&!popup.current.closed){popup.current.close();popup.current=null;setOverlayOpen(false);return}
    const url=new URL(location.href);url.search='?overlay=1'
    popup.current=window.open(url,'zenkov-overlay','popup,width=410,height=410')
    if(!popup.current){setOverlayError('浏览器拦截了小窗，请允许此页面弹出窗口。');return}
    setOverlayOpen(true)
  }
  const onPoint=(p:Point)=>{
    setFocus(p.node)
    if(run){if(arrival)arrive(p);return}
    if(p.kind==='spawn')update('spawn',p.id)
    if(p.kind==='room'&&p.floor!==3&&current.mode==='selected')
      update('selected',current.selected.includes(p.id)?current.selected.filter(id=>id!==p.id):[...current.selected,p.id])
  }
  const selection=current.mode==='all'?(data?.points.filter(p=>p.kind==='room'&&p.floor!==3).map(p=>p.id)??[]):current.selected
  const steps=numberedTasks(route).filter(({task:t})=>data&&onLevel(data.nodes[t.node],floor,viewedLevel))
  useEffect(()=>{setFocusedStep(undefined)},[route,floor,viewedLevel])
  const warning=planError||(route&&!route.exit?'当前条件下没有可达的撤离点。请检查门禁与参考连接。':undefined)
  const closeRegion=()=>{setLevelPicked(false);setArrival(false);setView({...DEFAULT_VIEW,angle:view.angle,tilt:view.tilt})}
  return <main className="mx-auto max-w-[1480px] px-3 sm:px-6">
    <header className="flex min-h-16 items-center justify-between gap-2 border-b">
      <div className="flex min-w-0 items-center gap-2.5"><span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary text-primary-foreground"><Layers className="size-5"/></span><div><strong className="block truncate text-sm sm:text-base">Zenkov Navigator</strong><span className="block text-xs text-muted-foreground">绝区零 · 黑水基地</span></div></div>
      <div className="flex items-center gap-1 sm:gap-2">
        {!nativeMobile()&&<Button variant="outline" className="h-10" disabled={overlayBusy} onClick={()=>void openOverlay()}><PanelTopOpen/>{overlayOpen?'收起小窗':'路线小窗'}</Button>}
        <Button variant={settings?'secondary':'ghost'} size="icon-lg" aria-label="地图显示设置" aria-expanded={settings} onClick={()=>setSettings(x=>!x)}><Settings2/></Button>
      </div>
    </header>
    <div className="flex items-center justify-between gap-2 py-4 sm:py-6">
      <div><h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">黑水基地导航</h1><p className="mt-1 text-xs text-muted-foreground sm:text-sm">{run?'查看路线，完成步骤后更新位置。':'直接在地图上选择本局要探索的区域。'}</p></div>
      <Badge variant={run?'default':'secondary'}>{run?'本局进行中':'开局前'}</Badge>
    </div>
    {overlayError&&<p role="status" className="mb-3 rounded-md border bg-muted p-3 text-sm">{overlayError}</p>}
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_300px] xl:grid-cols-[minmax(0,1fr)_336px]">
      <Card className="min-w-0 gap-0 overflow-hidden py-0">
        <div className="flex min-h-13 flex-wrap items-center justify-between gap-2 px-2 py-2 sm:px-3">
          <Options label="地图楼层" value={String(floor)} options={FLOORS.map(f=>[String(f),FLOOR_NAMES[f]] as const)} pick={f=>changeFloor(Number(f) as Floor)}/>
          <div className="flex items-center gap-1">
            {!!slices.length&&<Select value={heightCut} onValueChange={setHeightCut}><SelectTrigger aria-label="高度剖切" size="sm"><SelectValue/></SelectTrigger><SelectContent>
              <SelectItem value="all">全部高度</SelectItem>{slices.map(([v,label])=><SelectItem key={v} value={v}>{label}</SelectItem>)}
            </SelectContent></Select>}
            {run&&<Button aria-pressed={overview} size="sm" variant={overview?'secondary':'ghost'} onClick={()=>{setOverview(x=>!x);setView(v=>({...DEFAULT_VIEW,angle:v.angle,tilt:v.tilt}))}}>路线全览</Button>}
            <Button variant="ghost" size="icon-sm" aria-label="放大地图" onClick={()=>setView(v=>({...v,zoom:Math.min(4,v.zoom+.22)}))}><Plus/></Button>
            <Button variant="ghost" size="icon-sm" aria-label="缩小地图" onClick={()=>setView(v=>({...v,zoom:Math.max(.65,v.zoom-.22)}))}><Minus/></Button>
            <Button variant="ghost" size="icon-sm" aria-label="复位地图" title="恢复游戏小地图朝向" onClick={()=>setView(DEFAULT_VIEW)}><RotateCcw/></Button>
          </div>
        </div>
        {floor===3&&<div className="flex flex-wrap items-center gap-2 border-t px-3 py-2"><Options label="庄园分段" value={viewedLevel} options={LEVELS} pick={v=>{setLevel(v);setLevelPicked(true);setView(x=>({...DEFAULT_VIEW,angle:x.angle,tilt:x.tilt}))}}/><span className="text-xs text-muted-foreground">上下段分开显示，不叠在一起。</span></div>}
        <div className="relative h-[270px] sm:h-[clamp(365px,55vh,650px)] border-y bg-muted">
          {data?<TacticalMap data={data} floor={floor} level={viewedLevel} ceiling={cut} dark={dark} focusedStep={focusedStep} view={view} route={route}
            color={pref.color} roadColor={pref.roadColor} names={pref.names}
            selected={selection} spawn={run?undefined:current.spawn} locating={arrival} selecting={!run&&current.mode==='selected'&&floor!==3}
            origin={run?.origin??points.get(current.spawn)?.node} focus={focus} fitRoute={!!run&&overview} onView={setView} onPoint={onPoint}/>
            :<div className="flex h-full items-center justify-center gap-2 text-sm text-muted-foreground">{error?<Button variant="outline" onClick={retry}>重新加载地图</Button>:<><LoaderCircle className="size-4 animate-spin"/> 加载地图…</>}</div>}
          {settings&&<Card className="absolute right-2 top-2 z-20 max-h-[calc(100%-1rem)] w-[min(17rem,calc(100%-1rem))] gap-3 overflow-y-auto rounded-lg py-3"><CardHeader className="px-3"><CardTitle className="text-sm">显示设置</CardTitle></CardHeader>
            <CardContent className="grid gap-2 px-3 text-sm"><Options label="界面外观" value={pref.theme}
              options={[[ 'system','跟随系统'],['light','浅色'],['dark','深色']]} pick={theme=>setPref(p=>({...p,theme}))}/><label className="flex justify-between" >旋转角度 <output>{view.angle}°</output></label><Slider thumbLabel="旋转角度" value={[view.angle]} min={-180} max={180} step={1} onValueChange={([angle])=>setView(v=>({...v,angle}))}/>
              <label className="flex justify-between">俯视倾角 <output>{view.tilt}°</output></label><Slider thumbLabel="俯视倾角" value={[view.tilt]} min={MIN_TILT} max={MAX_TILT} step={1} onValueChange={([tilt])=>setView(v=>({...v,tilt}))}/>
              <Toggle label="显示地图标签" checked={pref.names} onChange={names=>setPref(p=>({...p,names}))}/>
              <label className="flex items-center justify-between">道路颜色 <input type="color" value={pref.roadColor??(dark?'#747474':'#454545')} onChange={e=>setPref(p=>({...p,roadColor:e.target.value}))}/></label>
              <label className="flex items-center justify-between">首段颜色 <input type="color" value={pref.color??ROUTE_COLORS[dark?'dark':'light']} onChange={e=>setPref(p=>({...p,color:e.target.value}))}/></label>
              <Button variant="outline" size="sm" onClick={()=>{setPref(PREF);setView(DEFAULT_VIEW)}}>恢复默认</Button>
            </CardContent>
          </Card>}
        </div>
        <div className="flex min-h-12 flex-wrap items-center justify-between gap-x-3 gap-y-2 px-3 py-2 text-xs">
          <div className="flex flex-wrap items-center gap-3 text-muted-foreground"><span className="flex items-center gap-1"><img alt="" src={KEY_ICON} className="size-4"/>卡房 / 刷卡处</span><span className="flex items-center gap-1"><img alt="" src={EXIT_ICON} className="size-4"/>撤离点</span>{run&&<span>{focusedStep===undefined?'箭头指向前进方向 · 点步骤可单独查看':`仅显示第 ${focusedStep} 段 · 再点恢复全览`}</span>}</div>
          {run?<Button variant="outline" size="sm" onClick={()=>setArrival(a=>!a)}>{arrival?'取消定位':'更新所在位置'}</Button>:<Badge variant="outline">{floor===3?'顶层按探索规则自动选区':`已选 ${selection.length} 个区域`}</Badge>}
        </div>
        {arrival&&<div className="flex flex-wrap items-center gap-2 border-t px-3 py-2 text-xs text-muted-foreground">
          <span>点选地图位置，或选择入口。</span><Select onValueChange={v=>{const p=points.get(v);if(p)arrive(p)}}>
            <SelectTrigger aria-label="区域落点"><SelectValue placeholder="选择入口或附近区域"/></SelectTrigger>
            <SelectContent>{data?.points.filter(p=>['arrival','room','spawn','lift'].includes(p.kind)&&onLevel(data.nodes[p.node],floor,viewedLevel)).map(p=><SelectItem key={p.id} value={p.id}>{p.label}</SelectItem>)}</SelectContent>
          </Select>
        </div>}
        {run&&run.floor!==floor&&<div className="border-t px-3 py-2 text-xs text-muted-foreground"><Button size="sm" variant="link" onClick={()=>changeFloor(run.floor)}>回到当前楼层：{FLOOR_NAMES[run.floor]}</Button></div>}
      </Card>
      {run?<Card className="gap-4 py-4">
        <CardHeader className="flex items-start justify-between gap-2 px-4">
          <div><CardTitle>路线步骤</CardTitle><CardDescription className="mt-1">{FLOOR_NAMES[floor]}{floor===3?' · '+(viewedLevel==='main'?'庄园上段':'主机区下段'):''}</CardDescription></div>
          <Button variant="outline" size="sm" onClick={finish}>结束本局</Button>
        </CardHeader>
        <CardContent className="space-y-3 px-4">
          {current.top&&<Toggle label="已持顶层门禁卡" checked={current.topCard} onChange={v=>update('topCard',v)}/>}
          {warning&&<p role="status" className="rounded-md border bg-muted p-3 text-sm">{warning}</p>}
          {route?.legs.some(l=>l.reference)&&<p className="text-xs text-muted-foreground">线路含待实机核对的电梯或转场。</p>}
          {planning?<p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><LoaderCircle className="size-4 animate-spin"/>正在规划</p>:steps.length?
            <ol className="divide-y">{steps.map(({task:t,step})=><li key={step} className="flex min-h-11 items-center gap-2 py-1.5 text-sm">
              <Button variant={focusedStep===step?'secondary':'ghost'} aria-pressed={focusedStep===step} className="h-auto min-w-0 flex-1 justify-start px-1 py-2 text-left whitespace-normal" onClick={()=>{setFocus(t.node);setView(v=>({...DEFAULT_VIEW,angle:v.angle,tilt:v.tilt}));setFocusedStep(v=>v===step?undefined:step)}}>
                <StepNumber step={step} dark={dark} color={pref.color}/><Icon task={t}/><span>{t.label}</span>
              </Button>
              {run.floor===floor&&activeLevel===viewedLevel&&['room','power','link'].includes(t.kind)&&<Button size="icon-sm" variant="outline" aria-label={'完成'+t.label} onClick={()=>done(t)}><Check/></Button>}
              {t.kind==='exit'&&run.floor===floor&&activeLevel===viewedLevel&&<Button size="sm" onClick={finish}>已撤离</Button>}
            </li>)}</ol>:<p className="text-sm text-muted-foreground">本段没有剩余步骤。</p>}
          {!!route?.unreachable.length&&<details className="text-sm"><summary className="cursor-pointer">未纳入路线：{route.unreachable.length} 个区域</summary><ul className="mt-1 list-inside list-disc text-xs text-muted-foreground">{route.unreachable.map(r=><li key={r.id}>{r.label}{r.key&&!current.topCard&&r.floor===3?'（需刷卡）':''}</li>)}</ul></details>}
        </CardContent>
      </Card>:<Card className="gap-4 py-4">
        <CardHeader className="px-4"><CardTitle>本局设置</CardTitle><CardDescription>开局前选好区域、撤离方式和出生点。</CardDescription></CardHeader>
        <CardContent className="grid gap-3 px-4">
          <div className="grid gap-2"><div className="flex items-center justify-between gap-2"><strong className="text-sm">探索范围</strong>
              <Button size="sm" variant="outline" disabled={current.mode==='selected'&&current.selected.length===0}
                onClick={()=>{setDraft(prev=>({...prev,mode:'selected',selected:[]}));setFocus(undefined)}}>重置选区</Button>
            </div>
            <Options label="探索范围" value={current.mode} options={[[ 'selected','地图选区'],['all','全部区域']]} pick={v=>{update('mode',v);if(floor===3){changeFloor(1);closeRegion()}}}/>
            <Toggle label="前往顶层 · 阿塔庄园" checked={current.top} onChange={v=>update('top',v)}/>
            {current.top&&<><Options label="顶层探索" value={current.topMode} options={[[ 'loot','有箱区域'],['all','顶层全图']]} pick={v=>update('topMode',v)}/><Toggle label="已持顶层门禁卡" detail="没有卡时不会穿过门禁。" checked={current.topCard} onChange={v=>update('topCard',v)}/></>}
          </div><Separator/>
          <div className="grid gap-2"><strong className="text-sm">撤离方式</strong>
            {current.top?<Badge variant="secondary">阿塔庄园撤离</Badge>:<Options label="撤离方式" value={current.exit} options={[[ 'final','终局撤离'],['monster','怪物撤离']]} pick={v=>update('exit',v)}/>}
          </div><Separator/>
          <div className="grid gap-2"><strong className="text-sm">出生点</strong>
            <p className="text-xs text-muted-foreground">在地图上点选 1–5 号出生点。</p>
            <Button variant="outline" className="justify-start" onClick={showSpawns}><MapPin/>{points.get(draft.spawn)?.label??'查看出生点'} <span className="ml-auto text-xs text-muted-foreground">在地图查看</span></Button>
          </div>
          <details className="text-sm"><summary className="cursor-pointer py-2 text-muted-foreground">其他路线选项</summary>
            <Toggle label="启用上部空轨" checked={current.rails} onChange={v=>update('rails',v)}/>
            {current.rails&&<Toggle label="同时考虑下部空轨" checked={current.lowerRail} onChange={v=>update('lowerRail',v)}/>}
            <Toggle label="采用待核对的连接" checked={current.allowReference} onChange={v=>update('allowReference',v)}/>
          </details>
          <RoutePreview data={data} config={draft} spawn={points.get(draft.spawn)} dark={dark} color={pref.color} roadColor={pref.roadColor}/>
          <Button size="lg" disabled={!data||!points.has(draft.spawn)} onClick={start} className="justify-between">开始导航<ArrowRight/></Button>
        </CardContent>
      </Card>}
    </div>
    <footer className="mt-5 flex flex-wrap justify-between gap-2 border-t py-4 text-xs text-muted-foreground"><span>非官方工具 · 地图位置和进度由你确认</span><a className="underline-offset-2 hover:underline" href="https://dukezzz.com/darkwater-tactical" target="_blank" rel="noreferrer">参考资料 · DUKE ↗</a></footer>
  </main>
}
