export type Floor = 1|2|3;
export type Node = [Floor, number, number, number]
export type Travel = 'walk'|'lift'|'finalLift'|'rail'|'gate'
export type Exit = 'final'|'monster'|'top'
export type Link = [string,string,Exclude<Travel,'walk'>,number,number,string,boolean,boolean]
export type Point = { id:string, label:string, floor:Floor, node:number, kind:'room'|'power'|'portal'|'exit'|'spawn'|'card'|'transit'|'arrival'|'rail'|'lift', loot?:boolean, key?:boolean, marker?:[number,number,number], exit?:Exit, approx?:boolean, offset:number }
export type AreaPrism=[number,number,[number,number][]]
export type RoomArea={id:string,floor:Floor,shapes:AreaPrism[],holes:AreaPrism[]}
export type Terrain = { kind:'ground'|'building'|'rail'; positions:[number,number,number][]; triangles:[number,number,number][] }
export type MapData = {version:string,cell:number,nodes:Node[],walk:[number,number][],cardWalk?:[number,number][],points:Point[],areas?:RoomArea[],terrain?:Record<Floor,Terrain[]>,roomCells?:Record<string,number[]>,railPaths?:Record<string,Node[]>,links:Link[]}
export type Config={spawn:string, mode:'all'|'selected',selected:string[],top:boolean,topMode:'all'|'loot',exit:'final'|'monster', allowReference:boolean,rails:boolean,lowerRail:boolean,topCard:boolean}
export type Powers=number
export type Task={id:string,label:string,node:number,floor:Floor,kind:'room'|'power'|'arrive'|'exit'|'link',mode?:Travel,afterLeg?:number,detail?:string}
export type RouteLeg={from:number,to:number,mode:Travel,sec:number,label?:string,reference?:boolean}
export type Route={legs:RouteLeg[],tasks:Task[],seconds:number,walking:number,transfers:number,unreachable:Point[],exit?:Point,optimalOrder:boolean,power:Powers}
export const FLOORS=[1,2,3] as const
export const FLOOR_NAMES={1:'能源层',2:'实验层',3:'阿塔庄园'}
export const powerBit=(f:Floor)=>1<<(f-1)
