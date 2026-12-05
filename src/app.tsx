import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowDownUp, ArrowRight, CircleHelp, Compass, Crosshair, DoorOpen, Flag, Layers3, LoaderCircle, MapPin, Maximize2, Minus, PanelTopOpen, Plus, Radio, RotateCcw, Route as RouteIcon, Settings2, SlidersHorizontal, TrainFront, TriangleAlert, Zap } from 'lucide-react'
import { Button, Checkbox, Slider, Switch } from '@/components/ui/controls'
import { DEFAULT_VIEW, TacticalMap } from '@/components/map'
import { FLOOR_NAMES, FLOORS, powerBit } from '@/lib/types'
import type { Config, Floor, MapData, Point, Route, Task } from '@/lib/types'
import { isTauri, invoke } from '@tauri-apps/api/core'
import { listen, emit } from '@tauri-apps/api/event'

const defaultConfig:Config={spawn:'spawn:173201202',mode:'selected',selected:[],top:false,topMode:'loot',exit:'final',allowReference:true,rails:true,lowerRail:false,topCard:false}
const nativeMobile=()=>isTauri()&&/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)
const SESSION='zenkov.run.v1',SETTINGS='zenkov.preferences.v1',OVERLAY='zenkov.overlay.v1'
type Run={id:string;started:number;config:Config;floor:Floor;origin:number;power:number;visited:string[]}
type Preferences={angle:number;tilt:number;color:string;roadColor:string;roomNames:boolean}
type Snapshot={floor:Floor;runId?:string;tasks:Task[];active?:Task;seconds?:number;warning?:string}
const secs=(n:number)=>n<1?'0 秒':n<60?Math.ceil(n)+' 秒':Math.floor(n/60)+' 分 '+Math.ceil(n%60)+' 秒'
function read<T>(key:string,fallback:T):T {try{return JSON.parse(localStorage.getItem(key)??'null')??fallback}catch{return fallback}}
function write(key:string,value:unknown){try{localStorage.setItem(key,JSON.stringify(value))}catch{/* Some private tabs disable persistence. */}}
function Section({n,title,children}:{n:number;title:string;children:React.ReactNode}){return <section className="section"><h2><span>{String(n).padStart(2,'0')}</span>{title}</h2>{children}</section>}
function Toggle({label,detail,checked,onChange}:{label:string;detail:string;checked:boolean;onChange:(value:boolean)=>void}){return <label className="toggle"><span><strong>{label}</strong><small>{detail}</small></span><Switch aria-label={label} checked={checked} onCheckedChange={onChange}/></label>}
function TravelIcon({task}:{task:Task}){return task.kind==='power'?<Zap/>:task.kind==='exit'?<DoorOpen/>:task.mode==='rail'?<TrainFront/>:task.kind==='link'?<ArrowDownUp/>:task.kind==='arrive'?<Flag/>:<MapPin/>}
function Overlay(){
  const [s,setS]=useState<Snapshot>(()=>read(OVERLAY,{floor:1,tasks:[]}))
  useEffect(()=>{
    const sync=(e:StorageEvent)=>{if(e.key===OVERLAY)setS(read(OVERLAY,{floor:1,tasks:[]}))}
    addEventListener('storage',sync);const u=isTauri()?listen<Snapshot>('zenkov-overlay',e=>setS(e.payload)):null
    return()=>{removeEventListener('storage',sync);void u?.then(f=>f())}
  },[])
  const steps=s.tasks.filter(x=>x.floor===s.floor).slice(0,4)
  return <main className="overlay-app">
    <div className="overlay-head" data-tauri-drag-region><span className="signal"/><strong>{FLOOR_NAMES[s.floor]}</strong><span>{s.seconds!==undefined?secs(s.seconds):'未规划'}</span><Button size="icon" variant="ghost" aria-label="关闭小窗" onClick={()=>{if(isTauri())void invoke('close_overlay');else window.close()}}>×</Button></div>
    {s.warning&&<p className="notice">{s.warning}</p>}
    {!steps.length?<p className="muted">{s.runId?'本区暂无剩余步骤':'请在主窗口开始一局'}</p>:<ol className="steps">{steps.map((task,i)=><li key={task.id}><span className="step-no">{i+1}</span><TravelIcon task={task}/><span>{task.label}</span>{task.mode==='finalLift'&&<small>0 秒</small>}</li>)}</ol>}
  </main>
}
export function App(){return new URLSearchParams(location.search).has('overlay')?<Overlay/>:<Navigator/>}
function Navigator(){
  const [data,setData]=useState<MapData>(),[loadError,setLoadError]=useState(''),[reload,setReload]=useState(0)
  const [run,setRun]=useState<Run|undefined>(()=>read(SESSION,undefined))
  const [draft,setDraft]=useState<Config>(()=>read<Run|undefined>(SESSION,undefined)?.config??defaultConfig)
  const [floor,setFloor]=useState<Floor>(()=>read<Run|undefined>(SESSION,undefined)?.floor??1)
  const [route,setRoute]=useState<Route>(),[planning,setPlanning]=useState(false),[planError,setPlanError]=useState('')
  const [settings,setSettings]=useState(false),[focus,setFocus]=useState<number>(),[arrival,setArrival]=useState<Floor>()
  const [view,setView]=useState(()=>({...DEFAULT_VIEW,...read<Partial<Preferences>>(SETTINGS,{})}))
  const [color,setColor]=useState(()=>read<Partial<Preferences>>(SETTINGS,{}).color??'#fb7185')
  const [roadColor,setRoadColor]=useState(()=>read<Partial<Preferences>>(SETTINGS,{}).roadColor??'#2a2545')
  const [roomNames,setRoomNames]=useState(()=>read<Partial<Preferences>>(SETTINGS,{}).roomNames??true)
  const [focusedPoint,setFocusedPoint]=useState<Point>()
  const [filter,setFilter]=useState<'all'|'loot'|'key'>('all'),[query,setQuery]=useState('')
  const panel=useRef<HTMLElement>(null),worker=useRef<Worker|null>(null),sent=useRef<MapData|undefined>(undefined),request=useRef(0)
  const current=run?.config??draft
  const points=useMemo(()=>new Map(data?.points.map(p=>[p.id,p])??[]),[data])
  useEffect(()=>{
    const controller=new AbortController()
    fetch(import.meta.env.BASE_URL+'data/darkwater.mapdata',{signal:controller.signal}).then(r=>{if(!r.ok||!r.body)throw new Error('地图底图载入失败');return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).json()}).then(setData)
      .catch(err=>{if(!controller.signal.aborted)setLoadError(String(err.message??err))})
    return()=>controller.abort()
  },[reload])
  useEffect(()=>{
    const w=new Worker(new URL('./lib/planner.worker.ts',import.meta.url),{type:'module'})
    sent.current=undefined;worker.current=w
    w.onmessage=e=>{if(e.data.id!==request.current)return;setRoute(e.data.route);setPlanError(e.data.error??'');setPlanning(false)}
    w.onerror=()=>{setPlanError('路线工作线程不可用');setPlanning(false)}
    return()=>{worker.current=null;w.terminate()}
  },[])
  useEffect(()=>{write(SESSION,run??null)},[run])
  useEffect(()=>{write(SETTINGS,{angle:view.angle,tilt:view.tilt,color,roadColor,roomNames})},[view.angle,view.tilt,color,roadColor,roomNames])
  useEffect(()=>{
    if(!data||!run||!worker.current)return
    const id=++request.current
    setPlanning(true);setPlanError('')
    worker.current.postMessage({id,map:sent.current===data?undefined:data,config:run.config,origin:run.origin,power:run.power,visited:run.visited})
    sent.current=data
  },[data,run])
  const warning=planError||(route&&!route.exit? '当前条件没有可达撤离路线。请核对参考连接、门禁或你所在的区域。':undefined)
  useEffect(()=>{
    const snapshot:Snapshot={floor:run?.floor??floor,runId:run?.id,tasks:route?.tasks??[],seconds:route?.seconds,warning}
    write(OVERLAY,snapshot)
    if(isTauri())void emit('zenkov-overlay',snapshot).catch(()=>{})
  },[floor,route,run,warning])
  const update=<K extends keyof Config>(key:K,value:Config[K])=>{setDraft(d=>({...d,[key]:value}));if(run)setRun(r=>r&&({...r,config:{...r.config,[key]:value}}))}
  const changeFloor=(f:Floor)=>{setFloor(f);setFocus(undefined);setFocusedPoint(undefined);setView(v=>({...v,panX:0,panY:0}));setQuery('');setFilter('all')}
  function start(){
    const p=points.get(draft.spawn);if(!p)return
    setRoute(undefined);setRun({id:crypto.randomUUID().slice(0,8).toUpperCase(),started:Date.now(),config:draft,floor:p.floor,origin:p.node,power:0,visited:[]})
    changeFloor(p.floor)
    if(matchMedia('(max-width: 860px)').matches)panel.current?.scrollIntoView({behavior:'instant'})
  }
  function finish(){setRun(undefined);setRoute(undefined);setPlanError('');setArrival(undefined);setFocus(undefined);request.current++;setPlanning(false)}
  function arrive(p:Point){
    if(!run)return
    setRun({...run,floor:p.floor,origin:p.node,config:p.floor===3?{...run.config,top:true}:run.config,
      power:p.floor>1?run.power|powerBit(1):run.power})
    changeFloor(p.floor);setArrival(undefined)
  }
  function done(task:Task){
    if(!run)return
    const p=data?.nodes[task.node]
    if(!p)return
    const leg=task.kind==='link'?route?.legs[Number(task.id.split(':')[1])]:undefined
    const node=leg?.to??task.node,targetFloor=data?.nodes[node]?.[0]??p[0]
    setRun({...run,origin:node,floor:targetFloor,power:task.kind==='power'?run.power|powerBit(task.floor):run.power,visited:task.kind==='room'?[...new Set([...run.visited,task.id])]:run.visited})
    changeFloor(targetFloor);setFocus(node)
  }
  async function overlay(){
    if(isTauri()){try{await invoke('open_overlay')}catch{setPlanError('桌面小窗无法打开')}return}
    const url=new URL(location.href);url.search='?overlay=1';window.open(url,'zenkov-overlay','popup,width=390,height=390')
  }
  const floorRooms=data?.points.filter(p=>p.floor===floor&&p.kind==='room')??[]
  const numbers=new Map(floorRooms.map((p,i)=>[p.id,String(i+1).padStart(2,'0')]))
  const regionBounds=focusedPoint&&data?.areas?.find(x=>x.id===focusedPoint.id)?.shapes
  const highlightPoint=(p:Point)=>{setFocus(p.node);setFocusedPoint(p)}
  const visibleRooms=data?.points.filter(p=>p.floor===floor&&p.kind==='room'&&(!query||p.label.includes(query))&&(filter==='all'||filter==='loot'&&p.loot||filter==='key'&&p.key))??[]
  const spawnPoints=data?.points.filter(p=>p.kind==='spawn')??[]
  const shift=route?.tasks.filter(t=>t.floor===floor)??[]
  const arrivals=arrival?data?.points.filter(p=>p.floor===arrival&&['arrival','spawn','room','portal'].includes(p.kind)):undefined
  const togglePoint=(p:Point)=>{if(p.kind!=='room'||p.floor===3)return;update('selected',current.selected.includes(p.id)?current.selected.filter(x=>x!==p.id):[...current.selected,p.id])}
  return <main className="shell">
    <header className="topbar">
      <a className="brand" href="./" aria-label="Zenkov Navigator 首页"><span className="brand-logo"><Layers3 size={22}/></span><span><strong>ZENKOV<span className="brand-accent">.</span></strong><small>NAVIGATOR</small></span></a>
      <div className="top-context"><span className="signal"/><span>贝果计划 <span className="muted">/</span> 黑水基地</span><span className="build-tag">MAP {data?.version??'3.4.0'}</span></div>
      <div className="top-actions">{!nativeMobile()&&<Button variant="outline" onClick={()=>void overlay()}><PanelTopOpen size={17}/><span>路线小窗</span></Button>}<Button variant={settings?'outline':'ghost'} size="icon" aria-label="地图显示设置" aria-expanded={settings} onClick={()=>setSettings(!settings)}><Settings2 size={19}/></Button></div>
    </header>
    <div className="title-row"><div><div className="eyebrow"><Radio size={14}/> TACTICAL NAVIGATION <span> / </span> OP. 01</div><h1>黑水基地<span>战术导航</span></h1><p>按本局目标选路，跟着指令完成电闸、转场和撤离。</p></div><div className={run?'run-chip live':'run-chip'}><span className="signal"/>{run?'进行中 · '+run.id:'待部署'}</div></div>
    <div className="app-grid">
      <aside className="setup panel" aria-label="本局设置">
        <div className="panel-title"><RouteIcon size={19}/><div><small>OPERATION PLAN</small><strong>本局计划</strong></div>{run&&<Button variant="ghost" onClick={finish}>结束本局</Button>}</div>
        <Section n={1} title="探索目标">
          <div className="seg"><Button variant={current.mode==='all'?'outline':'ghost'} aria-pressed={current.mode==='all'} onClick={()=>update('mode','all')}>全图探索</Button><Button variant={current.mode==='selected'?'outline':'ghost'} aria-pressed={current.mode==='selected'} onClick={()=>update('mode','selected')}>自选区域</Button></div>
          <div className="hint">{current.mode==='all'?'所有已标明的区域纳入计划。':floor===3?'顶层不提供手选房间。':'到地图下方「探索区域」勾选要去的房间。'}</div>
          <Toggle label="前往顶层" detail="阿塔庄园 · 第三区域" checked={current.top} onChange={x=>update('top',x)}/>
          {current.top&&<div className="top-options"><div className="seg"><Button aria-pressed={current.topMode==='all'} variant={current.topMode==='all'?'outline':'ghost'} onClick={()=>update('topMode','all')}>顶层全图</Button><Button aria-pressed={current.topMode==='loot'} variant={current.topMode==='loot'?'outline':'ghost'} onClick={()=>update('topMode','loot')}>顶层有箱区域</Button></div><Toggle label="已持顶层门禁卡" detail="有卡才规划经过顶层刷卡处" checked={current.topCard} onChange={x=>update('topCard',x)}/></div>}
        </Section>
        <Section n={2} title="撤离方式">
          {current.top?<div className="fixed-exit"><DoorOpen size={18}/><div><strong>顶层撤离</strong><small>已选前往顶层，撤离方式自动锁定</small></div></div>
          :<div className="choice-list">{([['final','终局撤离','经顶层专用梯厅进入终结之役'],['monster','怪物撤离','选择可达的奇遇撤离锚点']] as const).map(([id,label,detail])=><label className="choice" key={id}><input type="radio" name="extraction" checked={current.exit===id} onChange={()=>update('exit',id)}/><span><strong>{label}</strong><small>{detail}</small></span></label>)}</div>}
        </Section>
        <Section n={3} title="出生点">
          <div className="spawn-list" role="group" aria-label="五个出生点">{spawnPoints.map((p,i)=><Button key={p.id} variant={current.spawn===p.id?'outline':'ghost'} aria-label={p.label} aria-pressed={current.spawn===p.id} disabled={!!run} onClick={()=>{update('spawn',p.id);changeFloor(p.floor);setFocus(p.node)}}>{String(i+1).padStart(2,'0')}</Button>)}</div>
        </Section>
        <div className="setup-footer">
          <details className="options"><summary><SlidersHorizontal size={15}/> 交通与参考数据</summary>
            <Toggle label="启用空轨" detail="用乘坐耗时而不是轨道长度计费" checked={current.rails} onChange={x=>update('rails',x)}/>
            {current.rails&&<Toggle label="同时考虑下部空轨" detail="默认只启用上部空轨；打开后也比较下部换乘时间" checked={current.lowerRail} onChange={x=>update('lowerRail',x)}/>}
            <Toggle label="采用待核对的连接" detail="电梯配对和部分层间落点仅供参考" checked={current.allowReference} onChange={x=>update('allowReference',x)}/>
          </details>
          {!run?<Button className="start" disabled={!data} onClick={start}>开始本局 <ArrowRight size={17}/></Button>:<div className="session-state"><span className="signal"/><span>局内状态已保存在本机</span></div>}
        </div>
      </aside>
      <article className="arena panel" ref={panel} aria-label="地图视口">
        <div className="arena-head"><div className="arena-id"><Compass size={17}/><span>地形视图</span></div><div className="floors" role="group" aria-label="查看区域">{FLOORS.map((f)=><Button key={f} variant={f===floor?'outline':'ghost'} aria-pressed={f===floor} onClick={()=>changeFloor(f)}><b>{String(f).padStart(2,'0')}</b><span>{FLOOR_NAMES[f]}</span></Button>)}</div></div>
        <div className="map-frame">
          <div className="map-meta"><small>SECTOR / 0{floor}</small><strong>{FLOOR_NAMES[floor]}</strong><span>{run?.floor===floor?'当前所在区域':'地图预览'}</span></div>
          {data?<TacticalMap data={data} floor={floor} view={view} route={route} color={color} roadColor={roadColor} roomNames={roomNames} selected={current.selected} origin={run?.origin} focus={focus} onView={setView} onPoint={highlightPoint}/>
            :<div className="map-loading">{loadError?<><TriangleAlert/>{loadError}<Button variant="outline" onClick={()=>{setLoadError('');setReload(x=>x+1)}}>重试</Button></>:<><LoaderCircle className="spin"/> 正在载入地图</>}</div>}
          <div className="map-controls">
            <Button size="icon" variant="outline" aria-label="放大地图" onClick={()=>setView(v=>({...v,zoom:Math.min(3,v.zoom+.23)}))}><Plus size={18}/></Button>
            <Button size="icon" variant="outline" aria-label="缩小地图" onClick={()=>setView(v=>({...v,zoom:Math.max(.6,v.zoom-.23)}))}><Minus size={18}/></Button>
            <Button size="icon" variant="outline" aria-label="复位地图" onClick={()=>setView(DEFAULT_VIEW)}><RotateCcw size={16}/></Button>
          </div>
          {settings&&<section className="settings panel" aria-label="地图设置"><h2><Settings2 size={17}/> 显示设置</h2>
            <label>旋转角度 <output>{view.angle}°</output></label><Slider label="旋转角度" min={-180} max={180} step={1} value={[view.angle]} onValueChange={([angle])=>setView(v=>({...v,angle}))}/>
            <label>俯视倾斜 <output>{view.tilt}°</output></label><Slider label="俯视倾斜" min={0} max={67} step={1} value={[view.tilt]} onValueChange={([tilt])=>setView(v=>({...v,tilt}))}/>
            <Toggle label="显示区域名称" detail="关闭后保留边界与编号" checked={roomNames} onChange={setRoomNames}/>
            <label className="color-choice">道路底色<input aria-label="道路底色" type="color" value={roadColor} onChange={e=>setRoadColor(e.target.value)}/></label>
            <label className="color-choice">路线颜色<input aria-label="路线颜色" type="color" value={color} onChange={e=>setColor(e.target.value)}/></label>
          </section>}
          <div className="map-key"><span style={{'--swatch':color} as React.CSSProperties}>步行</span><span>电梯 / 空轨</span><span>出生点</span><span>区域边界</span></div>
        </div>
        <div className="map-footer"><span><Crosshair size={15}/> 拖动平移 · 滚动缩放</span>{run&&<Button variant="outline" onClick={()=>setArrival(floor)}><Flag size={16}/> 我已到达{FLOOR_NAMES[floor]}</Button>}</div>
        {arrival&&<div className="arrival"><strong>选择你在{FLOOR_NAMES[arrival]}的落点</strong><div><select aria-label="区域落点" defaultValue="" onChange={e=>{const p=points.get(e.target.value);if(p)arrive(p)}}><option value="" disabled>选择入口或附近区域</option>{arrivals?.map(p=><option key={p.id} value={p.id}>{p.label}</option>)}</select><Button variant="ghost" onClick={()=>setArrival(undefined)}>取消</Button></div></div>}
        {focusedPoint&&<section aria-label="地图点位详情" className="point-detail"><div><small>{numbers.has(focusedPoint.id)?'区域 '+numbers.get(focusedPoint.id):'地图点位'}</small><strong>{focusedPoint.label}</strong>{regionBounds?.length&&<small>{regionBounds.length} 段地形 · 高度 {Math.min(...regionBounds.map(s=>s[0]/1.5)).toFixed(1)}–{Math.max(...regionBounds.map(s=>s[1]/1.5)).toFixed(1)}</small>}</div>{focusedPoint.kind==='room'&&floor!==3&&current.mode==='selected'&&<Button variant="outline" onClick={()=>togglePoint(focusedPoint)}>{current.selected.includes(focusedPoint.id)?'移出本局':'加入本局'}</Button>}<Button variant="ghost" size="icon" aria-label="关闭点位详情" onClick={()=>{setFocusedPoint(undefined);setFocus(undefined)}}>×</Button></section>}
        <section className="rooms">
          <div className="rooms-title"><strong>{floor===3?'庄园区域':'探索区域'}</strong><span>{floor===3?'仅查看 · '+floorRooms.length+' 区域':current.mode==='all'?'全图模式':current.selected.length+' 个自选'}</span></div>
          <div className="room-tools"><input aria-label="搜索区域" placeholder="搜索区域" value={query} onChange={e=>setQuery(e.target.value)}/><div className="seg">{([['all','全部'],['loot','有箱'],['key','门禁']] as const).map(([k,n])=><Button key={k} variant={filter===k?'outline':'ghost'} aria-pressed={filter===k} onClick={()=>setFilter(k)}>{n}</Button>)}</div></div>
          <div className="room-list">{visibleRooms.length?visibleRooms.map(p=><div className="room-row" key={p.id}><span className="room-number">{numbers.get(p.id)}</span>{floor!==3&&<Checkbox id={'room-'+p.id} aria-label={p.label} disabled={current.mode==='all'} checked={current.mode==='all'||current.selected.includes(p.id)} onCheckedChange={()=>togglePoint(p)}/>}<button type="button" className="room-label" onClick={()=>highlightPoint(p)} aria-label={'定位'+p.label}>{p.label}</button><div>{p.key&&<span>门禁</span>}{p.loot&&<span>有箱</span>}</div></div>):<p className="muted">没有符合筛选的区域</p>}</div>
        </section>
      </article>
      <aside className="route-panel panel" aria-label="路线指令">
        <div className="panel-title"><Flag size={19}/><div><small>ROUTE BRIEF</small><strong>路线指令</strong></div></div>
        <div className="route-body">
          {!run?<div className="empty"><div className="empty-icon"><RouteIcon size={27}/></div><strong>等待本局开始</strong><p>选择目标、撤离方式和出生点后，这里会按行进顺序列出每个步骤。</p></div>
          :<>
            <div className="stats"><div><small>移动耗时估算</small><strong>{planning?'…':route?secs(route.seconds):'—'}</strong></div><div><small>交通换乘</small><strong>{route?.transfers??'—'}</strong></div></div>
            {warning&&<div role="status" className="notice"><TriangleAlert size={17}/><span>{warning}</span></div>}
            {route?.legs.some(l=>l.reference)&&<div className="notice"><CircleHelp size={16}/><span>含待实机核对的参考连接。请以本局电梯落点、门禁与撤离提示为准。</span></div>}
            {route?.legs.some(l=>l.mode==='finalLift')&&<p className="shortcut"><Zap size={15}/> 已比较 0 秒顶层专用梯厅与步行{route.savedSeconds>0?' · 估计省 '+secs(route.savedSeconds):''}</p>}
            <div className="steps-title"><span>{FLOOR_NAMES[floor]}</span><span>{shift.length} 个步骤</span></div>
            <ol className="steps">{shift.map((t,i)=><li key={t.id}><span className="step-no">{i+1}</span><TravelIcon task={t}/><button type="button" className="step-label" onClick={()=>setFocus(t.node)}>{t.label}{t.detail&&<small>{t.detail}</small>}</button>{run.floor===floor&&['room','power','link'].includes(t.kind)&&<Button variant="ghost" aria-label={'完成'+t.label} onClick={()=>done(t)}>完成</Button>}{t.kind==='exit'&&run.floor===floor&&<Button variant="outline" onClick={finish}>已撤离</Button>}</li>)}</ol>
            {!shift.length&&!planning&&<p className="muted">本区域暂无规划步骤。</p>}
            {planning&&<p role="status" className="muted"><LoaderCircle className="spin" size={15}/> 正在重新规划</p>}
            {!!route?.unreachable.length&&<details className="options"><summary>未接入目标 · {route.unreachable.length}</summary><ul>{route.unreachable.map(p=><li key={p.id}>{p.label}</li>)}</ul></details>}
          </>}
        </div>
        <div className="route-footer"><Maximize2 size={15}/> 不读取游戏进程。位置与进度由你确认。</div>
      </aside>
    </div>
    <footer className="footer"><span>ZENKOV NAVIGATOR <span> // </span> 非官方导航</span><a href="https://dukezzz.com/darkwater-tactical" target="_blank" rel="noreferrer">地图资料 · DUKE ↗</a></footer>
  </main>
}
