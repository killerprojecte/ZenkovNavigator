import { FLOOR_NAMES, powerBit } from './types'
import type { Config, Exit, Floor, MapData, Point, Route, RouteLeg, Task } from './types'
const SPEED = 5.2 // Internal routing weight only; not an ETA.
const REFERENCE_PENALTY = 11 // Prefer a known walking connection over a small guessed shortcut.
type Edge=RouteLeg&{requires?:number}
type Search={legs:Edge[],seconds:number,power:number,otherDeckEntries:number}
type SearchOptions={floorMin:Floor,floorMax:Floor,transit?:boolean,force?:number,skip?:ReadonlySet<Edge>}
type Topology={graph:Edge[][],points:Map<string,Point>,bits:Uint8Array,walkDeck:Int32Array,portalNodes:Set<number>}
type Entry=[number,number,number,number]
class Heap {
  rows:Entry[]=[]
  before(a:Entry,b:Entry){return a[3]<b[3] || a[3]===b[3]&&(a[1]<b[1] || a[1]===b[1]&&a[2]<b[2])}
  push(x:Entry){let i=this.rows.length;this.rows.push(x);while(i>0){const p=(i-1)>>1;if(!this.before(x,this.rows[p]))break;this.rows[i]=this.rows[p];i=p}this.rows[i]=x}
  pop(){const root=this.rows[0],v=this.rows.pop();if(!v||!this.rows.length)return root;let i=0;while(i*2+1<this.rows.length){let k=i*2+1;if(k+1<this.rows.length&&this.before(this.rows[k+1],this.rows[k]))k++;if(!this.before(this.rows[k],v))break;this.rows[i]=this.rows[k];i=k}this.rows[i]=v;return root}
}
export function topology(map:MapData,c:Config):Topology {
  const graph=map.nodes.map<Edge[]>(()=>[]), points=new Map(map.points.map(p=>[p.id,p])), bits=new Uint8Array(map.nodes.length)
  for(const p of map.points)if(p.kind==='power')bits[p.node] |= powerBit(p.floor)
  const cardWalk=new Set(map.cardWalk?.map(([a,b])=>a*map.nodes.length+b))
  for(const [a,b] of map.walk){
    const [,,ay]=map.nodes[a]; const [,,by]=map.nodes[b]
    if(map.nodes[a][0]!==map.nodes[b][0])throw new Error('invalid walk floor')
    const sec=Math.hypot(map.nodes[a][1]-map.nodes[b][1],(ay-by)/1.5,map.nodes[a][3]-map.nodes[b][3])/SPEED
    if(cardWalk.has(a*map.nodes.length+b)){
      if(!c.topCard)continue
      const label='通过首领办公室门禁'
      graph[a].push({from:a,to:b,mode:'gate',sec,label});graph[b].push({from:b,to:a,mode:'gate',sec,label})
    }else{
      graph[a].push({from:a,to:b,mode:'walk',sec});graph[b].push({from:b,to:a,mode:'walk',sec})
    }
  }
  for(const [a,b,mode,sec,requires,label,both,reference] of map.links){
    const x=points.get(a),y=points.get(b); if(!x||!y)throw new Error('unresolved transit')
    if(sec<0||mode==='lift'&&sec<=0||mode==='finalLift'&&sec!==0)throw new Error('negative transit cost')
    if((reference&&!c.allowReference)||(mode==='rail'&&(!c.rails||a.startsWith('rail02')&&!c.lowerRail))||(!c.topCard&&(mode==='gate'||x.floor!==y.floor&&y.floor===3)))continue
    graph[x.node].push({from:x.node,to:y.node,mode,sec,requires,label,reference})
    if(both)graph[y.node].push({from:y.node,to:x.node,mode,sec,requires,label,reference})
  }
  const walkDeck=new Int32Array(graph.length).fill(-1)
  for(let i=0;i<graph.length;i++){
    if(walkDeck[i]>=0)continue
    const queue=[i];walkDeck[i]=i
    for(const at of queue)for(const e of graph[at]){
      if(e.mode==='walk'&&walkDeck[e.to]<0){walkDeck[e.to]=i;queue.push(e.to)}
    }
  }
  const portalNodes=new Set(map.points.filter(p=>p.kind==='portal'&&graph[p.node].some(e=>e.mode==='finalLift')).map(p=>p.node))
  return {graph,points,bits,walkDeck,portalNodes}
}
function* searchGoals(map:MapData,t:Topology,origin:number,power:number,goals:Set<number>,options:SearchOptions,estimateOnly=false):Generator<[number,Search]>{
  if(!goals.size)return
  const pending=new Set(goals)
  const n=map.nodes.length, states=n*8, times=new Float64Array(states).fill(Infinity), switches=new Int32Array(states).fill(2**30)
  const deck=t.walkDeck[origin],samePortal=[...t.portalNodes].some(p=>t.walkDeck[p]===deck)
  const priorities=new Int32Array(states).fill(2**30)
  const parents=estimateOnly?undefined:new Int32Array(states).fill(-1)
  const links=estimateOnly?undefined:new Array<Edge|undefined>(states),heap=new Heap()
  const seed=(power|t.bits[origin])*n+origin
  times[seed]=0; switches[seed]=0;priorities[seed]=0;heap.push([seed,0,0,0])
  while(heap.rows.length){
    const [id,elapsed,hops,priority]=heap.pop(), current=id%n, flags=Math.floor(id/n)
    if(elapsed!==times[id]||hops!==switches[id]||priority!==priorities[id])continue
    if(pending.has(current)&&!((options.force??0)&~flags)){
      const legs:Edge[]=[]
      if(parents&&links)for(let key=id;parents[key]>=0;key=parents[key])legs.push(links[key]!)
      pending.delete(current)
      yield [current,{legs:legs.reverse(),seconds:elapsed,power:flags,otherDeckEntries:priority}]
      if(!pending.size)return
    }
    for(const edge of t.graph[current]){
      const f=map.nodes[edge.to][0]
      if(f<options.floorMin||f>options.floorMax||((edge.requires??0)&~flags)||options.transit===false&&edge.mode!=='walk'||options.skip?.has(edge))continue
      const next=(flags|t.bits[edge.to])*n+edge.to,nextTime=elapsed+edge.sec+(edge.reference?REFERENCE_PENALTY:0),nextHops=hops+Number(edge.mode!=='walk')
      // When already on a deck with a walkable entrance, don't take an
      // ordinary lift just to board an entrance on another deck. Returning
      // from the hall through a different entrance remains a free shortcut.
      const nextPriority=priority+Number(samePortal&&edge.mode==='finalLift'&&t.portalNodes.has(current)&&t.walkDeck[current]!==deck)
      if(nextPriority>priorities[next]||nextPriority===priorities[next]&&(nextTime>times[next]||nextTime===times[next]&&nextHops>=switches[next]))continue
      times[next]=nextTime;switches[next]=nextHops;priorities[next]=nextPriority;if(parents&&links){parents[next]=id;links[next]=edge}heap.push([next,nextTime,nextHops,nextPriority])
    }
  }
}
export function shortest(map:MapData,t:Topology,origin:number,power:number,goals:Set<number>,options:SearchOptions):Search|null{
  return searchGoals(map,t,origin,power,goals,options).next().value?.[1]??null
}

type Stop={node:number,rooms:Point[]}
type Tour={stops:Stop[],paths:Search[],finish?:Search}
type Score={deck:number,seconds:number,repeat:number}
const better=(a:Score,b:Score)=>a.deck!==b.deck?a.deck<b.deck:
  Math.abs(a.seconds-b.seconds)>1e-7?a.seconds<b.seconds:a.repeat<b.repeat-1e-7
function scoreTour(tour:Tour):Score{
  const score:Score={deck:0,seconds:0,repeat:0}, walked=new Set<string>()
  for(const path of tour.finish?[...tour.paths,tour.finish]:tour.paths){
    score.deck+=path.otherDeckEntries;score.seconds+=path.seconds
    for(const leg of path.legs)if(leg.mode==='walk'){
      const key=leg.from<leg.to?leg.from+':'+leg.to:leg.to+':'+leg.from
      if(walked.has(key))score.repeat+=leg.sec
      walked.add(key)
    }
  }
  return score
}

// The nearest-room tour gives a feasible fallback. Improve the entire floor tour
// against its departure point, not just the next room. Costs are directed: a
// cheap rail, one-way lift or power-gated portal cannot be treated as Euclidean.
function improveTour(map:MapData,t:Topology,at:number,power:number,floor:Floor,seed:Tour,exitNodes:Set<number>,force:number,filters:Pick<SearchOptions,'transit'|'skip'>={}):Tour{
  const n=seed.stops.length
  if(n<2)return seed
  const terminal=!!seed.finish
  // When more floors remain, keep the departure position/power state of the
  // original floor tour. A terminal floor instead uses the real extraction.
  const movable=terminal?n:n-1
  if(movable<2)return seed
  const origins=[at,...seed.stops.map(stop=>stop.node)]
  const destinations=new Set([...origins.slice(1),...(terminal?exitNodes:[])])
  const options=(origin:number):SearchOptions=>({floorMin:map.nodes[origin][0],floorMax:floor,...filters})
  // Build one directed cost row per stop. These estimates share the seed
  // tour's unlocked switches; replay uses the actual switch state instead.
  const matrixPower=seed.paths.reduce((bits,path)=>bits|path.power,power)
  const matrix=origins.map(origin=>new Map(searchGoals(map,t,origin,matrixPower,destinations,options(origin),true)))
  const endCosts=terminal?matrix.map(row=>{
    let best:Search|undefined
    for(const node of exitNodes){
      const path=row.get(node)
      if(path&&(!best||path.otherDeckEntries<best.otherDeckEntries||
        path.otherDeckEntries===best.otherDeckEntries&&path.seconds<best.seconds))best=path
    }
    return best
  }):[]
  const memo=new Map<string,Search|null>()
  const pathTo=(from:number,flags:number,to:number)=>{
    const key=from+':'+flags+':'+to
    if(!memo.has(key))memo.set(key,shortest(map,t,origins[from],flags,to<0?exitNodes:new Set([origins[to]]),
      {...options(origins[from]),force:to<0?force:undefined}))
    return memo.get(key)
  }
  let flags=power
  for(let i=0;i<n;i++){
    const path=seed.paths[i]
    memo.set(i+':'+flags+':'+(i+1),path)
    flags=path.power
  }
  if(seed.finish)memo.set(n+':'+flags+':-1',seed.finish)
  const estimate=(order:number[]):Score|undefined=>{
    let from=0,deck=0,seconds=0
    for(const to of order){
      const path=matrix[from].get(origins[to])
      if(!path)return
      deck+=path.otherDeckEntries;seconds+=path.seconds;from=to
    }
    if(terminal){
      const end=endCosts[from]
      if(!end)return
      deck+=end.otherDeckEntries;seconds+=end.seconds
    }
    return {deck,seconds,repeat:0}
  }
  const replay=(order:number[]):Tour|undefined=>{
    let from=0,flags=power
    const paths:Search[]=[]
    for(const to of order){
      const path=pathTo(from,flags,to)
      if(!path)return
      paths.push(path);from=to;flags=path.power
    }
    const last=terminal?pathTo(from,flags,-1)??undefined:undefined
    if(terminal&&!last||!terminal&&flags!==seed.paths.at(-1)?.power)return
    return {stops:order.map(i=>seed.stops[i-1]),paths,finish:last}
  }
  let order=seed.stops.map((_,i)=>i+1), estimateScore=estimate(order)
  let best=seed, bestScore=scoreTour(seed)
  for(let pass=0;pass<6;pass++){
    let change=order, bestEstimate=estimateScore
    const consider=(candidate:number[])=>{
      const cost=estimate(candidate)
      if(cost&&(!bestEstimate||better(cost,bestEstimate))){change=candidate;bestEstimate=cost}
    }
    for(let i=0;i<movable;i++)for(let j=i+1;j<movable;j++){
      consider([...order.slice(0,i),...order.slice(i,j+1).reverse(),...order.slice(j+1)])
      consider([...order.slice(0,i),...order.slice(i+1,j+1),order[i],...order.slice(j+1)])
      if(j>i+1)consider([...order.slice(0,i),order[j],...order.slice(i,j),...order.slice(j+1)])
    }
    if(change===order)break
    order=change;estimateScore=bestEstimate
    const candidate=replay(change)
    if(candidate){
      const score=scoreTour(candidate)
      if(better(score,bestScore)){best=candidate;bestScore=score}
    }
  }
  return best
}

function buildTour(map:MapData,t:Topology,at:number,power:number,floor:Floor,rooms:Point[],finishNodes:Set<number>,force:number,filters:Pick<SearchOptions,'transit'|'skip'>={}){
  const todo=[...rooms],seed:Tour={stops:[],paths:[]}
  let from=at,flags=power
  const options=():SearchOptions=>({floorMin:map.nodes[from][0],floorMax:floor,...filters})
  while(todo.length){
    const got=shortest(map,t,from,flags,new Set(todo.map(p=>p.node)),options())
    if(!got)break
    from=got.legs.at(-1)?.to??from;flags=got.power
    const there:Point[]=[]
    for(let i=todo.length-1;i>=0;i--)if(todo[i].node===from){
      there.push(todo[i]);todo.splice(i,1)
    }
    seed.stops.push({node:from,rooms:there});seed.paths.push(got)
  }
  seed.finish=shortest(map,t,from,flags,finishNodes,{...options(),force})??undefined
  return {seed,todo}
}

const researchBottom=(id:string)=>/^Lv2_ExperimentalArea_06(?:#\d+)?$/.test(id)
const supplyBottom=(id:string)=>/^Lv2_Prison_Area_0[23](?:#\d+)?$/.test(id)
const inResearchBottom=(map:MapData,node:number)=>map.points.some(p=>
  researchBottom(p.id)&&(p.node===node||map.roomCells?.[p.id]?.includes(node)))

// For Power Center extraction, the verified research elevator is the inbound
// doorway to the four lower rooms; the confirmed ramp is the outbound footpath.
// Keep the bottom targets out of the upper tour, and never add a return lift.
function researchFinish(map:MapData,t:Topology,rooms:Point[],at:number,power:number,exits:Set<number>,force:number,researchVisited:boolean){
  const upper=t.points.get('research-lift-upper')?.node, lower=t.points.get('research-lift-lower')?.node
  if(upper===undefined||lower===undefined)return
  const down=t.graph[upper].find(e=>e.to===lower&&e.mode==='lift')
  const up=t.graph[lower].find(e=>e.to===upper&&e.mode==='lift')
  const deck=t.walkDeck[lower]
  if(!down||!up||![...exits].some(n=>t.walkDeck[n]===deck))return
  const after=rooms.filter(p=>t.walkDeck[p.node]===deck&&(researchBottom(p.id)||supplyBottom(p.id)))
  const before=rooms.filter(p=>!after.includes(p))
  const elevated=before.some(p=>t.walkDeck[p.node]!==deck)
  const alreadyBelow=t.walkDeck[at]===deck&&(at===lower||researchVisited||inResearchBottom(map,at))
  const options={transit:false} as const
  if(alreadyBelow&&!elevated){
    const {seed,todo}=buildTour(map,t,at,power,2,rooms,exits,force,options)
    if(!todo.length&&seed.finish)return {before:undefined,down:undefined,after:improveTour(map,t,at,power,2,seed,exits,force,options)}
    return
  }
  if(!after.some(p=>researchBottom(p.id)))return
  // For lower-only exploration from the laboratory entrance, the ramp remains
  // the direct route. Don't send the player upstairs just for this descent.
  if(!elevated&&t.walkDeck[at]===deck)return
  if(map.nodes[at][0]===1&&!elevated)return
  const upperGoal=new Set([upper])
  const filters={skip:new Set([down,up])}
  const prefix=buildTour(map,t,at,power,2,before,upperGoal,force,filters)
  if(prefix.todo.length||!prefix.seed.finish)return
  const first=improveTour(map,t,at,power,2,prefix.seed,upperGoal,force,filters)
  const flags=first.finish!.power
  if((down.requires??0)&~flags)return
  const lowerPower=flags|t.bits[lower]
  const suffix=buildTour(map,t,lower,lowerPower,2,after,exits,force,options)
  if(suffix.todo.length||!suffix.seed.finish)return
  return {
    before:first,
    down:{legs:[down],seconds:down.sec+(down.reference?REFERENCE_PENALTY:0),power:lowerPower,otherDeckEntries:0},
    after:improveTour(map,t,lower,lowerPower,2,suffix.seed,exits,force,options),
  }
}

export function routeTargets(map:MapData,c:Config){
  const chosen=new Set(c.selected)
  return map.points.filter(p=>p.kind==='room'&&(p.floor===3?c.top&&(c.topMode==='all'||p.loot===true):c.mode==='all'||chosen.has(p.id)))
}
export function planRun(map:MapData,c:Config,origin?:number,startPower=0,visited:string[]=[]):Route{
  const t=topology(map,c), starting=t.points.get(c.spawn), completed=new Set(visited)
  let at=origin??starting?.node??0;const floor=map.nodes[at][0], maxFloor=c.top?3:2
  const route:Route={legs:[],tasks:[],seconds:0,walking:0,transfers:0,unreachable:[],optimalOrder:false,power:startPower}
  const append=(s:Search,onNode?:(node:number)=>void)=>{
    for(const leg of s.legs){
      if(leg.mode!=='walk'){
        const f=map.nodes[leg.from][0], dest=map.nodes[leg.to][0]
        route.tasks.push({id:'leg:'+route.legs.length,label:leg.label??'乘坐交通工具',kind:'link',floor:f,node:leg.from,afterLeg:route.legs.length,mode:leg.mode,detail:leg.reference?'参考连接：端点尚未实机核对':leg.mode==='finalLift'?'可借梯厅从另一入口离开':undefined})
        if(f!==dest)route.tasks.push({id:'arrive:'+leg.to,label:'到达'+FLOOR_NAMES[dest],kind:'arrive',floor:dest,node:leg.to,afterLeg:route.legs.length+1})
        if(leg.mode!=='gate')route.transfers++
      } else route.walking+=leg.sec
      const unlocked=t.bits[leg.to]&~route.power
      if(unlocked){
        const p=map.points.find(p=>p.kind==='power'&&p.node===leg.to)
        if(p)route.tasks.push({id:p.id,node:p.node,floor:p.floor,kind:'power',afterLeg:route.legs.length+1,label:'开启'+FLOOR_NAMES[p.floor]+'总控电闸'})
        route.power|=unlocked
      }
      route.legs.push(leg)
      onNode?.(leg.to)
    }
    route.seconds+=s.seconds;route.power=s.power;at=s.legs.at(-1)?.to??at
  }
  if(t.bits[at]&~route.power){
    const p=map.points.find(p=>p.kind==='power'&&p.node===at)
    if(p)route.tasks.push({id:p.id,node:p.node,floor:p.floor,kind:'power',afterLeg:route.legs.length,label:'开启'+FLOOR_NAMES[p.floor]+'总控电闸'})
    route.power|=t.bits[at]
  }
  const objective:Exit=c.top?'top':c.exit
  const exits=map.points.filter(p=>p.kind==='exit'&&p.exit===objective&&p.floor>=floor&&(!p.approx||c.allowReference))
  const pending=routeTargets(map,c).filter(p=>p.floor>=floor&&!completed.has(p.id))
  const locked=(p:Point)=>p.floor===3&&p.key&&!c.topCard
  route.unreachable.push(...pending.filter(locked))
  let targets=pending.filter(p=>!locked(p))
  const powerRequired=floor===1?powerBit(1):0
  const finishGoals=new Set(exits.map(p=>p.node))
  // Drop objectives on the wrong side of one-way transitions when an
  // extraction is otherwise available. Reverse adjacency is cheap and kept
  // off the render thread. This deliberately ignores power for reachability;
  // the actual route still searches the switch state.
  const inbound=t.graph.map<number[]>(()=>[])
  for(const edges of t.graph)for(const e of edges){
    const a=map.nodes[e.from][0],b=map.nodes[e.to][0]
    if(a>=floor&&b<=maxFloor&&b>=a)inbound[e.to].push(e.from)
  }
  const canExit=new Set(finishGoals),queue=[...finishGoals]
  for(const node of queue)for(const prev of inbound[node])if(!canExit.has(prev)){canExit.add(prev);queue.push(prev)}
  if(canExit.has(at)){
    route.unreachable.push(...targets.filter(p=>!canExit.has(p.node)))
    targets=targets.filter(p=>canExit.has(p.node))
  }
  const visit=(p:Point,s:Search)=>{
    append(s)
    route.tasks.push({id:p.id,node:p.node,floor:p.floor,kind:'room',afterLeg:route.legs.length,label:p.label})
  }
  const endAt=(s:Search)=>{
    append(s);route.exit=exits.find(p=>p.node===at)
    if(route.exit)route.tasks.push({id:route.exit.id,node:at,floor:route.exit.floor,kind:'exit',afterLeg:route.legs.length,label:route.exit.label,detail:objective==='final'?'单向裂隙：进入即离开本地图，不能借此返回':undefined})
  }
  const appendRooms=(tour:Tour)=>{
    const remaining=new Map(tour.stops.map(stop=>[stop.node,stop.rooms]))
    const visitAt=(node:number)=>{
      const rooms=remaining.get(node)
      if(!rooms)return
      for(const p of rooms)route.tasks.push({id:p.id,node:p.node,floor:p.floor,kind:'room',afterLeg:route.legs.length,label:p.label})
      remaining.delete(node)
    }
    // A room belongs to this phase only: walking by another phase's room
    // does not prematurely mark it as visited.
    visitAt(at)
    for(const path of tour.paths)append(path,visitAt)
  }
  const researchLower=t.points.get('research-lift-lower')?.node
  const researchVisited=visited.some(researchBottom)
  const alreadyBelow=researchLower!==undefined&&floor===2&&t.walkDeck[at]===t.walkDeck[researchLower]&&
    (at===researchLower||researchVisited||inResearchBottom(map,at))
  const preferResearch=objective==='monster'&&finishGoals.size>0&&researchLower!==undefined&&
    (alreadyBelow||targets.some(p=>p.floor===2&&researchBottom(p.id))&&
      (floor===2&&t.walkDeck[at]!==t.walkDeck[researchLower]||
        targets.some(p=>p.floor===2&&t.walkDeck[p.node]!==t.walkDeck[researchLower])))
  // For small waypoint sets, optimize the destination too rather than first
  // visiting the nearest room and discovering an expensive last leg. The bitset
  // state includes switch progress; an unpowered entry cannot become a shortcut.
  if(!preferResearch && targets.length>0 && targets.length<=5 && finishGoals.size){
    type Order={steps:{goal:Point,path:Search}[],finish:Search,seconds:number,otherDeckEntries:number}
    const full=(1<<targets.length)-1, routes=new Map<string,Search|null>(), memo=new Map<string,Order|null>()
    const go=(from:number,flags:number,goal:number,required:number)=>{
      const key=[from,flags,goal,required].join(':')
      if(!routes.has(key)){
        const f=map.nodes[from][0]
        routes.set(key,shortest(map,t,from,flags,goal<0?finishGoals:new Set([targets[goal].node]),{floorMin:f,floorMax:goal<0?maxFloor:targets[goal].floor,force:required}))
      }
      return routes.get(key)??null
    }
    const solve=(from:number,flags:number,seen:number):Order|null=>{
      const key=[from,flags,seen].join(':')
      if(memo.has(key))return memo.get(key)??null
      if(seen===full){
        const finish=go(from,flags,-1,powerRequired)
        return finish?{steps:[],finish,seconds:finish.seconds,otherDeckEntries:finish.otherDeckEntries}:null
      }
      const f=Math.min(...targets.filter((_,i)=>!(seen&(1<<i))).map(p=>p.floor))
      let best:Order|null=null
      for(let i=0;i<targets.length;i++){
        const goal=targets[i]
        if(seen&(1<<i)||goal.floor!==f)continue
        const path=go(from,flags,i,0);if(!path)continue
        const tail=solve(goal.node,path.power,seen|(1<<i));if(!tail)continue
        const seconds=path.seconds+tail.seconds
        const otherDeckEntries=path.otherDeckEntries+tail.otherDeckEntries
        if(!best||otherDeckEntries<best.otherDeckEntries||otherDeckEntries===best.otherDeckEntries&&seconds<best.seconds)best={steps:[{goal,path},...tail.steps],finish:tail.finish,seconds,otherDeckEntries}
      }
      memo.set(key,best);return best
    }
    const chosen=solve(at,route.power,0)
    if(chosen){
      for(const {goal,path} of chosen.steps)visit(goal,path)
      endAt(chosen.finish);route.optimalOrder=true
      return route
    }
  }
  // Build a feasible same-floor tour, then improve the order with its exit
  // included. Never return to an already completed region.
  for(let raw=floor;raw<=maxFloor;raw++){
    const f=raw as Floor, rooms=targets.filter(p=>p.floor===f)
    if(f===2&&preferResearch){
      const preferred=researchFinish(map,t,rooms,at,route.power,finishGoals,powerRequired,researchVisited)
      if(preferred){
        if(preferred.before&&preferred.down){
          appendRooms(preferred.before)
          append(preferred.before.finish!)
          append(preferred.down)
        }
        appendRooms(preferred.after)
        endAt(preferred.after.finish!)
        return route
      }
    }
    if(!rooms.length)continue
    const terminal=exits.length>0&&exits.every(p=>p.floor===f)&&!targets.some(p=>p.floor>f)
    const goals=terminal?finishGoals:new Set<number>()
    const {seed,todo}=buildTour(map,t,at,route.power,f,rooms,goals,powerRequired)
    route.unreachable.push(...todo)
    const tour=improveTour(map,t,at,route.power,f,seed,goals,powerRequired)
    appendRooms(tour)
    if(tour.finish){endAt(tour.finish);route.optimalOrder=targets.length<=1;return route}
  }
  const active=map.nodes[at][0]
  const got=shortest(map,t,at,route.power,finishGoals,{floorMin:active,floorMax:maxFloor,force:powerRequired})
  if(got){endAt(got)} else if(powerRequired&&!(route.power&powerRequired)&&active===1){
    const p=map.points.find(p=>p.kind==='power'&&p.floor===1)
    if(p){const s=shortest(map,t,at,route.power,new Set([p.node]),{floorMin:1,floorMax:1});if(s)append(s);else route.unreachable.push(p)}
  }
  route.optimalOrder=targets.length<=1
  return route
}
