export type MapView={angle:number,tilt:number,zoom:number,panX:number,panY:number}
export type XY={x:number,y:number}
export const MIN_TILT=0,MAX_TILT=78
const clamp=(v:number,min:number,max:number)=>Math.max(min,Math.min(max,v))
export function dragView(view:MapView,dx:number,dy:number,rotate:boolean):MapView{
  if(!rotate)return {...view,panX:view.panX+dx,panY:view.panY+dy}
  return {...view,angle:((Math.round(view.angle-dx*.48)+180)%360+360)%360-180,
    tilt:clamp(Math.round(view.tilt+dy*.25),MIN_TILT,MAX_TILT)}
}
export function pinchView(view:MapView,from:[XY,XY],to:[XY,XY],center:XY):MapView{
  const distance=([a,b]:[XY,XY])=>Math.hypot(b.x-a.x,b.y-a.y)
  const midpoint=([a,b]:[XY,XY])=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2})
  const original=midpoint(from), current=midpoint(to)
  const zoom=clamp(view.zoom*Math.max(12,distance(to))/Math.max(12,distance(from)),.65,4)
  const k=zoom/view.zoom
  // Keep the surface point initially between the fingers under their
  // moving midpoint, even when the zoom reaches its limit.
  return {...view,zoom,panX:current.x-center.x-k*(original.x-center.x-view.panX),
    panY:current.y-center.y-k*(original.y-center.y-view.panY)}
}
