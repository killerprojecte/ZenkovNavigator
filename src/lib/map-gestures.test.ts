import { describe, expect, it } from 'vitest'
import { dragView, pinchView } from './map-gestures'

const view={angle:5,tilt:29,zoom:1,panX:12,panY:-7}
describe('map gesture projection',()=>{
  it('pans with parallel two-finger motion without changing zoom or bearing',()=>{
    expect(pinchView(view,[{x:60,y:40},{x:140,y:40}],[{x:75,y:70},{x:155,y:70}],{x:100,y:80}))
      .toEqual({...view,panX:27,panY:23})
  })
  it('keeps the original world point under the pinch midpoint, including at the zoom limit',()=>{
    expect(pinchView({...view,zoom:3},[{x:30,y:40},{x:90,y:40}],[{x:-30,y:85},{x:150,y:85}],{x:100,y:80}))
      .toMatchObject({zoom:4,panX:expect.closeTo(29.333333,5),panY:49})
  })
  it('rebases stationary drag on the last pinch view without a jump',()=>{
    const next=pinchView(view,[{x:40,y:40},{x:80,y:40}],[{x:30,y:23},{x:100,y:23}],{x:100,y:80})
    expect(dragView(next,0,0,true)).toEqual(next)
    expect(dragView(next,0,0,false)).toEqual(next)
  })
})
