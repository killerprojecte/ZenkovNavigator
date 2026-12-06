import { railTraces } from './route-ink'
import type { MapData, Node, Route, Task } from './types'

type Scene = { start:number; end:number; step:number; label:string; mode?:Task['mode']; ceiling:number; nodes:Node[]; distances?:number[] }
export type Timeline = { scenes:Scene[]; duration:number; stops:number[] }
export type Cursor = { node:Node; ceiling:number; scene:Scene }
export type CursorSource = { current:Cursor; subscribe:(fn:(cursor:Cursor)=>void)=>()=>void }

export function routeTimeline(route:Route,map:MapData,origin:number):Timeline {
  const scenes:Scene[]=[], stops:number[]=[0]
  const rails=railTraces(map)
  const walkScale=route.legs.reduce((sum,l)=>sum+(l.mode==='walk'?gap(map.nodes[l.from],map.nodes[l.to]):0),0)/32
  let duration=0, nextLeg=0
  const add=(nodes:Node[], label:string, step:number, ms:number, mode?:Task['mode'], distances?:number[])=>{
    const ceiling=nodes.reduce((h,n)=>Math.max(h,n[2]),-Infinity)+5
    scenes.push({start:duration,end:duration+ms,step,nodes,label,mode,ceiling,distances})
    duration+=ms
  }
  const motion=(nodes:Node[], label:string, step:number, mode:Task['mode'])=>{
    const distances=[0]
    for(let i=1;i<nodes.length;i++)distances.push(distances[i-1]+gap(nodes[i-1],nodes[i]))
    const length=distances.at(-1)!
    if(length>0)add(nodes,label,step,mode==='rail'?950:mode==='gate'?280:Math.max(130,length/Math.max(28,walkScale)*1000),mode,distances)
  }
  add([map.nodes[origin]],'从出生点出发',0,750)
  const moveUntil=(cursor:number, step:number, label:string)=>{
    let walk:Node[]=[]
    const flush=()=>{if(walk.length)motion(walk,label,step,'walk');walk=[]}
    while(nextLeg<cursor){
      const l=route.legs[nextLeg++], a=map.nodes[l.from], b=map.nodes[l.to]
      if(l.mode==='walk'){
        if(!walk.length)walk.push(a)
        walk.push(b)
        if(a[0]!==b[0])flush()
      }else{
        flush()
        const trace=l.mode==='rail'?rails.get(l.from+':'+l.to):undefined
        if(trace)motion([a,...trace,b],l.label??label,step,l.mode)
        else if(l.mode==='gate'&&a[0]===b[0])motion([a,b],l.label??label,step,l.mode)
        // Lift and portal travel has no drawn flight through the map.
        add([b],l.mode==='gate'?'通过门禁':l.mode==='rail'?'到达空轨站台':'到达另一端',step,520,l.mode)
      }
    }
    flush()
  }
  const roomDwell=Math.min(420,4500/Math.max(1,route.tasks.filter(t=>t.kind==='room').length))
  for(const [i,task] of route.tasks.entries()){
    const step=i+1
    const cursor=task.afterLeg??nextLeg
    moveUntil(cursor,step,task.label)
    stops.push(duration)
    add([map.nodes[task.node]],task.label,step,
      task.kind==='link'?760:task.kind==='room'?roomDwell:task.kind==='arrive'?360:task.kind==='exit'?1050:550,task.mode)
    if(task.kind==='link'&&route.legs[nextLeg]?.mode!=='walk')moveUntil(Math.min(cursor+1,route.legs.length),step,task.label)
  }
  moveUntil(route.legs.length,route.tasks.length,route.exit?'前往撤离点':'查看路线')
  return {scenes,duration,stops}
}

function gap(a:Node,b:Node){return Math.hypot(b[1]-a[1],b[2]-a[2],b[3]-a[3])}
function seekIndex(length:number,after:(i:number)=>boolean){
  let lo=0,hi=length-1
  while(lo<hi){const mid=(lo+hi)>>1;if(after(mid))hi=mid;else lo=mid+1}
  return lo
}
export function sampleRoute(timeline:Timeline,at:number):Cursor {
  const scene=timeline.scenes[seekIndex(timeline.scenes.length,i=>timeline.scenes[i].end>at)]
  const {nodes,distances}=scene
  if(!distances)return {node:nodes[0],ceiling:scene.ceiling,scene}
  const target=distances.at(-1)!*Math.max(0,Math.min(1,(at-scene.start)/(scene.end-scene.start)))
  const i=seekIndex(distances.length-1,j=>distances[j+1]>target)
  const span=distances[i+1]-distances[i], q=span?(target-distances[i])/span:0
  const a=nodes[i],b=nodes[i+1]
  const node:Node=[q<1?a[0]:b[0],a[1]+(b[1]-a[1])*q,a[2]+(b[2]-a[2])*q,a[3]+(b[3]-a[3])*q]
  return {node,scene,ceiling:scene.ceiling}
}
