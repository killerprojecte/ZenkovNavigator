import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { expect, it } from 'vitest'
import { planRun } from './planner'
import { routeTimeline, sampleRoute } from './route-playback'
import type { Config, MapData, Route } from './types'

const data:MapData=JSON.parse(gunzipSync(readFileSync(new URL('../../public/data/darkwater.mapdata',import.meta.url))).toString())
const config:Config={spawn:'spawn:173201202',mode:'selected',selected:[],top:false,topMode:'loot',exit:'monster',allowReference:true,rails:true,lowerRail:false,topCard:false}

it('replays the research-room route with an instantaneous within-floor lift, then walks to extraction',()=>{
  const origin=data.points.find(p=>p.id==='lab-arrival')!.node
  const route=planRun(data,{...config,selected:['Lv2_ExperimentalArea_06','Lv2_ExperimentalArea_06#2','Lv2_ExperimentalArea_06#7','Lv2_ExperimentalArea_06#8',
    'Lv2_ExperimentalArea_04','Lv2_Prison_Area_06#2','Lv2_Prison_Area_02#2']},origin,1)
  const timeline=routeTimeline(route,data,origin)
  const lift=route.tasks.findIndex(t=>t.label.includes('乘研究区电梯下'))
  expect(lift).toBeGreaterThan(route.tasks.findIndex(t=>t.label.includes('研究区 · 4 区')))
  const board=sampleRoute(timeline,timeline.stops[lift+1])
  const land=sampleRoute(timeline,board.scene.end)
  expect(board.node).toEqual(data.nodes[route.legs[route.tasks[lift].afterLeg!].from])
  expect(land.node).toEqual(data.nodes[route.legs[route.tasks[lift].afterLeg!].to])
  expect(board.node[0]).toBe(land.node[0])
  expect(board.node[2]-land.node[2]).toBeGreaterThan(20)
  expect(timeline.scenes.filter(s=>s.mode==='lift').every(s=>!s.distances)).toBe(true)
  expect(timeline.scenes.slice(timeline.scenes.indexOf(land.scene)+1).some(s=>s.mode==='lift'||s.mode==='rail')).toBe(false)
  const last=sampleRoute(timeline,timeline.duration)
  expect(last.node).toEqual(data.nodes[route.exit!.node])
  expect(route.exit?.id).toBe('173200090:201')
})

it('follows repeat walking directions, keeps same-point stops and samples a reversed rail trace',()=>{
  const map:MapData={cell:1,version:'test',nodes:[[1,0,0,0],[1,5,0,0],[1,10,3,0]],walk:[],links:[],
    points:[{id:'a',label:'a',floor:1,node:0,offset:0,kind:'rail'},{id:'b',label:'b',floor:1,node:2,offset:0,kind:'rail'}],
    railPaths:{'b|a':[[1,10,3,0],[1,4,2,2],[1,0,0,0]]}}
  const route:Route={legs:[{from:0,to:1,mode:'walk',sec:1},{from:1,to:0,mode:'walk',sec:1},{from:0,to:2,mode:'rail',sec:1}],tasks:[
    {id:'a1',label:'一区',node:1,floor:1,kind:'room',afterLeg:1},
    {id:'a2',label:'二区',node:1,floor:1,kind:'room',afterLeg:1},
    {id:'leg:2',label:'空轨',node:0,floor:1,kind:'link',afterLeg:2,mode:'rail'},
  ],seconds:3,walking:2,transfers:1,power:0,unreachable:[],optimalOrder:true}
  const line=routeTimeline(route,map,0)
  expect(line.scenes.filter(s=>s.mode==='walk').map(s=>s.nodes)).toEqual([[map.nodes[0],map.nodes[1]],[map.nodes[1],map.nodes[0]]])
  expect(line.stops.slice(1,3).map(t=>sampleRoute(line,t).scene.label)).toEqual(['一区','二区'])
  expect(line.scenes.find(s=>s.mode==='rail'&&s.distances)?.nodes.slice(1,4)).toEqual([...map.railPaths!['b|a']].reverse())
})
