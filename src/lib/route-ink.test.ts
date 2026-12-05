import { describe, expect, it } from 'vitest'
import { directionalArrows, routeOutline, segmentColor, walkStrokes } from './route-ink'
import type { Node, Route, RouteLeg, Task } from './types'

const nodes:Node[]=[[1,0,10,0],[1,4,10,0],[1,8,10,0],[1,12,28,0],[1,16,28,0]]
const leg=(from:number,to:number,mode:RouteLeg['mode']='walk'):RouteLeg=>({from,to,mode,sec:1})
const task=(node:number,afterLeg:number,kind:Task['kind']='room'):Task=>({id:`t:${afterLeg}`,label:'fixture',node,afterLeg,floor:1,kind})
const route=(legs:RouteLeg[],tasks:Task[]):Route=>({legs,tasks,seconds:0,walking:0,transfers:0,power:0,optimalOrder:true,unreachable:[]})
describe('segmented map route',()=>{
  it('places out-and-return on opposite sides and preserves height and original route',()=>{
    const r=route([leg(0,1),leg(1,2),leg(2,1),leg(1,0)],[task(2,2),task(0,4)])
    const initial=JSON.stringify(r)
    const out=walkStrokes(r,nodes,()=>true,5,false)
    expect(out.map(p=>[p.step,p.shared])).toEqual([[1,true],[2,true]])
    expect(out[0].nodes.map(x=>x[1])).toEqual([0,4,8])
    expect(out[1].nodes.map(x=>x[1])).toEqual([8,4,0])
    expect(out[0].nodes.every(v=>v[2]===10&&v[3]<0)).toBe(true)
    expect(out[1].nodes.every(v=>v[2]===10&&v[3]>0)).toBe(true)
    expect(Math.abs(out[0].nodes[0][3])).toBeLessThanOrEqual(1.05)
    expect(JSON.stringify(r)).toBe(initial)
    expect(directionalArrows([[0,0],[40,0]],60)[0].angle).toBe(0)
    expect(Math.abs(directionalArrows([[40,0],[0,0]],60)[0].angle)).toBe(180)
  })
  it('never draws lifts as walking and uses global step numbers when clipping a level',()=>{
    const r=route([leg(0,1),leg(1,3,'lift'),leg(3,4)],[task(1,1,'link'),task(4,3)])
    const path=walkStrokes(r,nodes,()=>true,5,false)
    expect(path.map(s=>[s.step,...s.nodes.map(n=>n[1])])).toEqual([[1,0,4],[2,12,16]])
    expect(walkStrokes(r,nodes,n=>n[2]>20,5,false).map(s=>s.step)).toEqual([2])
  })
  it('keeps neighboring colors and their contrast outlines distinct in both themes',()=>{
    for(const d of [false,true]){
      expect(new Set([1,2,3,4,5,6].map(i=>segmentColor(i,d))).size).toBe(6)
      expect(segmentColor(2,d,'#ffffff')).not.toBe('#ffffff')
      expect(routeOutline(segmentColor(1,d))).toBe(d?'#111111':'#ffffff')
    }
  })
})
