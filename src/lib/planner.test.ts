import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import type { Config, MapData } from './types'
import { transferStrokes } from './route-ink'
import { planRun, routeTargets, shortest, topology } from './planner'

const data:MapData=JSON.parse(gunzipSync(readFileSync(new URL('../../public/data/darkwater.mapdata',import.meta.url))).toString())
const initial:Config={spawn:'spawn:173201202',mode:'selected',selected:[],top:false,topMode:'loot',exit:'final',allowReference:true,rails:true,lowerRail:false,topCard:false}
describe('Darkwater actual mapped surface',()=>{
  it('keeps all three floors and five separate anchors; walking edges do not teleport',()=>{
    expect(new Set(data.nodes.map(n=>n[0]))).toEqual(new Set([1,2,3]))
    expect(data.points.filter(p=>p.kind==='spawn')).toHaveLength(5)
    for(const [a,b] of data.walk){
      if(data.nodes[a][0]!==data.nodes[b][0]||Math.abs(data.nodes[a][2]-data.nodes[b][2])>2.31)throw Error('invented walking transition')
    }
  })
  for(const spawn of data.points.filter(p=>p.kind==='spawn')) for(const exit of ['final','monster'] as const){
    it(`${spawn.label}: ${exit} with the required 1F switch`,()=>{
      const route=planRun(data,{...initial,spawn:spawn.id,exit})
      expect(route.exit?.exit).toBe(exit)
      expect(route.tasks.findIndex(t=>t.kind==='power'&&t.floor===1)).toBeGreaterThanOrEqual(0)
      expect(route.tasks.at(-1)?.kind).toBe('exit')
      if(exit==='final')expect(route.legs.some(l=>l.mode==='finalLift'&&l.sec===0)).toBe(true)
      else expect(route.legs.some(l=>l.mode==='finalLift')).toBe(false)
    })
  }
  it('automatically uses only the top exit when selected, and checks the top card',()=>{
    const noCard=planRun(data,{...initial,top:true})
    const top=planRun(data,{...initial,top:true,topCard:true})
    expect(noCard.exit).toBeUndefined()
    expect(top.exit?.exit).toBe('top')
    expect(top.tasks.some(t=>t.kind==='arrive'&&t.floor===3)).toBe(true)
    expect(top.unreachable).toHaveLength(0)
  })
  it('filters top rooms by automatic mode, not by manual selection',()=>{
    const top=routeTargets(data,{...initial,top:true,selected:['Lv3_Pipe']})
    expect(top.every(p=>p.floor===3&&p.loot)).toBe(true)
    expect(top.some(p=>p.id==='Lv3_Pipe')).toBe(false)
    expect(routeTargets(data,{...initial,selected:['Lv3_Pipe']})).toHaveLength(0)
  })
  it('does not permit a no-evidence cross-floor edge in strict mode',()=>{
    const route=planRun(data,{...initial,allowReference:false})
    expect(route.legs.every(l=>!l.reference)).toBe(true)
    expect(route.exit).toBeUndefined()
  })
})
describe('time costs and directional reachability',()=>{
  const sample:MapData={version:'test',cell:1,
    nodes:[[2,0,0,0],[2,50,0,0],[2,25,99,0],[2,51,0,0],[2,10,0,0]],
    walk:[[0,1],[1,3],[0,4],[4,1]],
    points:[{id:'a',label:'入口 A',floor:2,node:0,kind:'portal',offset:0},{id:'b',label:'入口 B',floor:2,node:1,kind:'portal',offset:0},
      {id:'h',label:'梯厅',floor:2,node:2,kind:'transit',offset:0},{id:'m',label:'撤离',floor:2,node:3,kind:'exit',offset:0,exit:'monster'},
      {id:'rail',label:'空轨',floor:2,node:4,kind:'rail',offset:0}],
    links:[['a','h','finalLift',0,2,'进梯厅',false,false],['h','b','finalLift',0,2,'借出口',false,false],['a','rail','rail',13,0,'备选空轨',true,false]]
  }
  it('recommends A → hall → B over walking when powered, never assumes the reverse',()=>{
    const t=topology(sample,initial)
    const a=shortest(sample,t,0,2,new Set([3]),{floorMin:2,floorMax:2})!
    expect(a.legs.map(l=>l.mode)).toEqual(['finalLift','finalLift','walk'])
    expect(a.seconds).toBeCloseTo(1/5.2)
    const reverse=shortest(sample,t,3,2,new Set([0]),{floorMin:2,floorMax:2})!
    expect(reverse.legs.every(l=>l.mode==='walk')).toBe(true)
    const noPower=shortest(sample,t,0,0,new Set([3]),{floorMin:2,floorMax:2})!
    expect(noPower.legs.every(l=>l.mode==='walk')).toBe(true)
  })
  it('chooses rail by elapsed time, not length',()=>{
    const fast:MapData={...sample,links:[...sample.links,["a","b","rail",1.2,0,"快速空轨",false,false]]}
    const a=shortest(fast,topology(fast,initial),0,0,new Set([1]),{floorMin:2,floorMax:2})!
    expect(a.legs[0].mode).toBe('rail')
    expect(a.seconds).toBe(1.2)
    const b=shortest(fast,topology(fast,{...initial,rails:false}),0,0,new Set([1]),{floorMin:2,floorMax:2})!
    expect(b.seconds).toBeCloseTo(50/5.2)
  })
})

it('orders small selections against the total evacuation cost rather than visiting the nearest room first',()=>{
  const fixture:MapData={
    version:'test',cell:1,nodes:[[2,0,0,0],[2,0,0,1],[2,6,0,0],[2,0,0,2]],
    walk:[[0,1],[0,2],[1,2],[1,3]],links:[],
    points:[
      {id:'near',label:'近房',floor:2,node:1,kind:'room',offset:0},
      {id:'far',label:'远房',floor:2,node:2,kind:'room',offset:0},
      {id:'end',label:'近房旁出口',floor:2,node:3,kind:'exit',exit:'monster',offset:0}
    ]
  }
  const r=planRun(fixture,{...initial,exit:'monster',selected:['near','far']},0,1)
  expect(r.tasks.map(t=>t.id)).toEqual(['far','near','end'])
  expect(r.seconds).toBeLessThan((1+2*Math.hypot(6,1)+1)/5.2)
})

it('preserves all 56 parent regions, splits chambers, and aligns the Manor entry and exit',()=>{
  const areas=data.areas!
  expect(areas).toHaveLength(56)
  expect([1,2,3].map(f=>areas.filter(a=>a.floor===f).length)).toEqual([27,18,11])
  expect(new Set(areas.map(a=>a.id))).toEqual(new Set(data.points.filter(p=>p.kind==='room').map(p=>p.id.split('#')[0])))
  const cells=data.roomCells!
  expect(Object.keys(cells).length).toBeGreaterThan(56)
  const assigned=Object.values(cells).flat()
  expect(new Set(assigned).size).toBe(assigned.length)
  for(const [id,chunk] of Object.entries(cells)){
    expect(chunk).toContain(data.points.find(p=>p.id===id)!.node)
  }
  expect(cells['Lv1_Core#2']).toBeDefined()
  expect(cells['Lv1_Storage_Room2#2']).toBeDefined()
  expect(data.terrain?.[1].some(m=>m.kind==='building'&&m.triangles.length>0)).toBe(true)
  for(const a of areas)for(const [base,top,poly] of a.shapes)expect(top>base&&poly.length>=3).toBe(true)
  const entry=data.points.find(p=>p.id==='manor-arrival')!
  const exit=data.points.find(p=>p.id==='manor-exit')!
  expect(data.nodes[entry.node]).toEqual([3,4.8,1696.97,43.2])
  expect(data.nodes[exit.node]).toEqual([3,-25.6,1705.87,-57.6])
  expect(exit.approx).toBe(false)
})

describe('Manor geometry corrections',()=>{
  const point=(id:string)=>data.points.find(p=>p.id===id)!
  const options={floorMin:3,floorMax:3} as const
  const config={...initial,top:true,topCard:true}
  it('cannot take the annotated garden side passage, even with a card',()=>{
    const t=topology(data,config)
    const a=data.nodes.findIndex(n=>n[0]===3&&n[1]===-16&&n[3]===30.4)
    const b=data.nodes.findIndex(n=>n[0]===3&&n[1]===-17.6&&n[3]===30.4)
    expect(a).toBeGreaterThan(-1)
    expect(b).toBeGreaterThan(-1)
    expect(t.graph[a].some(l=>l.to===b)).toBe(false)
    const toGarden=shortest(data,t,point('manor-arrival').node,0,new Set([point('Lv3_Garden').node]),options)
    expect(toGarden?.legs.some(l=>l.mode==='gate'&&l.from===point('manor-garden-front').node)).toBe(true)
    const withoutCard=shortest(data,topology(data,{...config,topCard:false}),point('manor-arrival').node,0,new Set([point('Lv3_Garden').node]),options)
    expect(withoutCard).toBeNull()
  })
  it('lands at the annotated protrusion and walks to the separate server room',()=>{
    const lift=point('manor-server-lift'),landing=point('manor-server-landing'),room=point('Lv3_MemoryCenter')
    expect(data.nodes[landing.node]).toEqual([3,-8,1669.07,-52.8])
    expect(landing.node).not.toBe(room.node)
    const path=shortest(data,topology(data,config),lift.node,0,new Set([room.node]),options)
    expect(path?.legs[0]).toMatchObject({mode:'lift',to:landing.node})
    expect(path?.legs.slice(1).every(l=>l.mode==='walk')).toBe(true)
    expect(planRun(data,config,point('manor-arrival').node).tasks.some(t=>t.id===room.id)).toBe(true)
  })
  it('keeps the card-only office out of a run after arriving without a card',()=>{
    const run=planRun(data,{...config,topCard:false,topMode:'all'},point('manor-arrival').node)
    expect(run.unreachable.map(p=>p.id)).toEqual(expect.arrayContaining(['Lv3_Garden','Lv3_BossOffice']))
    expect(run.tasks.some(t=>t.mode==='gate')).toBe(false)
  })
})

it('cuts a real same-height wall crossing in 1F, not just edges between heights',()=>{
  const a=data.nodes.findIndex(n=>n[0]===1&&n[1]===-9.6&&n[2]===42.47&&n[3]===-27.2)
  const b=data.nodes.findIndex(n=>n[0]===1&&n[1]===-9.6&&n[2]===42.47&&n[3]===-25.6)
  expect(a).toBeGreaterThan(0)
  expect(b).toBeGreaterThan(0)
  expect(topology(data,initial).graph[a].some(e=>e.to===b)).toBe(false)
})
it('prefers a known walk over a small reference shortcut and does not enter a one-way dead end',()=>{
  const fixture:MapData={version:'test',cell:1,nodes:[[2,0,0,0],[2,10,0,0],[2,20,0,0],[2,0,25,0]],
    walk:[[0,1],[1,2]],links:[['s','e','lift',1,0,'参考捷径',false,true],['s','t','lift',1,0,'去单向死路',false,false]],
    points:[{id:'s',label:'起点',kind:'spawn',floor:2,node:0,offset:0},{id:'t',label:'断路房间',kind:'room',floor:2,node:3,offset:0},
      {id:'e',label:'撤离',kind:'exit',exit:'monster',floor:2,node:2,offset:0}]}
  const plan=planRun(fixture,{...initial,spawn:'s',selected:['t'],exit:'monster'})
  expect(plan.exit?.id).toBe('e')
  expect(plan.legs.map(l=>l.mode)).toEqual(['walk','walk'])
  expect(plan.unreachable.map(p=>p.id)).toEqual(['t'])
})

it('uses one authored card marker per room and exactly two on 1F',()=>{
  const keyRooms=data.points.filter(p=>p.key)
  const bottom=data.points.filter(p=>p.floor===1&&(p.key||p.kind==='card'))
  expect(bottom.map(p=>p.id).sort()).toEqual(['Lv1_Maintenance_Room2','Lv1_Storage_Room2'])
  expect(keyRooms).toHaveLength(8)
  expect(keyRooms.every(p=>p.kind==='room'&&p.marker)).toBe(true)
  expect(new Set(keyRooms.map(p=>p.marker?.join(','))).size).toBe(keyRooms.length)
  expect(bottom.find(p=>p.id==='Lv1_Maintenance_Room2')?.marker).toEqual([-45.16,13.86,93.83])
  expect(bottom.find(p=>p.id==='Lv1_Storage_Room2')?.marker).toEqual([6.3,31.06,-65.61])
})

it('takes the rear corridor from the Manor spawn to the actual garden card gate',()=>{
  const node=(id:string)=>data.points.find(p=>p.id===id)!.node
  const from=node('manor-arrival'), door=node('manor-garden-front'), garden=node('Lv3_Garden')
  const fromGrid=data.nodes.findIndex(n=>n[0]===3&&n[1]===-9.6&&n[3]===35.2&&n[2]<1701)
  const toGrid=data.nodes.findIndex(n=>n[0]===3&&n[1]===-11.2&&n[3]===35.2&&n[2]<1701)
  expect(fromGrid).toBeGreaterThan(-1)
  expect(toGrid).toBeGreaterThan(-1)
  const config={...initial,top:true,topCard:true}
  const graph=topology(data,config), options={floorMin:3,floorMax:3} as const
  expect(graph.graph[fromGrid].some(l=>l.to===toGrid)).toBe(false)
  const result=shortest(data,graph,from,0,new Set([garden]),options)!
  expect(result).not.toBeNull()
  const gateIndex=result.legs.findIndex(l=>l.mode==='gate')
  expect(gateIndex).toBeGreaterThan(0)
  expect(result.legs[gateIndex].from).toBe(door)
  const corridor=result.legs.slice(0,gateIndex)
  expect(corridor.some(l=>data.nodes[l.to][1]<=-12&&data.nodes[l.to][3]<=6)).toBe(true)
  expect(corridor.some(l=>data.nodes[l.to][1]<=-12&&data.nodes[l.to][3]>=28)).toBe(true)
  expect(corridor.every(l=>l.mode==='walk')).toBe(true)
  const noCard=shortest(data,topology(data,{...config,topCard:false}),from,0,new Set([garden]),options)
  expect(noCard).toBeNull()
})

it('separates known room-door and corridor thresholds without blocking normal walking',()=>{
  const examples=[
    ['Lv1_Storage_Room1_Corridor_Part#2','Lv1_Storage_Room1_Corridor_Part#3'],
    ['Lv1_Maintenance_Room2','Lv1_Maintenance_Room2#2'],
    ['Lv2_Prison_Area_02','Lv2_Prison_Area_02#3'],
    ['Lv2_ExperimentalArea_06','Lv2_ExperimentalArea_06#8'],
  ]
  for(const [left,right] of examples){
    const a=new Set(data.roomCells![left])
    const b=new Set(data.roomCells![right])
    expect(a.size).toBeGreaterThan(0)
    expect(b.size).toBeGreaterThan(0)
    expect([...a].some(i=>b.has(i))).toBe(false)
    const origin=[...a][0], floor=data.nodes[origin][0]
    expect(shortest(data,topology(data,initial),origin,0,b,{floorMin:floor,floorMax:floor,transit:false})).not.toBeNull()
  }
  const guess=data.points.filter(p=>p.id.startsWith('sample-lift-'))
  expect(guess).toHaveLength(4)
  expect(guess.every(p=>p.kind==='lift'&&p.floor===2)).toBe(true)
  const pictured=data.links.filter(l=>l[0].startsWith('sample-lift-')||l[1].startsWith('sample-lift-'))
  expect(pictured.map(l=>l.slice(0,2))).toEqual([['sample-lift-rear-right','sample-lift-right-upper']])
})

it('research lift reaches the verified lower four-room platform in both directions',()=>{
  const byId=new Map(data.points.map(p=>[p.id,p]))
  const from=byId.get('research-lift-upper')!.node
  const to=byId.get('research-lift-lower')!.node
  expect(data.nodes[from]).toEqual([2,-110.4,708.48,139.2])
  expect(data.nodes[to]).toEqual([2,-110.4,679.5,139.2])
  const map=topology(data,{...initial,allowReference:false})
  expect(map.graph[from].some(l=>l.mode==='lift'&&l.to===to&&!l.reference)).toBe(true)
  expect(map.graph[to].some(l=>l.mode==='lift'&&l.to===from&&!l.reference)).toBe(true)
  for(const room of ['Lv2_ExperimentalArea_06','Lv2_ExperimentalArea_06#2','Lv2_ExperimentalArea_06#7','Lv2_ExperimentalArea_06#8']){
    const dst=byId.get(room)!.node
    const walk=shortest(data,map,to,0,new Set([dst]),{floorMin:2,floorMax:2,transit:false})
    expect(walk?.legs.at(-1)?.to).toBe(dst)
    expect(walk?.legs.every(l=>data.nodes[l.to][2]<695)).toBe(true)
  }
  const upper=byId.get('supply-lift-upper')!.node, lower=byId.get('supply-lift-lower')!.node
  expect(map.graph[upper].some(l=>l.to===lower)).toBe(false)
  expect(topology(data,initial).graph[upper].some(l=>l.mode==='lift'&&l.to===lower&&l.reference)).toBe(true)
  expect(map.graph[byId.get('security-lift-candidate')!.node].every(e=>e.mode==='walk')).toBe(true)
})

it('routes to the annotated Energy elevator instead of boarding in the upper hall',()=>{
  const node=(id:string)=>data.points.find(p=>p.id===id)!.node
  const lift=node('energy-lab-lift')
  expect(data.nodes[lift]).toEqual([1,11.2,42.47,-6.4])
  const r=planRun(data,initial)
  expect(r.legs.find(l=>data.nodes[l.from][0]===1&&data.nodes[l.to][0]===2)).toMatchObject({from:lift,to:node('lab-arrival'),mode:'lift',sec:8})
})

it('walks across the pictured lower doorway to the real elevator and drops room-centre teleports',()=>{
  const node=(id:string)=>data.points.find(p=>p.id===id)!.node
  const from=node('lab-arrival'),to=node('sample-lift-rear-right'),upper=node('sample-lift-right-upper')
  const t=topology(data,initial), options={floorMin:2,floorMax:2} as const
  const walking=shortest(data,t,from,0,new Set([to]),{...options,transit:false})!
  expect(walking.legs.some(l=>l.mode==='walk'&&data.nodes[l.from][3]===60.8&&data.nodes[l.to][3]===64)).toBe(true)
  expect(t.graph[to]).toContainEqual(expect.objectContaining({mode:'lift',sec:8,to:upper}))
  expect(data.links.some(l=>/^transfer:Lv2_/.test(l[0])||/^transfer:Lv2_/.test(l[1]))).toBe(false)
  const r=planRun(data,{...initial,exit:'monster',selected:['Lv2_Prison_Area_05','Lv2_ExperimentalArea_02']},from,1)
  expect(r.tasks.map(t=>t.id)).toEqual(expect.arrayContaining(['Lv2_Prison_Area_05','Lv2_ExperimentalArea_02']))
  expect(r.exit?.exit).toBe('monster')
})

it('boards the same-deck portal without taking a lift to a closer one and retains free return',()=>{
  const node=(id:string)=>data.points.find(p=>p.id===id)!.node
  const t=topology(data,initial), opts={floorMin:2,floorMax:2} as const
  const hall=node('hall'), upper=node('173200096:203'), lower=node('173200099:203')
  for(const [origin,portal] of [[node('rail01-b'),upper],[node('lab-arrival'),lower]]) {
    const s=shortest(data,t,origin,2,new Set([hall]),opts)!
    expect(s.legs.at(-1)).toMatchObject({mode:'finalLift',from:portal,sec:0})
    expect(s.legs.every(l=>l.mode!=='lift')).toBe(true)
  }
  expect(shortest(data,t,hall,2,new Set([upper]),opts)?.seconds).toBe(0)
  expect(shortest(data,t,hall,2,new Set([lower]),opts)?.seconds).toBe(0)
  expect(data.links.filter(l=>l[3]===0).every(l=>l[2]==='finalLift')).toBe(true)
})

it('uses and renders the original upper rail when it is faster, in both directions',()=>{
  const node=(id:string)=>data.points.find(p=>p.id===id)!.node
  const a=node('rail01-a'),b=node('rail01-b')
  for(const [from,to] of [[a,b],[b,a]]){
    const opts={floorMin:2,floorMax:2} as const
    const via=shortest(data,topology(data,{...initial,allowReference:false}),from,0,new Set([to]),opts)!
    const walk=shortest(data,topology(data,{...initial,rails:false,allowReference:false}),from,0,new Set([to]),opts)!
    expect(via.legs.map(l=>l.mode)).toEqual(['rail'])
    expect(via.seconds).toBeLessThan(walk.seconds)
    const route={legs:via.legs,tasks:[{kind:'link' as const,id:'leg:0',node:from,floor:2 as const,label:'空轨',afterLeg:0,mode:'rail' as const}],seconds:via.seconds,walking:0,transfers:1,unreachable:[],optimalOrder:true,power:0}
    const rendered=transferStrokes(route,data)[0]
    expect(rendered.rail!.length).toBeGreaterThan(100)
    expect(Math.abs(rendered.rail![0][1]-data.nodes[from][1])).toBeLessThan(2)
    expect(Math.abs(rendered.rail!.at(-1)![1]-data.nodes[to][1])).toBeLessThan(2)
  }
})

it('walks straight through the front corridor to the Laboratory switch rather than around the supply center',()=>{
  const origin=data.points.find(p=>p.id==='lab-arrival')!.node
  const sw=data.points.find(p=>p.id==='173200220:201')!.node
  const cell=(z:number)=>data.nodes.findIndex(n=>n[0]===2&&n[1]===9.6&&n[2]===683.62&&n[3]===z)
  const route=shortest(data,topology(data,initial),origin,1,new Set([sw]),{floorMin:2,floorMax:2,transit:false})!
  expect(route.legs.some(l=>l.from===cell(161.6)&&l.to===cell(164.8))).toBe(true)
  expect(route.legs.every(l=>l.mode==='walk'&&data.nodes[l.to][3]<=176)).toBe(true)
  expect(route.legs.filter(l=>data.nodes[l.to][3]>=126).every(l=>data.nodes[l.to][1]<=16)).toBe(true)
  expect(route.power).toBe(3)
  const run=planRun(data,initial,origin,1)
  const task=run.tasks.find(t=>t.id==='173200220:201')
  expect(task?.node).toBe(sw)
  expect(run.legs.slice(0,task?.afterLeg).some(l=>l.from===cell(161.6)&&l.to===cell(164.8))).toBe(true)
})

it('uses the confirmed lower research ramp as walking in both directions, even in strict mode',()=>{
  const n=(x:number,y:number,z:number)=>data.nodes.findIndex(a=>a.join(',')===[2,x,y,z].join(','))
  const pair=[n(-59.2,679.92,60.8),n(-57.6,681.2,60.8)]
  const nearby=[n(-59.2,679.5,59.2),n(-57.6,679.5,59.2)]
  const cfg={...initial,allowReference:false}
  const g=topology(data,cfg),opts={floorMin:2,floorMax:2,transit:false} as const
  const same=(a:number,b:number,e:readonly number[])=>Math.min(a,b)===e[0]&&Math.max(a,b)===e[1]
  for(const [a,b] of [pair,[pair[1],pair[0]]]){
    expect(g.graph[a].find(l=>l.to===b)?.mode).toBe('walk')
  }
  expect(g.graph[nearby[0]].some(l=>l.to===nearby[1])).toBe(false)
  const origin=data.points.find(p=>p.id==='lab-arrival')!.node
  const room=data.points.find(p=>p.id==='Lv2_ExperimentalArea_06#7')!
  const walk=shortest(data,g,origin,1,new Set([room.node]),opts)!
  expect(walk.legs.some(l=>same(l.from,l.to,pair)||same(l.from,l.to,[n(-59.2,679.92,62.4),n(-57.6,681.2,62.4)]))).toBe(true)
  const r=planRun(data,{...cfg,exit:'monster',selected:[room.id]},origin,1)
  expect(r.tasks.some(t=>t.id===room.id)).toBe(true)
  expect(r.legs.every(l=>l.mode==='walk')).toBe(true)
  expect(r.exit?.id).toBe('173200090:201')
})

it('allows only the three agreed extraction anchors and never selects encounters',()=>{
  const exits=data.points.filter(p=>p.kind==='exit')
  expect(exits.map(p=>[p.id,p.exit]).sort()).toEqual([
    ['173200090:201','monster'],['173200098:201','final'],['manor-exit','top'],
  ])
  expect(data.points.every(p=>!p.label.startsWith('撤离锚点·奇遇'))).toBe(true)
})

it('clears the screenshot’s sample card room on the first pass instead of returning from Supply',()=>{
  const from=data.points.find(p=>p.id==='lab-arrival')!.node
  const card='Lv2_Prison_Area_05'
  const rooms=[
    card,'Lv2_Prison_Area_06','Lv2_Prison_Area_06#2','Lv2_Prison_Area_02#2',
    'Lv2_ExperimentalArea_02','Lv2_ExperimentalArea_02#2','Lv2_ExperimentalArea_04',
  ]
  const plan=planRun(data,{...initial,selected:rooms,exit:'monster'},from)
  const tasks=plan.tasks.filter(t=>t.kind==='room')
  expect(tasks.map(t=>t.id).sort()).toEqual([...rooms].sort())
  expect(tasks[0].id).toBe(card)
  expect(plan.tasks.findIndex(t=>t.id===card)).toBeLessThan(plan.tasks.findIndex(t=>t.mode==='rail'))
  expect(plan.tasks.filter(t=>t.label==='乘样本收押区右侧电梯')).toHaveLength(2)
  expect(plan.legs.some(l=>l.mode==='rail')).toBe(true)
  expect(plan.unreachable).toHaveLength(0)
  expect(plan.exit?.id).toBe('173200090:201')
  expect(plan.legs.every(l=>data.nodes[l.to][0]===2)).toBe(true)
  const edges=new Set<string>()
  let repeated=0
  for(const e of plan.legs)if(e.mode==='walk'){
    const key=[e.from,e.to].sort((a,b)=>a-b).join(':')
    if(edges.has(key))repeated+=e.sec*5.2
    edges.add(key)
  }
  // The former nearest-room order walked approximately 135 repeated model units.
  // The remaining return from the card-room dead end is required.
  expect(repeated).toBeLessThan(80)
})

describe('Power Center extraction through the research four-room descent',()=>{
  const node=(id:string)=>data.points.find(p=>p.id===id)!.node
  const bottom=['Lv2_ExperimentalArea_06','Lv2_ExperimentalArea_06#2','Lv2_ExperimentalArea_06#7','Lv2_ExperimentalArea_06#8']
  const upper=['Lv2_ExperimentalArea_04','Lv2_Prison_Area_06#2']
  const supply='Lv2_Prison_Area_02#2'
  const config={...initial,exit:'monster' as const,selected:[...bottom,...upper,supply]}
  const usesOutgoingRamp=(route:ReturnType<typeof planRun>['legs'])=>route.some(l=>{
    const a=data.nodes[l.from],b=data.nodes[l.to]
    return l.mode==='walk'&&a[0]===2&&a[1]===-59.2&&b[1]===-57.6&&[60.8,62.4].includes(a[3])&&a[3]===b[3]
  })
  it.each([true,false])('finishes upper objectives before the final descent (from Energy: %s)',fromEnergy=>{
    const route=planRun(data,config,fromEnergy?undefined:node('lab-arrival'),fromEnergy?0:1)
    const down=route.tasks.find(t=>t.label==='乘研究区电梯下到四房区')!
    expect(down).toBeDefined()
    const i=down.afterLeg!
    expect(route.legs[i]).toMatchObject({from:node('research-lift-upper'),to:node('research-lift-lower'),mode:'lift'})
    expect(route.tasks.filter(t=>t.kind==='room').map(t=>t.id).sort()).toEqual([...config.selected].sort())
    expect(route.tasks.filter(t=>upper.includes(t.id)).every(t=>t.afterLeg!<=i)).toBe(true)
    expect(route.tasks.filter(t=>bottom.includes(t.id)||t.id===supply).every(t=>t.afterLeg!>i)).toBe(true)
    expect(route.tasks.some(t=>t.label==='乘四房区电梯返回研究区')).toBe(false)
    expect(route.legs.slice(i+1).every(l=>l.mode==='walk')).toBe(true)
    expect(usesOutgoingRamp(route.legs.slice(i+1))).toBe(true)
    expect(route.exit?.id).toBe('173200090:201')
    expect(route.unreachable).toHaveLength(0)
  })
  it('stays downstairs if the lift is already completed, without reference transfers',()=>{
    const route=planRun(data,{...config,allowReference:false},node('research-lift-lower'),1,upper)
    expect(route.tasks.filter(t=>t.kind==='room').map(t=>t.id).sort()).toEqual([...bottom,supply].sort())
    expect(route.legs.every(l=>l.mode==='walk')).toBe(true)
    expect(usesOutgoingRamp(route.legs)).toBe(true)
    expect(route.exit?.id).toBe('173200090:201')
  })
  it('keeps the ramp to extraction after the last lower room is checked off',()=>{
    const route=planRun(data,config,node(bottom[0]),3,config.selected)
    expect(route.tasks.map(t=>t.id)).toEqual(['173200090:201'])
    expect(route.legs.every(l=>l.mode==='walk')).toBe(true)
    expect(usesOutgoingRamp(route.legs)).toBe(true)
  })
})
