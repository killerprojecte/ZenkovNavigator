import type { MapData, Node, Route, Task } from './types'

const PALETTES={
  light:['#0758c9','#9c4600','#00745a','#7137b5','#a62256','#005d78'],
  dark:['#5eead4','#ffc270','#a9c9ff','#dab5ff','#ff9ec4','#c3ed82'],
}
export const ROUTE_COLORS={light:PALETTES.light[0],dark:PALETTES.dark[0]}
export function segmentColor(step:number,dark:boolean,preferred?:string){
  const palette=PALETTES[dark?'dark':'light']
  const hues=preferred?[preferred,...palette.filter(p=>p.toLowerCase()!==preferred.toLowerCase())]:palette
  return hues[(Math.max(1,step)-1)%hues.length]
}
export const previewTrailColor=(dark:boolean)=>dark?'#a0abba':'#586575'

export function previewRouteStage(step:number,cursor:number):'past'|'current'|'future' {
  return step<cursor?'past':step===cursor?'current':'future'
}
export function routeOutline(color:string){
  const a=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16)/255)
    .map(s=>s<=.04045?s/12.92:((s+.055)/1.055)**2.4)
  return .2126*a[0]+.7152*a[1]+.0722*a[2]>.179?'#111111':'#ffffff'
}
export type NumberedTask={task:Task;step:number}
export function numberedTasks(route?:Route):NumberedTask[]{
  return route?.tasks.map((task,i)=>({task,step:i+1}))??[]
}
export type WalkStroke={step:number;nodes:Node[];shared:boolean}
type Leg={index:number;from:number;to:number;step:number;dx:number;dz:number;shared:boolean}
export function walkStrokes(route:Route|undefined,nodes:Node[],visible:(n:Node)=>boolean,scale:number,compact:boolean):WalkStroke[]{
  if(!route?.legs.length)return []
  const steps:number[]=new Array(route.legs.length)
  let prev=0
  for(const {task,step} of numberedTasks(route)){
    // Cursor counts travel edges already traversed when the objective happens.
    // A transfer task ends at its boarding point, before its non-walk edge.
    let end=task.afterLeg
    if(end===undefined){
      // Old popup snapshots can exist until the main window recomputes.
      const at=task.kind==='link'?Number(task.id.split(':')[1]):route.legs.findIndex((l,i)=>i>=prev&&l.to===task.node)+1
      end=at>0?at:prev
    }
    end=Math.max(prev,Math.min(end,steps.length))
    steps.fill(step,prev,end)
    prev=end
  }
  steps.fill(Math.max(1,route.tasks.length),prev)
  const edges:Leg[]=[], buckets=new Map<string,Leg[]>()
  route.legs.forEach((l,index)=>{
    if(l.mode!=='walk'||!visible(nodes[l.from])||!visible(nodes[l.to]))return
    const edge={index,from:l.from,to:l.to,step:steps[index],dx:0,dz:0,shared:false}
    edges.push(edge)
    const k=l.from<l.to?`${l.from}:${l.to}`:`${l.to}:${l.from}`
    if(!buckets.has(k))buckets.set(k,[])
    buckets.get(k)!.push(edge)
  })
  for(const row of buckets.values()){
    if(row.length<2)continue
    // Canonical edge orientation, independent of travel direction: returning
    // along A→B travels B→A on the other side of the same physical edge.
    const a=nodes[Math.min(row[0].from,row[0].to)],b=nodes[Math.max(row[0].from,row[0].to)]
    const vx=b[1]-a[1],vz=b[3]-a[3],len=Math.hypot(vx,vz)
    if(len<1e-6)continue
    // Cap the display shift near its original walk cells, even when zoomed out.
    const gap=Math.min((compact?3.3:4.3)/Math.max(.1,scale),2.1/(row.length-1))
    row.forEach((l,i)=>{
      const d=(i-(row.length-1)/2)*gap
      l.dx=-vz*d/len;l.dz=vx*d/len;l.shared=true
    })
  }
  const result:WalkStroke[]=[]
  let chain:Leg[]=[]
  function flush(){
    if(!chain.length)return
    const shared=chain.some(l=>l.shared)
    const offset=(n:Node,a:Leg,b=a):Node=>[n[0],n[1]+(a.dx+b.dx)/2,n[2],n[3]+(a.dz+b.dz)/2]
    // Join bend/width transitions, but keep the endpoints of each pass distinct.
    const path=[offset(nodes[chain[0].from],chain[0]),...chain.map((l,i)=>offset(nodes[l.to],l,chain[i+1]??l))]
    result.push({step:chain[0].step,nodes:path,shared})
    chain=[]
  }
  for(const l of edges){
    const last=chain.at(-1)
    if(last&&(last.index+1!==l.index||last.to!==l.from||last.step!==l.step||last.from===l.to))flush()
    chain.push(l)
  }
  flush()
  return result
}

export type XY=[number,number]
export function directionalArrows(points:XY[],spacing:number,phase=.52){
  const lengths=points.slice(1).map(([x,y],i)=>Math.hypot(x-points[i][0],y-points[i][1]))
  const total=lengths.reduce((a,b)=>a+b,0)
  if(total<13)return []
  const count=Math.max(1,Math.floor(total/spacing))
  const arrows:{at:XY;angle:number;edge:number;fraction:number}[]=[]
  let i=0,prefix=0
  for(let j=0;j<count;j++){
    const cursor=total*(j+phase)/count
    while(i<lengths.length-1&&prefix+lengths[i]<cursor)prefix+=lengths[i++]
    if(!lengths[i])continue
    const [x,y]=points[i], [u,v]=points[i+1], fract=(cursor-prefix)/lengths[i]
    arrows.push({at:[x+(u-x)*fract,y+(v-y)*fract],angle:Math.atan2(v-y,u-x)*180/Math.PI,edge:i,fraction:fract})
  }
  return arrows
}

// Transfers aren't walking routes: only a rail has a continuous physical
// trace. A lift/portal has two map anchors, never a line through empty space.
export function railTraces(map:MapData){
  const rails=new Map<string,Node[]>(),points=new Map(map.points.map(p=>[p.id,p.node]))
  for(const [key,path] of Object.entries(map.railPaths??{})){
    const [a,b]=key.split('|'),from=points.get(a),to=points.get(b)
    if(from===undefined||to===undefined)continue
    rails.set(from+':'+to,path);rails.set(to+':'+from,[...path].reverse())
  }
  return rails
}
export function transferStrokes(route:Route|undefined,map:MapData){
  const rails=railTraces(map)
  return numberedTasks(route).flatMap(({task,step})=>{
    if(task.kind!=='link'||task.mode==='gate')return []
    const edge=route?.legs[task.afterLeg??Number(task.id.split(':')[1])]
    if(!edge)return []
    return [{step,from:map.nodes[edge.from],to:map.nodes[edge.to],rail:edge.mode==='rail'?rails.get(edge.from+':'+edge.to):undefined}]
  })
}
