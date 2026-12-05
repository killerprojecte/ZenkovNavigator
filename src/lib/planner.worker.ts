import { planRun } from './planner'
import type { Config, MapData } from './types'
let data:MapData|undefined
self.onmessage=(event:MessageEvent<{id:number,map?:MapData,config:Config,origin?:number,power:number,visited:string[]}>)=>{
  const {id,map,config,origin,power,visited}=event.data
  try {data=map??data;if(!data)throw new Error('地图数据尚未加载');postMessage({id,route:planRun(data,config,origin,power,visited)})}
  catch(error){postMessage({id,error:error instanceof Error?error.message:'无法规划路线'})}
}
